import base64
import gzip
import hashlib
import json
import mimetypes
import subprocess
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from infra.template import template


def compressed_module(source):
    payload = base64.b64encode(zlib.compress(source.encode(), level=9)).decode()
    return f"import base64,zlib\nexec(compile(zlib.decompress(base64.b64decode('{payload}')), '<application>', 'exec'))\n"


def build():
    subprocess.run(["npm", "run", "build"], cwd=ROOT, check=True)
    assets = {}
    for name in json.loads((ROOT / "dist/web-manifest.json").read_text()):
        content = (ROOT / "dist/web" / name).read_bytes()
        assets["/" + name] = {
            "body": base64.b64encode(gzip.compress(content, mtime=0)).decode(),
            "type": mimetypes.guess_type(name)[0] or "application/octet-stream",
            "etag": '"' + hashlib.sha256(content).hexdigest()[:24] + '"',
        }
    source = (ROOT / "backend/app.py").read_text() + "\nASSETS = " + repr(assets) + "\n"
    app_code = compressed_module(source)
    guard_code = compressed_module((ROOT / "backend/guard.py").read_text())
    result = template(app_code, guard_code)
    encoded = json.dumps(result, separators=(",", ":"), ensure_ascii=False)
    if len(encoded.encode()) > 51200:
        raise SystemExit(
            f"Template is {len(encoded.encode())} bytes; inline maximum is 51200. Do not upload an artifact bucket automatically."
        )
    (ROOT / "dist/template.json").write_text(encoded)
    (ROOT / "dist/assets.json").write_text(json.dumps(assets))
    print(
        f"CloudFormation: {len(result['Resources'])} resources, {len(encoded.encode())} bytes; no S3 artifact bucket"
    )


if __name__ == "__main__":
    build()
