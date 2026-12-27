"""Bounded capture for a single RenderLab GPU PID. No installation or elevation.

Use the standalone console from https://github.com/GameTechDev/PresentMon/releases/tag/v2.6.1
in artifacts/render-lab. A present ID identifies a graphics submission, not a map update.
"""
import csv
from dataclasses import dataclass
import hashlib
from math import isfinite
from pathlib import Path
import subprocess
import uuid


LAB = Path(__file__).resolve().parents[2] / "artifacts" / "render-lab"
BINARY = LAB / "PresentMon-2.6.1-x64.exe"
SHA256 = "809c339627136cb618b1c702a330045614d90bed42a9a4c74f0d817d8142845a"


def _metric(value):
    if value in ("NA", "", None):
        return None
    ms = float(value)
    if not isfinite(ms) or ms < 0:
        raise ValueError("Invalid PresentMon timestamp")
    return ms


def read_events(output_csv, gpu_pid):
    """Yield per-swapchain diagnostics on Windows' QPC time axis, in ms."""
    with Path(output_csv).open("rb") as source:
        bom = source.read(2)
    encoding = "utf-16" if bom in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    with Path(output_csv).open(encoding=encoding, newline="") as stream:
        rows = csv.DictReader(stream)
        required = {"ProcessID", "SwapChainAddress", "DisplayLatency", "DisplayedTime"}
        columns = set(rows.fieldnames or [])
        clock = "CPUStartQPCTime" if "CPUStartQPCTime" in columns else "CPUStartQPCTimeInMs"
        if not required.issubset(columns) or clock not in columns:
            raise ValueError("Missing PresentMon QPC or display columns")
        for row in rows:
            if row["ProcessID"] != str(gpu_pid):
                continue
            cpu = _metric(row[clock])
            latency = _metric(row["DisplayLatency"])
            duration = _metric(row["DisplayedTime"])
            displayed = duration is not None and duration > 0
            if cpu is None or (displayed and latency is None) or not row["SwapChainAddress"]:
                raise ValueError("Incomplete PresentMon event")
            yield dict(pid=gpu_pid, swapchain=row["SwapChainAddress"], cpu_ms=cpu,
                       display_ms=cpu + latency if displayed else None,
                       displayed=displayed, present_id=row.get("PresentId"),
                       gpu_ms=_metric(row.get("GPUTime", row.get("MsGPUTime"))))


@dataclass
class Capture:
    pid: int
    path: Path
    seconds: int
    process: subprocess.Popen | None = None
    reason: str = ""


def start_capture(gpu_pid, output_csv, seconds):
    """Launch a private timed session. Call finish_capture even after replay errors."""
    if type(gpu_pid) is not int or not 0 < gpu_pid < 2**32:
        raise ValueError("Invalid GPU PID")
    if type(seconds) is not int or not 1 <= seconds <= 900:
        raise ValueError("Capture duration must be 1..900 seconds")
    path = Path(output_csv).resolve()
    if not path.is_relative_to(LAB) or path.suffix.lower() != ".csv" or ":" in path.name:
        raise ValueError("Expected new CSV inside artifacts/render-lab")
    capture = Capture(gpu_pid, path, seconds)
    try:
        if BINARY.resolve() != BINARY or not BINARY.is_file():
            capture.reason = "PresentMon 2.6.1 unavailable"
            return capture
        with BINARY.open("rb") as binary:
            if hashlib.file_digest(binary, "sha256").hexdigest() != SHA256:
                capture.reason = "PresentMon checksum mismatch"
                return capture
        command = [str(BINARY), "--process_id", str(gpu_pid),
                   "--session_name", "GeoLoom-" + uuid.uuid4().hex,
                   "--timed", str(seconds), "--terminate_after_timed",
                   "--no_track_input", "--no_console_stats", "--output_stdout",
                   "--v2_metrics", "--qpc_time_ms", "--write_display_metadata"]
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as output:
            capture.process = subprocess.Popen(
                command, cwd=LAB, stdout=output, stderr=subprocess.PIPE,
                creationflags=subprocess.CREATE_NO_WINDOW)
    except OSError as error:
        capture.reason = f"Capture unavailable ({type(error).__name__})"
    return capture


def finish_capture(capture):
    """Report transport status only. Keep the unfiltered timings local."""
    result = dict(status="нет данных", reason=capture.reason, rows=0, chains=0, displayed=0)
    process = capture.process
    if process is None:
        return result
    try:
        _, diagnostics = process.communicate(timeout=capture.seconds + 10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.communicate()
        result["reason"] = "PresentMon timeout"
        return result
    if process.returncode:
        result["reason"] = ("ETW access denied" if b"access denied" in diagnostics.lower()
                            else f"PresentMon exit {process.returncode}")
        return result
    chains = set()
    try:
        for event in read_events(capture.path, capture.pid):
            chains.add(event["swapchain"])
            result["rows"] += 1
            result["displayed"] += int(event["displayed"])
    except (ValueError, OSError, csv.Error):
        result["reason"] = "Missing or invalid PresentMon CSV"
        return result
    result["chains"] = len(chains)
    if not result["displayed"]:
        result["reason"] = "No displayed events for target GPU PID"
    elif b"lost" in diagnostics.lower():
        result["reason"] = "Possible trace loss"
    else:
        result["status"] = "ok"
    return result
