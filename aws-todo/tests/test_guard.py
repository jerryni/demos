from datetime import UTC, datetime, timedelta
from unittest.mock import MagicMock

import pytest

from backend import guard
from backend.guard import evaluate

NOW = datetime(2026, 12, 10, tzinfo=UTC)


def plan(**updates):
    return {
        "accountPlanType": "FREE",
        "accountPlanStatus": "ACTIVE",
        "accountPlanRemainingCredits": {"amount": 100},
        "accountPlanExpirationDate": NOW + timedelta(days=180),
        **updates,
    }


def test_normal_usage_is_allowed():
    assert evaluate(plan(), [], 100, NOW) == []


def test_credits_expiry_paid_and_inactive_plans_trigger_brake(monkeypatch):
    monkeypatch.delenv("ALLOW_PAID_PLAN", raising=False)
    assert "credits_below_safety_buffer" in evaluate(
        plan(accountPlanRemainingCredits={"amount": 10}), [], 0, NOW
    )
    assert "plan_expiring_within_seven_days" in evaluate(
        plan(accountPlanExpirationDate=NOW + timedelta(days=7)), [], 0, NOW
    )
    assert "plan_requires_review" in evaluate(plan(accountPlanType="PAID"), [], 0, NOW)
    assert "plan_not_active" in evaluate(plan(accountPlanStatus="EXPIRED"), [], 0, NOW)


def test_shared_allowances_and_monthly_counts():
    usages = [{"service": "AWS Lambda", "limit": 1000000, "actualUsageAmount": 800000}]
    assert "shared_free_allowance_at_80_percent" in evaluate(plan(), usages, 100, NOW)
    assert "monthly_invocations_reached" in evaluate(plan(), [], 50000, NOW)
    assert (
        evaluate(plan(), [{"service": "Unrelated", "limit": 10, "actualUsageAmount": 10}], 100, NOW)
        == []
    )


@pytest.fixture
def services(monkeypatch):
    monkeypatch.setenv("AWS_REGION", "ap-southeast-2")
    monkeypatch.setenv("APP_FUNCTION_NAME", "aws-todo-app")
    monkeypatch.setenv("TABLE_NAME", "aws-todo-tasks")
    clients = {name: MagicMock() for name in ["lambda", "freetier", "cloudwatch"]}
    clients["lambda"].get_function_concurrency.return_value = {}
    clients["freetier"].get_account_plan_state.return_value = plan(
        accountPlanExpirationDate=datetime.now(UTC) + timedelta(days=90)
    )
    clients["freetier"].get_paginator.return_value.paginate.return_value = [{"freeTierUsages": []}]
    clients["cloudwatch"].get_metric_statistics.return_value = {"Datapoints": [{"Sum": 5}]}
    db = MagicMock()
    db.get_item.return_value = {}
    monkeypatch.setattr(guard.boto3, "client", lambda name, **kwargs: clients[name])
    monkeypatch.setattr(
        guard.boto3, "resource", lambda name, **kwargs: MagicMock(Table=lambda name: db)
    )
    return clients, db


def test_guard_healthy_state_does_not_change_concurrency(services):
    clients, db = services
    assert guard.handler({}, None) == {"paused": False, "reasons": [], "checksPassed": True}
    clients["lambda"].put_function_concurrency.assert_not_called()
    assert db.put_item.call_args.kwargs["Item"]["last32DaysInvocations"] == 5


def test_guard_failed_billing_check_pauses_only_this_function(services):
    clients, _ = services
    clients["freetier"].get_account_plan_state.side_effect = RuntimeError("unavailable")
    clients["lambda"].get_function_concurrency.return_value = {"ReservedConcurrentExecutions": 0}
    outcome = guard.handler({}, None)
    assert outcome == {"paused": True, "reasons": ["guard_check_failed"], "checksPassed": False}
    clients["lambda"].put_function_concurrency.assert_called_once_with(
        FunctionName="aws-todo-app", ReservedConcurrentExecutions=0
    )


def test_alarm_pauses_without_waiting_for_billing(services):
    clients, _ = services
    clients["lambda"].get_function_concurrency.return_value = {"ReservedConcurrentExecutions": 0}
    outcome = guard.handler(
        {"source": "aws.cloudwatch", "alarmData": {"state": {"value": "ALARM"}}}, None
    )
    assert outcome["reasons"] == ["unusual_request_volume"]
    clients["freetier"].get_account_plan_state.assert_not_called()
    clients["lambda"].put_function_concurrency.assert_called_once_with(
        FunctionName="aws-todo-app", ReservedConcurrentExecutions=0
    )


def test_guard_never_resumes_a_manually_paused_app(services):
    clients, db = services
    clients["lambda"].get_function_concurrency.return_value = {"ReservedConcurrentExecutions": 0}
    db.get_item.return_value = {"Item": {"reasons": ["manual_pause"]}}
    assert guard.handler({}, None) == {
        "paused": True,
        "reasons": ["manual_pause"],
        "checksPassed": True,
    }
    clients["lambda"].delete_function_concurrency.assert_not_called()
