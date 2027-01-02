"""Supplement GitHub secret scanning. Never echo matched contents."""
import re
import subprocess
from pathlib import Path

patterns = [
    rb'-----BEGIN ([A-Z0-9 ]*PRIVATE KEY|PGP PRIVATE KEY BLOCK)-----',
    rb'(github_pat_|gh[pousr]_|glpat-|xox[baprs]-|sk-proj-|AIzaSy)[A-Za-z0-9_-]{20,}',
    rb'\b(AKIA|ASIA)[A-Z0-9]{16}\b',
    rb'[?&](access_token|key|token|apikey|api_key|client_secret)=[A-Za-z0-9_-]{20,}',
]
secret = re.compile(b'|'.join(patterns))
if not secret.search(b'ghp_' + b'0'*36):
    raise SystemExit('Secret check self-test failed')
files = subprocess.check_output(['git','ls-files','-z']).decode().split('\0')[:-1]
errors = []
for name in files:
    p = Path(name)
    if p.name.startswith('.env') or p.suffix.lower() in {'.pem','.key','.pfx','.p12','.jks','.keystore'}:
        errors.append(name)
    elif p.suffix.lower() not in {'.jpg','.png','.woff2','.webp','.ico','.bin','.blend'}:
        if secret.search(p.read_bytes()):
            errors.append(name)
if errors:
    raise SystemExit(f'Potential secrets in {len(errors)} files. Review locally.')
print('Tracked files checked')
