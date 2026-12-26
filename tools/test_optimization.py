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


FLOWS = {
    'snapshot_shape': snapshot_shape,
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
