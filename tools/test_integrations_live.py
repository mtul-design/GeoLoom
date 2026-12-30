"""Real loopback REST + real Edge core. Only the WebView message transport is replaced."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import queue
import subprocess
import threading
import time
import urllib.request

from playwright.sync_api import sync_playwright
import perf

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / 'tests' / 'integrations'
BRIDGE = """
window.chrome ??= {};
const web = window.chrome.webview = new EventTarget();
window.outgoing = [];
web.postMessage = m => {
  if (m.type === 'api-response' || m.type === 'api-event') outgoing.push(m);
};
window.pump = data => {
  if (data) web.dispatchEvent(new MessageEvent('message',{data}));
  return outgoing.splice(0);
};
"""


def relay(page, proc, callback):
    env = json.loads(proc.stdout.readline())
    incoming = queue.Queue()

    def read():
        for line in proc.stdout:
            incoming.put(json.loads(line))

    threading.Thread(target=read, daemon=True).start()
    with ThreadPoolExecutor(max_workers=1) as pool:
        result = pool.submit(callback, env)
        while not result.done():
            if proc.poll() is not None:
                raise RuntimeError('Integration test host exited')
            try:
                request = incoming.get(timeout=.01)
            except queue.Empty:
                request = None
            for message in page.evaluate('data => pump(data)', request):
                proc.stdin.write(json.dumps(message)+'\n')
                proc.stdin.flush()
        return result.result()


def run_client(callback):
    """Run callback(env) on a worker while forwarding host messages to an isolated map."""
    subprocess.run(['dotnet', 'build', str(PROJECT), '--nologo', '-v:q'], check=True)
    executable = PROJECT / 'bin' / 'Debug' / 'net10.0-windows' / 'Integrations.dll'
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
                perf.Recorder(), extra_init=BRIDGE, layers={'terrain':False,'contours':False,'space':False})
            page.evaluate('atlasReady')
            assert page.locator('script[src*="integration-core.js"]').count()==1
            with subprocess.Popen(['dotnet',str(executable),'--bridge'],stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE,text=True,encoding='utf-8') as proc:
                try:
                    result = relay(page,proc,callback)
                finally:
                    proc.stdin.close()
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        proc.kill()
            assert not errors, errors
            ctx.close()
            browser.close()
            return result
    finally:
        server.shutdown()


def exercise(env):
    url = 'http://127.0.0.1:'+env['GEOLOOM_PORT']+'/api/v1/'
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def call(path, method='GET', **body):
        request = urllib.request.Request(url+path,method=method,headers={
            'Authorization':'Bearer '+env['GEOLOOM_API_TOKEN'],'Content-Type':'application/json'},
            data=json.dumps(body).encode() if method in ('POST','PATCH') else None)
        with opener.open(request,timeout=10) as response:
            return json.load(response)

    call('camera/set','POST',lng=40.6932,lat=43.6391,height=3000,pitch=0)
    assert abs(call('map/state')['camera']['height']-3000)<10
    assert call('terrain/elevation?lng=40.6932&lat=43.6391')['elevation'] is not None
    item=call('objects','POST',kind='point',points=[[40.6932,43.6391]],name='Метка')
    path='objects/'+item['id']
    assert call(path,'PATCH',name='Точка')['name']=='Точка'
    call(path,'DELETE')
    assert call('objects')['total']==0
    call('history/undo','POST')
    assert call('objects?visible=1')['total']==1
    for fmt in ['geojson','image']:
        job=call('export/'+fmt,'POST')
        for _ in range(60):
            time.sleep(.1)
            job=call('export/jobs/'+job['id'])
            if job['status'] not in ('running','queued'):
                break
        assert job['status']=='completed'
        if fmt=='geojson':
            assert len(job['result']['features'])==1
        else:
            assert job['result']['dataUrl'].startswith('data:image/png;base64,')
    print('GeoLoom REST + Edge OK')


if __name__ == '__main__':
    run_client(exercise)
