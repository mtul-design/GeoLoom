import unittest
from pathlib import Path

from perf_terrain import summarize


class TerrainMetrics(unittest.TestCase):
    def test_lab_profile_isolation(self):
        desktop = Path(__file__).resolve().parents[1] / 'desktop'
        project = (desktop / 'GeoLoom.csproj').read_text(encoding='utf-8')
        host = (desktop / 'Program.cs').read_text(encoding='utf-8')
        self.assertIn("'$(RenderLab)' == 'true'", project)
        self.assertIn('#if RENDER_LAB', host)
        self.assertIn('Path.Combine(folder, "Logs")', host)
        self.assertIn('qa ? "DesktopTests" : "Desktop"', host)

    def test_intervals(self):
        result = summarize([0, 10, 20, 30, 150])
        self.assertEqual(result, dict(fps=26.67, p95=120, worst=120, stalls=1))

    def test_bad_trace(self):
        for events in ([], [0], [1, 1], [2, 1]):
            with self.assertRaises(ValueError):
                summarize(events)


if __name__ == '__main__':
    unittest.main()
