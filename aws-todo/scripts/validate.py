import json
import subprocess
from pathlib import Path

import guardpycfn

ROOT = Path(__file__).resolve().parents[1]
template = ROOT / "dist/template.json"
subprocess.run(
    [
        str(ROOT / ".venv/bin/cfn-lint"),
        "--format",
        "json",
        "--regions",
        "ap-southeast-2",
        "--template",
        str(template),
    ],
    check=True,
)
result = guardpycfn.validate_with_guard(
    template.read_text(), (ROOT / "infra/security.guard").read_text(), verbose=True
)
if isinstance(result, str):
    try:
        parsed = json.loads(result)
    except json.JSONDecodeError:
        raise SystemExit("Guard returned unparseable results") from None
else:
    parsed = result
status = (
    parsed.get("result", {}).get("container", {}).get("FileCheck", {}).get("status")
    if isinstance(parsed, dict)
    else None
)
print(f"CloudFormation lint passed. Security rules: {status or 'UNKNOWN'}")
if status != "PASS" or not parsed.get("success"):
    (ROOT / "dist/guard-validation.json").write_text(json.dumps(parsed, indent=2))
    raise SystemExit("Security rules did not pass")
