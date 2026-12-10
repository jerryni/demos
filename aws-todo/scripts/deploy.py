"""Deploy the tested CloudFormation artifact; never upgrades the AWS billing plan."""

import argparse
import json
import os
import secrets
import string
import time
from datetime import UTC, datetime
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / ".local"


def private_json(path, value):
    LOCAL.mkdir(mode=0o700, exist_ok=True)
    os.chmod(LOCAL, 0o700)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w") as handle:
        json.dump(value, handle, indent=2, ensure_ascii=False, default=str)
    os.chmod(path, 0o600)


def describe_stack(client, name):
    try:
        return client.describe_stacks(StackName=name)["Stacks"][0]
    except ClientError as error:
        if "does not exist" in error.response["Error"].get("Message", ""):
            return None
        raise


def operation_events(client, **scope):
    return [
        event
        for page in client.get_paginator("describe_events").paginate(**scope)
        for event in page.get("OperationEvents", [])
    ]


def apply_change(client, stack, body, origin):
    existing = describe_stack(client, stack)
    kind = "CREATE" if not existing or existing["StackStatus"] == "REVIEW_IN_PROGRESS" else "UPDATE"
    name = "deploy-" + datetime.now(UTC).strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(2)
    change = client.create_change_set(
        StackName=stack,
        ChangeSetName=name,
        ChangeSetType=kind,
        TemplateBody=body,
        Parameters=[{"ParameterKey": "WebOrigin", "ParameterValue": origin}],
        Capabilities=["CAPABILITY_IAM"],
        Tags=[
            {"Key": "Application", "Value": "aws-todo"},
            {"Key": "CostIntent", "Value": "free-allowances"},
        ],
    )
    print(f"Preparing {kind} change set: {name}", flush=True)
    deadline = time.monotonic() + 600
    while time.monotonic() < deadline:
        info = client.describe_change_set(ChangeSetName=change["Id"])
        if info["Status"] in {"CREATE_COMPLETE", "FAILED"}:
            break
        time.sleep(3)
    else:
        raise TimeoutError("CloudFormation change set preparation timed out")
    validations = operation_events(client, ChangeSetName=change["Id"])
    failures = [v for v in validations if v.get("EventType") == "VALIDATION_ERROR"]
    private_json(LOCAL / "pre-deploy-validation.json", validations)
    if failures:
        print(json.dumps(failures, default=str, indent=2), flush=True)
    if info["Status"] == "FAILED":
        message = info.get("StatusReason", "Unknown CloudFormation error")
        if "didn't contain changes" in message or "No updates" in message:
            print("Stack already matches the build.", flush=True)
            return
        raise RuntimeError(message)
    if any(v.get("ValidationFailureMode") == "FAIL" for v in failures):
        raise RuntimeError("CloudFormation pre-deployment validation failed")
    print(
        f"Pre-deployment checks completed; applying {len(info.get('Changes', []))} resource changes.",
        flush=True,
    )
    client.execute_change_set(ChangeSetName=change["Id"])
    deadline, previous = time.monotonic() + 1800, None
    while time.monotonic() < deadline:
        current = describe_stack(client, stack)
        state = current["StackStatus"]
        if state != previous:
            print(f"Stack: {state}", flush=True)
            previous = state
        if state in {"CREATE_COMPLETE", "UPDATE_COMPLETE"}:
            return
        if "FAILED" in state or state in {"ROLLBACK_COMPLETE", "UPDATE_ROLLBACK_COMPLETE"}:
            events = operation_events(client, StackName=stack)
            problems = [
                v
                for v in events
                if "FAILED" in v.get("ResourceStatus", "")
                or v.get("EventType") == "VALIDATION_ERROR"
            ]
            private_json(LOCAL / "failed-deployment-events.json", problems)
            print(json.dumps(problems, default=str, indent=2), flush=True)
            raise RuntimeError(f"Deployment stopped: {state}")
        time.sleep(8)
    raise TimeoutError("Stack has not stabilized; inspect before starting another deployment")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", default="aws-toolkit")
    parser.add_argument("--region", default="ap-southeast-2", choices=["ap-southeast-2"])
    parser.add_argument("--stack", default="aws-todo")
    args = parser.parse_args()
    session = boto3.Session(profile_name=args.profile, region_name=args.region)
    free = session.client("freetier", region_name="us-east-1").get_account_plan_state()
    if free["accountPlanType"] != "FREE" or free.get("accountPlanStatus") != "ACTIVE":
        raise SystemExit(
            "The project is no longer on the active Free Plan. Review billing before deploying."
        )
    if float(free.get("accountPlanRemainingCredits", {}).get("amount", 0)) <= 10:
        raise SystemExit("Free credits are below the safety buffer; deployment stopped.")
    body = (ROOT / "dist/template.json").read_text()
    if len(body.encode()) > 51200:
        raise SystemExit("Inline CloudFormation template exceeds 51200 bytes")
    cf = session.client("cloudformation")
    cf.validate_template(TemplateBody=body)
    existing = describe_stack(cf, args.stack)
    origin = (
        next(
            (
                p["ParameterValue"]
                for p in existing.get("Parameters", [])
                if p["ParameterKey"] == "WebOrigin"
            ),
            "https://example.invalid",
        )
        if existing
        else "https://example.invalid"
    )
    apply_change(cf, args.stack, body, origin)
    stack = describe_stack(cf, args.stack)
    outputs = {entry["OutputKey"]: entry["OutputValue"] for entry in stack["Outputs"]}
    if origin != outputs["WebsiteUrl"]:
        print("Restricting API CORS to the new website origin.", flush=True)
        apply_change(cf, args.stack, body, outputs["WebsiteUrl"])
    deployment = {
        **outputs,
        "Region": args.region,
        "Profile": args.profile,
        "StackName": args.stack,
        "PlanExpiration": free.get("accountPlanExpirationDate"),
    }
    private_json(LOCAL / "deployment.json", deployment)
    lambda_client = session.client("lambda")
    check = lambda_client.invoke(FunctionName=outputs["GuardFunction"], Payload=b"{}")
    outcome = json.load(check["Payload"])
    if check.get("FunctionError") or outcome.get("paused"):
        raise RuntimeError(f"Cost guard did not approve running the app: {outcome}")
    users = session.client("cognito-idp")
    try:
        users.admin_get_user(UserPoolId=outputs["UserPoolId"], Username="owner")
        print("Existing owner login preserved.", flush=True)
    except users.exceptions.UserNotFoundException:
        alphabet = string.ascii_letters + string.digits
        password = "T9!a" + "".join(secrets.choice(alphabet) for _ in range(24))
        users.admin_create_user(
            UserPoolId=outputs["UserPoolId"],
            Username="owner",
            TemporaryPassword=password,
            MessageAction="SUPPRESS",
        )
        private_json(
            LOCAL / "owner-credentials.json",
            {
                "website": outputs["WebsiteUrl"],
                "username": "owner",
                "temporaryPassword": password,
                "instructions": "首次登录后必须设置新密码。请勿分享或提交此文件。初始密码 7 天后失效。",
            },
        )
        print(
            "Owner created; initial password saved only in .local/owner-credentials.json (mode 600).",
            flush=True,
        )
    print("Website: " + outputs["WebsiteUrl"], flush=True)


if __name__ == "__main__":
    main()
