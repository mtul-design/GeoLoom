"""Frame intervals for a single monotonic clock, in milliseconds."""
from math import ceil, isfinite


def _time(value):
    return type(value) in (float, int) and isfinite(value)


def _missing():
    return dict(status="нет данных", intervals=0, fps=None, p50=None, p95=None,
                p99=None, worst=None, over50=None, over100=None)


def summarize(times_ms, *, start_ms=None, end_ms=None):
    """Keep entire intervals overlapping the window, including either boundary.

    With explicit bounds the trace must bracket the window. An incomplete
    trace cannot rule out a stall before the first or after the last sample.
    """
    if times_ms is None:
        return _missing()
    times = list(times_ms)
    if len(times) < 2 or not all(map(_time, times)):
        return _missing()
    start = times[0] if start_ms is None else start_ms
    end = times[-1] if end_ms is None else end_ms
    if not (_time(start) and _time(end) and times[0] <= start < end <= times[-1]):
        return _missing()
    gaps = []
    for left, right in zip(times, times[1:]):
        if right <= left:
            return _missing()
        if right > start and left < end:
            gaps.append(right - left)
    gaps.sort()
    count = len(gaps)

    def percentile(rank):
        return gaps[ceil(count * rank / 100) - 1]

    return dict(status="ok", intervals=count, fps=round(1000 * count / sum(gaps), 2),
                p50=percentile(50), p95=percentile(95), p99=percentile(99),
                worst=gaps[-1], over50=sum(x > 50 for x in gaps),
                over100=sum(x > 100 for x in gaps))


def displayed_summary(events, *, pid, swapchain, window, calibrated=False,
                      start_ms=None, end_ms=None):
    """Accept only attributed events after calibration. A raw PresentMon
    swapchain by itself has no WebGL map frame identity.
    """
    if calibrated is not True or not pid or not swapchain or not window or events is None:
        return _missing()
    seen = set()
    times = []
    for event in events:
        if (event.get("pid") != pid or event.get("swapchain") != swapchain
                or event.get("window") != window or event.get("displayed") is not True):
            continue
        frame = event.get("map_frame_id")
        if frame is None or frame in seen:
            continue
        seen.add(frame)
        times.append(event.get("display_ms"))
    return summarize(times, start_ms=start_ms, end_ms=end_ms)


def detail_latency(visible_ms, stop_ms):
    """Input is the first sustained visibility in the target pose, or None."""
    if not (_time(visible_ms) and _time(stop_ms)):
        return dict(delayMs=None, signedMs=None)
    delta = visible_ms - stop_ms
    return dict(delayMs=max(0, delta), signedMs=delta)
