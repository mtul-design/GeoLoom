"""Unit tests without a window or network. Run on Windows x64."""
import struct
import unittest
from unittest.mock import patch
import numpy as np
import pilot
import terrain
import shaders
from render_lab.angle import classify


class PilotTests(unittest.TestCase):
    def test_scale_and_uv(self):
        with patch.object(terrain, 'SIZE', 128), patch.object(np, 'fromfile', return_value=np.full(129**2,3100)), \
                patch.object(np, 'memmap', return_value=None):
            vertices, indices, bounds, _ = pilot.mesh()
        delta = vertices[-1,-1] - vertices[0,0]
        np.testing.assert_allclose(delta, [7.1146, -7.1146, 0, 1, 1], atol=.001)
        np.testing.assert_allclose(vertices[64,64], [0,0,3.1,.5,.5])
        self.assertAlmostEqual(terrain.STEP*2048,113.834,places=3)
        self.assertEqual(indices.size, 128*128*6)
        self.assertEqual(indices.max(), 129**2-1)
        self.assertEqual(bounds.shape,(4,2,3))

    def test_cull_and_merge(self):
        bounds = np.array([[[-1,-1,.1],[1,1,.5]], [[0,0,0],[1,1,1]],
                           [[2,0,.1],[3,1,.9]], [[0,0,.1],[1,1,.9]]])
        k = terrain.PER_BLOCK
        self.assertEqual(list(terrain.visible_ranges(bounds, np.eye(4))), [(0,2*k),(3*k,k)])

    def test_northwest(self):
        v = np.broadcast_to(np.array([0,0,4]), (2049,2049,3))
        track = pilot.northwest_track(v)
        np.testing.assert_allclose(track[-1,:2]-track[0,:2], [-35/2**.5,35/2**.5])
        self.assertGreaterEqual((track[:,2]-track[:,3]).min(),.6)
        self.assertEqual(pilot.northwest_pose(track,.5)[:2],(45,85))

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
