"""Paper map export checks: dialog, live preview, overflow composition and PNG export."""
import perf
from playwright.sync_api import sync_playwright

PREVIEW_STATS_JS = r"""() => {
  const c = document.getElementById('mapExportPreview');
  const g = c.getContext('2d');
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let n = 0, sum = 0, sum2 = 0, transparent = 0;
  const colors = new Set();
  let hash = 2166136261;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2], a = d[i + 3];
    if (a < 8) transparent++;
    const lum = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    sum += lum; sum2 += lum * lum; n++;
    colors.add(((r >> 4) << 8) | ((gg >> 4) << 4) | (b >> 4));
    hash = Math.imul(hash ^ r, 16777619) >>> 0;
    hash = Math.imul(hash ^ gg, 16777619) >>> 0;
    hash = Math.imul(hash ^ b, 16777619) >>> 0;
    hash = Math.imul(hash ^ a, 16777619) >>> 0;
  }
  const mean = sum / n;
  return {
    width: c.width, height: c.height, mean,
    variance: Math.max(0, sum2 / n - mean * mean),
    colors: colors.size, transparent, hash
  };
}"""

EXPORT_INFO_JS = r"""async () => {
  const blob = await MapExport.exportBlob();
  const buf = new Uint8Array(await blob.arrayBuffer());
  const dv = new DataView(buf.buffer);
  return {
    type: blob.type, size: blob.size, sig: Array.from(buf.slice(0, 8)),
    width: dv.getUint32(16), height: dv.getUint32(20)
  };
}"""


def png_size(data):
    assert data[:8] == b'\x89PNG\r\n\x1a\n', data[:16]
    return int.from_bytes(data[16:20], 'big'), int.from_bytes(data[20:24], 'big')


def stats(page):
    return page.evaluate(PREVIEW_STATS_JS)


def wait_preview(page):
    page.wait_for_function(
        """() => {
          const c = document.getElementById('mapExportPreview');
          const l = document.getElementById('mapExportLoading');
          return c && c.width > 0 && c.height > 0 && l && l.hidden;
        }""",
        timeout=15000,
    )
    page.wait_for_timeout(60)


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(
        browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(), library=[],
        layers={'space': False, 'terrain': False, 'contours': False}, viewport=(1280, 720))
    p.set_default_timeout(15000)
    p.evaluate('atlasReady')
    assert p.evaluate("!!document.getElementById('mapExportDialog') && !document.getElementById('mapExportDialog').open")
    # Let mocked raster tiles paint before the first capture.
    p.evaluate("""() => new Promise(r => {
      if (map.loaded()) return r();
      const t = setTimeout(r, 4000);
      map.once('idle', () => { clearTimeout(t); r(); });
    })""")

    p.evaluate('MapExport.open()')
    p.locator('#mapExportDialog[open]').wait_for(state='visible')
    wait_preview(p)

    assert p.evaluate("document.getElementById('mapExportDialog').tagName") == 'DIALOG'
    formats = p.eval_on_selector_all('#mapExportFormat option', 'els => els.map(e => e.value)')
    assert formats == ['A3', 'A4', 'A5', 'Letter'], formats
    for sel in ('#mapExportOrientation', '#mapExportDpi', '#mapExportTitle', '#mapExportSubtitle',
                '#mapExportAuthor', '#mapExportPaper', '#mapExportMargin', '#mapExportBorder',
                '#mapExportLegend', '#mapExportScale', '#mapExportNorth',
                '#mapExportOverflow', '#mapExportOverflowOffset'):
        assert p.locator(sel).count() == 1, sel
    orient = p.eval_on_selector_all('#mapExportOrientation option', 'els => els.map(e => e.value)')
    assert orient == ['portrait', 'landscape'], orient
    dpi = p.eval_on_selector_all('#mapExportDpi option', 'els => els.map(e => e.value)')
    assert dpi == ['150', '300'], dpi
    for sel in ('#mapExportClose', '#mapExportCancel', '#mapExportDownload', '#mapExportRefresh'):
        assert p.get_attribute(sel, 'type') == 'button', sel
    # Accessibility: every control has a label or accessible name.
    assert p.evaluate("""() => [...document.querySelectorAll('#mapExportDialog input, #mapExportDialog select, #mapExportDialog button')]
        .every(el => el.getAttribute('aria-label') || el.labels?.length || el.textContent.trim())""")

    assert p.locator('#mapExportAttribution').count() == 0
    assert 'личного использования' in p.inner_text('#mapExportNotice')
    assert p.evaluate("MapExport.snapshotInfo().metersPerPixel > 0")
    st = p.evaluate('MapExport.state()')
    assert (st['format'], st['orientation'], st['dpi']) == ('A4', 'portrait', 300), st
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['ready'] and info['width'] > 0 and info['height'] > 0, info
    assert info['blankRatio'] < 0.95, info
    s0 = stats(p)
    assert s0['transparent'] == 0, s0
    assert s0['colors'] >= 20, s0
    assert s0['variance'] > 150, s0

    # Live preview updates on every setting change.
    p.select_option('#mapExportFormat', 'A3')
    s1 = stats(p)
    assert s1['hash'] != s0['hash'], 'format change must redraw preview'
    p.select_option('#mapExportOrientation', 'landscape')
    s2 = stats(p)
    assert s2['width'] > s2['height'], s2
    assert s2['hash'] != s1['hash'], 'orientation change must redraw preview'
    p.fill('#mapExportTitle', 'Окрестности озера')
    s3 = stats(p)
    assert s3['hash'] != s2['hash'], 'title change must redraw preview'
    hash = s3['hash']
    for sel, val in (('#mapExportSubtitle', 'Тестовая композиция'), ('#mapExportAuthor', 'GeoLoom · 2026')):
        p.fill(sel, val)
        cur = stats(p)['hash']
        assert cur != hash, sel
        hash = cur
    p.evaluate("""() => {
      const el = document.getElementById('mapExportPaper');
      el.value = '#dbe7f0';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    cur = stats(p)['hash']
    assert cur != hash, 'paper color must redraw preview'
    hash = cur
    p.evaluate("""() => {
      const el = document.getElementById('mapExportMargin');
      el.value = '18';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    cur = stats(p)['hash']
    assert cur != hash, 'margin must redraw preview'
    assert p.evaluate('MapExport.state().margin') == 18
    hash = cur

    for sel in ('#mapExportBorder', '#mapExportLegend', '#mapExportScale', '#mapExportNorth'):
        p.uncheck(sel)
        off_hash = stats(p)['hash']
        assert off_hash != hash, sel + ' off must redraw preview'
        p.check(sel)
        on_hash = stats(p)['hash']
        assert on_hash != off_hash, sel + ' on must redraw preview'
        hash = on_hash

    # Decorative overflow: toggle and offset slider both change composition.
    p.check('#mapExportOverflow')
    ov = stats(p)['hash']
    assert ov != hash, 'overflow must redraw preview'
    assert p.evaluate('MapExport.state().overflow') is True
    p.evaluate("""() => {
      const el = document.getElementById('mapExportOverflowOffset');
      el.value = '20';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    ov2 = stats(p)['hash']
    assert ov2 != ov, 'overflow offset must redraw preview'
    assert p.evaluate('MapExport.state().overflowOffset') == 20
    assert p.inner_text('#mapExportOverflowOffsetOut') == '20 мм'

    # WorldCover legend switches to the 11-class legend.
    p.evaluate("preferences.worldcover=true;applyLayers();MapExport.open()")
    assert 'WorldCover' in p.evaluate("MapExport.snapshotInfo().credits")
    wc_hash = stats(p)['hash']
    assert wc_hash != ov2, 'WorldCover legend must change preview'
    assert p.evaluate('coverClasses.length === 11')
    p.evaluate("preferences.worldcover=false;applyLayers();MapExport.open()")
    assert 'WorldCover' not in p.evaluate("MapExport.snapshotInfo().credits")

    # Persisted state uses validated JSON.
    stored = p.evaluate("JSON.parse(localStorage.getItem('geo.mapExport'))")
    assert stored['format'] == 'A3' and stored['orientation'] == 'landscape'
    assert stored['title'] == 'Окрестности озера' and stored['paper'] == '#dbe7f0'
    assert stored['overflow'] is True and stored['overflowOffset'] == 20

    # Export A3 landscape at 150 DPI: PNG signature and exact dimensions.
    p.select_option('#mapExportFormat', 'A3')
    p.select_option('#mapExportOrientation', 'landscape')
    p.select_option('#mapExportDpi', '150')
    res = p.evaluate(EXPORT_INFO_JS)
    assert res['type'] == 'image/png', res
    assert res['sig'] == [137, 80, 78, 71, 13, 10, 26, 10], res
    assert (res['width'], res['height']) == (2480, 1754), res
    assert res['size'] > 20000, res

    # Download button produces a valid named PNG.
    with p.expect_download(timeout=30000) as dl:
        p.click('#mapExportDownload')
    download = dl.value
    assert download.suggested_filename == 'geoloom-map-A3-landscape.png', download.suggested_filename
    with open(download.path(), 'rb') as fh:
        data = fh.read()
    assert png_size(data) == (2480, 1754)

    # Settings changed during encoding cannot rename an already rendered file.
    with p.expect_download(timeout=30000) as delayed:
        p.evaluate('''() => {
          $('mapExportDownload').click();
          $('mapExportFormat').value='Letter';
          $('mapExportFormat').dispatchEvent(new Event('change'));
        }''')
    assert delayed.value.suggested_filename == 'geoloom-map-A3-landscape.png'
    # 300 DPI works on a compact format (A5 portrait: 1748×2480 px).
    p.select_option('#mapExportFormat', 'A5')
    p.select_option('#mapExportOrientation', 'portrait')
    p.select_option('#mapExportDpi', '300')
    res = p.evaluate(EXPORT_INFO_JS)
    assert (res['width'], res['height']) == (1748, 2480), res
    assert res['sig'] == [137, 80, 78, 71, 13, 10, 26, 10], res

    # Close releases preview canvas; repeated open calls stay safe; Esc closes the native dialog.
    p.evaluate('MapExport.close()')
    p.wait_for_function("!document.getElementById('mapExportDialog').open")
    p.wait_for_function("document.getElementById('mapExportPreview').width === 0 && document.getElementById('mapExportPreview').height === 0")
    p.evaluate("MapExport.open(); MapExport.open()")
    p.locator('#mapExportDialog[open]').wait_for(state='visible')
    wait_preview(p)
    assert stats(p)['colors'] >= 20
    # A new capture invalidates the previous frame synchronously.
    assert p.evaluate('''async () => {
      const loaded=map.loaded, get=map.getCanvas;
      map.loaded=()=>false;
      const task=MapExport.open();
      const pending=!MapExport.snapshotInfo().ready && $('mapExportDownload').disabled;
      const blocked=await MapExport.exportBlob().then(()=>false,()=>true);
      map.loaded=loaded;
      await task;
      map.getCanvas=()=>null;
      try{await MapExport.open()}finally{map.getCanvas=get}
      return pending && blocked && !MapExport.snapshotInfo().ready &&
        $('mapExportDownload').disabled && await MapExport.exportBlob().then(()=>false,()=>true)
    }''')
    p.evaluate('MapExport.open()')
    wait_preview(p)
    # Narrow viewport stacks settings above preview without overlap.
    p.set_viewport_size({'width': 640, 'height': 800})
    p.wait_for_timeout(80)
    geom = p.evaluate("""() => {
      const s = document.getElementById('mapExportSettings').getBoundingClientRect();
      const r = document.querySelector('#mapExportDialog .mx-preview').getBoundingClientRect();
      const d = document.getElementById('mapExportDialog').getBoundingClientRect();
      return {sBottom: s.bottom, pTop: r.top, dialogW: d.width};
    }""")
    assert geom['pTop'] >= geom['sBottom'] - 1, geom
    assert geom['dialogW'] <= 640, geom
    p.set_viewport_size({'width': 1280, 'height': 720})
    p.keyboard.press('Escape')
    p.wait_for_function("!document.getElementById('mapExportDialog').open")
    p.wait_for_function("document.getElementById('mapExportPreview').width === 0")

    # Invalid stored values are sanitized and cannot pollute prototypes.
    p.evaluate(r"""() => localStorage.setItem('geo.mapExport', '{"format":"B0","orientation":"diagonal","dpi":9999,"title":"A\\u0000B","paper":"red","margin":999,"border":"yes","overflow":1,"overflowOffset":-50,"__proto__":{"polluted":"x"}}')""")
    p.reload()
    p.evaluate('atlasReady')
    assert p.evaluate("({}).polluted === undefined")
    p.evaluate('MapExport.open()')
    p.locator('#mapExportDialog[open]').wait_for(state='visible')
    st = p.evaluate('MapExport.state()')
    assert (st['format'], st['orientation'], st['dpi']) == ('A4', 'portrait', 300), st
    assert st['title'] == 'A B' and st['paper'] == '#f5f0e3', st
    assert st['margin'] == 30 and st['overflowOffset'] == 0, st
    assert st['border'] is True and st['overflow'] is False, st
    assert len(st['subtitle']) == 0 and len(st['author']) == 0
    p.evaluate('MapExport.close()')

    assert not errors, errors
    ctx.close()
    browser.close()
    print('map export OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
