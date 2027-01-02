"""Exercise the actual WebView message contract against an isolated Edge project."""
import perf
from playwright.sync_api import sync_playwright


BRIDGE = """
window.chrome ??= {};
const web = window.chrome.webview = new EventTarget();
window.events = [];
const waiting = new Map();
web.postMessage = m => {
  if (m.type === 'api-event') events.push(m.event);
  if (m.type === 'api-response') {
    waiting.get(m.requestId)(m);
    waiting.delete(m.requestId);
  }
};
window.send = data => web.dispatchEvent(new MessageEvent('message', {data}));
window.callCore = ([method,path,body]) => new Promise(resolve => {
  const requestId = crypto.randomUUID();
  waiting.set(requestId, resolve);
  send({type:'api-request', requestId, method, path, body});
  setTimeout(() => { if (waiting.delete(requestId)) resolve({status:0}); }, 5000);
});
"""


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), extra_init=BRIDGE,
                                       layers={'terrain': False, 'contours': False, 'space': False})
    ev = page.evaluate
    ev('atlasReady')

    def request(method, path, status=200, **body):
        response = ev('a => callCore(a)', [method, path, body])
        assert response['status'] == status, (method, path, response)
        return response['result']

    def post(path, **body):
        return request('POST', path, **body)

    def get(path, **body):
        return request('GET', path, **body)

    for path in ['/capabilities', '/performance', '/cache/stats', '/map/state', '/map/bounds', '/camera']:
        assert get(path)
    assert not ev('events.length')
    ev("send({type:'api-subscribe',enabled:true})")
    target = dict(lng=40.6932, lat=43.6391)
    post('/camera/set', **target, height=3000, pitch=0)
    assert abs(get('/camera')['height'] - 3000) < 10
    view = get('/camera')
    assert abs(view['eyeLng'] - target['lng']) < .001 and abs(view['eyeLat'] - target['lat']) < .001
    assert abs(view['altitude'] - 3000) < 10
    post('/camera/orbit', bearing=45, duration=0)
    assert abs(get('/camera')['bearing'] - 45) < .01
    post('/camera/zoom', zoom=12, duration=0)
    assert abs(get('/camera')['zoom'] - 12) < .01
    post('/camera/fly-to', **target, zoom=10, duration=1000)
    post('/camera/stop')
    assert not get('/camera')['moving']
    post('/camera/look-at', **target, distance=3000, pitch=45, duration=0)
    pixel = post('/map/project', **target)
    for path in ['/map/unproject', '/terrain/raycast']:
        point = post(path, x=pixel['x'], y=pixel['y'])
        assert abs(point['lng'] - target['lng']) < .001
    post('/map/base', id='satellite')
    post('/map/settings', mine=True)
    post('/map/terrain', enabled=False)
    assert get('/terrain/elevation', **target)['elevation'] is not None
    points = [[40, 43], [40.01, 43], [40, 43.01]]
    assert len(post('/terrain/elevations', points=points)['samples']) == 3
    assert len(post('/terrain/profile', points=points, samples=8)['samples']) == 8
    assert 400000 < post('/measure/area', points=points)['squareMeters'] < 500000
    assert 89 < post('/measure/azimuth', points=points[:2])['degrees'] <= 90
    assert 800 < post('/measure/distance', points=points[:2])['meters'] < 830
    for bad in [dict(lng=181, lat=0), dict(height='5'), dict(pitch=95), dict(zoom=100), dict(js='alert()')]:
        request('POST', '/camera/set', 400, **bad)
    layer = post('/layers', name='Remote')
    lid = '/layers/' + layer['id']
    assert request('PATCH', lid, opacity=.5)['opacity'] == .5
    request('PATCH', lid, visible=False)
    request('POST', '/objects', 409, kind='point', points=points[:1])
    request('PATCH', lid, visible=True)
    request('POST', '/objects', 400, kind='polygon', points=points[:2])
    request('POST', '/objects', 400, kind='point', points=[[0, 100]])
    request('POST', '/objects', 400, kind='point', points=points[:1], deleted=True)
    assert get('/objects')['total'] == 0
    for kind in ['point', 'line', 'route', 'polygon', 'circle', 'ellipse', 'rectangle', 'square', 'pentagon', 'ngon', 'sphere']:
        pts = points if kind in ('route', 'polygon') else points[:2] if kind == 'line' else points[:1]
        item = post('/objects', kind=kind, points=pts, name='<i>name</i>', opacity=.4, color='#ff0000')
        assert item['kind'] == kind and item['opacity'] == .4
    path = '/objects/' + item['id']
    assert request('PATCH', path, center=[41, 43], size=100, rotate=45)['points'] == [[41, 43]]
    request('PATCH', lid, 400, order=2)
    assert request('PATCH', lid, order=10000)['order'] == 10000
    request('DELETE', path)
    request('GET', path, 404)
    assert ev('rows.some(r => r.deleted)')
    post('/history/undo')
    assert get(path)['size'] == 100
    post('/history/redo')
    assert get('/objects')['total'] == 10
    ev("""async () => {
      const job = await callCore(['POST','/export/image',{}]);
      const cancel = await callCore(['DELETE','/export/jobs/'+job.result.id,{}]);
      if (cancel.result.status !== 'cancelled') throw Error('cancellation failed');
    }""")
    for fmt in ['geojson', 'image']:
        job = post('/export/' + fmt)
        job_path = '/export/jobs/' + job['id']
        for _ in range(60):
            job = get(job_path)
            if job['status'] not in ['queued', 'running']:
                break
            page.wait_for_timeout(80)
        assert job['status'] == 'completed', job
        if fmt == 'geojson':
            assert len(job['result']['features']) == 10
        else:
            assert job['result']['dataUrl'].startswith('data:image/png;base64,')
    request('DELETE', lid)
    assert get('/objects')['total'] == 0
    post('/history/undo')
    assert get('/objects')['total'] == 10
    assert {'camera.changed', 'layer.changed', 'object.created', 'object.deleted', 'export.completed'} <= set(ev('events'))
    ev("send({type:'api-subscribe',enabled:false}); events.length=0")
    post('/camera/reset')
    page.wait_for_timeout(300)
    assert not ev('events.length')
    post('/camera/set', **target, zoom=12, pitch=0)
    asset_id = ev("""async () => {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      const blob = await new Promise(resolve => c.toBlob(resolve));
      const asset = await ImageOverlay.addFile(new File([blob],'test.png',{type:'image/png'}));
      stopShapeEdit();
      return asset.id;
    }""")
    copy = post('/objects', kind='image', imageId=asset_id, points=points[:1], width=50, depth=50)
    assert copy['imageId'] == asset_id and 'dataUrl' not in copy
    assert request('PATCH', '/objects/' + copy['id'], rotate=20)['angle'] == 20
    request('POST', '/objects', 400, kind='image', points=points[:1], imageId='../test')
    assert request('PATCH', '/layers/opentopo', opacity=.75)['opacity'] == .75
    request('PATCH', '/layers/opentopo', 400, opacity=-.1)
    request('POST', '/camera/set', 400, duration=20)
    request('POST', '/camera/set', 400, pitch=None)
    request('POST', '/terrain/profile', 400, points=points, samples=129)
    request('POST', '/objects', 400, kind='point', points=points[:1], threeD=True)
    assert not errors, errors
    ctx.close()
    browser.close()
    print('GeoLoom Core / Edge OK')


if __name__ == '__main__':
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        server.shutdown()
