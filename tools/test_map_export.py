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

EXPORT_HASH_JS = r"""async () => {
  const blob = await MapExport.exportBlob();
  const buf = new Uint8Array(await blob.arrayBuffer());
  let hash = 2166136261;
  for (let i = 0; i < buf.length; i++) hash = Math.imul(hash ^ buf[i], 16777619) >>> 0;
  return {size: buf.length, hash};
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


def set_camera(page, mode):
    page.select_option('#mapExportCamera', mode)
    page.wait_for_function(
        """(mode) => {
          const l = document.getElementById('mapExportLoading');
          const info = MapExport.snapshotInfo();
          return l && l.hidden && info.ready && info.camera === mode;
        }""",
        arg=mode,
        timeout=15000,
    )
    page.wait_for_timeout(80)


def set_range(page, selector, value):
    page.evaluate(
        """([sel, val]) => {
          const el = document.querySelector(sel);
          el.value = String(val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }""",
        [selector, value],
    )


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
    for sel in ('#mapExportStyle', '#mapExportCamera', '#mapExportShiftX', '#mapExportShiftY',
                '#mapExportMapScale', '#mapExportOrientation', '#mapExportDpi', '#mapExportTitle',
                '#mapExportSubtitle', '#mapExportAuthor', '#mapExportPaper', '#mapExportMargin',
                '#mapExportBorder', '#mapExportLegend', '#mapExportScale', '#mapExportNorth',
                '#mapExportOverflow', '#mapExportOverflowOffset'):
        assert p.locator(sel).count() == 1, sel
    orient = p.eval_on_selector_all('#mapExportOrientation option', 'els => els.map(e => e.value)')
    assert orient == ['portrait', 'landscape'], orient
    dpi = p.eval_on_selector_all('#mapExportDpi option', 'els => els.map(e => e.value)')
    assert dpi == ['150', '300'], dpi
    styles = p.eval_on_selector_all('#mapExportStyle option', 'els => els.map(e => e.value)')
    assert styles == ['modern', 'vintage', 'relief', 'classic', 'block3d', 'decorative', 'soviet'], styles
    style_labels = p.eval_on_selector_all('#mapExportStyle option', 'els => els.map(e => e.textContent.trim())')
    assert len(style_labels) >= 6 and all(style_labels)
    assert all(any('а' <= ch.lower() <= 'я' for ch in label) for label in style_labels), style_labels
    cameras = p.eval_on_selector_all('#mapExportCamera option', 'els => els.map(e => e.value)')
    assert cameras == ['top', 'tilt'], cameras
    camera_labels = p.eval_on_selector_all('#mapExportCamera option', 'els => els.map(e => e.textContent.trim())')
    assert camera_labels == ['Строго сверху вниз', 'Обычный вид камеры'], camera_labels
    assert 'обязательное правило' in p.inner_text('#mapExportNorthNote')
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

    # Defaults for new style/camera/composition fields and top-down relief info.
    st = p.evaluate('MapExport.state()')
    assert (st['style'], st['camera']) == ('modern', 'top'), st
    assert st['mapShiftX'] == 0 and st['mapShiftY'] == 0 and st['mapScale'] == 1, st
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['bearing'] == 0 and info['pitch'] == 0 and info['camera'] == 'top', info
    assert info['northUp'] is True and info['reliefActive'] is False, info
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'] is True and legend['grid'] is True, legend
    assert legend['gridLabel'] == 'Координатная сетка', legend
    assert legend['elevation'] and legend['elevation']['title'] == 'Высоты', legend
    assert len(legend['elevation']['ramp']) >= 4 and len(legend['elevation']['ticks']) >= 2, legend
    entry_labels = [row['label'] for row in legend['entries']]
    assert 'Координатная сетка' in entry_labels and 'Высоты' in entry_labels, entry_labels
    coord_labels = p.evaluate('MapExport.labels()')
    assert coord_labels and any(('°' in s or '′' in s) for s in coord_labels), coord_labels

    # All style presets switch preview, state and preset paper color.
    expected_papers = {
        'modern': '#f5f0e3', 'vintage': '#f1e7d0', 'relief': '#f3f7f4',
        'classic': '#fbf8ef', 'block3d': '#202428', 'decorative': '#f6eee0',
        'soviet': '#efe4c8',
    }
    style_hashes = set()
    for style, paper in expected_papers.items():
        p.select_option('#mapExportStyle', style)
        cur = stats(p)
        assert cur['hash'] not in style_hashes, 'each style preset must be visually distinct: ' + style
        style_hashes.add(cur['hash'])
        st = p.evaluate('MapExport.state()')
        assert st['style'] == style and st['paper'] == paper, (style, st)
        assert p.input_value('#mapExportStyle') == style and p.input_value('#mapExportPaper') == paper
    p.select_option('#mapExportStyle', 'modern')
    assert p.evaluate('MapExport.state().paper') == '#f5f0e3'
    before_paper = stats(p)['hash']
    p.evaluate("""() => {
      const el = document.getElementById('mapExportPaper');
      el.value = '#e8ddc4';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    assert p.evaluate('MapExport.state().paper') == '#e8ddc4'
    assert stats(p)['hash'] != before_paper, 'paper override must redraw preview'
    p.evaluate("""() => {
      const el = document.getElementById('mapExportPaper');
      el.value = '#f5f0e3';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")

    # North-up invariant and camera modes: top forces pitch 0, tilt keeps pitch, both force bearing 0.
    p.evaluate("""() => {
      const c = map.getCenter();
      map.jumpTo({center: [c.lng, c.lat], zoom: map.getZoom(), pitch: 38, bearing: 52});
    }""")
    p.evaluate("""() => new Promise(r => {
      const t = setTimeout(r, 600);
      if (map.loaded()) { clearTimeout(t); r(); }
      else map.once('idle', () => { clearTimeout(t); r(); });
    })""")
    p.evaluate('MapExport.open()')
    wait_preview(p)
    top_hash = stats(p)['hash']
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['ready'] and info['camera'] == 'top' and info['bearing'] == 0, info
    assert abs(info['pitch']) < 1e-6 and info['northUp'] is True, info
    cam = p.evaluate('({pitch: map.getPitch(), bearing: map.getBearing()})')
    assert abs(cam['pitch'] - 38) < 0.75 and abs(cam['bearing'] - 52) < 0.75, cam
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'] is True and legend['grid'] is True, legend
    assert legend['elevation'] and legend['elevation']['title'] == 'Высоты', legend
    coord_labels = p.evaluate('MapExport.labels()')
    assert coord_labels and any(('°' in s or '′' in s) for s in coord_labels), coord_labels

    set_camera(p, 'tilt')
    tilt_hash = stats(p)['hash']
    assert tilt_hash != top_hash, 'tilt camera must change preview'
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['camera'] == 'tilt' and info['bearing'] == 0, info
    assert abs(info['pitch'] - 38) < 0.75, info
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'] is False and legend['elevation'] is None and legend['labels'] == [], legend
    assert not p.evaluate('MapExport.labels()')
    cam = p.evaluate('({pitch: map.getPitch(), bearing: map.getBearing()})')
    assert abs(cam['pitch'] - 38) < 0.75 and abs(cam['bearing'] - 52) < 0.75, cam

    set_camera(p, 'top')
    p.evaluate('preferences.terrain = true')
    p.evaluate('MapExport.open()')
    wait_preview(p)
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['camera'] == 'top' and info['bearing'] == 0 and info['reliefActive'] is True, info
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'] is False and legend['elevation'] is None and legend['labels'] == [], legend
    entry_labels = [row['label'] for row in legend['entries']]
    assert 'Координатная сетка' not in entry_labels, entry_labels
    assert not p.evaluate('MapExport.labels()')
    p.evaluate('preferences.terrain = false')
    p.evaluate("""() => {
      const c = map.getCenter();
      map.jumpTo({center: [c.lng, c.lat], zoom: map.getZoom(), pitch: 0, bearing: 0});
    }""")
    p.evaluate('MapExport.open()')
    wait_preview(p)
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['reliefActive'] is False and info['camera'] == 'top' and info['bearing'] == 0, info
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'] is True and legend['elevation'] is not None, legend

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

    # Composition sliders crop/scale the map inside the frame without distortion.
    base_comp = stats(p)['hash']
    set_range(p, '#mapExportMapScale', 1.6)
    assert p.evaluate('MapExport.state().mapScale') == 1.6
    assert p.inner_text('#mapExportMapScaleOut') == '160%'
    h_scale = stats(p)['hash']
    assert h_scale != base_comp, 'map scale must redraw preview'
    set_range(p, '#mapExportShiftX', 60)
    assert p.evaluate('MapExport.state().mapShiftX') == 60
    assert p.inner_text('#mapExportShiftXOut') == '60%'
    h_x = stats(p)['hash']
    assert h_x != h_scale, 'horizontal shift must redraw preview'
    set_range(p, '#mapExportShiftY', -50)
    assert p.evaluate('MapExport.state().mapShiftY') == -50
    assert p.inner_text('#mapExportShiftYOut') == '-50%'
    h_y = stats(p)['hash']
    assert h_y != h_x, 'vertical shift must redraw preview'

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
    assert stored['style'] == 'modern' and stored['camera'] == 'top', stored
    assert stored['mapShiftX'] == 60 and stored['mapShiftY'] == -50 and stored['mapScale'] == 1.6, stored

    # Export A3 landscape at 150 DPI: PNG signature and exact dimensions.
    p.select_option('#mapExportFormat', 'A3')
    p.select_option('#mapExportOrientation', 'landscape')
    p.select_option('#mapExportDpi', '150')
    res = p.evaluate(EXPORT_INFO_JS)
    assert res['type'] == 'image/png', res
    assert res['sig'] == [137, 80, 78, 71, 13, 10, 26, 10], res
    assert (res['width'], res['height']) == (2480, 1754), res
    assert res['size'] > 20000, res

    # Composition controls change the exported PNG pixels too.
    h1 = p.evaluate(EXPORT_HASH_JS)
    set_range(p, '#mapExportShiftX', -60)
    h2 = p.evaluate(EXPORT_HASH_JS)
    assert h1['size'] > 20000 and h2['size'] > 20000, (h1, h2)
    assert h1['hash'] != h2['hash'], 'map shift must change exported PNG'
    set_range(p, '#mapExportMapScale', 1.0)
    h3 = p.evaluate(EXPORT_HASH_JS)
    assert h3['size'] > 20000 and h3['hash'] != h2['hash'], 'map scale must change exported PNG'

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

    # New settings persist across reload, including a custom paper override.
    p.evaluate('MapExport.open()')
    wait_preview(p)
    p.select_option('#mapExportStyle', 'vintage')
    assert p.evaluate('MapExport.state().paper') == '#f1e7d0'
    p.evaluate("""() => {
      const el = document.getElementById('mapExportPaper');
      el.value = '#eadfc8';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    set_camera(p, 'tilt')
    set_range(p, '#mapExportShiftX', 35)
    set_range(p, '#mapExportShiftY', -20)
    set_range(p, '#mapExportMapScale', 1.75)
    st = p.evaluate('MapExport.state()')
    assert (st['style'], st['camera'], st['paper']) == ('vintage', 'tilt', '#eadfc8'), st
    assert st['mapShiftX'] == 35 and st['mapShiftY'] == -20 and st['mapScale'] == 1.75, st
    stored = p.evaluate("JSON.parse(localStorage.getItem('geo.mapExport'))")
    assert stored['style'] == 'vintage' and stored['camera'] == 'tilt' and stored['paper'] == '#eadfc8', stored
    assert stored['mapShiftX'] == 35 and stored['mapShiftY'] == -20 and stored['mapScale'] == 1.75, stored
    p.reload()
    p.evaluate('atlasReady')
    p.evaluate('MapExport.open()')
    p.locator('#mapExportDialog[open]').wait_for(state='visible')
    wait_preview(p)
    st = p.evaluate('MapExport.state()')
    assert (st['style'], st['camera'], st['paper']) == ('vintage', 'tilt', '#eadfc8'), st
    assert st['mapShiftX'] == 35 and st['mapShiftY'] == -20 and st['mapScale'] == 1.75, st
    assert p.input_value('#mapExportStyle') == 'vintage' and p.input_value('#mapExportCamera') == 'tilt'
    assert p.input_value('#mapExportShiftX') == '35' and p.input_value('#mapExportShiftY') == '-20'
    assert p.input_value('#mapExportMapScale') == '1.75' and p.input_value('#mapExportPaper') == '#eadfc8'
    p.evaluate('MapExport.close()')
    p.wait_for_function("!document.getElementById('mapExportDialog').open")

    # Invalid stored values are sanitized and cannot pollute prototypes.
    p.evaluate(r"""() => localStorage.setItem('geo.mapExport', '{"style":"neon","camera":"sideways","format":"B0","orientation":"diagonal","dpi":9999,"title":"A\\u0000B","paper":"red","margin":999,"border":"yes","overflow":1,"overflowOffset":-50,"mapShiftX":999,"mapShiftY":"left","mapScale":99,"__proto__":{"polluted":"x"}}')""")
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
    assert st['style'] == 'modern' and st['camera'] == 'top', st
    assert st['mapShiftX'] == 100 and st['mapShiftY'] == 0 and st['mapScale'] == 3, st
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
