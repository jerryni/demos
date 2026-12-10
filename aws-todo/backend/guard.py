"""Conservative cost brake. Pauses only this application's Lambda, never deletes data."""

import json
import os
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import boto3
from botocore.config import Config

CONFIG = Config(
    connect_timeout=3, read_timeout=5, retries={"total_max_attempts": 2, "mode": "standard"}
)


def evaluate(plan, usages, invocations, now):
    reasons = []
    if plan.get("accountPlanType") != "FREE" and os.getenv("ALLOW_PAID_PLAN") != "true":
        reasons.append("plan_requires_review")
    if plan.get("accountPlanStatus") not in {"ACTIVE", None}:
        reasons.append("plan_not_active")
    balance = plan.get("accountPlanRemainingCredits", {}).get("amount")
    if balance is not None and float(balance) <= 10:
        reasons.append("credits_below_safety_buffer")
    expires = plan.get("accountPlanExpirationDate")
    if isinstance(expires, str):
        expires = datetime.fromisoformat(expires)
    if expires and expires <= now + timedelta(days=7):
        reasons.append("plan_expiring_within_seven_days")
    if invocations >= int(os.getenv("MONTHLY_INVOCATION_LIMIT", "50000")):
        reasons.append("monthly_invocations_reached")
    relevant = ("lambda", "dynamodb", "cloudfront", "cloudwatch", "cognito")
    for usage in usages:
        service = usage.get("service", "").lower()
        if any(name in service for name in relevant):
            limit = float(usage.get("limit", 0))
            if limit > 0 and float(usage.get("actualUsageAmount", 0)) >= limit * 0.8:
                reasons.append("shared_free_allowance_at_80_percent")
                break
    return reasons


def handler(event, context):
    region = os.environ["AWS_REGION"]
    function = os.environ["APP_FUNCTION_NAME"]
    lambda_client = boto3.client("lambda", region_name=region, config=CONFIG)
    db = boto3.resource("dynamodb", region_name=region, config=CONFIG).Table(
        os.environ["TABLE_NAME"]
    )
    now = datetime.now(UTC)
    reasons, plan, invocations = [], {}, 0
    if (
        event.get("source") == "aws.cloudwatch"
        and event.get("alarmData", {}).get("state", {}).get("value") == "ALARM"
    ):
        reasons = ["unusual_request_volume"]
    else:
        try:
            free = boto3.client("freetier", region_name="us-east-1", config=CONFIG)
            plan = free.get_account_plan_state()
            usages = []
            for index, result in enumerate(free.get_paginator("get_free_tier_usage").paginate()):
                usages.extend(result.get("freeTierUsages", []))
                if index >= 19 and result.get("nextToken"):
                    raise RuntimeError("Free tier pagination did not finish")
            cloudwatch = boto3.client("cloudwatch", region_name=region, config=CONFIG)
            metrics = cloudwatch.get_metric_statistics(
                Namespace="AWS/Lambda",
                MetricName="Invocations",
                Dimensions=[{"Name": "FunctionName", "Value": function}],
                StartTime=now - timedelta(days=32),
                EndTime=now,
                Period=86400,
                Statistics=["Sum"],
            )
            invocations = sum(point["Sum"] for point in metrics["Datapoints"])
            reasons = evaluate(plan, usages, invocations, now)
        except Exception as error:  # noqa: BLE001 - every unverifiable safety state must pause the app.
            # If the guard cannot verify the safety conditions, stop serving API
            # traffic instead of silently continuing with unknown cost exposure.
            reasons = ["guard_check_failed"]
            print(json.dumps({"event": "guard_check_failed", "type": type(error).__name__}))
    if reasons:
        lambda_client.put_function_concurrency(
            FunctionName=function, ReservedConcurrentExecutions=0
        )
    actual = lambda_client.get_function_concurrency(FunctionName=function)
    state = {
        "pk": "SYSTEM",
        "sk": "GUARD",
        "checkedAt": now.isoformat(),
        "paused": actual.get("ReservedConcurrentExecutions") == 0,
        "reasons": reasons,
        "last32DaysInvocations": int(invocations),
        "planType": plan.get("accountPlanType", "UNKNOWN"),
    }
    if plan.get("accountPlanExpirationDate"):
        expiry = plan["accountPlanExpirationDate"]
        state["planExpiresAt"] = expiry.isoformat() if hasattr(expiry, "isoformat") else expiry
    if "accountPlanRemainingCredits" in plan:
        state["remainingCredits"] = Decimal(str(plan["accountPlanRemainingCredits"]["amount"]))
    checks_passed = not reasons
    previous = db.get_item(Key={"pk": "SYSTEM", "sk": "GUARD"}).get("Item", {})
    if state["paused"] and not reasons:
        state["reasons"] = previous.get("reasons", ["manual_pause"])
    db.put_item(Item=state)
    print(
        json.dumps(
            {"event": "guard_result", "paused": state["paused"], "reasons": state["reasons"]}
        )
    )
    return {"paused": state["paused"], "reasons": state["reasons"], "checksPassed": checks_passed}
