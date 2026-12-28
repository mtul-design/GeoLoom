"""On-screen detail slider, persisted LOD shift and tilt continuity checks."""
import perf
from playwright.sync_api import sync_playwright


def main():
    perf.mock_assets()
    srv, port = perf.start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            rec = perf.Recorder()
            ctx, page, errors = perf.open_page(
                browser, url, rec,
                layers={'base': 'satellite', 'satelliteMode': 'sentinel', 'terrain': True,
                        'space': True, 'contours': False},
                options={'graphicsQuality': 'high', 'startup': 'don', 'detailFactor': '0'},
                viewport=(1100, 680))
            perf.wait_ready_idle(page)
            page.evaluate("map.jumpTo({center:[42.439,43.355],zoom:10.5,pitch:0,bearing:0})")
            page.wait_for_function('terrainActive && map.getSource("heightmap")', timeout=15000)

            # The slider is visible on screen, near the zoom controls.
            ui = page.evaluate("""() => {
              const ctl=document.getElementById('detailCtl'), slider=document.getElementById('detailFactor');
              const zoom=document.querySelector('.zoom');
              if(!ctl||!slider||!document.getElementById('detailMinus')||!document.getElementById('detailPlus')||!document.getElementById('detailValue'))return null;
              const r=ctl.getBoundingClientRect(), z=zoom.getBoundingClientRect(), s=slider.getBoundingClientRect();
              const others=[z,document.querySelector('header').getBoundingClientRect(),document.querySelector('nav').getBoundingClientRect()];
              const overlap=o=>!(r.right<=o.left||r.left>=o.right||r.bottom<=o.top||r.top>=o.bottom);
              return {visible:r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&!others.some(overlap)&&r.top<innerHeight*.25&&Math.abs((r.left+r.right)/2-innerWidth/2)<3, value:slider.value,
                      min:slider.min, max:slider.max, step:slider.step, label:ctl.getAttribute('aria-label'), text:document.getElementById('detailValue').textContent,
                      sliderWidth:s.width};
            }""")
            assert ui and ui['visible'] and ui['value'] == '0' and ui['min'] == '-2' and ui['max'] == '2' and ui['step'] == '0.25', ui
            assert ui['label'] == 'Детализация карты и рельефа' and ui['text'] == '0' and ui['sliderWidth'] >= 70, ui

            # Coefficient shifts both imagery and DEM LOD immediately and is saved.
            base = page.evaluate("({img:viewLod(11.3,50,10,100),dem:detailLod(11.3,50,10,100)})")
            page.click('#detailPlus')
            after = page.evaluate("""() => ({value:options.detailFactor, saved:JSON.parse(localStorage.geoOptions).detailFactor,
              slider:document.getElementById('detailFactor').value, text:document.getElementById('detailValue').textContent,
              img:viewLod(11.3,50,10,100), dem:detailLod(11.3,50,10,100),
              terrainZoom:map.getSource('heightmap').calculateTileZoom(11.3,50,10,100)})""")
            assert after['value'] == '0.25' and after['saved'] == '0.25' and after['slider'] == '0.25' and after['text'] == '+0,25', after
            assert after['img'] > base['img'] and after['dem'] > base['dem'] and abs(after['terrainZoom'] - after['dem']) < 1e-9, (base, after)
            page.click('#detailValue')
            assert page.evaluate("options.detailFactor==='0' && JSON.parse(localStorage.geoOptions).detailFactor==='0' && document.getElementById('detailValue').textContent==='0'")
            taper = page.evaluate("""() => {
              options.detailFactor='0';
              const f0=viewLod(11.1,0,1,1), far0=viewLod(11.1,6,1,1), d0=detailLod(11.1,0,1,1), dfar0=detailLod(11.1,6,1,1);
              options.detailFactor='1.5';
              return {focusImg:viewLod(11.1,0,1,1)-f0, farImg:viewLod(11.1,6,1,1)-far0,
                      focusDem:detailLod(11.1,0,1,1)-d0, farDem:detailLod(11.1,6,1,1)-dfar0};
            }""")
            assert taper['focusImg'] > .8 and taper['focusDem'] > 1.4 and abs(taper['farImg']) < 1e-9 and abs(taper['farDem']) < 1e-9, taper
            page.click('#detailValue')

            # Tilt no longer drops focus detail abruptly around the old 52 degree threshold.
            tilt = page.evaluate("""() => {
              const beforeView=viewLod(9,.5,.64,1), afterView=viewLod(9,.5,.60,1);
              const beforeDem=detailLod(9,.5,.64,1), afterDem=detailLod(9,.5,.60,1);
              map.jumpTo({center:[42.439,43.355],zoom:10.5,pitch:0,bearing:0});
              const flatView=Math.round(viewLod(10.5,.9,.423,1)), flatDem=map.getSource('heightmap').calculateTileZoom(10.5,.9,.423,1);
              map.jumpTo({center:[42.439,43.355],zoom:10.5,pitch:65,bearing:0});
              const tiltView=Math.round(viewLod(10.5,.9,.423,1)), tiltDem=map.getSource('heightmap').calculateTileZoom(10.5,.9,.423,1);
              return {beforeView,afterView,beforeDem,afterDem,flatView,tiltView,flatDem,tiltDem};
            }""")
            assert abs(tilt['beforeView'] - tilt['afterView']) < .05 and abs(tilt['beforeDem'] - tilt['afterDem']) < .2, tilt
            assert tilt['tiltView'] >= tilt['flatView'] and tilt['tiltDem'] >= tilt['flatDem'], tilt
            # Far tiles stay lighter than the focus at tilt.
            far = page.evaluate("({img:viewLod(10.5,4,.423,1),dem:detailLod(10.5,4,.423,1)})")
            foc = page.evaluate("({img:viewLod(10.5,.9,.423,1),dem:detailLod(10.5,.9,.423,1)})")
            assert far['img'] < foc['img'] and far['dem'] < foc['dem'], (far, foc)

            # Hillshade survives a tilt gesture.
            visible = page.evaluate("""() => {
              map.jumpTo({center:[42.439,43.355],zoom:11,pitch:60,bearing:0});
              map.fire('movestart');
              const v=map.getLayoutProperty('sunlight','visibility');
              map.fire('moveend');
              return v;
            }""")
            assert visible != 'none', visible

            # The value persists across reload; the minus button and slider bounds work.
            page.evaluate("document.getElementById('detailFactor').value='-1.25';document.getElementById('detailFactor').oninput()")
            assert page.evaluate("options.detailFactor==='-1.25' && document.getElementById('detailValue').textContent==='−1,25'")
            page.evaluate("map.jumpTo({center:[42.439,43.355],zoom:10.5,pitch:0,bearing:0});0")
            state = ctx.storage_state()
            ctx2 = browser.new_context(viewport={'width': 1100, 'height': 680}, device_scale_factor=1, storage_state=state)
            ctx2.route('**/*', rec.handle)
            page2 = ctx2.new_page()
            errors2 = []
            page2.on('pageerror', lambda e: errors2.append(str(e)))
            page2.goto(url, wait_until='commit')
            page2.wait_for_load_state('domcontentloaded', timeout=30000)
            page2.wait_for_function("typeof atlasReady !== 'undefined'", timeout=30000)
            perf.wait_ready_idle(page2)
            restored = page2.evaluate("({v:options.detailFactor, slider:document.getElementById('detailFactor').value, text:document.getElementById('detailValue').textContent})")
            assert restored == {'v': '-1.25', 'slider': '-1.25', 'text': '−1,25'}, restored
            page2.click('#detailMinus')
            assert page2.evaluate("options.detailFactor==='-1.5'")
            page2.evaluate("document.getElementById('detailFactor').value='2';document.getElementById('detailFactor').oninput()")
            assert page2.evaluate("options.detailFactor==='2' && document.getElementById('detailPlus').disabled")
            assert not errors and not errors2, (errors, errors2)
            ctx2.close()

            # Opaque Mapterhorn Imagery covers the online base: keep the local
            # overview fallback but do not load or drape the hidden Sentinel layer.
            ctx3, page3, errors3 = perf.open_page(
                browser, url, rec,
                layers={'base': 'satellite', 'satelliteMode': 'sentinel', 'terrain': False,
                        'space': False, 'contours': False, 'mapterhorn-imagery': True},
                options={'graphicsQuality': 'high', 'startup': 'don', 'detailFactor': '0'},
                viewport=(960, 540))
            perf.wait_ready_idle(page3)
            page3.evaluate("map.jumpTo({center:[9.5,46.9],zoom:10,pitch:0,bearing:0})")
            page3.wait_for_timeout(600)
            covered = page3.evaluate("""() => ({want:desiredSatellite(), sat:!!map.getSource('satellite'),
              hd:!!map.getSource('hd'), overlay:!!map.getLayer('mapterhorn-imagery'),
              overview:map.getLayoutProperty('overview','visibility')})""")
            assert covered == {'want': None, 'sat': False, 'hd': False, 'overlay': True, 'overview': 'visible'}, covered
            page3.evaluate("preferences.paperOpacity={...(preferences.paperOpacity||{}),'mapterhorn-imagery':50}; applyLayers()")
            page3.wait_for_function("desiredSatellite()==='satellite' && !!map.getSource('satellite')", timeout=5000)
            page3.evaluate("preferences.paperOpacity={...(preferences.paperOpacity||{}),'mapterhorn-imagery':100}; applyLayers()")
            page3.wait_for_function("desiredSatellite()===null && !map.getSource('satellite')", timeout=5000)
            assert not errors3, errors3
            ctx3.close()
            browser.close()
    finally:
        srv.shutdown()
    print('Tilt and detail control OK')


if __name__ == '__main__':
    main()
