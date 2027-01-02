"""Paper map export checks: compact studio, live capture, composition objects and PNG export."""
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
          const info = MapExport.snapshotInfo();
          return c && c.width > 0 && c.height > 0 && l && l.hidden && info.ready;
        }""",
        timeout=15000,
    )
    page.wait_for_timeout(60)


def tab(page, name):
    page.click(f'#mapExportTabs [data-mx-tab="{name}"]')
    page.wait_for_timeout(30)


def open_fold(page, sel):
    page.evaluate("(sel) => { const el = document.querySelector(sel); if (el) el.open = true; }", sel)
    page.wait_for_timeout(20)


def pick_color(page, selector, color):
    page.click(selector)
    page.fill('#mapExportColorHex', color)
    page.click('#mapExportColorApply')


def set_camera(page, mode, timeout=15000):
    page.click(f'#mapExportCameraSeg [data-mx-camera="{mode}"]')
    page.wait_for_function(
        """(mode) => {
          const l = document.getElementById('mapExportLoading');
          const info = MapExport.snapshotInfo();
          return l && l.hidden && info.ready && info.camera === mode;
        }""",
        arg=mode,
        timeout=timeout,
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
    page.wait_for_timeout(30)


def dispatch(page, selector, event='change'):
    page.evaluate(
        """([sel, ev]) => { const el = document.querySelector(sel); el.dispatchEvent(new Event(ev, { bubbles: true })); }""",
        [selector, event],
    )
    page.wait_for_timeout(30)


def select_style(page, style):
    tab(page, 'style')
    page.click(f'#mapExportStyleGrid [data-mx-style="{style}"]')
    page.wait_for_timeout(50)


def pick_object(page, key):
    tab(page, 'object')
    page.click(f'#mapExportObjectPick [data-mx-select="{key}"]')
    page.wait_for_timeout(40)


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(
        browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(), library=[],
        layers={'space': False, 'terrain': False, 'contours': False}, viewport=(1360, 860))
    p.set_default_timeout(15000)
    p.evaluate('atlasReady')
    assert p.evaluate("!!document.getElementById('mapExportDialog') && !document.getElementById('mapExportDialog').open")
    p.evaluate("""() => new Promise(r => {
      if (map.loaded()) return r();
      const t = setTimeout(r, 4000);
      map.once('idle', () => { clearTimeout(t); r(); });
    })""")

    p.evaluate('MapExport.open()')
    p.locator('#mapExportDialog[open]').wait_for(state='visible')
    wait_preview(p)

    # Export labels are independent of source-layer visibility in the main map.
    p.evaluate('MapExport.close()')
    p.evaluate("""() => {
        map.jumpTo({center:[37.617,55.75],zoom:8,pitch:0});
        map.setLayoutProperty('cities','visibility','none');
    }""")
    p.evaluate('MapExport.open()')
    wait_preview(p)
    tab(p, 'text')
    assert p.is_checked('#mapExportPlaceNames')
    assert 'GeoNames' in p.evaluate('MapExport.snapshotInfo().credits')
    with_names = p.evaluate(EXPORT_HASH_JS)['hash']
    p.uncheck('#mapExportPlaceNames')
    wait_preview(p)
    assert 'GeoNames' not in p.evaluate('MapExport.snapshotInfo().credits')
    assert p.evaluate(EXPORT_HASH_JS)['hash'] != with_names
    p.check('#mapExportPlaceNames')
    wait_preview(p)
    assert p.evaluate("map.getLayoutProperty('cities','visibility') === 'none' && !map.getSource('geoloom-export-places')")
    p.evaluate("map.setLayoutProperty('cities','visibility','visible')")
    tab(p, 'style')

    # --- shell / compact studio ---
    assert p.evaluate("document.getElementById('mapExportDialog').tagName") == 'DIALOG'
    assert p.evaluate("new Set([...document.querySelectorAll('#mapExportDialog [id]')].map(e => e.id)).size === document.querySelectorAll('#mapExportDialog [id]').length"), 'duplicate ids in export dialog'
    assert p.evaluate("document.getElementById('mapExportDialog').querySelectorAll('.mx-side').length") == 1
    assert p.eval_on_selector_all('#mapExportTabs button[data-mx-tab]', 'els => els.map(e => e.dataset.mxTab)') == ['style', 'sheet', 'map', 'text', 'object']
    assert p.eval_on_selector_all('#mapExportStyleGrid .style-tile', 'els => els.map(e => e.dataset.mxStyle)') == ['clean', 'atlas', 'military', 'swiss', 'marine', 'engineering', 'science', 'engraving', 'dark', 'poster']
    for sel in ('#mapExportFormat', '#mapExportOrientation', '#mapExportDpi', '#mapExportCameraSeg', '#mapExportTabs',
                '#mapExportStyleGrid', '#mapExportPaperPick', '#mapExportTint', '#mapExportTitle', '#mapExportSubtitle',
                '#mapExportAuthor', '#mapExportCancel', '#mapExportDownload', '#mapExportRefresh', '#mapExportClose'):
        assert p.locator(sel).count() == 1, sel
    assert p.eval_on_selector_all('#mapExportFormat option', 'els => els.map(e => e.value)') == ['A3', 'A4', 'A5', 'Letter']
    assert p.eval_on_selector_all('#mapExportOrientation option', 'els => els.map(e => e.value)') == ['portrait', 'landscape']
    assert p.eval_on_selector_all('#mapExportDpi option', 'els => els.map(e => e.value)') == ['72', '96', '120', '150', '200', '240', '300', '360', '450', '600', 'custom']
    assert 'Север сверху' in p.inner_text('#mapExportNorthNote')
    for sel in ('#mapExportClose', '#mapExportCancel', '#mapExportDownload', '#mapExportRefresh'):
        assert p.get_attribute(sel, 'type') == 'button', sel
    # icon toggles + tabs + no old inspector opacity/rotation controls
    assert p.eval_on_selector_all('.mx-chips [data-mx-toggle]', 'els => els.length') == 7
    assert p.locator('#mapExportDialog [id*="Opacity"], #mapExportDialog [id*="Rotate"]').count() == 0
    assert p.locator('#mapExportDialog [data-mx-select="title"][aria-label]').count() == 1
    # every control has an accessible name
    assert p.evaluate("""() => [...document.querySelectorAll('#mapExportDialog input, #mapExportDialog select, #mapExportDialog button')]
        .every(el => el.getAttribute('aria-label') || el.labels?.length || el.textContent.trim())""")
    assert p.locator('#mapExportAttribution').count() == 0
    assert 'личного использования' in p.inner_text('#mapExportNotice')
    # no horizontal overflow of sidebar/body at desktop
    assert p.evaluate("""() => { const d=document.getElementById('mapExportDialog'), b=d.querySelector('.mx-body'), s=d.querySelector('.mx-side'); return d.scrollWidth<=d.clientWidth+1 && s.getBoundingClientRect().right<=d.getBoundingClientRect().right+1 && b.scrollWidth<=b.clientWidth+1; }""")

    assert p.evaluate("MapExport.snapshotInfo().metersPerPixel > 0")
    st = p.evaluate('MapExport.state()')
    assert (st['format'], st['orientation'], st['dpi']) == ('A4', 'portrait', 300), st
    assert (st['style'], st['camera']) == ('clean', 'top'), st
    assert st['paper'] == '#ffffff', st
    assert st['margins'] == {'t': 12, 'r': 12, 'b': 12, 'l': 12}, st['margins']
    assert st['mapShiftX'] == 0 and st['mapShiftY'] == 0 and st['mapScale'] == 1, st
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['ready'] and info['width'] > 0 and info['height'] > 0 and info['blankRatio'] < 0.95, info
    assert info['bearing'] == 0 and info['pitch'] == 0 and info['camera'] == 'top' and info['northUp'] is True and info['reliefActive'] is False, info
    s0 = stats(p)
    assert s0['transparent'] == 0 and s0['colors'] >= 20 and s0['variance'] > 150, s0
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'] is True and legend['grid'] is True, legend
    assert legend['gridLabel'] == 'Координатная сетка', legend
    assert legend['elevation'] and legend['elevation']['title'] == 'Высоты' and len(legend['elevation']['ramp']) >= 4, legend
    entry_labels = [row['label'] for row in legend['entries']]
    assert 'Координатная сетка' in entry_labels and 'Высоты' in entry_labels, entry_labels
    assert any(s['kind'] == 'heading' for s in legend['sections']), 'layer headings expected'
    coord_labels = p.evaluate('MapExport.labels()')
    assert coord_labels and any(('°' in s or '′' in s) for s in coord_labels), coord_labels

    # --- 10 style presets: distinct preview, expected paper, updated UI ---
    expected_papers = {
        'clean': '#ffffff', 'atlas': '#f7f2e7', 'military': '#ffffff', 'swiss': '#fafaf6', 'marine': '#f2f7f8',
        'engineering': '#ffffff', 'science': '#f7f8f5', 'engraving': '#ead9b4', 'dark': '#171b1f', 'poster': '#f7efe1',
    }
    style_hashes = set()
    tab(p, 'style')
    previous_sheet = p.evaluate('MapExport.state()')
    for style, paper in expected_papers.items():
        p.click(f'#mapExportStyleGrid [data-mx-style="{style}"]')
        p.wait_for_timeout(40)
        cur = stats(p)
        assert cur['hash'] not in style_hashes, 'each style preset must be visually distinct: ' + style
        style_hashes.add(cur['hash'])
        st = p.evaluate('MapExport.state()')
        assert st['style'] == style and st['paper'] == paper, (style, st['style'], st['paper'])
        if style == 'military':
            assert (st['camera'], st['orientation'], st['projection'], st['projectionSystem']) == ('top', 'portrait', 'utm', 'gk')
            assert st['grid']['mode'] == 'gk' and st['grid']['labels'] == 'all' and st['coordPlace'] == 'frame'
            assert st['frame']['minute'] and st['frame']['corners'] and st['frame']['lines'] == 2
            assert st['scaleCfg']['named'] and st['northCfg']['diagram']
            assert p.evaluate('MapExport.labels().length > 0')
        if style == 'swiss':
            for key in ('camera', 'orientation', 'projection', 'projectionSystem', 'margins', 'grid', 'frame', 'scaleCfg', 'northCfg'):
                assert st[key] == previous_sheet[key], key
        assert p.get_attribute(f'#mapExportStyleGrid [data-mx-style="{style}"]', 'aria-pressed') == 'true'
        assert p.inner_text('#mapExportPaperHex') == paper.upper()
    select_style(p, 'clean')
    before_paper = stats(p)['hash']
    p.click('#mapExportPaperPick')
    assert p.is_visible('#mapExportColorPop')
    p.click('#mapExportColorPop .color-swatch[data-color="#f5e8bc"]')
    p.click('#mapExportColorApply')
    p.wait_for_timeout(50)
    assert p.evaluate('MapExport.state().paper') == '#f5e8bc'
    assert stats(p)['hash'] != before_paper
    assert not p.is_visible('#mapExportColorPop')
    # custom HEX inside picker
    p.click('#mapExportPaperPick'); p.click('#mapExportColorMore')
    p.fill('#mapExportColorHex', '#e8ddc4'); dispatch(p, '#mapExportColorHex', 'input'); p.click('#mapExportColorApply')
    assert p.evaluate('MapExport.state().paper') == '#e8ddc4'
    # cancel reverts a picker draft
    p.click('#mapExportPaperPick'); p.click('#mapExportColorPop .color-swatch[data-color="#a8390b"]'); p.click('#mapExportColorCancel')
    assert p.evaluate('MapExport.state().paper') == '#e8ddc4', 'cancelled picker must not change paper'
    p.click('#mapExportPaperReset')
    assert p.evaluate('MapExport.state().paper') == '#ffffff'
    # `Как в стиле` on object color returns to style
    # map tint changes preview
    h_tint = stats(p)['hash']; set_range(p, '#mapExportTint', 55)
    assert stats(p)['hash'] != h_tint and p.evaluate('MapExport.state().mapTint') == 55
    set_range(p, '#mapExportTint', 0)

    # --- north-up invariant and camera modes ---
    p.evaluate("""() => { const c = map.getCenter(); map.jumpTo({center: [c.lng, c.lat], zoom: map.getZoom(), pitch: 38, bearing: 52}); }""")
    p.evaluate("""() => new Promise(r => { const t = setTimeout(r, 600); if (map.loaded()) { clearTimeout(t); r(); } else map.once('idle', () => { clearTimeout(t); r(); }); })""")
    p.evaluate('MapExport.open()'); wait_preview(p)
    top_hash = stats(p)['hash']
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['ready'] and info['camera'] == 'top' and info['bearing'] == 0 and abs(info['pitch']) < 1e-6 and info['northUp'] is True, info
    cam = p.evaluate('({pitch: map.getPitch(), bearing: map.getBearing()})')
    assert abs(cam['pitch'] - 38) < 0.75 and abs(cam['bearing'] - 52) < 0.75, cam
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'] is True and legend['grid'] is True, legend
    assert p.evaluate('MapExport.labels()')

    set_camera(p, 'tilt')
    assert stats(p)['hash'] != top_hash, 'tilt camera must change preview'
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['camera'] == 'tilt' and info['reliefActive'] and info['bearing'] == 0 and abs(info['pitch'] - 38) < 0.75, info
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'] is False and legend['elevation'] is None and legend['labels'] == [], legend
    assert not p.evaluate('MapExport.labels()')
    cam = p.evaluate('({pitch: map.getPitch(), bearing: map.getBearing()})')
    assert abs(cam['pitch'] - 38) < 0.75 and abs(cam['bearing'] - 52) < 0.75, cam

    set_camera(p, 'top')
    p.evaluate('preferences.terrain = true')
    p.evaluate('MapExport.open()'); wait_preview(p)
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['camera'] == 'top' and info['bearing'] == 0 and info['reliefActive'] is False, info
    legend = p.evaluate('MapExport.legendModel()')
    assert legend['topoActive'], legend
    assert legend['grid'] and legend['labels'] and p.evaluate('MapExport.labels()'), legend
    assert 'Координатная сетка' in [row['label'] for row in legend['entries']]
    p.evaluate('preferences.terrain = false')
    p.evaluate("""() => { const c = map.getCenter(); map.jumpTo({center: [c.lng, c.lat], zoom: 5, pitch: 0, bearing: 0}); }""")
    p.evaluate('MapExport.open()'); wait_preview(p)
    info = p.evaluate('MapExport.snapshotInfo()')
    assert info['reliefActive'] is False and info['camera'] == 'top' and info['bearing'] == 0, info
    assert p.evaluate('MapExport.legendModel().topoActive') is True

    # --- live preview updates: format, orientation, DPI, margins, wording ---
    s0 = stats(p)
    tab(p, 'sheet')
    p.select_option('#mapExportFormat', 'A3'); s1 = stats(p)
    assert s1['hash'] != s0['hash'], 'format change must redraw preview'
    p.select_option('#mapExportOrientation', 'landscape'); s2 = stats(p)
    assert s2['width'] > s2['height'] and s2['hash'] != s1['hash'], s2
    assert p.evaluate('MapExport.state().orientation') == 'landscape'
    p.select_option('#mapExportDpi', '600')
    assert p.evaluate('MapExport.state().dpi') == 600
    p.select_option('#mapExportDpi', 'custom')
    p.fill('#mapExportCustomDpi', '327')
    assert '327 dpi' in p.inner_text('#mapExportMeta')
    assert p.evaluate("JSON.parse(localStorage['geo.mapExport']).dpi") == 327
    p.fill('#mapExportCustomDpi', '601')
    p.locator('#mapExportCustomDpi').blur()
    assert p.input_value('#mapExportCustomDpi') == '327'
    p.select_option('#mapExportDpi', '150')
    assert '150 dpi' in p.inner_text('#mapExportMeta') and p.evaluate('MapExport.state().dpi') == 150
    p.select_option('#mapExportDpi', '300')
    # per-side margins
    h = stats(p)['hash']
    for side, sel in (('t', '#mapExportMarginTop'), ('r', '#mapExportMarginRight'), ('b', '#mapExportMarginBottom'), ('l', '#mapExportMarginLeft')):
        old = p.evaluate('MapExport.state().margins')[side]
        val = 16 if side in ('t', 'l') else 10
        p.fill(sel, str(val)); dispatch(p, sel)
        assert p.evaluate('MapExport.state().margins')[side] == val, side
        cur = stats(p)['hash']; assert cur != h, 'margin ' + side + ' must redraw'; h = cur
    # frame fold
    open_fold(p, '#mapExportFrameFold')
    p.select_option('#mapExportFrameLines', '2'); assert p.evaluate('MapExport.state().frame.lines') == 2
    p.check('#mapExportFrameMinute'); assert p.evaluate('MapExport.state().frame.minute') is True
    p.check('#mapExportFrameCorners'); p.check('#mapExportFrameLabelsAll'); p.check('#mapExportFrameNeighbors')
    pick_color(p, '#mapExportFrameColor', '#1d2d44'); p.fill('#mapExportFrameNomenclature', 'N-37-144')
    set_range(p, '#mapExportFrameWidth', 1.1); set_range(p, '#mapExportFrameInset', 2); set_range(p, '#mapExportFrameGap', 2.2)
    fr = p.evaluate('MapExport.state().frame')
    assert fr['corners'] and fr['labels'] == 'all' and fr['neighbors'] and fr['color'] == '#1d2d44' and fr['nomenclature'] == 'N-37-144', fr
    assert fr['width'] == 1.1 and fr['inset'] == 2 and fr['gap'] == 2.2, fr
    assert 'минутная' in p.inner_text('#mapExportFrameSummary')
    # overflow + positioning fold
    p.click('#mapExportPositionFold > summary')
    p.wait_for_function('mapExportPanelSheet.scrollTop > 0 && mapExportPositionFold.getBoundingClientRect().bottom <= mapExportPanelSheet.getBoundingClientRect().bottom + 1')
    assert p.evaluate('''() => [mapExportFrameFold, mapExportPositionFold].every(
        fold => fold.open && fold.scrollHeight <= fold.clientHeight + 1)''')
    assert p.evaluate('mapExportPanelSheet.scrollHeight > mapExportPanelSheet.clientHeight')
    p.check('#mapExportOverflow'); ov = stats(p)['hash']; assert p.evaluate('MapExport.state().overflow') is True
    set_range(p, '#mapExportOverflowOffset', 20)
    assert p.evaluate('MapExport.state().overflowOffset') == 20 and p.inner_text('#mapExportOverflowOffsetOut') == '20 мм'
    assert stats(p)['hash'] != ov
    base_comp = stats(p)['hash']
    set_range(p, '#mapExportMapScale', 1.6)
    assert p.evaluate('MapExport.state().mapScale') == 1.6 and p.inner_text('#mapExportMapScaleOut') == '160%'
    h_scale = stats(p)['hash']; assert h_scale != base_comp
    set_range(p, '#mapExportShiftX', 60)
    assert p.evaluate('MapExport.state().mapShiftX') == 60 and p.inner_text('#mapExportShiftXOut') == '60%'
    h_x = stats(p)['hash']; assert h_x != h_scale
    set_range(p, '#mapExportShiftY', -50)
    assert p.evaluate('MapExport.state().mapShiftY') == -50 and p.inner_text('#mapExportShiftYOut') == '-50%'
    h_y = stats(p)['hash']; assert h_y != h_x
    p.click('#mapExportResetMap')
    assert p.evaluate('({x:MapExport.state().mapShiftX,y:MapExport.state().mapShiftY,s:MapExport.state().mapScale})') == {'x': 0, 'y': 0, 's': 1}
    # hide overflow in persisted state for later stable work
    p.uncheck('#mapExportOverflow')

    # Changing the projection must resample the snapshot, including the PNG.
    tab(p, 'map')
    p.click('#mapExportProjectionTab')
    projection_hashes = set()
    png_native = p.evaluate(EXPORT_HASH_JS)
    for mode in ('native', 'mercator', 'equirect', 'lcc', 'albers', 'stereo', 'utm'):
        p.select_option('#mapExportProjection', mode)
        assert p.evaluate('MapExport.state().projection') == mode
        assert 'недоступна' not in p.inner_text('#mapExportProjectionHint')
        assert p.evaluate('MapExport.labels().length') > 0, mode
        frame = stats(p)
        assert frame['variance'] > 150 and frame['hash'] not in projection_hashes, mode
        projection_hashes.add(frame['hash'])
        if mode == 'albers':
            assert png_native != p.evaluate(EXPORT_HASH_JS)
    p.select_option('#mapExportSystem', 'gk')
    assert 'Зона' in p.inner_text('#mapExportProjectionHint')
    assert p.evaluate("JSON.parse(localStorage.getItem('geo.mapExport')).projectionSystem") == 'gk'
    p.select_option('#mapExportProjection', 'native')
    assert p.is_hidden('#mapExportSystem')

    # --- Map tab: grid modes/styles/format/steps/rotation + all-side labels ---
    tab(p, 'map'); p.click('#mapExportGridTab')
    hgrid = stats(p)['hash']
    p.uncheck('#mapExportMapGrid')
    assert not p.evaluate('MapExport.labels()') and not p.evaluate('MapExport.legendModel().grid')
    p.check('#mapExportMapGrid')
    p.click('.mx-chips [data-mx-toggle="mag"]')
    assert p.is_checked('#mapExportMag') and stats(p)['hash'] != hgrid
    magnetic = p.evaluate(EXPORT_HASH_JS)
    p.uncheck('#mapExportMag')
    assert p.evaluate(EXPORT_HASH_JS)['hash'] != magnetic['hash']
    assert not p.evaluate('MapExport.state().show.mag')
    assert not p.evaluate("MapExport.legendModel().entries.some(e=>e.label.includes('WMM2025'))")
    hgrid = stats(p)['hash']
    p.check('#mapExportMagMeridians')
    assert p.evaluate('MapExport.state().show.meridians') and stats(p)['hash'] != hgrid
    p.uncheck('#mapExportMagMeridians')
    hgrid = stats(p)['hash']
    before = p.locator('#mapExportPreview').bounding_box()
    p.click('#mapExportZoomIn')
    assert p.locator('#mapExportPreview').bounding_box()['width'] > before['width'] * 1.2
    assert stats(p)['hash'] == hgrid
    p.click('#mapExportZoomOut')
    p.click('#mapExportZoomIn')
    p.mouse.move(before['x'] + before['width'] / 2, before['y'] + before['height'] / 2)
    p.mouse.wheel(0, -120)
    p.wait_for_function("document.getElementById('mapExportZoomFit').textContent === '150%'")
    p.click('#mapExportZoomFit')
    assert p.is_disabled('#mapExportZoomOut')
    p.select_option('#mapExportGridMode', 'rect'); assert stats(p)['hash'] != hgrid
    p.select_option('#mapExportGridMode', 'utm'); h_utm = stats(p)['hash']; assert h_utm != hgrid
    p.select_option('#mapExportGridMode', 'gk'); assert stats(p)['hash'] != h_utm
    p.select_option('#mapExportGridMode', 'geo')
    p.select_option('#mapExportGridStyle', 'cross'); h_cross = stats(p)['hash']; assert h_cross != hgrid
    p.select_option('#mapExportGridStyle', 'dashed'); assert stats(p)['hash'] != h_cross
    p.select_option('#mapExportGridStyle', 'solid')
    original = stats(p)['hash']
    g = p.evaluate('MapExport.state().grid')
    assert (g['stepLon'], g['stepLat']) == (30, 30)
    assert (g['rotation'], g['opacity'], g['outline'], g['customText'], g['textColor'], g['haloWidth']) == (-90, 28, False, True, '#000000', 0)
    p.click('#mx-haloColor')
    p.wait_for_function('''() => {
        const d = document.querySelector('#mapExportDialog').getBoundingClientRect();
        const pop = document.querySelector('#mapExportColorPop');
        const r = pop.getBoundingClientRect();
        return r.height > 0 && r.left >= d.left && r.right <= d.right &&
            r.top >= d.top && r.bottom <= d.bottom && pop.scrollWidth <= pop.clientWidth;
    }''', timeout=3000)
    p.locator('#mapExportColorApply').click(trial=True)
    p.fill('#mapExportColorHex', '#445566')
    p.click('#mapExportColorCancel')
    assert p.evaluate('MapExport.state().grid.haloColor') == '#081218'
    pick_color(p, '#mx-lineColor', '#ff0055')
    lines = stats(p)['hash']
    assert lines != original
    pick_color(p, '#mx-textColor', '#00ff88')
    assert stats(p)['hash'] != lines
    assert p.evaluate("JSON.parse(localStorage['geo.mapExport']).grid.customText")
    p.click('#mx-resetPaint')
    assert stats(p)['hash'] == original
    p.select_option('#mapExportGridLabelPos', 'all')
    p.select_option('#mapExportGridFormat', 'dms'); h_dms = stats(p)['hash']
    assert any('″' in s for s in p.evaluate('MapExport.labels()'))
    p.select_option('#mapExportGridFormat', 'ddm'); assert any('′' in s for s in p.evaluate('MapExport.labels()'))
    assert stats(p)['hash'] != h_dms
    p.select_option('#mapExportGridFormat', 'dd'); assert any('°' in s for s in p.evaluate('MapExport.labels()'))
    p.fill('#mapExportGridStepLon', '5'); dispatch(p, '#mapExportGridStepLon')
    p.fill('#mapExportGridStepLat', '5'); dispatch(p, '#mapExportGridStepLat')
    assert p.evaluate('MapExport.state().grid')['stepLon'] == 5 and p.evaluate('MapExport.state().grid')['stepLat'] == 5
    h_rot = stats(p)['hash']; set_range(p, '#mapExportGridRotation', 60)
    assert p.evaluate('MapExport.state().grid')['rotation'] == 60 and stats(p)['hash'] != h_rot
    set_range(p, '#mapExportGridRotation', 0)
    # UTM meter step visible only in non-geo modes
    p.select_option('#mapExportGridMode', 'utm')
    assert p.is_visible('#mapExportGridMeterStepWrap') and not p.is_visible('#mapExportGridGeostepRow')
    p.fill('#mapExportGridStepMeters', '100'); dispatch(p, '#mapExportGridStepMeters')
    assert p.evaluate('MapExport.state().grid')['stepMeters'] == 100
    p.select_option('#mapExportGridMode', 'geo')
    assert p.is_visible('#mapExportGridGeostepRow')

    # --- Text tab + coordinate labels fold ---
    tab(p, 'text')
    h = stats(p)['hash']
    for sel, val in (('#mapExportTitle', 'Окрестности озера'), ('#mapExportSubtitle', 'Тестовая композиция'), ('#mapExportAuthor', 'GeoLoom · 2026')):
        p.fill(sel, val); cur = stats(p)['hash']; assert cur != h, sel; h = cur
    open_fold(p, '#mapExportCoordTextFold')
    p.uncheck('#mapExportCoordGridToggle'); assert p.evaluate('MapExport.labels()') == []
    assert stats(p)['hash'] != h
    p.check('#mapExportCoordGridToggle')
    set_range(p, '#mapExportCoordFont', 2.8); assert p.evaluate('MapExport.state().coordFont') == 2.8
    p.select_option('#mapExportCoordFontFamily', 'mono'); p.select_option('#mapExportCoordWeight', '700')
    assert p.evaluate('MapExport.state().coordFontFamily') == 'mono' and p.evaluate('MapExport.state().coordWeight') == 700
    set_range(p, '#mapExportCoordOffsetX', 4); set_range(p, '#mapExportCoordOffsetY', -3)
    h_frame_side = stats(p)['hash']
    p.click('#mapExportCoordPlaceSeg [data-mx-coord-place="frame"]')
    assert p.evaluate('MapExport.state().coordPlace') == 'frame' and stats(p)['hash'] != h_frame_side
    # <=45° affects all labels; >45° rotates only lateral (text values still present)
    lbls = p.evaluate('MapExport.labels()')
    assert lbls and len(lbls) >= 4, lbls

    # --- Object tab: picker icons, properties, appearance/content, lock/order/align ---
    pick_object(p, 'title')
    assert p.is_visible('#mapExportObjectProps')
    assert p.inner_text('#mapExportObjName') == 'Название'
    assert p.locator('#mapExportObjectPick [data-mx-select="title"]').get_attribute('aria-pressed') == 'true'
    # title settings
    open_fold(p, '#mapExportObjContentFold')
    h = stats(p)['hash']
    p.select_option('#mapExportObjTitleWeight', 'bold'); p.select_option('#mapExportObjTitleAlign', 'center')
    p.check('#mapExportObjTitleItalic'); p.check('#mapExportObjTitleUpper'); p.uncheck('#mapExportObjTitleSub'); p.uncheck('#mapExportObjTitleAuthor')
    tc = p.evaluate('MapExport.state().objStyles.title')
    assert tc['weight'] == 'bold' and tc['align'] == 'center' and tc['italic'] and tc['upper'] and tc['showSub'] is False and tc['showAuthor'] is False, tc
    assert stats(p)['hash'] != h
    p.check('#mapExportObjTitleSub'); p.check('#mapExportObjTitleAuthor'); p.uncheck('#mapExportObjTitleUpper'); p.uncheck('#mapExportObjTitleItalic'); p.select_option('#mapExportObjTitleWeight', 'auto'); p.select_option('#mapExportObjTitleAlign', 'auto')
    # appearance fold: fills, color swatch, font, size
    open_fold(p, '#mapExportObjAppearanceFold')
    h = stats(p)['hash']
    p.uncheck('#mapExportObjAccent'); assert p.evaluate('MapExport.state().objStyles.title.accent') is False
    p.uncheck('#mapExportObjFill'); assert p.evaluate('MapExport.state().objStyles.title.fill') is False
    p.check('#mapExportObjFill'); p.uncheck('#mapExportObjBorder'); p.check('#mapExportObjBorder'); p.check('#mapExportObjAccent')
    p.click('#mapExportObjInkRow .mini-swatch[data-val="#b84a1e"]')
    assert p.evaluate('MapExport.state().objStyles.title.ink') == '#b84a1e'
    p.select_option('#mapExportObjFontFamily', 'serif'); set_range(p, '#mapExportObjFontScale', 120)
    assert p.evaluate('MapExport.state().objStyles.title.font') == 'serif' and p.evaluate('MapExport.state().objStyles.title.fontScale') == 120
    assert stats(p)['hash'] != h
    # custom object color picker and auto
    p.click('#mapExportObjInkRow .obj-color-more'); assert p.is_visible('#mapExportColorPop')
    p.fill('#mapExportColorHex', '#1d6f8b'); dispatch(p, '#mapExportColorHex', 'input'); p.click('#mapExportColorApply')
    assert p.evaluate('MapExport.state().objStyles.title.ink') == '#1d6f8b'
    p.click('#mapExportObjInkRow .obj-color-more'); p.click('#mapExportColorAuto')
    assert p.evaluate('MapExport.state().objStyles.title.ink') == ''
    # radius and object scale
    set_range(p, '#mapExportObjRadius', 5.5); assert p.evaluate('MapExport.state().radii.title') == 5.5
    set_range(p, '#mapExportObjScale', 150); dispatch(p, '#mapExportObjScale')
    assert p.evaluate('MapExport.state().scales.title') == 1.5, p.evaluate('MapExport.state().scales')
    # Dots belong to the editor only, even when the PNG is rendered while snapping.
    grid_off = stats(p)['hash']
    png_off = p.evaluate(EXPORT_HASH_JS)
    p.click('.mx-chips [data-mx-toggle="grid"]')
    assert p.evaluate('MapExport.state().show.grid') is True
    assert stats(p)['hash'] != grid_off
    assert p.evaluate(EXPORT_HASH_JS) == png_off
    xy = p.evaluate("() => ({ x: parseFloat(document.getElementById('mapExportObjX').value), y: parseFloat(document.getElementById('mapExportObjY').value) })")
    pw_mm, ph_mm = 420.0, 297.0
    rect = p.evaluate("() => { const r=document.getElementById('mapExportPreview').getBoundingClientRect(); return {left:r.left, top:r.top, width:r.width, height:r.height}; }")
    click_x = rect['left'] + (xy['x'] + 18) / pw_mm * rect['width']
    click_y = rect['top'] + (xy['y'] + 10) / ph_mm * rect['height']
    p.mouse.move(click_x, click_y); p.mouse.down(); p.mouse.move(rect['left'] + 104 / pw_mm * rect['width'], rect['top'] + 86 / ph_mm * rect['height'], steps=6); p.mouse.up(); p.wait_for_timeout(100)
    moved = p.evaluate('MapExport.state().positions.title')
    assert moved and abs(moved['x'] * pw_mm - xy['x']) > 1, moved
    assert abs(round((moved['x'] * pw_mm) / 5) * 5 - moved['x'] * pw_mm) < 0.05, 'grid snap X must be multiple of 5 mm'
    assert abs(round((moved['y'] * ph_mm) / 5) * 5 - moved['y'] * ph_mm) < 0.05, 'grid snap Y must be multiple of 5 mm'
    assert p.is_visible('#mapExportResetLayout')
    p.click('.mx-chips [data-mx-toggle="grid"]')
    # align buttons
    p.click('#mapExportObjectProps [data-mx-align="left"]'); p.wait_for_timeout(40)
    pos = p.evaluate('MapExport.state().positions.title')
    F_left = p.evaluate('MapExport.state().margins.l')
    assert abs(pos['x'] * pw_mm - F_left) < 0.05, (pos, F_left)
    p.click('#mapExportObjectProps [data-mx-align="bottom"]')
    pos = p.evaluate('MapExport.state().positions.title'); oy = float(p.input_value('#mapExportObjY'))
    assert oy > 100
    # X/Y numeric commit
    p.fill('#mapExportObjX', '40'); dispatch(p, '#mapExportObjX'); p.fill('#mapExportObjY', '30'); dispatch(p, '#mapExportObjY')
    assert abs(p.evaluate('MapExport.state().positions.title')['x'] * pw_mm - 40) < 0.2
    assert abs(p.evaluate('MapExport.state().positions.title')['y'] * ph_mm - 30) < 0.2
    # lock prevents dragging
    p.check('#mapExportObjLock'); assert p.evaluate('MapExport.state().objStyles.title.locked') is True
    x_before = p.evaluate('MapExport.state().positions.title')['x']
    rect = p.evaluate("() => { const r=document.getElementById('mapExportPreview').getBoundingClientRect(); return {left:r.left, top:r.top, width:r.width, height:r.height}; }")
    click_x = rect['left'] + (40 + 15) / pw_mm * rect['width']; click_y = rect['top'] + (30 + 8) / ph_mm * rect['height']
    p.mouse.move(click_x, click_y); p.mouse.down(); p.mouse.move(click_x + 30, click_y + 20, steps=3); p.mouse.up()
    assert abs(p.evaluate('MapExport.state().positions.title')['x'] - x_before) < 1e-9, 'locked object must not move'
    p.uncheck('#mapExportObjLock')
    # layer order
    z_before = p.evaluate('MapExport.state().zOrder')
    p.click('#mapExportObjFront'); z_after = p.evaluate('MapExport.state().zOrder')
    assert z_after[-1] == 'title' and z_after != z_before, (z_before, z_after)
    p.click('#mapExportObjBack'); assert p.evaluate('MapExport.state().zOrder')[0] == 'title'
    # visibility chip from object panel
    h_vis = stats(p)['hash']; p.uncheck('#mapExportObjVisible'); assert p.evaluate('MapExport.state().show.title') is False and stats(p)['hash'] != h_vis
    # Hidden objects leave the inspector. Restore from the preview toolbar.
    p.click('.mx-chips [data-mx-toggle="title"]')
    pick_object(p, 'title')
    assert p.is_checked('#mapExportObjVisible')
    # reset object
    p.click('#mapExportObjReset'); assert 'title' not in p.evaluate('MapExport.state().positions') and p.evaluate('MapExport.state().scales.title') == 1

    # legend object
    pick_object(p, 'legend'); open_fold(p, '#mapExportObjContentFold')
    rows = p.locator('#mapExportLegendItemsList .legend-order-row')
    assert rows.count() >= 4, rows.count()
    h_leg = stats(p)['hash']
    rows.nth(1).locator('[data-mx-legend-action="toggle"]').click(); p.wait_for_timeout(40)
    assert len(p.evaluate('MapExport.state().legendHidden')) == 1 and stats(p)['hash'] != h_leg
    rows.nth(2).locator('[data-mx-legend-action="up"]').click(); p.wait_for_timeout(40)
    assert len(p.evaluate('MapExport.state().legendOrder')) >= 4
    # The hidden row moved down when its neighbour moved up.
    rows.nth(2).locator('[data-mx-legend-action="toggle"]').click(); p.wait_for_timeout(40)
    assert p.evaluate('MapExport.state().legendHidden') == []
    p.select_option('#mapExportObjLegendDensity', 'compact'); p.uncheck('#mapExportLegendTitleToggle')
    assert p.evaluate('MapExport.state().objStyles.legend.density') == 'compact' and p.evaluate('MapExport.state().legendTitle') is False
    p.check('#mapExportLegendTitleToggle'); p.select_option('#mapExportObjLegendDensity', 'normal')
    set_range(p, '#mapExportObjLegendTitleScale', 120); assert p.evaluate('MapExport.state().objStyles.legend.titleScale') == 120
    set_range(p, '#mapExportObjRadius', 3.5); assert p.evaluate('MapExport.state().radii.legend') == 3.5

    # scale object
    pick_object(p, 'scale'); open_fold(p, '#mapExportObjContentFold')
    h_sc = stats(p)['hash']
    p.check('#mapExportObjScaleNamed'); p.check('#mapExportObjScaleTransverse'); p.check('#mapExportScaleUnitM'); p.check('#mapExportScaleUnitMi')
    p.fill('#mapExportScaleManualDenom', '25000'); dispatch(p, '#mapExportScaleManualDenom')
    sc = p.evaluate('MapExport.state().scaleCfg')
    assert sc['named'] and sc['transverse'] and sc['manualDenom'] == 25000 and set(sc['units']) == {'m', 'km', 'mi'}, sc
    assert '25 000' in p.inner_text('#mapExportScaleAutoInfo') or '1 :' in p.inner_text('#mapExportScaleAutoInfo')
    assert stats(p)['hash'] != h_sc
    p.select_option('#mapExportObjScaleStyle', 'gradient'); set_range(p, '#mapExportObjScaleSegments', 5); p.uncheck('#mapExportObjScaleLabels'); p.uncheck('#mapExportObjScaleTicks')
    assert p.evaluate('MapExport.state().objStyles.scale')['barStyle'] == 'gradient' and p.evaluate('MapExport.state().objStyles.scale.segments') == 5
    # manual denom reset to auto and units sanitized: uncheck all units -> falls back to km when linear
    p.fill('#mapExportScaleManualDenom', '0'); dispatch(p, '#mapExportScaleManualDenom')
    for u in ('#mapExportScaleUnitM', '#mapExportScaleUnitKm', '#mapExportScaleUnitMi'):
        if p.is_checked(u): p.uncheck(u)
    assert p.evaluate('MapExport.state().scaleCfg.units') == ['km']
    # north object
    pick_object(p, 'north'); open_fold(p, '#mapExportObjContentFold')
    read = p.inner_text('#mapExportMagValue'); assert read and ('°' in read), read
    assert 'WMM2025' in p.inner_text('#mapExportMagNote')
    set_range(p, '#mapExportObjRadius', 2.0)  # hidden for north; no change made by handler
    h_n = stats(p)['hash']
    p.select_option('#mapExportObjNorthVariant', 'triad'); assert p.evaluate('MapExport.state().objStyles.north.variant') == 'triad'
    assert stats(p)['hash'] != h_n
    meta_triad = p.inner_text('#mapExportObjMeta'); assert '64' in meta_triad and '42' in meta_triad, meta_triad
    p.check('#mapExportObjNorthGrid'); assert p.evaluate('MapExport.state().northCfg.gridN') is True
    p.check('#mapExportObjNorthDiagram'); assert p.evaluate('MapExport.state().northCfg.diagram') is True
    p.uncheck('#mapExportObjNorthDiagram'); p.select_option('#mapExportObjNorthVariant', 'rose')
    p.uncheck('#mapExportObjNorthTrue'); p.uncheck('#mapExportObjNorthMagnetic'); p.check('#mapExportObjNorthMagnetic'); p.check('#mapExportObjNorthTrue')
    # watermark object
    pick_object(p, 'watermark'); open_fold(p, '#mapExportObjContentFold')
    h_wm = stats(p)['hash']; set_range(p, '#mapExportObjWatermarkLogo', 120)
    assert p.evaluate('MapExport.state().objStyles.watermark.logoScale') == 120 and stats(p)['hash'] != h_wm

    # title required for PNG; keep title card
    # WorldCover legend integration on visible layers
    tab(p, 'style')
    p.evaluate("preferences.worldcover=true;applyLayers();MapExport.open()")
    wait_preview(p)
    assert 'WorldCover' in p.evaluate("MapExport.snapshotInfo().credits")
    wc_hash = stats(p)['hash']
    assert p.evaluate('MapExport.legendModel().rows.length') >= 11
    assert any('Деревья' == r['label'] for r in p.evaluate('MapExport.legendModel().rows'))
    p.evaluate("preferences.worldcover=false;applyLayers();MapExport.open()")
    wait_preview(p)
    assert 'WorldCover' not in p.evaluate("MapExport.snapshotInfo().credits")

    # persisted state uses validated JSON and survives reload
    tab(p, 'sheet'); p.select_option('#mapExportFormat', 'A3'); p.select_option('#mapExportOrientation', 'landscape'); p.select_option('#mapExportDpi', '150')
    tab(p, 'object'); pick_object(p, 'legend'); open_fold(p, '#mapExportObjContentFold')
    p.locator('#mapExportLegendItemsList .legend-order-row').nth(1).locator('[data-mx-legend-action="toggle"]').click()
    stored = p.evaluate("JSON.parse(localStorage.getItem('geo.mapExport'))")
    assert stored['format'] == 'A3' and stored['orientation'] == 'landscape' and stored['title'] == 'Окрестности озера', stored
    assert stored['style'] == 'clean' and stored['camera'] == 'top' and stored['paper'] is None and p.evaluate('MapExport.state().paper') == '#ffffff', stored
    assert len(stored['legendHidden']) == 1 and stored['frame']['lines'] == 2 and stored['coordPlace'] == 'frame', stored

    # export A3 landscape 150 DPI PNG and download
    res = p.evaluate(EXPORT_INFO_JS)
    assert res['type'] == 'image/png' and res['sig'] == [137, 80, 78, 71, 13, 10, 26, 10], res
    assert (res['width'], res['height']) == (2480, 1754) and res['size'] > 20000, res
    h1 = p.evaluate(EXPORT_HASH_JS)
    set_range(p, '#mapExportShiftX', -60); h2 = p.evaluate(EXPORT_HASH_JS)
    assert h1['hash'] != h2['hash'], 'map shift must change exported PNG'
    set_range(p, '#mapExportMapScale', 1.5); h3 = p.evaluate(EXPORT_HASH_JS)
    assert h3['hash'] != h2['hash'], 'map scale must change exported PNG'
    tab(p, 'sheet'); open_fold(p, '#mapExportPositionFold')
    p.click('#mapExportResetMap')
    with p.expect_download(timeout=30000) as dl:
        p.click('#mapExportDownload')
    download = dl.value
    assert download.suggested_filename == 'geoloom-map-A3-landscape.png', download.suggested_filename
    with open(download.path(), 'rb') as fh:
        data = fh.read()
    assert png_size(data) == (2480, 1754)
    from PIL import Image
    with Image.open(download.path()) as image:
        assert all(abs(n - 150) < .02 for n in image.info['dpi'])
        image.verify()
    # settings changed during encoding cannot rename an already rendered file
    with p.expect_download(timeout=30000) as delayed:
        p.evaluate("""() => { $('mapExportDownload').click(); $('mapExportFormat').value='Letter'; $('mapExportFormat').dispatchEvent(new Event('change')); }""")
    assert delayed.value.suggested_filename == 'geoloom-map-A3-landscape.png'
    p.select_option('#mapExportFormat', 'A5'); p.select_option('#mapExportOrientation', 'portrait'); p.select_option('#mapExportDpi', '300')
    res = p.evaluate(EXPORT_INFO_JS)
    assert (res['width'], res['height']) == (1748, 2480) and res['sig'] == [137, 80, 78, 71, 13, 10, 26, 10], res

    # close releases preview canvas; repeated open calls stay safe; capture invalidation
    p.evaluate('MapExport.close()')
    p.wait_for_function("!document.getElementById('mapExportDialog').open")
    p.wait_for_function("document.getElementById('mapExportPreview').width === 0 && document.getElementById('mapExportPreview').height === 0")
    p.evaluate('MapExport.open(); MapExport.open()')
    p.locator('#mapExportDialog[open]').wait_for(state='visible')
    wait_preview(p)
    assert stats(p)['colors'] >= 20
    assert p.evaluate("""async () => {
      const loaded=map.loaded, get=map.getCanvas;
      map.loaded=()=>false;
      const task=MapExport.open();
      const pending=!MapExport.snapshotInfo().ready && document.getElementById('mapExportDownload').disabled;
      const blocked=await MapExport.exportBlob().then(()=>false,()=>true);
      map.loaded=loaded;
      await task;
      map.getCanvas=()=>null;
      try{await MapExport.open()}finally{map.getCanvas=get}
      return pending && blocked && !MapExport.snapshotInfo().ready &&
        document.getElementById('mapExportDownload').disabled && await MapExport.exportBlob().then(()=>false,()=>true)
    }""")
    p.evaluate('MapExport.open()'); wait_preview(p)

    # narrow viewport: stacked preview above settings, no overlap / horizontal overflow
    p.set_viewport_size({'width': 640, 'height': 800}); p.wait_for_timeout(120)
    geom = p.evaluate("""() => {
      const pr=document.querySelector('#mapExportDialog .mx-preview').getBoundingClientRect();
      const side=document.querySelector('#mapExportDialog .mx-side').getBoundingClientRect();
      const d=document.getElementById('mapExportDialog').getBoundingClientRect();
      const b=document.querySelector('#mapExportDialog .mx-body');
      return {previewBottom:pr.bottom, sideTop:side.top, dialogW:d.width, bodyOverflowX:b.scrollWidth-b.clientWidth, dlgOverflowX:document.getElementById('mapExportDialog').scrollWidth-document.getElementById('mapExportDialog').clientWidth};
    }""")
    assert geom['sideTop'] >= geom['previewBottom'] - 1, geom
    assert geom['dialogW'] <= 640 and geom['dlgOverflowX'] <= 1, geom
    assert geom['bodyOverflowX'] <= 1, geom
    p.set_viewport_size({'width': 320, 'height': 800})
    theme = p.evaluate('document.documentElement.dataset.theme')
    p.evaluate("document.documentElement.dataset.theme='light'")
    for name in ('style', 'sheet', 'map', 'text', 'object'):
        tab(p, name)
        assert p.evaluate('''() => {
          const d = document.getElementById('mapExportDialog');
          return d.querySelector('.mx-meta').getBoundingClientRect().right <=
                 d.querySelector('.mx-status').getBoundingClientRect().left &&
                 [d, ...d.querySelectorAll('.mx-body,.mx-preview,.mx-side,.mx-tabs,.mx-foot')]
                   .every(el => el.scrollWidth <= el.clientWidth + 1);
        }'''), name
    p.evaluate('v=>document.documentElement.dataset.theme=v', theme)
    p.set_viewport_size({'width': 1360, 'height': 860}); p.wait_for_timeout(80)
    p.keyboard.press('Escape')
    p.wait_for_function("!document.getElementById('mapExportDialog').open")
    p.wait_for_function("document.getElementById('mapExportPreview').width === 0")

    # A saved 10° step misses the entire Adriatic viewport. Keep it for wider views.
    p.evaluate("() => { map.jumpTo({center:[14.5,45.3], zoom:8, pitch:0, bearing:0}); }")
    p.evaluate('MapExport.open()'); wait_preview(p)
    tab(p, 'map'); p.click('#mapExportGridTab')
    for axis in ('Lon', 'Lat'):
        sel = '#mapExportGridStep' + axis
        p.fill(sel, '10'); dispatch(p, sel)
    assert 'Автошаг' in p.inner_text('#mapExportGridHint')
    assert len(p.evaluate('MapExport.labels()')) >= 3
    assert p.evaluate('MapExport.state().grid.stepLon === 10 && MapExport.state().grid.stepLat === 10')
    p.evaluate('MapExport.close()')

    # persistence across reload
    p.evaluate('MapExport.open()'); wait_preview(p)
    tab(p, 'style'); select_style(p, 'engraving')
    p.click('#mapExportPaperPick'); p.click('#mapExportColorPop .color-swatch[data-color="#f5e8bc"]'); p.click('#mapExportColorApply')
    set_camera(p, 'tilt')
    tab(p, 'sheet'); open_fold(p, '#mapExportPositionFold'); set_range(p, '#mapExportShiftX', 35); set_range(p, '#mapExportShiftY', -20); set_range(p, '#mapExportMapScale', 1.75)
    stored = p.evaluate("JSON.parse(localStorage.getItem('geo.mapExport'))")
    assert stored['style'] == 'engraving' and stored['camera'] == 'tilt' and stored['paper'] == '#f5e8bc', stored
    assert stored['map'] == {'x': 35, 'y': -20, 'scale': 1.75}, stored['map']
    p.reload(); p.evaluate('atlasReady'); p.evaluate('MapExport.open()'); p.locator('#mapExportDialog[open]').wait_for(state='visible'); wait_preview(p)
    st = p.evaluate('MapExport.state()')
    assert (st['style'], st['camera'], st['paper']) == ('engraving', 'tilt', '#f5e8bc'), st
    assert st['mapShiftX'] == 35 and st['mapShiftY'] == -20 and st['mapScale'] == 1.75, st
    assert p.input_value('#mapExportShiftX') == '35' and p.input_value('#mapExportShiftY') == '-20' and p.input_value('#mapExportMapScale') == '1.75'
    assert p.evaluate("document.querySelector('#mapExportCameraSeg [data-mx-camera=\"tilt\"]').getAttribute('aria-pressed')") == 'true'
    p.evaluate('MapExport.close()'); p.wait_for_function("!document.getElementById('mapExportDialog').open")

    # invalid stored values sanitized; legacy flattened settings migrate
    p.evaluate(r"""() => localStorage.setItem('geo.mapExport', '{"style":"neon","camera":"sideways","format":"B0","orientation":"diagonal","dpi":9999,"title":"A\\u0000B","paper":"red","margin":999,"border":"yes","overflow":1,"overflowOffset":-50,"mapShiftX":999,"mapShiftY":"left","mapScale":99,"__proto__":{"polluted":"x"}}')""")
    p.reload(); p.evaluate('atlasReady'); assert p.evaluate("({}).polluted === undefined")
    p.evaluate('MapExport.open()'); p.locator('#mapExportDialog[open]').wait_for(state='visible'); wait_preview(p)
    st = p.evaluate('MapExport.state()')
    assert (st['format'], st['orientation'], st['dpi']) == ('A4', 'portrait', 300), st
    assert (st['style'], st['camera'], st['paper']) == ('clean', 'top', '#ffffff'), st
    assert st['title'] == 'A B' and st['margins']['t'] == 100 and st['overflow'] is False and st['overflowOffset'] == 0, st
    assert st['mapShiftX'] == 100 and st['mapShiftY'] == 0 and st['mapScale'] == 3, st
    assert st['border'] is True and st['legend'] is True and st['scale'] is True and st['north'] is True, st
    p.evaluate('MapExport.close()'); p.wait_for_function("!document.getElementById('mapExportDialog').open")
    # legacy style id and flattened legacy keys migrate on load
    p.evaluate(r"""() => localStorage.setItem('geo.mapExport', JSON.stringify({style:'vintage',format:'A5',orientation:'landscape',dpi:150,title:'Старый лист',paper:'#ead9b4',margin:18,border:false,legend:true,scale:false,north:true,mapShiftX:25,mapShiftY:-15,mapScale:1.4}))""")
    p.reload(); p.evaluate('atlasReady'); p.evaluate('MapExport.open()'); p.locator('#mapExportDialog[open]').wait_for(state='visible'); wait_preview(p)
    st = p.evaluate('MapExport.state()')
    assert st['style'] == 'engraving' and st['title'] == 'Старый лист' and st['margins'] == {'t': 18, 'r': 18, 'b': 18, 'l': 18}, st
    assert st['border'] is False and st['show']['frame'] is False and st['scale'] is False and st['show']['scale'] is False, st
    assert st['mapShiftX'] == 25 and st['mapShiftY'] == -15 and st['mapScale'] == 1.4, st
    p.evaluate('MapExport.close()')

    # Exercise local satellite tiles at two levels without network access.
    p.evaluate("map.jumpTo({center:[12,43], zoom:4, pitch:0})")
    p.evaluate("MapExport.open()")
    wait_preview(p)
    limit = p.eval_on_selector('#mapExportLOD', 'el => Number(el.max)')
    assert limit == 19, limit
    for z in (2, 3):
        p.eval_on_selector('#mapExportLOD', """(el, z) => {
            el.value = z; el.dispatchEvent(new Event('input'));
        }""", z)
        wait_preview(p)
        tiles = p.evaluate('MapExport.snapshotInfo().tiles')
        assert tiles and tiles['z'] == z and 0 < tiles['loaded'] <= 120, tiles
        assert p.evaluate("!map.getSource('geoloom-export-detail')")
    # Give z17 a distinct colour so a successful fetch without compositing fails.
    import io
    patch = io.BytesIO()
    Image.new('RGB', (256, 256), (255, 0, 255)).save(patch, 'PNG')
    p.route('**/tile/17/**', lambda r: r.fulfill(
        body=patch.getvalue(), content_type='image/png', headers={'Access-Control-Allow-Origin': '*'}))
    p.evaluate("""() => {
        const original = readTile;
        window.detailRequests = [];
        readTile = (...args) => {
            if (!args[3] && args[0].startsWith('17/')) detailRequests.push(args[0]);
            return original(...args);
        };
        map.jumpTo({center:[12,43], zoom:14, pitch:0});
    }""")
    before = p.evaluate('[map.getCanvas().width, map.getCanvas().height]')
    p.eval_on_selector('#mapExportLOD', """el => {
        el.value = 17; el.dispatchEvent(new Event('input'));
    }""")
    p.wait_for_function('MapExport.snapshotInfo().ready', timeout=90000)
    assert p.evaluate('!mapExportTileConfirm.hidden && detailRequests.length === 0')
    p.evaluate('mapExportTileConfirm.click()')
    p.wait_for_function('MapExport.snapshotInfo().ready', timeout=90000)
    shot = p.evaluate('MapExport.snapshotInfo()')
    assert shot['tiles'] and shot['tiles']['z'] == 17, shot
    assert shot['tiles']['cropped']
    requested = p.evaluate('new Set(detailRequests).size')
    overlays = sum(level['total'] for level in shot['tiles'].get('levels', []))
    assert 128 < requested == shot['tiles']['loaded'] - overlays < p.evaluate('ExportTiles.plan(map,17,17).total')
    assert requested + overlays == int(p.get_attribute('#mapExportTileConfirm', 'data-count'))
    assert shot['zoom'] == 14 and shot['width'] > before[0], shot
    assert p.evaluate('[map.getCanvas().width, map.getCanvas().height]') == before
    assert p.evaluate("!map.getSource('geoloom-export-detail')")
    magenta = p.evaluate("""async () => {
        function count(image) {
            const c = document.createElement('canvas'); c.width = c.height = 64;
            const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0, 64, 64);
            const d = ctx.getImageData(0, 0, 64, 64).data;
            let n = 0;
            for (let i=0; i<d.length; i+=4)
                if (d[i] > d[i+1]+60 && d[i+2] > d[i+1]+60) n++;
            return n;
        }
        const png = await createImageBitmap(await MapExport.exportBlob());
        return [count(mapExportPreview), count(mapExportDetail), count(png)];
    }""")
    assert min(magenta) > 500, magenta
    original = p.evaluate('Math.max(mapExportPreview.width, mapExportPreview.height)')
    p.click('#mapExportZoomIn')
    assert p.evaluate('Math.max(mapExportPreview.width, mapExportPreview.height)') > original
    # Changing the footprint must invalidate the old detail image.
    p.eval_on_selector('#mapExportMapScale', """el => {
        el.value = 3; el.dispatchEvent(new Event('input'));
    }""")
    wait_preview(p)
    smaller = p.evaluate('MapExport.snapshotInfo().tiles')
    assert smaller and 0 < smaller['loaded'] < requested, smaller
    p.evaluate("preferences.contours=true; syncContours()")
    set_camera(p, 'tilt', timeout=130000)
    relief = p.evaluate('MapExport.snapshotInfo()')
    assert relief['reliefActive'] and relief['pitch'] > 0 and relief['tiles'], relief
    assert 0 < relief['tiles']['heights'] <= 12, relief
    assert p.evaluate("!map.getTerrain() && !map.getSource('geoloom-export-dem') && !exportContourPlan")
    assert p.evaluate("map.getPitch() === 0 && !preferences.terrain")
    p.evaluate('MapExport.close()')

    assert not errors, errors
    ctx.close(); browser.close()
    print('map export OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
