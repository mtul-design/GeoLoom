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
        extra_init=perf.delay_init(180) + ESRI_COUNT_INIT)
    perf.wait_ready_idle(page)
    page.evaluate(SETTLE_JS, {'center': [37.6, 55.75], 'zoom': 9.0})
    page.evaluate("() => { window.__perfReset(); window.__hostCalls.esri = 0; window.__hostCalls.eox = 0; }")
    state = page.evaluate("""async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      map.easeTo({center: [39.2, 55.75], zoom: 9.0, duration: 450, easing: t => t});
      await new Promise(r => map.once('moveend', r));
      await wait(190);
      const during = {active: !!warmController, mode: warmController?.mode || null};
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


FLOWS = {
    'snapshot_shape': snapshot_shape,
    'predictive_prefetch_flow': predictive_prefetch_flow,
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
