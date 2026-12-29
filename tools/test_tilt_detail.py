"""Settings detail slider, persisted LOD shift, fixed high default and tilt continuity."""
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

            # Slider lives in the settings dialog, not on the map overlay.
            ui = page.evaluate("""() => {
              const ctl=document.getElementById('detailCtl'), slider=document.getElementById('detailFactor');
              if(!ctl||!slider||!document.getElementById('detailValue'))return null;
              const r=ctl.getBoundingClientRect();
              return {onScreen:!!document.querySelector('body > #detailCtl')||r.width>0||r.height>0,
                      inSettings:!!ctl.closest('dialog#options'), min:slider.min, max:slider.max, step:slider.step,
                      label:ctl.getAttribute('aria-label')};
            }""")
            assert ui == {'onScreen': False, 'inSettings': True, 'min': '-2', 'max': '2', 'step': '0.25', 'label': 'Детализация карты и рельефа'}, ui
            page.evaluate("openSettings()")
            panel = page.evaluate("""() => {
              const dlg=document.getElementById('options'), r=dlg.getBoundingClientRect();
              const ctl=document.getElementById('detailCtl'), s=document.getElementById('detailFactor');
              const b=ctl.getBoundingClientRect(), sb=s.getBoundingClientRect();
              return {open:dlg.open, visible:b.width>0&&b.height>0&&sb.width>=120&&b.left>=r.left&&b.right<=r.right,
                      value:s.value, text:document.getElementById('detailValue').textContent};
            }""")
            assert panel == {'open': True, 'visible': True, 'value': '0', 'text': '0'}, panel

            # Preview updates the label; the form saves the new LOD shift.
            base = page.evaluate("({img:viewLod(11.3,50,10,100),dem:detailLod(11.3,50,10,100)})")
            page.evaluate("document.getElementById('detailFactor').value='0.25';document.getElementById('detailFactor').oninput()")
            preview = page.evaluate("({text:document.getElementById('detailValue').textContent, value:options.detailFactor})")
            assert preview == {'text': '+0,25', 'value': '0'}, preview
            page.evaluate("document.getElementById('settingsForm').requestSubmit()")
            after = page.evaluate("""() => ({value:options.detailFactor, saved:JSON.parse(localStorage.geoOptions).detailFactor,
              slider:document.getElementById('detailFactor').value, text:document.getElementById('detailValue').textContent,
              img:viewLod(11.3,50,10,100), dem:detailLod(11.3,50,10,100),
              terrainZoom:map.getSource('heightmap').calculateTileZoom(11.3,50,10,100)})""")
            assert after['value'] == '0.25' and after['saved'] == '0.25' and after['slider'] == '0.25' and after['text'] == '+0,25', after
            assert after['img'] > base['img'] and after['dem'] > base['dem'] and abs(after['terrainZoom'] - after['dem']) < 1e-9, (base, after)
            # Closing without saving discards a preview change.
            page.evaluate("openSettings();document.getElementById('detailFactor').value='-1';document.getElementById('detailFactor').oninput();document.getElementById('closeOptions').click()")
            assert page.evaluate("options.detailFactor==='0.25' && detailFactor()===0.25")
            page.evaluate("openSettings();document.getElementById('detailFactor').value='0';document.getElementById('detailFactor').oninput();document.getElementById('settingsForm').requestSubmit()")
            assert page.evaluate("options.detailFactor==='0' && JSON.parse(localStorage.geoOptions).detailFactor==='0' && document.getElementById('detailValue').textContent==='0'")
            # Choosing high preset fixes the detail shift at the current +1.75.
            page.evaluate("openSettings();const q=document.getElementById('graphicsQuality');q.value='high';q.dispatchEvent(new Event('change',{bubbles:true}))")
            assert page.evaluate("({value:document.getElementById('detailFactor').value,text:document.getElementById('detailValue').textContent})") == {'value': '1.75', 'text': '+1,75'}
            page.evaluate("document.getElementById('closeOptions').click()")
            assert page.evaluate("options.detailFactor==='0'")
            taper = page.evaluate("""() => {
              options.detailFactor='0';
              const f0=viewLod(11.1,0,1,1), far0=viewLod(11.1,6,1,1), d0=detailLod(11.1,0,1,1), dfar0=detailLod(11.1,6,1,1);
              options.detailFactor='1.5';
              return {focusImg:viewLod(11.1,0,1,1)-f0, farImg:viewLod(11.1,6,1,1)-far0,
                      focusDem:detailLod(11.1,0,1,1)-d0, farDem:detailLod(11.1,6,1,1)-dfar0};
            }""")
            assert taper['focusImg'] > .8 and taper['focusDem'] > 1.4 and abs(taper['farImg']) < 1e-9 and abs(taper['farDem']) < 1e-9, taper
            page.evaluate("options.detailFactor='0'")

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

            # The value persists across reload; closing without saving discards edits.
            page.evaluate("openSettings();document.getElementById('detailFactor').value='-1.25';document.getElementById('detailFactor').oninput();document.getElementById('settingsForm').requestSubmit()")
            assert page.evaluate("options.detailFactor==='-1.25' && detailFactor()===-1.25")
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
            restored = page2.evaluate("(()=>{openSettings();return {v:options.detailFactor, slider:document.getElementById('detailFactor').value, text:document.getElementById('detailValue').textContent}})()")
            assert restored == {'v': '-1.25', 'slider': '-1.25', 'text': '−1,25'}, restored
            page2.evaluate("document.getElementById('detailFactor').value='2';document.getElementById('detailFactor').oninput()")
            assert page2.evaluate("document.getElementById('detailValue').textContent==='+2' && options.detailFactor==='-1.25'")
            page2.evaluate("document.getElementById('settingsForm').requestSubmit()")
            assert page2.evaluate("options.detailFactor==='2' && JSON.parse(localStorage.geoOptions).detailFactor==='2'")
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

            # The topmost fully opaque overlay hides every opaque layer below
            # it, including in Esri mode; lowering its opacity restores them.
            ctx4, page4, errors4 = perf.open_page(
                browser, url, rec,
                layers={'base': 'satellite', 'satelliteMode': 'esri', 'modeVersion': 2, 'terrain': False,
                        'space': False, 'contours': False, 'opentopo': True,
                        'mapterhorn-imagery': True},
                options={'graphicsQuality': 'high', 'startup': 'don', 'detailFactor': '0'},
                viewport=(960, 540))
            perf.wait_ready_idle(page4)
            page4.evaluate("map.jumpTo({center:[9.5,46.9],zoom:10,pitch:0,bearing:0})")
            page4.wait_for_timeout(500)
            covered = page4.evaluate("""() => ({want:desiredSatellite(), hd:!!map.getSource('hd'),
              topo:!!map.getLayer('opentopo'), mapterhorn:!!map.getLayer('mapterhorn-imagery')})""")
            assert covered == {'want': None, 'hd': False, 'topo': False, 'mapterhorn': True}, covered
            page4.evaluate("preferences.paperOpacity={...(preferences.paperOpacity||{}),'opentopo':50,'mapterhorn-imagery':100}")
            page4.evaluate("if(rasterCoverageChanged())applyImagery()")
            covered = page4.evaluate("""() => ({want:desiredSatellite(), hd:!!map.getSource('hd'),
              topo:!!map.getLayer('opentopo'), mapterhorn:!!map.getLayer('mapterhorn-imagery')})""")
            assert covered == {'want': None, 'hd': False, 'topo': False, 'mapterhorn': True}, covered
            page4.evaluate("preferences.paperOpacity={...(preferences.paperOpacity||{}),'opentopo':50,'mapterhorn-imagery':50}")
            page4.evaluate("if(rasterCoverageChanged())applyImagery()")
            covered = page4.evaluate("""() => ({want:desiredSatellite(), hd:!!map.getSource('hd'),
              topo:!!map.getLayer('opentopo'), mapterhorn:!!map.getLayer('mapterhorn-imagery')})""")
            assert covered == {'want': 'hd', 'hd': True, 'topo': True, 'mapterhorn': True}, covered
            page4.evaluate("preferences.paperOpacity={...(preferences.paperOpacity||{}),'opentopo':100,'mapterhorn-imagery':50}")
            page4.evaluate("if(rasterCoverageChanged())applyImagery()")
            covered = page4.evaluate("""() => ({want:desiredSatellite(), hd:!!map.getSource('hd'),
              topo:!!map.getLayer('opentopo'), mapterhorn:!!map.getLayer('mapterhorn-imagery')})""")
            assert covered == {'want': None, 'hd': False, 'topo': True, 'mapterhorn': True}, covered
            page4.evaluate("preferences.paperOpacity={...(preferences.paperOpacity||{}),'mapterhorn-imagery':100}")
            page4.evaluate("if(rasterCoverageChanged())applyImagery()")
            assert not errors4, errors4
            ctx4.close()

            # A fresh high preset uses the fixed +1.75 detail value.
            ctx5, page5, errors5 = perf.open_page(
                browser, url, rec,
                layers={'base': 'satellite', 'satelliteMode': 'sentinel', 'terrain': False,
                        'space': False, 'contours': False},
                options={'graphicsQuality': 'high', 'startup': 'don'},
                viewport=(960, 540))
            perf.wait_ready_idle(page5)
            fixed = page5.evaluate("(()=>{openSettings();return {v:options.detailFactor,f:detailFactor(),slider:document.getElementById('detailFactor').value,text:document.getElementById('detailValue').textContent}})()")
            assert fixed == {'v': '1.75', 'f': 1.75, 'slider': '1.75', 'text': '+1,75'}, fixed
            assert not errors5, errors5
            ctx5.close()

            # High-detail Esri and WorldCover keep bounded tile counts.
            ctx6, page6, errors6 = perf.open_page(
                browser, url, rec,
                layers={'base': 'satellite', 'satelliteMode': 'esri', 'modeVersion': 2,
                        'terrain': True, 'space': False, 'contours': False, 'osmEnabled': False},
                options={'graphicsQuality': 'high', 'detailFactor': '1.75', 'startup': 'don'},
                viewport=(1600, 900))
            perf.wait_ready_idle(page6)
            page6.evaluate("map.jumpTo({center:[10.977,46.6616],zoom:13.7014,pitch:53.96,bearing:-30.44})")
            page6.wait_for_function("map.getSource('hd') && map.style.tileManagers.hd.getRenderableIds().length>0 && map.style.tileManagers.heightmap?.getRenderableIds?.().length>0", timeout=15000)
            hd = page6.evaluate("""() => {
              const tm=map.style.tileManagers.hd, ids=tm.getRenderableIds(), zs={};
              for(const k of ids){const z=tm.getTileByID(k)?.tileID?.canonical?.z ?? +String(k).split('/')[0]; zs[z]=(zs[z]||0)+1;}
              return {tileSize:map.getSource('hd').tileSize, count:ids.length, zs,
                heightmap:map.style.tileManagers.heightmap.getRenderableIds().length,
                stacks:map.painter?.renderToTexture?._stacks?.length};
            }""")
            assert hd['tileSize'] == 512 and 10 < hd['count'] < 250 and max(map(int, hd['zs'])) <= 16, hd
            assert hd['heightmap'] > 0 and hd['stacks'] == 1, hd
            sizes = page6.evaluate("""() => {
              const high=map.getSource('hd').tileSize, out={high};
              options.detailFactor='0';applyGraphics();out.detail0=map.getSource('hd').tileSize;
              options.graphicsQuality='medium';out.medium=hdTileSize();
              options.graphicsQuality='low';out.low=hdTileSize();
              options.graphicsQuality='high';options.detailFactor='1.75';applyGraphics();
              out.restored=map.getSource('hd').tileSize;
              return out;
            }""")
            assert sizes == {'high': 512, 'detail0': 256, 'medium': 256, 'low': 512, 'restored': 512}, sizes
            wc_url = page6.evaluate("""async () => {
              const orig=window.fetch; let url='';
              window.fetch=(u,...a)=>{url=String(u?.url||u); return Promise.reject(new Error('probe'));};
              try{await maplibregl.config.REGISTERED_PROTOCOLS.worldcover({url:'worldcover://10/550/350'},new AbortController());}catch{}
              window.fetch=orig; return url;
            }""")
            assert 'WIDTH=512' in wc_url and 'HEIGHT=512' in wc_url, wc_url
            assert page6.evaluate("providers.worldcover.tileSize===512"), page6.evaluate("providers.worldcover")
            assert not errors6, errors6
            ctx6.close()
            browser.close()
    finally:
        srv.shutdown()
    print('Tilt and detail control OK')


if __name__ == '__main__':
    main()
