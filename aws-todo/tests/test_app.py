import base64
import json
import time
import uuid
from types import SimpleNamespace
from unittest.mock import Mock

import boto3
import pytest
from moto import mock_aws

from backend import app


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "test")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "test")
    monkeypatch.setenv("TABLE_NAME", "test-tasks")
    monkeypatch.setenv("USER_POOL_ID", "ap-southeast-2_test")
    monkeypatch.setenv("USER_POOL_CLIENT_ID", "test-client")
    monkeypatch.setenv("IDENTITY_POOL_ID", "test-identity")
    monkeypatch.setenv("DAILY_API_LIMIT", "500")
    monkeypatch.setenv("WEB_ORIGIN", "https://example.cloudfront.net")
    app._table = app._cognito = None
    with mock_aws():
        boto3.client("dynamodb", region_name=app.REGION).create_table(
            TableName="test-tasks",
            KeySchema=[
                {"AttributeName": "pk", "KeyType": "HASH"},
                {"AttributeName": "sk", "KeyType": "RANGE"},
            ],
            AttributeDefinitions=[
                {"AttributeName": "pk", "AttributeType": "S"},
                {"AttributeName": "sk", "AttributeType": "S"},
            ],
            ProvisionedThroughput={"ReadCapacityUnits": 2, "WriteCapacityUnits": 2},
        )
        yield
    app._table = app._cognito = None


def event(method="GET", path="/api/tasks", body=None, **overrides):
    return {
        "requestContext": {"http": {"method": method}},
        "rawPath": path,
        "headers": {},
        "body": json.dumps(body) if body is not None else None,
        **overrides,
    }


def call(method="GET", path="/api/tasks", body=None, user="alice", **overrides):
    return json.loads(app.api(event(method, path, body, **overrides), user)["body"])


def create(user="alice", text="读完一本书", identifier=None):
    return call("POST", body={"id": identifier or str(uuid.uuid4()), "title": text}, user=user)[
        "task"
    ]


def test_crud_and_optimistic_concurrency():
    task = create()
    assert call()["tasks"] == [task]
    task = call("PATCH", "/api/tasks/" + task["id"], {"done": True, "version": 1})["task"]
    assert task["done"] and task["version"] == 2
    with pytest.raises(app.AppError) as failure:
        call("PATCH", "/api/tasks/" + task["id"], {"title": "stale", "version": 1})
    assert failure.value.status == 409
    call("DELETE", "/api/tasks/" + task["id"], {"version": 2})
    assert call()["tasks"] == []


def test_users_cannot_read_modify_or_delete_each_others_tasks():
    task = create()
    assert call(user="bob")["tasks"] == []
    for method, body in [("PATCH", {"version": 1, "title": "hacked"}), ("DELETE", {"version": 1})]:
        with pytest.raises(app.AppError) as failure:
            call(method, "/api/tasks/" + task["id"], body, user="bob")
        assert failure.value.status == 409
    assert call()["tasks"][0]["title"] == task["title"]


def test_create_is_idempotent_for_retries():
    task = create()
    retried = create(identifier=task["id"])
    assert task == retried
    assert len(call()["tasks"]) == 1
    with pytest.raises(app.AppError):
        create(identifier=task["id"], text="different")


@pytest.mark.parametrize("bad", ["", " " * 5, "a" * 161, None, 3, "a\nb", {"bad": True}])
def test_title_validation(bad):
    with pytest.raises(app.AppError) as failure:
        create(text=bad)
    assert failure.value.status == 400


def test_boolean_and_version_validation():
    task = create()
    for body in [{"done": "false", "version": 1}, {"done": True, "version": True}, {"version": 1}]:
        with pytest.raises(app.AppError) as failure:
            call("PATCH", "/api/tasks/" + task["id"], body)
        assert failure.value.status == 400


def test_daily_quota_is_atomic_and_user_scoped(monkeypatch):
    monkeypatch.setenv("DAILY_API_LIMIT", "2")
    call()
    call()
    with pytest.raises(app.AppError) as failure:
        call()
    assert failure.value.code == "daily_limit"
    assert call(user="bob")["tasks"] == []


def test_pagination_and_cross_user_cursor_rejected():
    for number in range(53):
        create(text=f"task {number}")
    first = call()
    assert len(first["tasks"]) == 50 and first["cursor"]
    second = call(queryStringParameters={"cursor": first["cursor"]})
    assert len(second["tasks"]) == 3 and second["cursor"] is None
    with pytest.raises(app.AppError) as failure:
        call(user="bob", queryStringParameters={"cursor": first["cursor"]})
    assert failure.value.status == 400


def access_token(**claims):
    payload = {
        "iss": f"https://cognito-idp.{app.REGION}.amazonaws.com/ap-southeast-2_test",
        "client_id": "test-client",
        "token_use": "access",
        "exp": int(time.time()) + 300,
        "sub": "alice",
        **claims,
    }
    return (
        "header."
        + base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
        + ".signature"
    )


def test_authentication_requires_cognito_validation_and_matching_issuer():
    app._cognito = Mock()
    app._cognito.get_user.return_value = {"UserAttributes": [{"Name": "sub", "Value": "alice"}]}
    valid = event(headers={"x-app-access-token": access_token()})
    assert app.authenticate(valid) == "alice"
    app._cognito.get_user.assert_called_once()
    for token in [
        access_token(client_id="another"),
        access_token(token_use="id"),
        access_token(exp=0),
        access_token(iss="evil"),
        "malformed",
    ]:
        with pytest.raises(app.AppError):
            app.authenticate(event(headers={"x-app-access-token": token}))
    assert app._cognito.get_user.call_count == 1


def test_missing_and_revoked_tokens_fail_closed():
    assert app.handler(event(), None)["statusCode"] == 401
    from botocore.exceptions import ClientError

    app._cognito = Mock()
    app._cognito.get_user.side_effect = ClientError(
        {"Error": {"Code": "NotAuthorizedException"}}, "GetUser"
    )
    assert (
        app.handler(event(headers={"x-app-access-token": access_token()}), None)["statusCode"]
        == 401
    )


def test_reject_unexpected_browser_origin_before_authentication():
    result = app.handler(event(headers={"origin": "https://evil.example"}), None)
    assert result["statusCode"] == 403


def test_static_missing_paths_and_configuration():
    assert app.handler(event(path="/not-real"), None)["statusCode"] == 404
    cfg = app.handler(
        event(
            path="/config.json",
            requestContext={
                "http": {"method": "GET"},
                "domainName": "abc.lambda-url.ap-southeast-2.on.aws",
            },
        ),
        None,
    )
    assert json.loads(cfg["body"])["apiUrl"] == "https://abc.lambda-url.ap-southeast-2.on.aws"
    assert "script-src 'self'" in cfg["headers"]["Content-Security-Policy"]


def test_invalid_body_and_unknown_routes():
    for raw in ["{bad", "[]"]:
        with pytest.raises(app.AppError):
            app.read_body({"body": raw})
    with pytest.raises(app.AppError):
        call(path="/api/unknown")


def request_logs(capsys):
    lines = [json.loads(line) for line in capsys.readouterr().out.splitlines()]
    return [line for line in lines if line.get("event") == "http_request"]


def test_checkbox_logs_route_status_and_server_request_id_without_private_data(monkeypatch, capsys):
    task = create(text="private task content")
    monkeypatch.setattr(app, "authenticate", lambda event: "alice")
    clock = iter([10, 10.125])
    monkeypatch.setattr(app.time, "perf_counter", lambda: next(clock))
    result = app.handler(
        event(
            "PATCH",
            "/api/tasks/" + task["id"],
            {"done": True, "version": 1},
            headers={"x-app-access-token": "private token", "x-request-id": "spoofed"},
            queryStringParameters={"private": "private query"},
        ),
        SimpleNamespace(aws_request_id="server-request-id"),
    )
    assert result["statusCode"] == 200
    assert json.loads(result["body"])["task"]["done"] is True
    assert result["headers"]["X-Request-Id"] == "server-request-id"
    assert request_logs(capsys) == [
        {
            "event": "http_request",
            "requestId": "server-request-id",
            "method": "PATCH",
            "path": "/api/tasks/{id}",
            "statusCode": 200,
            "durationMs": 125.0,
        }
    ]


@pytest.mark.parametrize(
    "kind, status", [("unauthorized", 401), ("conflict", 409), ("unexpected", 500)]
)
def test_access_logs_include_error_responses(monkeypatch, capsys, kind, status):
    def fail(event):
        if kind == "unexpected":
            raise RuntimeError("private exception details")
        raise app.AppError(status, "private error details", kind)

    monkeypatch.setattr(app, "authenticate", fail)
    result = app.handler(event(), SimpleNamespace(aws_request_id="error-request"))
    assert result["statusCode"] == status
    assert result["headers"]["X-Request-Id"] == "error-request"
    raw = capsys.readouterr().out
    assert "private" not in raw
    records = [json.loads(line) for line in raw.splitlines()]
    record = next(line for line in records if line.get("event") == "http_request")
    assert record["statusCode"] == status
    assert record["requestId"] == "error-request"
    assert record["path"] == "/api/tasks"


def test_unknown_paths_and_methods_cannot_inject_sensitive_log_content(capsys):
    result = app.handler(event(method="PRIVATE_METHOD", path="/private-token-value"), None)
    assert result["statusCode"] == 405
    record = request_logs(capsys)[0]
    assert record["method"] == "OTHER"
    assert record["path"] == "<unmatched>"
    assert "private" not in json.dumps(record).lower()


def test_static_requests_have_logs_without_cacheable_request_id(monkeypatch, capsys):
    monkeypatch.setattr(
        app, "ASSETS", {"/index.html": {"type": "text/html", "etag": "test", "body": ""}}
    )
    result = app.handler(event(path="/"), SimpleNamespace(aws_request_id="static-request"))
    assert result["statusCode"] == 200
    assert "X-Request-Id" not in result["headers"]
    record = request_logs(capsys)[0]
    assert record["path"] == "/"
    assert record["requestId"] == "static-request"
