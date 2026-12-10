"""Exercise the deployed app using temporary users; never touches the owner account."""

import json
import secrets
import subprocess
import time
from pathlib import Path

import boto3
from boto3.dynamodb.conditions import Key
from deploy import private_json

ROOT = Path(__file__).resolve().parents[1]


def main():
    deployment = json.loads((ROOT / ".local/deployment.json").read_text())
    session = boto3.Session(profile_name=deployment["Profile"], region_name=deployment["Region"])
    users = session.client("cognito-idp")
    db = session.resource("dynamodb").Table(deployment["TableName"])
    credentials = ROOT / ".local/smoke-users.json"
    created = []
    started = int(time.time() * 1000)
    try:
        for suffix in ["a", "b"]:
            username = "smoke-" + secrets.token_hex(6) + "-" + suffix
            user = {
                "username": username,
                "temporaryPassword": "T9!a" + secrets.token_urlsafe(24),
                "password": "N8!b" + secrets.token_urlsafe(24),
            }
            result = users.admin_create_user(
                UserPoolId=deployment["UserPoolId"],
                Username=username,
                TemporaryPassword=user["temporaryPassword"],
                MessageAction="SUPPRESS",
            )
            user["subject"] = next(
                a["Value"] for a in result["User"]["Attributes"] if a["Name"] == "sub"
            )
            created.append(user)
            if suffix == "b":
                users.admin_set_user_password(
                    UserPoolId=deployment["UserPoolId"],
                    Username=username,
                    Password=user["password"],
                    Permanent=True,
                )
        private_json(credentials, {"deployment": deployment, "users": created})
        subprocess.run(["node", "scripts/smoke-browser.mjs"], cwd=ROOT, check=True)
        expected = json.loads((ROOT / ".local/smoke-request.json").read_text())
        logs = session.client("logs")
        pattern = '{ $.event = "http_request" && $.requestId = "' + expected["requestId"] + '" }'
        for _ in range(15):
            matches = [
                entry
                for page in logs.get_paginator("filter_log_events").paginate(
                    logGroupName="/aws/lambda/" + deployment["AppFunction"],
                    startTime=started,
                    filterPattern=pattern,
                )
                for entry in page["events"]
            ]
            if matches:
                actual = json.loads(matches[0]["message"])
                assert all(actual.get(key) == value for key, value in expected.items())
                assert set(actual) == {
                    "event",
                    "requestId",
                    "method",
                    "path",
                    "statusCode",
                    "durationMs",
                }
                print(
                    "Verified checkbox API response and CloudWatch request log share the same RequestId:"
                )
                print(json.dumps(actual))
                break
            time.sleep(3)
        else:
            raise RuntimeError(
                "Checkbox access log did not appear in CloudWatch within the verification window"
            )
    finally:
        credentials.unlink(missing_ok=True)
        for user in created:
            for partition in ["USER#" + user["subject"], "QUOTA#" + user["subject"]]:
                pages = db.meta.client.get_paginator("query").paginate(
                    TableName=db.name,
                    KeyConditionExpression=Key("pk").eq(partition),
                    ConsistentRead=True,
                )
                for page in pages:
                    with db.batch_writer() as batch:
                        for item in page["Items"]:
                            batch.delete_item(Key={"pk": item["pk"], "sk": item["sk"]})
            users.admin_delete_user(UserPoolId=deployment["UserPoolId"], Username=user["username"])
        print(f"Removed {len(created)} temporary smoke-test users and their data.")


if __name__ == "__main__":
    main()
