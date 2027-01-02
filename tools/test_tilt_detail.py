"""Fixed LOD, terrain draw distance, persistence and tilt continuity."""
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
            page.evaluate("void map.jumpTo({center:[42.439,43.355],zoom:10.5,pitch:0,bearing:0})")
            page.wait_for_function('terrainActive && map.getSource("heightmap")', timeout=15000)

            assert page.evaluate("detailFactor()===2.25 && options.terrainRange==='1' && Math.abs(minTerrainZoom-(6-Math.log2(2.25)))<1e-8")
            assert page.evaluate("!document.getElementById('detailFactor') && scaledDetail(1)===2.25 && scaledDetail(6)===0")
            page.evaluate("void map.jumpTo({zoom:4.7});0")
            page.wait_for_function("!terrainActive")
            page.evaluate("openSettings();$('terrainRange').value='2';$('terrainRange').oninput()")
            assert page.evaluate("$('terrainRangeValue').textContent==='2×' && options.terrainRange==='1'")
            page.evaluate("$('cancelSettings').click()")
            assert page.evaluate("!terrainActive && options.terrainRange==='1'")
            page.evaluate("openSettings();$('terrainRange').value='2';$('settingsForm').requestSubmit()")
            page.wait_for_function("terrainActive && !!map.terrain")
            page.evaluate("void map.jumpTo({zoom:10.5});0")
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

            assert page.evaluate("JSON.parse(localStorage.geoOptions).terrainRange==='2' && detailFactor()===2.25")
            page.evaluate("void map.jumpTo({center:[42.439,43.355],zoom:10.5,pitch:0,bearing:0});0")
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
            assert page2.evaluate("options.terrainRange==='2' && detailFactor()===2.25")
            page2.evaluate("openSettings();$('defaults').click();$('settingsForm').requestSubmit()")
            assert page2.evaluate("options.terrainRange==='1' && JSON.parse(localStorage.geoOptions).detailFactor==='2.25'")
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
            page3.evaluate("void map.jumpTo({center:[9.5,46.9],zoom:10,pitch:0,bearing:0})")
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
            page4.evaluate("void map.jumpTo({center:[9.5,46.9],zoom:10,pitch:0,bearing:0})")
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

            # Fresh high preset keeps the same fixed detail.
            ctx5, page5, errors5 = perf.open_page(
                browser, url, rec,
                layers={'base': 'satellite', 'satelliteMode': 'sentinel', 'terrain': False,
                        'space': False, 'contours': False},
                options={'graphicsQuality': 'high', 'startup': 'don'},
                viewport=(960, 540))
            perf.wait_ready_idle(page5)
            assert page5.evaluate("detailFactor()===2.25 && options.terrainRange==='1' && !$('detailFactor')")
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
            page6.evaluate("void map.jumpTo({center:[10.977,46.6616],zoom:13.7014,pitch:53.96,bearing:-30.44})")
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
            assert sizes == {'high': 512, 'detail0': 512, 'medium': 512, 'low': 512, 'restored': 512}, sizes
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
