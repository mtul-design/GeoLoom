"""Offline checks for the 5.15.0 globe patch and optional terrain experiment."""
import subprocess
import unittest
from pathlib import Path

import vendor


class TestVendor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bundle = (Path(__file__).resolve().parents[1] / "app/vendor/maplibre-gl.js").read_bytes()

    def test_roundtrip(self):
        base = vendor.generate(self.bundle, fade=False)
        self.assertEqual(vendor.digest(base), "76270f1112e95cfb26aa3f77c0fdb173749e2b6f25011721f72036b899883771")
        candidate = vendor.generate(base, fade=True)
        self.assertNotEqual(base, candidate)
        self.assertEqual(candidate, vendor.generate(base, fade=True))
        self.assertEqual(candidate, vendor.generate(base.replace(b"\n", b"\r\n"), fade=True))
        self.assertEqual(candidate, vendor.generate(candidate, fade=True))
        self.assertEqual(base, vendor.generate(candidate, fade=False))

    def test_corruption(self):
        for changed in [self.bundle.replace(b"5.15.0",b"5.15.1"), self.bundle+b"/", b""]:
            with self.assertRaises(ValueError):
                vendor.generate(changed, fade=True)

    def test_unique(self):
        for text in [b"abc",b"abab"]:
            with self.assertRaises(ValueError):
                vendor.patch(text, [(b"ab" if len(text)==4 else b"xy",b"z")])

    def test_behavior(self):
        code=vendor.generate(self.bundle, fade=True)
        subprocess.run(["node","--check","-"],input=code,check=True)
        subprocess.run(["node", str(Path(__file__).with_name("test_vendor_fade.cjs")), "-"],
                       input=code,check=True)


if __name__ == "__main__":
    unittest.main()
