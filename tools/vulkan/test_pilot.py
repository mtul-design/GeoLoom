"""Unit tests without a window or network. Run on Windows x64."""
import struct
import unittest
from unittest.mock import patch
import numpy as np
import pilot
import shaders
from render_lab.angle import classify


class PilotTests(unittest.TestCase):
    def test_scale_and_uv(self):
        scene = np.zeros(513**2, pilot.VERTEX)
        scene["meters"] = 3100
        with patch.object(np, "fromfile", side_effect=[scene, np.zeros(2048**2*4, 'u1')]):
            vertices, indices, _ = pilot.mesh()
        delta = vertices[-1,-1] - vertices[0,0]
        np.testing.assert_allclose(delta, [113.834, -113.834, 0, 1, 1], atol=.001)
        np.testing.assert_allclose(vertices[256,256], [0,0,3.1,.5,.5])
        self.assertEqual(indices.size, 512*512*6)
        self.assertEqual(indices.max(), 513**2-1)

    def test_projection(self):
        for east in (0, pilot.TRAVEL):
            for yaw in (0, 90, 180):
                mvp = pilot.camera(1920/992, yaw, 58, 10, east)
                p = mvp @ [pilot.EAST+east, pilot.NORTH, 3.4, 1]
                np.testing.assert_allclose(p[:2], 0, atol=1e-10)
                self.assertTrue(0 < p[2] < p[3])

    def test_flight_distance_and_heading(self):
        poses = np.array([pilot.flight(i/360) for i in range(361)])
        self.assertAlmostEqual(np.linalg.norm(np.diff(poses[:,3:],axis=0),axis=1).sum(),47.123,places=2)
        self.assertAlmostEqual(poses[-1,0]-poses[0,0],-360)
        self.assertAlmostEqual(poses[:,1].min(),52)
        self.assertAlmostEqual(poses[:,1].max(),64)
        self.assertGreater(np.ptp(poses[:,2]),3)

    def test_shader_words(self):
        for fn in (shaders.vertex, shaders.fragment):
            code = fn(textured=True)
            words = struct.unpack('<%dI' % (len(code)//4), code)
            self.assertEqual(words[0], 0x07230203)
            pos = 5
            while pos < len(words):
                n = words[pos] >> 16
                self.assertGreater(n, 0)
                pos += n
            self.assertEqual(pos, len(words))

    def test_fallback_is_excluded(self):
        for gpu in ('ANGLE Direct3D11 D3D11', 'Vulkan SwiftShader', None):
            data = dict(result=dict(final=dict(gpu=gpu)), exclusions=['focus'],
                        peaks=dict(privateBytes=0), render={}, display={})
            self.assertEqual(classify('vulkan', data)['exclusions'], ['focus','backend'])


if __name__ == '__main__':
    unittest.main()
