"""Fail closed on unexpected resources, including Git-ignored files."""
from pathlib import Path
import hashlib
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
def inventory(root):
    result = {}
    for p in root.rglob('*'):
        if p.is_symlink() or p.is_junction():
            raise ValueError('Linked resource')
        if p.is_file():
            result[p.relative_to(root).as_posix()] = hashlib.sha256(p.read_bytes()).digest()
    return result

def verify(root, expected):
    if inventory(root) != expected:
        raise ValueError('Unapproved or missing package resources')

def main():
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder)
        (root/'data').mkdir()
        for name in ('.env','data/demo.key','local.pem','demo.pfx','data/demo.log','map.geojson','extra.js'):
            p = root/name
            p.touch()
            try:
                verify(root, {})
            except ValueError:
                p.unlink()
            else:
                raise AssertionError('Unexpected file accepted')
    def tracked(path):
        return subprocess.check_output(['git','ls-files','-z','--',path],cwd=ROOT).decode().split('\0')[:-1]
    expected = {}
    for name in tracked('app'):
        p = ROOT/name
        if p.suffix not in {'.js','.css','.html','.ico','.txt','.woff2','.bin','.jpg','.webp','.png','.json','.cmd'} and name!='app/vendor/pdfjs/LICENSE':
            raise ValueError('Unexpected app file type')
        expected[name[4:]] = hashlib.sha256(p.read_bytes()).digest()
    verify(ROOT/'app', expected)
    if len(sys.argv)>1:
        publish = Path(sys.argv[1])
        verify(publish/'app',{k:v for k,v in expected.items() if not k.endswith('.cmd')})
        files = inventory(publish)
        if any(Path(k).suffix.lower() in {'.key','.pem','.pfx','.p12','.log','.jsonl','.geojson','.bak'} or Path(k).name.startswith('.env') for k in files):
            raise ValueError('Private file type in output')
        if len(sys.argv)>2:
            with zipfile.ZipFile(sys.argv[2]) as z:
                if len(z.namelist())!=len(files) or {k:hashlib.sha256(z.read(k)).digest() for k in z.namelist()}!=files:
                    raise ValueError('ZIP does not match publish directory')
    print('Release resources OK')

if __name__ == '__main__':
    main()
