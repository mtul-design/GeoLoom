"""Run one RenderLab binary sequentially with different requested ANGLE backends."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

LAB = Path(__file__).resolve().parents[2] / "artifacts/render-lab"
FLAGS = {
    "vulkan": "--use-angle=vulkan --enable-features=Vulkan",
    "d3d11": "--use-angle=d3d11",
}


def classify(requested, result):
    gpu = result["result"]["final"]["gpu"] or ""
    reasons = list(result["exclusions"])
    if requested not in gpu.lower() or "swiftshader" in gpu.lower():
        reasons.append("backend")
    return dict(flight=result["result"].get("flight"), requested=requested, gpu=gpu, exclusions=reasons, render=result["render"],
                privateBytes=result["peaks"]["privateBytes"], display=result["display"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--exe", type=Path, default=LAB/"flight/GeoLoom.exe")
    parser.add_argument("--backend", choices=FLAGS, nargs="+", default=["vulkan", "d3d11"])
    parser.add_argument("--seconds", type=int, default=20)
    parser.add_argument("--route", choices=["pan", "flight", "northwest"], default="flight")
    parser.add_argument("--cold", action="store_true")
    parser.add_argument("--trace", action="store_true")
    args = parser.parse_args()
    for backend in args.backend:
        # Child environment only. The profile, user registry and desktop shortcut stay intact.
        env = dict(os.environ, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=FLAGS[backend])
        cmd = [sys.executable, str(Path(__file__).with_name("run.py")), "--a", str(args.exe),
               "--seconds", str(args.seconds), "--route", args.route]
        if args.cold:
            cmd.append("--cold")
        if args.trace:
            cmd.append("--trace")
        result = subprocess.run(cmd, env=env, stdout=subprocess.PIPE, check=True)
        path = LAB / result.stdout.splitlines()[0].decode("ascii")
        row = classify(backend, json.loads(path.read_text(encoding="utf-8")))
        row["run"] = path.name
        print(json.dumps(row), flush=True)


if __name__ == "__main__":
    main()
