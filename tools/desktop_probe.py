"""Benchmark the published WebView2 host. Put all instrumentation in a disposable copy."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import uuid

import perf

ROOT = perf.ROOT
parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("label")
parser.add_argument("--runs", type=int, default=1)
parser.add_argument("--soak", type=int, default=0, help="seconds")
parser.add_argument("--d3d11", action="store_true")
parser.add_argument("--compare", action="store_true")
parser.add_argument("--idle", action="store_true", help="observe 20 stationary seconds after warmup")
parser.add_argument("--network", action="store_true")
args = parser.parse_args()
out = ROOT / "artifacts" / "desktop-probes"
out.mkdir(parents=True, exist_ok=True)
folder = out / uuid.uuid4().hex[:12]
shutil.copytree(args.source, folder)
app = folder / 'app'
html = (app / 'qa.html').read_text(encoding="utf-8").split("map.getCanvas().style.pointerEvents='none';")[0]
(app / 'probe.png').write_bytes(perf.make_dem_png(256))
script = Path(__file__).with_suffix('.js').read_text(encoding='utf-8')
fixture = r"""
const original=window.fetch.bind(window);
window.fetch=(input,init)=>{
 const url=String(input?.url||input);
 if(/terrarium|mapterhorn|cop-dem/.test(url))return original('probe.png',init);
 if(/eox\.at|arcgisonline\.com/.test(url))return original('data/sentinel/5/19/10.jpg',init);
 if(/openstreetmap\.org/.test(url))return Promise.resolve(new Response(null,{status:204}));
 if(/^https?:/.test(url)&&new URL(url).origin!==location.origin)return Promise.reject(new TypeError('offline'));
 return original(input,init)
};
"""
if not args.network:
    html = html.replace('<script src="vendor/maplibre-gl.js', '<script>{'+fixture+'}</script><script src="vendor/maplibre-gl.js')
for n in range(args.runs):
    modes = ['vulkan', 'd3d11'] if args.compare else ['d3d11' if args.d3d11 else 'vulkan']
    for mode in modes[::(-1 if n % 2 else 1)]:
        key = uuid.uuid4().hex
        (app / 'qa.html').write_text(html + f"const probeId='{key}',soakMs={args.soak*1000},measureIdle={int(args.idle)};\n" +
                                      script + "</script></body></html>", encoding="utf-8")
        cmd = [str(folder / 'GeoLoom.exe'), '--qa-' + mode]
        if args.soak:
            cmd.append('--qa-soak')
        started = time.monotonic()
        proc = subprocess.Popen(cmd)
        # Restrict monitoring and orderly close to this exact QA process.
        ps = """
$p=Get-Process -Id %d
do {
 Start-Sleep -Milliseconds 500
 $p.Refresh()
 $title=$p.MainWindowTitle
} while(!$p.HasExited -and $title -notmatch 'Probe OK|QA probe ' -and ((Get-Date)-$p.StartTime).TotalSeconds -lt %d)
if(!$p.HasExited){$null=$p.CloseMainWindow()}
$title
""" % (proc.pid, args.soak+80+25*args.idle)
        title = subprocess.check_output(['powershell', '-NoProfile', '-Command', ps]).decode(errors='replace').strip()
        proc.wait(timeout=10)
        logs = Path(os.environ["LOCALAPPDATA"]) / "GeoLoom"
        rows = []
        samples = []
        profile = "UnifiedRC1SoakTests" if args.soak else (
            "UnifiedRC1D3DTests" if mode == "d3d11" else "UnifiedRC1TerrainTests")
        for file in (logs / profile / "Logs").glob("GeoLoom-*.jsonl"):
            if file.stat().st_mtime < time.time() - (time.monotonic()-started) - 2:
                continue
            records = file.read_text(encoding='utf-8-sig').splitlines()
            if not any(key in line for line in records):
                continue
            for line in records:
                entry = json.loads(line)
                processes = (entry.get('data') or {}).get('processes')
                if processes:
                    samples.append([entry['t'], processes])
                if entry.get('probe') == key:
                    rows.append(entry)
        if args.idle:
            if not rows or rows[-1].get("idleMs", 0) < 20000:
                raise RuntimeError(("Incomplete idle sample", title))
            print("idle", rows[-1], flush=True)
        if args.soak and (not rows or rows[-2 if args.idle else -1].get("elapsed",0)<args.soak*1000):
            raise RuntimeError("Incomplete soak")
        if len(rows) < 3 + args.idle or 'Probe OK' not in title:
            raise RuntimeError((mode, title, len(rows)))
        renderer = rows[0]['renderer'].lower()
        assert ('vulkan' if mode == 'vulkan' else 'direct3d11') in renderer, renderer
        assert not any(x in renderer for x in ('swiftshader','llvmpipe','software','warp','basic render'))
        with (out / (args.label+'.jsonl')).open('a', encoding='utf-8') as f:
            f.write(json.dumps(dict(mode=mode,run=n,network=args.network,rows=rows,samples=samples))+'\n')
        print(n, mode, renderer, len(rows)-1, [(round(r['fps'],1),round(r['p95'])) for r in rows[1:3]], flush=True)
