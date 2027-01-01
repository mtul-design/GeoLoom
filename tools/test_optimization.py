"""Focused checks for the optimization stages (run sequentially, Edge + mock tiles)."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import perf
from playwright.sync_api import sync_playwright


GROUPS = ['frames', 'queue', 'cache', 'prefetch', 'dem', 'contours', 'network']


def snapshot_shape(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    rec = perf.Recorder()
    ctx, page, errors = perf.open_page(
        browser, url, rec,
        layers={'space': False, 'base': 'satellite', 'terrain': False, 'contours': False,
                'satelliteMode': 'sentinel'},
        viewport=(960, 540),
    )
    perf.wait_ready_idle(page)
    page.evaluate("""async () => {
      map.jumpTo({center:[37.6,55.75],zoom:9.2,pitch:0,bearing:0});
      await Promise.race([new Promise(r => map.once('idle', r)), new Promise(r => setTimeout(r, 5000))]);
    }""")
    snap = page.evaluate("typeof window.__perfSnapshot === 'function' ? window.__perfSnapshot() : null")
    assert isinstance(snap, dict), 'window.__perfSnapshot() is missing'
    missing = [g for g in GROUPS if not isinstance(snap.get(g), dict)]
    assert not missing, (missing, snap)
    for key in ('enqueued', 'started', 'completed', 'failed', 'aborted', 'waitTotalMs', 'waitSamples',
                'active', 'queued', 'maxActive', 'high', 'auto', 'low'):
        assert key in snap['queue'], ('queue.' + key, snap['queue'])
    for key in ('reserveHits', 'reserveMisses', 'hdReserveHits', 'hdReserveMisses', 'demHits',
                'demMisses', 'idbHits', 'idbMisses', 'reserveBytes', 'hdReserveBytes',
                'reserveLimitBytes', 'hdReserveLimitBytes', 'reserveEvictions', 'hdReserveEvictions'):
        assert key in snap['cache'], ('cache.' + key, snap['cache'])
    for key in ('total', 'over50', 'p95', 'frameMs'):
        assert key in snap['frames'], ('frames.' + key, snap['frames'])
    for key in ('stored', 'consumed', 'forecastStored', 'forecastConsumed', 'aborted', 'passes', 'active'):
        assert key in snap['prefetch'], ('prefetch.' + key, snap['prefetch'])
    for key in ('requests', 'hits', 'misses', 'aborted', 'decodeMs', 'decodeCount', 'active', 'queued', 'maxActive'):
        assert key in snap['dem'], ('dem.' + key, snap['dem'])
    for key in ('updates', 'applied', 'failed', 'aborted', 'cacheHits', 'cacheMisses', 'cacheBytes', 'cacheLimitBytes'):
        assert key in snap['contours'], ('contours.' + key, snap['contours'])
    for key in ('rasterMs', 'demMs', 'samples', 'slow', 'speculativeAllowed'):
        assert key in snap['network'], ('network.' + key, snap['network'])
    assert snap['frames']['total'] > 0, snap['frames']
    assert snap['queue']['enqueued'] > 0 and snap['queue']['started'] > 0, snap['queue']
    assert snap['cache']['reserveHits'] + snap['cache']['reserveMisses'] > 0, snap['cache']
    reset = page.evaluate("""() => {
      const before = window.__perfSnapshot();
      const after = window.__perfReset();
      return {before: before.queue.enqueued, after: after.queue.enqueued,
              frames: after.frames.total, hasActive: 'active' in after.queue};
    }""")
    assert reset['before'] > 0 and reset['after'] == 0 and reset['frames'] == 0 and reset['hasActive'], reset
    assert not errors, errors
    browser.close()


SETTLE_JS = r"""
async ({center, zoom, pitch = 0}) => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  map.jumpTo({center, zoom, pitch, bearing: 0});
  await wait(120);
  await Promise.race([new Promise(r => map.once('idle', r)), wait(8000)]);
  await wait(250);
  if (typeof stopWarmup === 'function') stopWarmup();
  if (typeof stopForecast === 'function') stopForecast();
  await wait(80);
}
"""

ESRI_COUNT_INIT = r"""
(() => {
  window.__hostCalls = {esri: 0, eox: 0, dem: 0};
  const prev = window.fetch;
  window.fetch = function(input, init) {
    const u = String(input && input.url ? input.url : input);
    if (/arcgisonline\.com/.test(u)) window.__hostCalls.esri++;
    else if (/tiles\.maps\.eox\.at/.test(u)) window.__hostCalls.eox++;
    else if (/elevation-tiles-prod|mapterhorn\.com|hotosm\.org|cop-dem-glo-30|terrarium/.test(u)) window.__hostCalls.dem++;
    return prev.apply(this, arguments);
  };
})();
"""


def predictive_prefetch_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    rec = perf.Recorder()
    ctx, page, errors = perf.open_page(
        browser, url, rec,
        layers={'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
                'terrain': False, 'contours': False},
        options={'graphicsQuality': 'medium', 'startup': 'don'}, viewport=(960, 540),
        extra_init=perf.delay_init(110) + ESRI_COUNT_INIT)
    perf.wait_ready_idle(page)
    page.evaluate(SETTLE_JS, {'center': [37.6, 55.75], 'zoom': 9.0})
    page.evaluate("""() => {
      if (typeof resetNetworkState === 'function') resetNetworkState();
      window.__perfReset(); window.__hostCalls.esri = 0; window.__hostCalls.eox = 0;
    }""")
    state = page.evaluate("""async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      map.easeTo({center: [39.2, 55.75], zoom: 9.0, duration: 450, easing: t => t});
      await new Promise(r => map.once('moveend', r));
      await wait(190);
      reserveClear('satellite'); reserveClear('hd'); recentVisible.clear();
      map.fire('moveend');
      await wait(145);
      const during = {active: !!warmController, mode: warmController?.mode || null,
                      stored: window.__perfSnapshot().prefetch.forecastStored};
      const beforeAbort = window.__perfSnapshot().prefetch;
      map.easeTo({center: [37.6, 55.75], zoom: 9.0, duration: 250, easing: t => t});
      await wait(55);
      const afterAbort = window.__perfSnapshot().prefetch;
      await new Promise(r => map.once('moveend', r));
      const pred = predictTarget(0.65);
      const cur = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
      const visible = innerWidth / (512 * 2 ** map.getZoom());
      const direction = pred ? {west: pred.x < cur.x, dx: cur.x - pred.x, limit: visible * .25, inBounds: pred.x >= 0 && pred.x < 1 && pred.y >= 0 && pred.y < 1} : null;
      const beforeReversePass = window.__perfSnapshot().prefetch;
      await wait(1750);
      if (typeof stopWarmup === 'function') stopWarmup();
      await wait(220);
      const after = window.__perfSnapshot();
      return {during, beforeAbort, afterAbort, direction, beforeReversePass,
              after: after.prefetch, esri: window.__hostCalls.esri, eox: window.__hostCalls.eox,
              reserve: reserve.size};
    }""")
    assert not errors, errors
    assert state['during']['active'] and state['during']['mode'] == 'forecast', state
    assert state['afterAbort']['aborted'] > state['beforeAbort']['aborted'], state
    assert state['direction'] and state['direction']['west'] and state['direction']['inBounds'], state['direction']
    assert state['direction']['dx'] <= state['direction']['limit'] + 1e-6, state['direction']
    assert state['after']['forecastStored'] >= 1, state
    delta_stored = state['after']['forecastStored'] - state['afterAbort']['forecastStored']
    delta_passes = state['after']['passes'] - state['afterAbort']['passes']
    assert delta_stored >= 1 and delta_passes >= 1, state
    assert delta_stored <= 8 * delta_passes and state['after']['forecastStored'] <= 8 * state['after']['passes'], state
    assert state['esri'] == 0, ('strict Sentinel contacted Esri', state)
    assert state['reserve'] > 0, state
    ctx.close()

    # Resource guards: hidden, saveData and 2g must not launch speculative work.
    for guard in ('hidden', 'saveData', '2g'):
        rec2 = perf.Recorder()
        ctx2, p2, err2 = perf.open_page(
            browser, url, rec2,
            layers={'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
                    'terrain': False, 'contours': False},
            options={'graphicsQuality': 'medium', 'startup': 'don'}, viewport=(960, 540))
        perf.wait_ready_idle(p2)
        p2.evaluate(SETTLE_JS, {'center': [37.6, 55.75], 'zoom': 9.0})
        guard_state = p2.evaluate("""async guard => {
          const wait = ms => new Promise(r => setTimeout(r, ms));
          if (guard === 'hidden') Object.defineProperty(document, 'hidden', {configurable: true, get: () => true});
          if (guard === 'saveData') Object.defineProperty(navigator, 'connection', {configurable: true, value: {saveData: true, effectiveType: '4g'}});
          if (guard === '2g') Object.defineProperty(navigator, 'connection', {configurable: true, value: {saveData: false, effectiveType: '2g'}});
          reserveClear('satellite'); reserveClear('hd');
          stopWarmup(); window.__perfReset();
          const allowed = isSpeculationAllowed();
          map.easeTo({center: [38.8, 55.75], zoom: 9.0, duration: 260, easing: t => t});
          await new Promise(r => map.once('moveend', r));
          await wait(420);
          if (typeof stopWarmup === 'function') stopWarmup();
          const s = window.__perfSnapshot();
          return {allowed, stored: s.prefetch.stored, forecast: s.prefetch.forecastStored,
                  timer: warmTimer, controller: !!warmController};
        }""", guard)
        assert not err2, err2
        assert guard_state == {'allowed': False, 'stored': 0, 'forecast': 0, 'timer': 0, 'controller': False}, (guard, guard_state)
        ctx2.close()
    browser.close()


def dem_priority_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    rec = perf.Recorder()
    ctx, page, errors = perf.open_page(
        browser, url, rec,
        layers={'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
                'terrain': False, 'contours': False},
        options={'graphicsQuality': 'medium', 'startup': 'don'}, viewport=(960, 540))
    perf.wait_ready_idle(page)
    result = page.evaluate("""async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const realFetch = window.fetch;
      window.__demSeen = [];
      window.__demGates = [];
      window.fetch = function(input, init) {
        const u = String(input && input.url ? input.url : input);
        if (!/terrarium|mapterhorn|cop-dem/.test(u)) return realFetch.apply(this, arguments);
        window.__demSeen.push(u);
        return new Promise((resolve, reject) => {
          const signal = init?.signal;
          const abort = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
          if (signal?.aborted) return abort();
          signal?.addEventListener('abort', abort, {once: true});
          window.__demGates.push(() => {
            signal?.removeEventListener('abort', abort);
            resolve(realFetch(input, init));
          });
        });
      };
      async function releaseUntilIdle() {
        for (let i = 0; i < 40; i++) {
          while (window.__demGates.length) window.__demGates.shift()();
          await wait(30);
          if (!activeDemTiles && !demPending.size && !demQueue.length) break;
        }
      }
      demSamples.clear(); sampleBytes = 0; window.__perfReset();
      const ac1 = new AbortController(), ac2 = new AbortController();
      const ac3 = new AbortController(), ac3b = new AbortController();
      const p1 = fetchDemTile(10, 101, 101, ac1.signal, 'low');
      const p2 = fetchDemTile(10, 102, 102, ac2.signal, 'low');
      await wait(25);
      const lowActive = activeDemTiles, lowQueuedAfterTwo = demQueue.length;
      const p3low = fetchDemTile(10, 103, 103, ac3.signal, 'low');
      await wait(25);
      const queuedBeforePromote = demQueue.length;
      const p3high = fetchDemTile(10, 103, 103, ac3b.signal, 'high');
      await wait(25);
      const promoted = demPending.get(demKey(10, 103, 103))?.priority;
      const sharedSeen = window.__demSeen.filter(u => u.includes('/10/103/103')).length;
      const sig = new AbortController().signal;
      const p4 = fetchDemTile(10, 104, 104, sig, 'high');
      const p5 = fetchDemTile(10, 105, 105, sig, 'high');
      const p6 = fetchDemTile(10, 106, 106, sig, 'high');
      await wait(25);
      const maxActiveDuring = activeDemTiles;
      const gatesAtFull = window.__demGates.length;
      ac3.abort();
      const lowAborted = await p3low.then(() => false, e => e.name === 'AbortError');
      await releaseUntilIdle();
      const settled = await Promise.allSettled([p1, p2, p3high, p4, p5, p6]);
      const imagesOk = settled.every(r => r.status === 'fulfilled' && r.value && r.value.width > 0);
      const snap = window.__perfSnapshot();
      const seenBefore = window.__demSeen.length;
      window.__perfReset();
      const qa = new AbortController(), qb = new AbortController(), qc = new AbortController();
      const q1 = fetchDemTile(10, 111, 111, qa.signal, 'low');
      const q2 = fetchDemTile(10, 112, 112, qb.signal, 'low');
      await wait(25);
      const q3 = fetchDemTile(10, 113, 113, qc.signal, 'low');
      await wait(25);
      qc.abort();
      const queuedAborted = await q3.then(() => false, e => e.name === 'AbortError');
      const seenAfterQueuedAbort = window.__demSeen.slice(seenBefore).filter(u => u.includes('/10/113/113')).length;
      await releaseUntilIdle();
      await Promise.all([q1, q2]);
      const ca = new AbortController(), cb = new AbortController();
      const c1 = fetchDemTile(10, 121, 121, ca.signal, 'low');
      const c2 = fetchDemTile(10, 122, 122, cb.signal, 'low');
      await wait(20);
      const c3 = fetchDemTile(10, 123, 123, new AbortController().signal, 'low');
      await wait(20);
      const beforeCancel = {pending: demPending.size, queue: demQueue.length};
      cancelAllDemPending();
      const cancelled = await Promise.allSettled([c1, c2, c3]);
      await wait(35);
      const cancelState = {before: beforeCancel, pending: demPending.size, queue: demQueue.length,
                           rejected: cancelled.every(r => r.status === 'rejected')};
      return {
        lowActive, lowQueuedAfterTwo, queuedBeforePromote, promoted, sharedSeen,
        maxActiveDuring, gatesAtFull, lowAborted, imagesOk, seenBefore,
        maxActive: snap.dem.maxActive, requests: snap.dem.requests,
        high: snap.dem.high, auto: snap.dem.auto, low: snap.dem.low,
        pending: demPending.size, queueLen: demQueue.length,
        queuedAborted, seenAfterQueuedAbort, cancelState
      };
    }""")
    assert not errors, errors
    assert result['lowActive'] == 2 and result['lowQueuedAfterTwo'] == 0, result
    assert result['queuedBeforePromote'] == 1 and result['promoted'] == 'high' and result['sharedSeen'] == 1, result
    assert 1 <= result['maxActiveDuring'] <= 4 and result['gatesAtFull'] <= 4, result
    assert result['lowAborted'] and result['imagesOk'] and result['maxActive'] <= 4, result
    assert result['pending'] == 0 and result['queueLen'] == 0, result
    assert result['queuedAborted'] and result['seenAfterQueuedAbort'] == 0, result
    cancel_state = result['cancelState']
    assert cancel_state['before']['queue'] == 1 and cancel_state['before']['pending'] >= 2, cancel_state
    assert cancel_state['pending'] == 0 and cancel_state['queue'] == 0 and cancel_state['rejected'], cancel_state
    browser.close()


def contours_atomic_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx = browser.new_context(viewport={'width': 960, 'height': 540})
    ctx.add_init_script(perf.seed_script(layers={'space': False, 'base': 'osm', 'contours': True,
                                                 'terrain': False, 'satelliteMode': 'sentinel'}))
    state = {'fail': False}

    def handler(route, request):
        u = request.url
        if any(k in u for k in ['terrarium', 'mapterhorn', 'hotosm', 'cop-dem']):
            if state['fail']:
                route.fulfill(status=500, body=b'no', headers={'Access-Control-Allow-Origin': '*'})
            else:
                route.fulfill(status=200, body=perf.MOCK_DEM['p256'], content_type='image/png',
                              headers={'Access-Control-Allow-Origin': '*'})
        elif '127.0.0.1' in u:
            route.continue_()
        elif 'eox.at' in u or 'arcgisonline' in u:
            route.fulfill(status=200, body=perf.MOCK_DEM['jpg'], content_type='image/jpeg',
                          headers={'Access-Control-Allow-Origin': '*'})
        elif 'openstreetmap.org' in u:
            route.fulfill(status=204, body=b'')
        else:
            route.abort()

    ctx.route('**/*', handler)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url, wait_until='commit')
    page.wait_for_function("typeof atlasReady !== 'undefined'", timeout=30000)
    page.evaluate('atlasReady')
    page.evaluate("map.jumpTo({center:[42.45,43.35],zoom:10,pitch:0,bearing:0})")
    page.wait_for_function("contourActive && contourLastCount > 0 && !!contourBlobUrl", timeout=20000)
    before = page.evaluate("""async () => {
      const text = await fetch(contourBlobUrl).then(r => r.text());
      const s = window.__perfSnapshot().contours;
      return {blob: contourBlobUrl, key: contourLastKey, count: contourLastCount, text, failed: s.failed, applied: s.applied};
    }""")
    state['fail'] = True
    page.evaluate("map.jumpTo({center:[80,45],zoom:10,pitch:0,bearing:0})")
    page.wait_for_function("window.__perfSnapshot().contours.failed > " + str(before['failed']), timeout=20000)
    failed = page.evaluate("""async before => {
      const s = window.__perfSnapshot().contours;
      const text = contourBlobUrl ? await fetch(contourBlobUrl).then(r => r.text()).catch(() => '') : '';
      return {blob: contourBlobUrl, key: contourLastKey, count: contourLastCount, failed: s.failed,
              applied: s.applied, sameBlob: contourBlobUrl === before.blob, textSame: text === before.text};
    }""", before)
    assert failed['sameBlob'] and failed['textSame'], failed
    assert failed['key'] == before['key'] and failed['count'] == before['count'], failed
    assert failed['applied'] == before['applied'], failed
    state['fail'] = False
    page.evaluate("void updateContours()")
    page.wait_for_function("window.__perfSnapshot().contours.applied > " + str(before['applied']), timeout=20000)
    after = page.evaluate("""async before => {
      const s = window.__perfSnapshot().contours;
      const parsed = await fetch(contourBlobUrl).then(r => r.json());
      return {blob: contourBlobUrl, count: contourLastCount, features: parsed.features.length,
              applied: s.applied, failed: s.failed, changed: contourBlobUrl !== before.blob};
    }""", before)
    assert after['changed'] and after['count'] > 0, after
    assert after['features'] == after['count'] and after['failed'] == before['failed'] + 1, after
    assert not errors, errors
    browser.close()


def network_adaptation_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    layers = {'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
              'terrain': False, 'contours': False}
    probe = r"""async delay => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const realFetch = window.fetch;
      window.__perfTestDelay = delay;
      window.fetch = function(input, init) {
        const u = String(input && input.url ? input.url : input);
        if (!u.includes('__perf_test_tile')) return realFetch.apply(this, arguments);
        return new Promise((resolve, reject) => {
          let done = false, timer = 0;
          const signal = init?.signal;
          const finish = (ok, value) => {
            if (done) return; done = true;
            clearTimeout(timer); signal?.removeEventListener('abort', onAbort);
            if (ok) resolve(value); else reject(value);
          };
          const onAbort = () => finish(false, signal.reason || new DOMException('Aborted', 'AbortError'));
          timer = setTimeout(() => finish(true, new Response(new Uint8Array(16), {status: 200})), window.__perfTestDelay);
          if (signal?.aborted) return onAbort();
          signal?.addEventListener('abort', onAbort, {once: true});
        });
      };
      stopWarmup(); stopForecast(); window.__perfReset();
      const sig = new AbortController().signal;
      const first = [];
      for (let i = 0; i < 8; i++) first.push(queueTile('https://perf.test/__perf_test_tile/100/' + i, '9/' + (100 + i) + '/180', sig, 'high'));
      await Promise.all(first);
      const net = window.__perfSnapshot().network;
      window.__perfReset();
      const second = [];
      for (let i = 0; i < 24; i++) second.push(queueTile('https://perf.test/__perf_test_tile/200/' + i, '9/' + (200 + i) + '/180', sig, 'auto'));
      await wait(25);
      const during = window.__perfSnapshot();
      await Promise.all(second);
      window.fetch = realFetch;
      return {net, slow: during.network.slow, activeMax: during.queue.maxActive,
              activeNow: during.queue.active, allowed: during.network.speculativeAllowed};
    }"""
    for delay, expect_slow in ((240, True), (0, False)):
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(), layers=layers,
            options={'graphicsQuality': 'medium', 'startup': 'don'}, viewport=(960, 540))
        perf.wait_ready_idle(page)
        res = page.evaluate(probe, delay)
        assert not errors, errors
        assert res['net']['slow'] is expect_slow and res['slow'] is expect_slow, (delay, res)
        assert res['net']['samples'] >= 6, (delay, res)
        assert res['net']['rasterMs'] > 0, (delay, res)
        if expect_slow:
            assert res['net']['rasterMs'] >= 180 and 12 <= res['activeMax'] <= 16, (delay, res)
            assert res['allowed'] is False, (delay, res)
        else:
            assert res['net']['rasterMs'] < 120 and res['activeMax'] > 16, (delay, res)
            assert res['allowed'] is True, (delay, res)
            page.evaluate("() => { if (typeof resetNetworkState === 'function') resetNetworkState(); }")
            guards = page.evaluate("""() => {
              const out = {};
              Object.defineProperty(navigator, 'connection', {configurable: true, value: {saveData: true, effectiveType: '4g'}});
              out.saveData = isSpeculationAllowed();
              Object.defineProperty(navigator, 'connection', {configurable: true, value: {saveData: false, effectiveType: '2g'}});
              out.twoG = isSpeculationAllowed();
              Object.defineProperty(navigator, 'connection', {configurable: true, value: {saveData: false, effectiveType: '4g'}});
              out.fast = isSpeculationAllowed();
              return out;
            }""")
            assert guards == {'saveData': False, 'twoG': False, 'fast': True}, guards
        ctx.close()
    browser.close()


def network_stability_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(
        browser, url, perf.Recorder(),
        layers={'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
                'terrain': False, 'contours': False}, viewport=(960, 540))
    perf.wait_ready_idle(page)
    result = page.evaluate("""() => {
      stopWarmup(); stopForecast();
      const results = [];
      for (const [slow, fast] of [['dem', 'raster'], ['raster', 'dem']]) {
        resetNetworkState();
        const burst = (kind, ms, count = 8) => {
          for (let i = 0; i < count; ++i) recordNetworkSample(kind, ms);
          return networkSnapshot().slow;
        };
        results.push([burst(slow, 270), burst(fast, 25), burst(slow, 270),
                      burst(slow, 25, 4), burst(slow, 270, 4), burst(slow, 25)]);
      }
      return results;
    }""")
    assert result == [[True, True, True, True, True, False]] * 2, result
    stale = page.evaluate("""() => {
      resetNetworkState();
      for (let i = 0; i < 8; ++i) recordNetworkSample('dem', 280);
      const now = performance.now.bind(performance);
      performance.now = () => now() + 30000;
      try {
        for (let i = 0; i < 8; ++i) recordNetworkSample('raster', 25);
        return networkSnapshot().slow;
      } finally { delete performance.now; }
    }""")
    assert not stale, 'An inactive DEM source must not keep raster throttled'
    forecasts = page.evaluate("""() => {
      map.jumpTo({center:[40,50], zoom:10});
      stopForecast();
      for (let i=0;i<8;i++) recordNetworkSample('raster',350);
      ringZoom=true;lastZoom=9;lastZoomTime=performance.now()-100;
      map.fire('zoom');
      const count=predictions.size;
      stopForecast();ringZoom=false;
      return count
    }""")
    assert forecasts == 0, 'Slow connections must not start another predictive download'
    assert not errors, errors
    browser.close()


def zoom_queue_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(
        browser, url, perf.Recorder(),
        layers={'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
                'terrain': False, 'contours': False}, viewport=(960, 540))
    perf.wait_ready_idle(page)
    result = page.evaluate("""async () => {
      stopWarmup(); stopForecast(); window.__perfReset();
      const p = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
      const key = offset => [8, Math.floor(p.x * 256) + offset, Math.floor(p.y * 256)].join('/');
      const seen = [], realFetch = window.fetch;
      window.fetch = async (url, options) => {
        seen.push(url);
        if (url === 'active') return new Promise((_, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason), {once: true});
        });
        return new Response(new Uint8Array(32), {status: url === 'failure' ? 500 : 200});
      };
      ringZoom = true; zoomSpeed = 4;
      const ac = new AbortController(), signal = new AbortController().signal;
      // At 5 levels/s a 300 ms download cannot finish on the current level.
      resetNetworkState();
      for(let i=0;i<8;i++)recordNetworkSample('raster',300);
      zoomSpeed=5;
      const near=key(p.x*256%1<.5?-1:1);
      const shortLived=queueTile('intermediate',near,ac.signal,'auto').catch(e=>e.name);
      const stale = queueTile('stale', key(3), ac.signal, 'auto').catch(e => e.name);
      const edge = queueTile('edge', key(4), signal, 'auto');
      const focus = queueTile('focus', key(0), signal, 'auto');
      const urgent = queueTile('urgent', key(5), signal, 'high');
      const shared = readTile(key(6), signal, 'auto', true);
      const promoted = readTile(key(6), signal, 'high', true);
      reservePut('hd', key(7), new Uint8Array(27).buffer);
      const cached = await readHD(key(7), signal, 'auto');
      await Promise.resolve();
      const during = seen.slice();
      ac.abort();
      ringZoom = false; zoomSpeed = 0;
      map.fire('render');
      await Promise.resolve();
      const settled = seen.slice();
      await Promise.all([focus, urgent, shared, promoted, edge]);
      const active = new AbortController();
      const request = queueTile('active', key(1), active.signal, 'auto').catch(e => e.name);
      await Promise.resolve();
      active.abort();
      const cancelled = await request;
      const failure = await queueTile('failure', key(1), signal, 'auto').catch(e => e.message);
      window.fetch = realFetch;
      return {during, settled, cached: cached.byteLength, shortLived:await shortLived, aborted: await stale, cancelled, failure,
              queue: window.__perfSnapshot().queue};
    }""")
    assert not errors, errors
    assert result['shortLived']=='AbortError' and 'intermediate' not in result['during'], result
    assert result['during'][0] == 'focus' and 'urgent' in result['during'], result
    assert len(result['during']) == 3 and 'edge' not in result['during'] and 'stale' not in result['during'], result
    assert result['settled'] == [*result['during'], 'edge'], result
    assert result['cached'] == 27 and result['aborted'] == result['cancelled'] == 'AbortError', result
    assert '500' in result['failure'], result
    q = result['queue']
    assert q['abortedBeforeStart'] == 2 and q['abortedActive'] == q['failed'] == 1, q
    assert q['aborted'] == 3 and q['started'] == 6 and q['completed'] == 4, q
    assert q['queued'] == q['active'] == q['high'] == q['auto'] == 0, q
    browser.close()


def mode_switch_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(
        browser, url, perf.Recorder(),
        layers={'space': False, 'base': 'satellite', 'satelliteMode': 'esri', 'modeVersion': 2,
                'terrain': False, 'contours': False},
        options={'graphicsQuality': 'medium', 'startup': 'don'}, viewport=(960, 540),
        extra_init=perf.delay_init(80) + ESRI_COUNT_INIT)
    perf.wait_ready_idle(page)
    page.evaluate(SETTLE_JS, {'center': [37.6, 55.75], 'zoom': 9.0})
    res = page.evaluate("""async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      if (typeof resetNetworkState === 'function') resetNetworkState();
      stopWarmup(); stopForecast(); window.__perfReset();
      reserveClear('hd'); reserveClear('satellite'); recentVisible.clear();
      window.__hostCalls.esri = 0;
      map.easeTo({center: [38.8, 55.75], zoom: 9.0, duration: 300, easing: t => t});
      const t0 = performance.now();
      let active = false;
      while (performance.now() - t0 < 2000) {
        if (warmController && warmController.provider === 'hd' && warmController.mode === 'forecast') { active = true; break; }
        await wait(15);
      }
      const before = window.__hostCalls.esri;
      setSatelliteMode('sentinel');
      await wait(80);
      const after = window.__hostCalls.esri;
      await wait(320);
      return {active, before, after, later: window.__hostCalls.esri,
              providerAfter: warmController?.provider || null, mode: satelliteMode()};
    }""")
    assert not errors, errors
    assert res['active'] and res['mode'] == 'sentinel', res
    assert res['after'] == res['before'] and res['later'] == res['before'], res
    assert res['providerAfter'] != 'hd', res
    browser.close()


def guard_midpass_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    for guard in ('hidden', 'saveData'):
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(),
            layers={'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
                    'terrain': False, 'contours': False},
            options={'graphicsQuality': 'medium', 'startup': 'don'}, viewport=(960, 540),
            extra_init=perf.delay_init(90))
        perf.wait_ready_idle(page)
        page.evaluate(SETTLE_JS, {'center': [37.6, 55.75], 'zoom': 9.0})
        res = page.evaluate("""async guard => {
          const wait = ms => new Promise(r => setTimeout(r, ms));
          if (typeof resetNetworkState === 'function') resetNetworkState();
          stopWarmup(); stopForecast(); window.__perfReset();
          reserveClear('satellite'); reserveClear('hd'); recentVisible.clear();
          map.easeTo({center: [38.8, 55.75], zoom: 9.0, duration: 260, easing: t => t});
          const t0 = performance.now();
          let active = false;
          while (performance.now() - t0 < 1800) {
            if (warmController && warmController.mode === 'forecast') { active = true; break; }
            await wait(10);
          }
          const before = window.__perfSnapshot().prefetch;
          if (guard === 'hidden') {
            Object.defineProperty(document, 'hidden', {configurable: true, get: () => true});
            document.dispatchEvent(new Event('visibilitychange'));
          } else {
            const conn = navigator.connection;
            Object.defineProperty(conn, 'saveData', {configurable: true, get: () => true});
            conn.dispatchEvent(new Event('change'));
          }
          await wait(170);
          if (typeof stopWarmup === 'function') stopWarmup();
          const snap = window.__perfSnapshot();
          return {active, abortedDelta: snap.prefetch.aborted - before.aborted,
                  beforeStored: before.stored, afterStored: snap.prefetch.stored,
                  controller: !!warmController, allowed: snap.network.speculativeAllowed};
        }""", guard)
        assert not errors, errors
        assert res['active'], (guard, res)
        assert res['abortedDelta'] >= 1 and not res['controller'], (guard, res)
        assert res['afterStored'] == res['beforeStored'] and res['allowed'] is False, (guard, res)
        ctx.close()
    browser.close()


def throttle_frame_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(
        browser, url, perf.Recorder(),
        layers={'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
                'terrain': False, 'contours': False},
        options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(960, 540))
    perf.wait_ready_idle(page)
    res = page.evaluate("""async () => {
      stopWarmup(); stopForecast(); resetPrefetchState();
      reserveClear('satellite'); reserveClear('hd'); recentVisible.clear();
      reservePut('satellite', 'TT1', new Uint8Array(100).buffer, 'warm');
      reservePut('satellite', 'TT2', new Uint8Array(100).buffer, 'warm');
      const throttled = prefetchThrottled();
      reservePut('satellite', 'TT1', new Uint8Array(100).buffer, 'warm');
      const s1 = window.__perfSnapshot().prefetch;
      reserveGet('satellite', 'TT1'); consumePrefetch('satellite', 'TT1');
      const s2 = window.__perfSnapshot().prefetch;
      await clearTileCache();
      const s3 = window.__perfSnapshot().prefetch;
      const unthrottled = !prefetchThrottled();
      frameMs = 120;
      let lowOk = false;
      try {
        const buf = await queueTile('/data/sentinel/5/19/10.jpg', '9/150/180', new AbortController().signal, 'low');
        lowOk = !!buf.byteLength;
      } catch {}
      cameraMotion.has = true; cameraMotion.x = 0.6; cameraMotion.y = 0.32; cameraMotion.zoom = 9;
      cameraMotion.vx = 0.01; cameraMotion.vy = 0; cameraMotion.vz = 0; cameraMotion.dirX = 0.01; cameraMotion.dirY = 0;
      cameraMotion.lastT = performance.now() - 1000; cameraMotion.lastMoveT = performance.now() - 1000;
      sampleCameraMotion(0);
      const staleCleared = !cameraMotion.vx && !cameraMotion.vy && !cameraMotion.vz && cameraMotion.has;
      const predAfterPause = predictTarget(.4, false);
      map.fire('rotatestart');
      const predDuringRotate = predictTarget(.4, false);
      map.fire('rotateend');
      return {throttled, s1, s2, s3, unthrottled, lowOk, staleCleared, predAfterPause, predDuringRotate};
    }""")
    assert not errors, errors
    assert res['throttled'] is True and res['s1']['stored'] == 2 and res['s1']['consumed'] == 0, res
    assert res['s2']['consumed'] == 0 and res['s2']['stored'] == 2, res
    assert res['unthrottled'] and res['s3']['stored'] == 0 and res['s3']['consumed'] == 0, res
    assert res['lowOk'], res
    assert res['staleCleared'] and res['predAfterPause'] is None and res['predDuringRotate'] is None, res
    browser.close()


FLOWS = {
    'snapshot_shape': snapshot_shape,
    'predictive_prefetch_flow': predictive_prefetch_flow,
    'dem_priority_flow': dem_priority_flow,
    'contours_atomic_flow': contours_atomic_flow,
    'network_adaptation_flow': network_adaptation_flow,
    'network_stability_flow': network_stability_flow,
    'zoom_queue_flow': zoom_queue_flow,
    'mode_switch_flow': mode_switch_flow,
    'guard_midpass_flow': guard_midpass_flow,
    'throttle_frame_flow': throttle_frame_flow,
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    args = ap.parse_args()
    if args.only and args.only not in FLOWS:
        raise SystemExit('Unknown flow: ' + args.only)
    srv, port = perf.start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    try:
        with sync_playwright() as pw:
            for name, flow in FLOWS.items():
                if args.only and args.only != name:
                    continue
                print(name + '...', flush=True)
                flow(pw, url)
    finally:
        srv.shutdown()
    print('Optimization checks OK')


if __name__ == '__main__':
    main()
