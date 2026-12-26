"""Stage 1: RAM reserve byte budgets, LRU order, copy-on-read and hidden guard."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import perf
from playwright.sync_api import sync_playwright


def main():
    perf.mock_assets()
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            rec = perf.Recorder()
            ctx, page, errors = perf.open_page(
                browser, f'http://127.0.0.1:{port}/index.html', rec,
                layers={'space': False, 'base': 'satellite', 'satelliteMode': 'sentinel',
                        'terrain': False, 'contours': False},
                options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(960, 540))
            perf.wait_ready_idle(page)
            page.evaluate("""() => {
              if (typeof stopWarmup === 'function') stopWarmup();
              if (typeof stopForecast === 'function') stopForecast();
            }""")
            requests_before = rec.count(lambda r: r['kind'] == 'raster')
            out = page.evaluate("""async () => {
              const result = {};
              const checkKind = kind => {
                const limit = reserveLimits(kind).bytes;
                const map = kind === 'hd' ? hdReserve : reserve;
                const unit = Math.max(1, Math.floor(limit / 4));
                const put = (key, size = unit) => reservePut(kind, key, new Uint8Array(size).buffer);
                reserveClear(kind);
                for (const key of ['L1', 'L2', 'L3', 'L4']) {
                  if (!put(key)) return {error: 'initial put failed: ' + key};
                }
                const touched = reserveGet(kind, 'L1');
                const ok5 = put('L5');
                const keys = [...map.keys()];
                const sizeAtLimit = map.size;
                const usedAtLimit = reserveUsedBytes(kind);
                const overRejected = reservePut(kind, 'BIG', new ArrayBuffer(limit + 1)) === false;
                const snap = window.__perfSnapshot().cache;
                return {
                  limit, sizeAtLimit, usedAtLimit, keys, ok5, overRejected,
                  touched: !!touched, usedAfter: reserveUsedBytes(kind), sizeAfter: map.size,
                  evictions: kind === 'hd' ? snap.hdReserveEvictions : snap.reserveEvictions,
                  snapLimit: kind === 'hd' ? snap.hdReserveLimitBytes : snap.reserveLimitBytes,
                  snapUsed: kind === 'hd' ? snap.hdReserveBytes : snap.reserveBytes
                };
              };
              result.sat = checkKind('satellite');
              result.hd = checkKind('hd');
              reserveClear('hd');
              const key = '15/12000/13000';
              const raw = new Uint8Array(2048);
              raw.fill(7);
              const stored = reservePut('hd', key, raw.buffer);
              const hitsBefore = window.__perfSnapshot().cache.hdReserveHits;
              const a = await readHD(key, new AbortController().signal, 'auto');
              const b = await readHD(key, new AbortController().signal, 'auto');
              const snap = window.__perfSnapshot().cache;
              result.hit = {
                stored, a: a.byteLength, b: b.byteLength, distinct: a !== b, first: new Uint8Array(a)[0],
                kept: hdReserve.has(key) && hdReserve.get(key).byteLength === raw.byteLength,
                hits: snap.hdReserveHits - hitsBefore, snapLimit: snap.hdReserveLimitBytes,
                snapUsed: snap.hdReserveBytes
              };
              reserveClear('satellite');
              reserveClear('hd');
              if (typeof stopWarmup === 'function') stopWarmup();
              window.__perfReset();
              Object.defineProperty(document, 'hidden', {configurable: true, get: () => true});
              map.fire('idle');
              await new Promise(r => setTimeout(r, 280));
              const hidden = window.__perfSnapshot();
              result.hidden = {
                timer: warmTimer, controller: !!warmController,
                enqueued: hidden.queue.enqueued, reserve: reserve.size + hdReserve.size
              };
              return result;
            }""")
            assert not errors, errors
            for kind, expected_mb in (('sat', 8), ('hd', 12)):
                r = out[kind]
                assert 'error' not in r, (kind, r)
                assert r['limit'] == expected_mb * 1024 * 1024 and r['snapLimit'] == r['limit'], (kind, r)
                assert r['touched'] and r['ok5'], (kind, r)
                assert r['sizeAtLimit'] == 4 and r['keys'] == ['L3', 'L4', 'L1', 'L5'], (kind, r)
                assert r['overRejected'] and r['sizeAfter'] == 4, (kind, r)
                assert r['usedAtLimit'] <= r['limit'] and r['usedAfter'] == r['usedAtLimit'], (kind, r)
                assert r['snapUsed'] == r['usedAfter'] and r['evictions'] >= 1, (kind, r)
            hit = out['hit']
            assert hit['stored'] and hit['a'] == hit['b'] == 2048 and hit['distinct'] and hit['first'] == 7, hit
            assert hit['kept'] and hit['hits'] >= 2 and hit['snapUsed'] == 2048, hit
            assert hit['snapLimit'] == 12 * 1024 * 1024, hit
            hd_requests = rec.count(lambda r: r['kind'] == 'raster') - requests_before
            assert hd_requests == 0, ('reserve hit made a network request', hd_requests)
            assert out['hidden'] == {'timer': 0, 'controller': False, 'enqueued': 0, 'reserve': 0}, out['hidden']
            browser.close()
    finally:
        srv.shutdown()
    print('Cache budget checks OK')


if __name__ == '__main__':
    main()
