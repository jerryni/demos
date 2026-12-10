"""Local-only preview using Moto's isolated DynamoDB emulator; never accesses AWS."""

import argparse
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=4173)
    args = parser.parse_args()
    os.environ.update(
        AWS_ACCESS_KEY_ID="local-test",
        AWS_SECRET_ACCESS_KEY="local-test",
        AWS_DEFAULT_REGION="ap-southeast-2",
        AWS_REGION="ap-southeast-2",
        TABLE_NAME="local-tasks",
        DAILY_API_LIMIT="10000",
    )
    os.environ.pop("AWS_PROFILE", None)
    import boto3
    from moto import mock_aws

    from backend import app

    with mock_aws():
        boto3.client("dynamodb", region_name="ap-southeast-2").create_table(
            TableName="local-tasks",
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

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def do_GET(self):
                self.dispatch()

            def do_POST(self):
                self.dispatch()

            def do_PATCH(self):
                self.dispatch()

            def do_DELETE(self):
                self.dispatch()

            def dispatch(self):
                parsed = urlsplit(self.path)
                if parsed.path == "/config.json":
                    result = app.response(200, {"local": True, "apiUrl": ""})
                elif parsed.path.startswith("/api/"):
                    body = self.rfile.read(
                        min(int(self.headers.get("Content-Length", 0)), 7000)
                    ).decode()
                    event = {
                        "rawPath": parsed.path,
                        "requestContext": {"http": {"method": self.command}},
                        "body": body,
                        "queryStringParameters": {
                            k: v[0] for k, v in parse_qs(parsed.query).items()
                        },
                    }
                    try:
                        result = app.api(event, "local-preview")
                    except app.AppError as error:
                        result = app.response(
                            error.status, {"message": error.message, "code": error.code}
                        )
                else:
                    path = (
                        ROOT
                        / "dist/web"
                        / ("index.html" if parsed.path == "/" else parsed.path.lstrip("/"))
                    )
                    if not path.resolve().is_relative_to(ROOT / "dist/web") or not path.is_file():
                        result = app.response(404, {"message": "Not found"})
                    else:
                        import mimetypes

                        self.send_response(200)
                        self.send_header(
                            "Content-Type",
                            mimetypes.guess_type(str(path))[0] or "application/octet-stream",
                        )
                        self.end_headers()
                        self.wfile.write(path.read_bytes())
                        return
                self.send_response(result["statusCode"])
                for key, value in result["headers"].items():
                    self.send_header(key, value)
                self.end_headers()
                self.wfile.write(result["body"].encode())

        print(
            f"Local preview: http://127.0.0.1:{args.port} (isolated in-memory database)", flush=True
        )
        ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
