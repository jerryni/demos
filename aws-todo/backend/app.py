"""Lambda HTTP application. Cognito validates every protected request server-side."""

import base64
import json
import os
import re
import time
from datetime import UTC, datetime
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Attr, Key
from botocore.config import Config
from botocore.exceptions import ClientError

ASSETS = {}  # Populated deterministically by scripts/build.py.
REGION = os.getenv("AWS_REGION", "ap-southeast-2")
CLIENT_CONFIG = Config(
    connect_timeout=2, read_timeout=3, retries={"total_max_attempts": 2, "mode": "standard"}
)
_table = None
_cognito = None
TASK_ID = re.compile(r"^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$")


class AppError(Exception):
    def __init__(self, status, message, code="request_error"):
        self.status, self.message, self.code = status, message, code


def table():
    global _table
    if _table is None:
        _table = boto3.resource("dynamodb", region_name=REGION, config=CLIENT_CONFIG).Table(
            os.environ["TABLE_NAME"]
        )
    return _table


def cognito():
    global _cognito
    if _cognito is None:
        _cognito = boto3.client("cognito-idp", region_name=REGION, config=CLIENT_CONFIG)
    return _cognito


def headers():
    return {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "DENY",
        "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
        "Content-Security-Policy": (
            "default-src 'self'; script-src 'self'; style-src 'self'; "
            "img-src 'self' data:; font-src 'self'; object-src 'none'; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; "
            f"connect-src 'self' https://cognito-idp.{REGION}.amazonaws.com "
            f"https://cognito-identity.{REGION}.amazonaws.com "
            f"https://*.lambda-url.{REGION}.on.aws"
        ),
    }


def response(status, data):
    return {
        "statusCode": status,
        "headers": headers(),
        "body": json.dumps(
            data, ensure_ascii=False, default=lambda v: int(v) if isinstance(v, Decimal) else str(v)
        ),
    }


def authenticate(event):
    # IAM is enforced before invocation by the Function URL; Cognito also checks
    # token validity/revocation here. Never authorize from decoded JWT claims alone.
    token = event.get("headers", {}).get("x-app-access-token", "")
    if not token or len(token) > 16000:
        raise AppError(401, "请先登录。", "unauthorized")
    try:
        encoded = token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4)))
        issuer = f"https://cognito-idp.{REGION}.amazonaws.com/{os.environ['USER_POOL_ID']}"
        if (
            claims.get("iss") != issuer
            or claims.get("client_id") != os.environ["USER_POOL_CLIENT_ID"]
            or claims.get("token_use") != "access"
            or not isinstance(claims.get("exp"), (int, float))
            or claims["exp"] <= time.time()
        ):
            raise ValueError("Unexpected token claims")
        verified = cognito().get_user(AccessToken=token)
        subject = next(a["Value"] for a in verified["UserAttributes"] if a["Name"] == "sub")
        if subject != claims.get("sub"):
            raise ValueError("Subject mismatch")
        return subject
    except (ValueError, KeyError, IndexError, StopIteration, TypeError):
        raise AppError(401, "登录已失效，请重新登录。", "unauthorized") from None
    except ClientError as error:
        if error.response["Error"]["Code"] in {"NotAuthorizedException", "UserNotFoundException"}:
            raise AppError(401, "登录已失效，请重新登录。", "unauthorized") from None
        raise


def read_body(event):
    raw = event.get("body") or "{}"
    if len(raw) > 6000:
        raise AppError(413, "请求内容过长。")
    try:
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw, validate=True).decode("utf-8")
        value = json.loads(raw)
    except (ValueError, UnicodeError):
        raise AppError(400, "请求格式不正确。") from None
    if not isinstance(value, dict):
        raise AppError(400, "请求必须是一个对象。")
    return value


def title(value):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > 160:
        raise AppError(400, "待办内容需为 1–160 个字符。")
    if any(ord(char) < 32 for char in value):
        raise AppError(400, "待办内容不能包含控制字符。")
    return value.strip()


def item_view(item):
    return {key: item[key] for key in ("id", "title", "done", "createdAt", "updatedAt", "version")}


def consume_quota(user):
    today = datetime.now(UTC).strftime("%Y-%m-%d")
    try:
        result = table().update_item(
            Key={"pk": f"QUOTA#{user}", "sk": today},
            UpdateExpression="SET expiresAt = :expiry ADD #used :one",
            ConditionExpression=Attr("used").not_exists()
            | Attr("used").lt(int(os.getenv("DAILY_API_LIMIT", "500"))),
            ExpressionAttributeNames={"#used": "used"},
            ExpressionAttributeValues={":expiry": int(time.time()) + 86400 * 35, ":one": 1},
            ReturnValues="UPDATED_NEW",
        )
        return int(result["Attributes"]["used"])
    except table().meta.client.exceptions.ConditionalCheckFailedException:
        raise AppError(429, "今天的安全使用额度已用完，明天会自动恢复。", "daily_limit") from None


def api(event, user):
    method = event["requestContext"]["http"]["method"]
    path = event.get("rawPath", "/")
    if path not in {"/api/tasks", "/api/export"} and not re.fullmatch(
        r"/api/tasks/[a-f0-9-]{36}", path
    ):
        raise AppError(404, "没有找到这个接口。")
    consume_quota(user)
    pk = f"USER#{user}"

    if method == "GET" and path in {"/api/tasks", "/api/export"}:
        params = event.get("queryStringParameters") or {}
        args = {
            "KeyConditionExpression": Key("pk").eq(pk) & Key("sk").begins_with("TASK#"),
            "Limit": 50,
            "ConsistentRead": True,
        }
        if params.get("cursor"):
            try:
                last = json.loads(base64.urlsafe_b64decode(params["cursor"]))
                if (
                    not isinstance(last, dict)
                    or last.get("pk") != pk
                    or not isinstance(last.get("sk"), str)
                    or not TASK_ID.fullmatch(last["sk"][5:])
                    or not last["sk"].startswith("TASK#")
                ):
                    raise ValueError()
                args["ExclusiveStartKey"] = {"pk": pk, "sk": last["sk"]}
            except (ValueError, KeyError, TypeError):
                raise AppError(400, "分页位置已失效，请刷新列表。") from None
        result = table().query(**args)
        cursor = (
            base64.urlsafe_b64encode(json.dumps(result["LastEvaluatedKey"]).encode()).decode()
            if result.get("LastEvaluatedKey")
            else None
        )
        return response(
            200, {"tasks": [item_view(item) for item in result["Items"]], "cursor": cursor}
        )

    body = read_body(event)
    now = datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    if method == "POST" and path == "/api/tasks":
        task_id = body.get("id", "")
        if not isinstance(task_id, str) or not TASK_ID.fullmatch(task_id):
            raise AppError(400, "待办标识不正确。")
        item = {
            "pk": pk,
            "sk": f"TASK#{task_id}",
            "id": task_id,
            "title": title(body.get("title")),
            "done": False,
            "createdAt": now,
            "updatedAt": now,
            "version": 1,
        }
        try:
            table().put_item(Item=item, ConditionExpression=Attr("pk").not_exists())
        except table().meta.client.exceptions.ConditionalCheckFailedException:
            existing = (
                table().get_item(Key={"pk": pk, "sk": item["sk"]}, ConsistentRead=True).get("Item")
            )
            if not existing or existing["title"] != item["title"]:
                raise AppError(409, "这条待办已存在，请刷新列表。") from None
            return response(200, {"task": item_view(existing)})
        return response(201, {"task": item_view(item)})

    task_id = path.rsplit("/", 1)[-1]
    if not TASK_ID.fullmatch(task_id) or method not in {"PATCH", "DELETE"}:
        raise AppError(405, "不支持这个操作。")
    version = body.get("version")
    if type(version) is not int or version < 1:
        raise AppError(400, "缺少有效的版本号，请刷新列表。")
    key = {"pk": pk, "sk": f"TASK#{task_id}"}
    try:
        if method == "DELETE":
            table().delete_item(
                Key=key, ConditionExpression=Attr("pk").exists() & Attr("version").eq(version)
            )
            return response(200, {"deleted": task_id})
        updates, values, names = (
            ["updatedAt = :now", "version = :next"],
            {":now": now, ":next": version + 1},
            {},
        )
        if "title" in body:
            updates.append("#title = :title")
            names["#title"] = "title"
            values[":title"] = title(body["title"])
        if "done" in body:
            if type(body["done"]) is not bool:
                raise AppError(400, "完成状态不正确。")
            updates.append("done = :done")
            values[":done"] = body["done"]
        if len(updates) == 2:
            raise AppError(400, "没有可保存的修改。")
        options = {
            "Key": key,
            "UpdateExpression": "SET " + ", ".join(updates),
            "ConditionExpression": Attr("pk").exists() & Attr("version").eq(version),
            "ExpressionAttributeValues": values,
            "ReturnValues": "ALL_NEW",
        }
        if names:
            options["ExpressionAttributeNames"] = names
        result = table().update_item(**options)
        return response(200, {"task": item_view(result["Attributes"])})
    except table().meta.client.exceptions.ConditionalCheckFailedException:
        raise AppError(409, "待办已在其他页面更新，请刷新后重试。", "conflict") from None


def log_path(path):
    """Use known routes only; never persist arbitrary URLs or task identifiers."""
    if path in {"/", "/index.html", "/config.json", "/api/tasks", "/api/export"} or path in ASSETS:
        return path
    if path.startswith("/api/tasks/") and TASK_ID.fullmatch(path.removeprefix("/api/tasks/")):
        return "/api/tasks/{id}"
    return "<unmatched>"


def handler(event, context):
    started = time.perf_counter()
    request_id = getattr(context, "aws_request_id", None) or "local"
    path = event.get("rawPath", "/")
    method = event.get("requestContext", {}).get("http", {}).get("method", "GET")
    result = None
    try:
        result = handle_request(event, context)
        # Static responses are cached by CloudFront; request IDs belong only on
        # uncached API responses so browsers cannot receive a stale correlation ID.
        if path.startswith("/api/"):
            result.setdefault("headers", {})["X-Request-Id"] = request_id
        return result
    finally:
        print(
            json.dumps(
                {
                    "event": "http_request",
                    "requestId": request_id,
                    "method": method
                    if method in {"GET", "HEAD", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"}
                    else "OTHER",
                    "path": log_path(path),
                    "statusCode": result["statusCode"] if result is not None else 500,
                    "durationMs": round((time.perf_counter() - started) * 1000, 2),
                },
                separators=(",", ":"),
            )
        )


def handle_request(event, context):
    try:
        path = event.get("rawPath", "/")
        method = event.get("requestContext", {}).get("http", {}).get("method", "GET")
        if path.startswith("/api/"):
            origin = event.get("headers", {}).get("origin")
            if origin and origin != os.environ.get("WEB_ORIGIN"):
                raise AppError(403, "此来源不允许访问。", "forbidden_origin")
            return api(event, authenticate(event))
        if method not in {"GET", "HEAD"}:
            raise AppError(405, "不支持这个操作。")
        if path == "/config.json":
            domain = event.get("requestContext", {}).get("domainName", "")
            if not domain.endswith(f".lambda-url.{REGION}.on.aws"):
                raise AppError(500, "服务配置暂不可用。")
            return response(
                200,
                {
                    "region": REGION,
                    "apiUrl": f"https://{domain}",
                    "userPoolId": os.environ["USER_POOL_ID"],
                    "clientId": os.environ["USER_POOL_CLIENT_ID"],
                    "identityPoolId": os.environ["IDENTITY_POOL_ID"],
                    "local": False,
                },
            )
        asset = ASSETS.get("/index.html" if path == "/" else path)
        if not asset:
            raise AppError(404, "没有找到这个页面。")
        output_headers = headers()
        output_headers.update(
            {
                "Content-Type": asset["type"],
                "Content-Encoding": "gzip",
                "ETag": asset["etag"],
                "Cache-Control": "public, max-age=300"
                if path in {"/", "/index.html"}
                else "public, max-age=31536000, immutable",
            }
        )
        if event.get("headers", {}).get("if-none-match") == asset["etag"]:
            return {"statusCode": 304, "headers": output_headers, "body": ""}
        return {
            "statusCode": 200,
            "headers": output_headers,
            "isBase64Encoded": True,
            "body": "" if method == "HEAD" else asset["body"],
        }
    except AppError as error:
        return response(error.status, {"message": error.message, "code": error.code})
    except ClientError as error:
        code = error.response["Error"]["Code"]
        print(
            json.dumps(
                {
                    "event": "aws_error",
                    "code": code,
                    "requestId": getattr(context, "aws_request_id", "local"),
                }
            )
        )
        if code in {
            "ProvisionedThroughputExceededException",
            "ThrottlingException",
            "TooManyRequestsException",
        }:
            return response(429, {"message": "操作稍快了一些，请稍后重试。", "code": "throttled"})
        return response(503, {"message": "服务暂时不可用，请稍后重试。", "code": "unavailable"})
    except Exception as error:  # noqa: BLE001 - top-level boundary returns a safe HTTP error without sensitive details.
        # Never log headers, request bodies, passwords, tokens, or task contents.
        print(json.dumps({"event": "unexpected_error", "type": type(error).__name__}))
        return response(500, {"message": "发生了意外错误，请稍后重试。", "code": "internal"})
