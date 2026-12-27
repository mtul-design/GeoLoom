"""Run one foreground RenderLab instance at a time. Never attach to Desktop."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import time
if __package__:
    from .report import summarize
    from .present import finish_capture, read_events, start_capture
else:
    from report import summarize
    from present import finish_capture, read_events, start_capture

LAB = Path(__file__).resolve().parents[2] / "artifacts/render-lab"


def gpu_marker(profiles, known):
    markers = [p for p in profiles.glob("*/gpu.pid") if p.parent not in known]
    if not markers:
        return None
    if len(markers) != 1 or not markers[0].resolve().is_relative_to(profiles.resolve()):
        raise RuntimeError("Ambiguous RenderLab GPU marker")
    try:
        text = markers[0].read_text(encoding="utf-8-sig").strip()
    except (FileNotFoundError, PermissionError):
        return None  # The host may still be writing.
    return (markers[0].parent, int(text)) if text else None


def qpc_offset_ms():
    """QPC minus Unix time, measured at the middle of a wall-clock read."""
    before = time.perf_counter_ns()
    wall = time.time_ns()
    return ((before + time.perf_counter_ns()) // 2 - wall) / 1e6


def chain_summary(events, start_ms, end_ms):
    """Diagnostic swapchain timings only. Include complete edge intervals."""
    chains = {}
    for event in events:
        chain = chains.setdefault(event["swapchain"], [])
        if event["display_ms"] is not None:
            chain.append(event)
    stats = []
    for key, chain in chains.items():
        times = [e["display_ms"] for e in chain]
        moving = [e for e in chain if start_ms <= e["display_ms"] < end_ms]
        gpu = [e["gpu_ms"] for e in moving if e["gpu_ms"] is not None]
        stats.append(dict(swapchain=key, beforeRows=sum(t < start_ms for t in times),
                          motionRows=len(moving), afterRows=sum(t >= end_ms for t in times),
                          meanGpuMs=sum(gpu)/len(gpu) if gpu else None,
                          motion=summarize(times, start_ms=start_ms, end_ms=end_ms)))
    return stats


def motion_summary(result):
    bounds = dict(start_ms=result["start"], end_ms=result["end"])
    return dict(render=summarize(result["times"], **bounds), raf=summarize(result["raf"], **bounds))


def memory_trend(samples, result):
    """Compare complete motion minutes only. Private bytes exclude dedicated VRAM."""
    start = result["timeOrigin"] + result["start"]
    if result["end"] - result["start"] < 600000:
        return None
    means = []
    for minute in (1, 9):
        left = start + minute * 60000
        window = [(stamp, size) for stamp, size in samples if left <= stamp < left + 60000]
        stamps = [left, *(stamp for stamp, _ in window), left + 60000]
        if len(window) < 100 or any(not 0 <= b-a <= 2000 for a,b in zip(stamps, stamps[1:])):
            return None
        means.append(sum(size for _, size in window)/len(window))
    if not means[0]:
        return None
    return dict(minute2=means[0], minute10=means[1], growthPct=100*(means[1]-means[0])/means[0])


def exclusions(result, config):
    """Minimum run checks only. Matching scene content still needs pair review."""
    reasons = []
    if "seconds" in config:
        elapsed = (result["end"]-result["start"])/1000
        if abs(elapsed-config["seconds"]) > max(.25, config["seconds"]*.02):
            reasons.append("duration")
    if config.get("route") == "flight" and not 46 < (result.get("flight") or {}).get("km",0) < 48:
        reasons.append("distance")
    if config.get("route") == "northwest":
        flight = result.get("flight") or {}
        if not 34 < flight.get("km", 0) < 36:
            reasons.append("distance")
        if flight.get("minPitch", 0) < 80:
            reasons.append("pitch")
    if not result["focused"]:
        reasons.append("focus")
    if not config["cold"] and not (result["warm"].get("replay") or {}).get("settled"):
        reasons.append("warmup")
    if not result["settled"]:
        reasons.append("settle")
    scenes = [result["warm"]["scene"], result["final"]]
    if any(s["canvas"] != [1920, 992] or s["quality"] != config["quality"] for s in scenes):
        reasons.append("viewport-or-quality")
    if config["mode"] != "off" and not config["cold"] and any(not s["heights"] for s in scenes):
        reasons.append("dem")
    return reasons


def execute(path, config):
    exe = path.resolve(strict=True)
    if not exe.is_relative_to(LAB) or exe.name != "GeoLoom.exe":
        raise ValueError("Expected RenderLab executable")
    profiles = exe.parent / "profiles"
    if profiles.resolve() != profiles:
        raise ValueError("Expected isolated profiles directory")
    # A and B have identical application version strings. Record actual inputs.
    resources = ("GeoLoom.dll", "app/atlas.js", "app/imagery.js", "app/terrain.js",
                 "app/logs.js", "app/index.html", "app/vendor/maplibre-gl.js")
    hashes = {name: hashlib.sha256((exe.parent/name).read_bytes()).hexdigest() for name in resources}
    known = set(profiles.glob("*"))
    env = dict(os.environ, GEOLOOM_LAB=json.dumps(config))
    capture = None
    timeout = 90 + config["seconds"] * 3
    with subprocess.Popen([exe, "--terrain-benchmark"], env=env) as proc:
        try:
            deadline = time.monotonic() + timeout
            while config.get("present") and proc.poll() is None and time.monotonic() < deadline:
                marker = gpu_marker(profiles, known)
                if marker:
                    profile, pid = marker
                    offset = qpc_offset_ms()
                    capture = start_capture(pid, profile/"present.csv", config["seconds"] + 7)
                    break
                time.sleep(.05)
            proc.wait(timeout=max(0, deadline - time.monotonic()))
        except BaseException:
            proc.terminate()
            raise
        finally:
            if capture:
                drift = qpc_offset_ms() - offset
                diagnostic = finish_capture(capture)
    files = [p/"result.json" for p in profiles.glob("*") if p not in known and (p/"result.json").exists()]
    if len(files) != 1 or proc.returncode:
        raise RuntimeError(f"Exit {proc.returncode}, results {len(files)}")
    record = json.loads(files[0].read_text(encoding="utf-8-sig"))
    result = record["result"]
    if "error" in result:
        raise ValueError(result["error"])
    if config.get("present"):
        if not capture:
            diagnostic = dict(status="нет данных", reason="GPU marker missing")
        elif capture.pid != record["peaks"].get("gpuPid") or files[0].parent != profile:
            diagnostic.update(status="нет данных", reason="Profile or GPU PID changed")
        elif diagnostic["status"] == "ok":
            origin = result["timeOrigin"] + offset
            diagnostic.update(qpcOriginMs=origin, clockDriftMs=drift)
            if abs(drift) > 2:
                diagnostic.update(status="нет данных", reason="Clock offset changed")
            else:
                diagnostic["byChain"] = chain_summary(
                    read_events(capture.path, capture.pid), origin + result["start"], origin + result["end"])
        record["present"] = diagnostic
    return dict(resourceHashes=hashes, exclusions=exclusions(result, config),
                **motion_summary(result), privateTrend=memory_trend(record.get("memory", []), result),
                display=summarize(None), **record)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--a", type=Path, required=True, help="Explicit control or single-run RenderLab executable")
    parser.add_argument("--b", type=Path)
    parser.add_argument("--pairs", type=int, default=1)
    parser.add_argument("--pitch", type=float, default=58)
    parser.add_argument("--seconds", type=int, default=20)
    parser.add_argument("--mode", choices=["off","zero","minimal","full"], default="full")
    parser.add_argument("--route", choices=["pan","fast","ridge","orbit","zoom","tilt","flight","northwest"],default="pan")
    parser.add_argument("--quality", choices=["high","medium","low"], default="high")
    parser.add_argument("--provider", choices=["esri","sentinel","both"], default="esri")
    parser.add_argument("--cold", action="store_true")
    parser.add_argument("--trace", action="store_true")
    parser.add_argument("--present", action="store_true", help="Collect GPU swapchain diagnostics only")
    args = parser.parse_args()
    if not 0 <= args.pitch <= 85 or not 1 <= args.seconds <= 600 or not 1 <= args.pairs <= 50:
        parser.error("invalid route bounds")
    config = vars(args).copy()
    a, b, pairs = config.pop("a"), config.pop("b"), config.pop("pairs")
    if b and a.resolve() == b.resolve():
        parser.error("A and B must be distinct builds")
    output = LAB/f"run-{time.time_ns()}.jsonl"
    print(output.name, flush=True)
    for i in range(pairs):
        order = [a,b] if b else [a]
        for exe in order[::-1] if i%2 else order:
            row = dict(pair=i+1, variant="A" if exe==a else "B", config=config)
            try:
                row.update(execute(exe,config))
            except Exception as exc:
                row.update(error=str(exc))
                raise
            finally:
                with output.open("a",encoding="utf8") as file:
                    file.write(json.dumps(row)+"\n")
            r=row["result"]
            print(i+1, row["variant"],row["render"],r["final"],r["focused"],r["motion"],
                  row["peaks"],r["glStats"],flush=True)
            if row["exclusions"]:
                print("Excluded from comparison", row["exclusions"], flush=True)
            if args.present:
                print("PresentMon (swapchains only)", row["present"], flush=True)


if __name__ == "__main__":
    main()
