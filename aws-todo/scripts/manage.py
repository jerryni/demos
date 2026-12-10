import argparse
import json
import os
import secrets
import string
from datetime import UTC, datetime
from pathlib import Path

import boto3
from boto3.dynamodb.conditions import Key

ROOT = Path(__file__).resolve().parents[1]


def save_private(path, value):
    path.parent.mkdir(mode=0o700, exist_ok=True)
    fd = os.open(path, os.O_CREAT | os.O_WRONLY | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as file:
        json.dump(value, file, ensure_ascii=False, indent=2, default=str)
    os.chmod(path, 0o600)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["status", "pause", "resume", "export", "reset-password"])
    parser.add_argument("--username", default="owner")
    args = parser.parse_args()
    deployed = json.loads((ROOT / ".local/deployment.json").read_text())
    session = boto3.Session(profile_name=deployed["Profile"], region_name=deployed["Region"])
    client = session.client("lambda")
    db = session.resource("dynamodb").Table(deployed["TableName"])
    if args.action == "status":
        state = db.get_item(Key={"pk": "SYSTEM", "sk": "GUARD"}, ConsistentRead=True).get(
            "Item", {}
        )
        state.pop("pk", None)
        state.pop("sk", None)
        print(
            json.dumps(
                {
                    "website": deployed["WebsiteUrl"],
                    "concurrency": client.get_function_concurrency(
                        FunctionName=deployed["AppFunction"]
                    ).get("ReservedConcurrentExecutions", "project default"),
                    "guard": state,
                },
                default=str,
                ensure_ascii=False,
                indent=2,
            )
        )
    elif args.action == "pause":
        client.put_function_concurrency(
            FunctionName=deployed["AppFunction"], ReservedConcurrentExecutions=0
        )
        db.put_item(
            Item={
                "pk": "SYSTEM",
                "sk": "GUARD",
                "paused": True,
                "reasons": ["manual_pause"],
                "checkedAt": datetime.now(UTC).isoformat(),
            }
        )
        print("Application paused; database and user data retained.")
    elif args.action == "resume":
        check = client.invoke(FunctionName=deployed["GuardFunction"], Payload=b"{}")
        state = json.load(check["Payload"])
        if check.get("FunctionError") or not state.get("checksPassed"):
            raise SystemExit("Safety checks did not pass: " + json.dumps(state))
        alarms = session.client("cloudwatch").describe_alarms(
            AlarmNames=[deployed["StackName"] + "-unexpected-traffic"]
        )["MetricAlarms"]
        if any(alarm["StateValue"] == "ALARM" for alarm in alarms):
            raise SystemExit("Traffic alarm remains active. Wait for it to clear before resuming.")
        client.delete_function_concurrency(FunctionName=deployed["AppFunction"])
        confirmation = client.invoke(FunctionName=deployed["GuardFunction"], Payload=b"{}")
        confirmed = json.load(confirmation["Payload"])
        if (
            confirmation.get("FunctionError")
            or confirmed.get("paused")
            or not confirmed.get("checksPassed")
        ):
            client.put_function_concurrency(
                FunctionName=deployed["AppFunction"], ReservedConcurrentExecutions=0
            )
            raise SystemExit("Post-resume checks did not pass; app paused again.")
        print("Application resumed after safety checks.")
    else:
        users = session.client("cognito-idp")
        user = users.admin_get_user(UserPoolId=deployed["UserPoolId"], Username=args.username)
        if args.action == "reset-password":
            password = "T9!a" + "".join(
                secrets.choice(string.ascii_letters + string.digits) for _ in range(24)
            )
            users.admin_set_user_password(
                UserPoolId=deployed["UserPoolId"],
                Username=args.username,
                Password=password,
                Permanent=False,
            )
            path = ROOT / ".local/owner-credentials.json"
            save_private(
                path,
                {
                    "website": deployed["WebsiteUrl"],
                    "username": args.username,
                    "temporaryPassword": password,
                    "instructions": "首次登录后设置新密码。",
                },
            )
            print(f"New temporary password saved privately: {path}")
        else:
            subject = next(a["Value"] for a in user["UserAttributes"] if a["Name"] == "sub")
            items = []
            for result in db.meta.client.get_paginator("query").paginate(
                TableName=db.name,
                KeyConditionExpression=Key("pk").eq("USER#" + subject)
                & Key("sk").begins_with("TASK#"),
                ConsistentRead=True,
            ):
                items.extend(
                    {k: v for k, v in item.items() if k not in {"pk", "sk"}}
                    for item in result["Items"]
                )
            path = (
                ROOT
                / ".local"
                / ("export-" + datetime.now(UTC).strftime("%Y%m%d-%H%M%S") + ".json")
            )
            save_private(
                path,
                {
                    "format": "little-things-v1",
                    "tasks": items,
                    "exportedAt": datetime.now(UTC).isoformat(),
                },
            )
            print(f"Exported {len(items)} tasks to {path}")


if __name__ == "__main__":
    main()
