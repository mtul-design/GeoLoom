import math
from pathlib import Path
import tempfile
import unittest

from tools.render_lab import report


class FrameMetrics(unittest.TestCase):
    def test_memory_requires_complete_motion_minutes(self):
        from tools.render_lab.run import memory_trend
        result = dict(timeOrigin=500000, start=5000, end=605000)
        data = [(505000 + i*500, 100 if i < 1080 else 110) for i in range(1200)]
        self.assertEqual(memory_trend(data, result)["growthPct"], 10)
        self.assertIsNone(memory_trend(data[:-10], result))
        self.assertIsNone(memory_trend(data, dict(result, end=604999)))

    def test_warm_run_exclusions(self):
        from tools.render_lab.run import exclusions
        config = dict(cold=False, quality="high", mode="full")
        scene = dict(canvas=[1920,992], quality="high", heights=True, ready=True)
        result = dict(final=scene, focused=True, settled=True,
                      warm=dict(replay=dict(settled=True), scene=scene))
        self.assertEqual(exclusions(result, config), [])
        result.update(focused=False, warm=dict(replay=dict(settled=False), scene=scene))
        self.assertEqual(exclusions(result, config), ["focus", "warmup"])
        config["cold"] = True
        self.assertEqual(exclusions(result, config), ["focus"])

    def test_incomplete_flight_is_excluded(self):
        from tools.render_lab.run import exclusions
        scene = dict(canvas=[1920,992], quality="high", heights=True)
        result = dict(final=scene, focused=True, settled=True, start=80, end=6500,
                      warm=dict(scene=scene), flight=dict(km=18))
        config = dict(cold=True, route="flight", seconds=20, quality="high", mode="full")
        self.assertEqual(exclusions(result, config), ["duration", "distance"])
        result.update(end=20100, flight=dict(km=47.07))
        self.assertEqual(exclusions(result, config), [])

    def test_intervals_count_gaps_not_events(self):
        stats = report.summarize([0, 10, 20, 30, 150])
        self.assertEqual(stats, dict(status="ok", intervals=4, fps=26.67,
                                     p50=10, p95=120, p99=120, worst=120,
                                     over50=1, over100=1))

    def test_each_clock_must_bracket_motion(self):
        from tools.render_lab.run import motion_summary
        result = motion_summary(dict(start=120, end=180,
                                     times=[0, 110, 150, 300, 600], raf=[130, 170, 190]))
        self.assertEqual(result["render"]["worst"], 150)
        self.assertEqual(result["render"]["intervals"], 2)
        self.assertIsNone(result["raf"]["fps"])

    def test_strict_thresholds_and_nearest_rank(self):
        # 17 small gaps followed by 50, 100, 101
        stats = report.summarize([*range(18), 67, 167, 268])
        self.assertEqual((stats["over50"], stats["over100"]), (2, 1))
        self.assertEqual((stats["p95"], stats["p99"]), (100, 101))

    def test_window_keeps_full_boundary_stalls_and_excludes_external_gaps(self):
        stats = report.summarize([0, 999, 1120, 1130, 1330, 2000],
                                 start_ms=1000, end_ms=1200)
        self.assertEqual(stats["intervals"], 3)
        self.assertEqual(stats["over100"], 2)
        self.assertEqual(stats["worst"], 200)
        exact = report.summarize([0, 999, 1009, 2000], start_ms=999, end_ms=1009)
        self.assertEqual(exact["worst"], 10)

    def test_missing_invalid_or_incomplete_capture_is_not_a_pass(self):
        for times in (None, [], [1], [1, 1], [1, 0], [1, math.inf], [math.nan, 2]):
            with self.subTest(times=times):
                result = report.summarize(times)
                self.assertEqual(result["status"], "нет данных")
                self.assertIsNone(result["fps"])
                self.assertIsNone(result["over100"])
        for bounds in ((0, 20), (10, 30), (15, 15), (20, 10)):
            with self.subTest(bounds=bounds):
                self.assertIsNone(report.summarize([10, 20], start_ms=bounds[0],
                                                    end_ms=bounds[1])["fps"])

    def test_display_requires_attribution_and_counts_each_map_frame_once(self):
        target = dict(pid=42, swapchain="A", window=12)
        first = dict(**target, displayed=True, display_ms=100, map_frame_id=0)
        events = [first, dict(first, display_ms=105),
                  dict(first, display_ms=109, map_frame_id=1, window=13),
                  dict(first, display_ms=115, map_frame_id=1, swapchain="B"),
                  dict(first, display_ms=119, map_frame_id=1, pid=43),
                  dict(first, display_ms=123, map_frame_id=None),
                  dict(first, display_ms=125, map_frame_id=1, displayed=False),
                  dict(first, display_ms=140, map_frame_id=2)]
        self.assertIsNone(report.displayed_summary(events, **target)["fps"])
        result = report.displayed_summary(events, **target, calibrated=True)
        self.assertEqual(result["fps"], 25)
        self.assertEqual(result["intervals"], 1)
        events.append(dict(first, display_ms=None, map_frame_id=3))
        self.assertIsNone(report.displayed_summary(events, **target, calibrated=True)["fps"])

    def test_early_detail_has_zero_wait_and_separate_lead(self):
        self.assertEqual(report.detail_latency(800, 900), dict(delayMs=0, signedMs=-100))
        self.assertEqual(report.detail_latency(920, 900), dict(delayMs=20, signedMs=20))
        self.assertEqual(report.detail_latency(None, 900), dict(delayMs=None, signedMs=None))


class PresentMonMetrics(unittest.TestCase):
    def test_motion_window_is_separate_from_ui_and_other_chains(self):
        from tools.render_lab.run import chain_summary
        samples = [dict(swapchain="A", display_ms=t, gpu_ms=2)
                   for t in (100, 800, 2999, 3009, 3019, 3029, 3240)]
        samples.extend([dict(swapchain="B", display_ms=3011, gpu_ms=None),
                        dict(swapchain="A", display_ms=None, gpu_ms=None)])
        a, b = chain_summary(samples, 3000, 3020)
        self.assertEqual((a["motionRows"], a["beforeRows"]), (2, 3))
        self.assertEqual(a["motion"]["fps"], 100)
        self.assertEqual(b["motionRows"], 1)
        self.assertIsNone(b["motion"]["fps"])

    def test_only_new_profile_can_supply_pid(self):
        from tools.render_lab.run import gpu_marker
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for name in ("old", "new"):
                (root/name).mkdir()
                (root/name/"gpu.pid").write_text("55", encoding="ascii")
            self.assertEqual(gpu_marker(root, {root/"old"}), (root/"new", 55))
            with self.assertRaises(RuntimeError):
                gpu_marker(root, set())

    def test_display_time_is_cpu_qpc_plus_latency_not_duration_or_present(self):
        from tools.render_lab.present import read_events
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "trace.csv"
            path.write_text(
                "ProcessID,SwapChainAddress,CPUStartQPCTime,DisplayLatency,DisplayedTime,GPUTime,PresentId\n"
                "42,0xABC,1111.25,8.5,50,5.1,18\n"
                "43,0xCCC,1112,8,16,2,2\n"
                "42,0xABC,1150.50,NA,NA,NA,19\n", encoding="utf-8")
            first, dropped = list(read_events(path, 42))
            path.write_text(path.read_text(encoding="utf-8"), encoding="utf-16")
            self.assertEqual(list(read_events(path, 42)), [first, dropped])
            self.assertEqual(first["display_ms"], 1119.75)
            self.assertEqual(first["gpu_ms"], 5.1)
            self.assertEqual(first["swapchain"], "0xABC")
            self.assertTrue(first["displayed"])
            self.assertFalse(dropped["displayed"])
            self.assertIsNone(dropped["display_ms"])
            self.assertNotIn("map_frame_id", first)
            path.write_text("ProcessID,CPUStartTime\n42,123\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                list(read_events(path, 42))

    def test_capture_rejects_bad_pid_duration_and_external_output_before_launch(self):
        from tools.render_lab.present import start_capture
        for pid, path, seconds in [(0, "artifacts/render-lab/unsafe.csv", 1),
                                   (42, "artifacts/render-lab/unsafe.csv", 901),
                                   (42, "artifacts/render-lab/../unsafe.csv", 1)]:
            with self.subTest(pid=pid, path=path, seconds=seconds), self.assertRaises(ValueError):
                start_capture(pid, path, seconds)
