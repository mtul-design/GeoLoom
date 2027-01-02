"""Visual and functional checks for the desktop preferences."""
import perf
from playwright.sync_api import sync_playwright

def run():
    perf.mock_assets()
    server,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge',headless=True)
            ctx=browser.new_context(viewport={'width':1100,'height':750})
            rec=perf.Recorder()
            ctx.route('**/*',rec.handle)
            p=ctx.new_page()
            errors=[]
            p.on('pageerror',lambda e: errors.append(str(e)))
            p.goto(f'http://127.0.0.1:{port}/index.html',wait_until='domcontentloaded')
            p.wait_for_function("typeof openSettings==='function' && typeof preferences==='object'")
            p.evaluate('atlasReady')
            assert p.evaluate("approachRate(100)<approachRate(1000) && approachRate(1000)<approachRate(10000)")
            assert p.evaluate("Math.abs(minTerrainZoom-(6-Math.log2(2.25)))<1e-8")
            p.evaluate('openSettings()')
            defaults=p.evaluate('({base:preferences.base,mode:preferences.satelliteMode,osm:preferences.osmEnabled,terrain:preferences.terrain,contours:preferences.contours,ocean:preferences.oceanSurface,detail:options.detailFactor})')
            assert defaults==dict(base="satellite", mode="esri", osm=True,terrain=True, contours=True, ocean=False,detail="2.25"),defaults
            # Release selection now belongs to the desktop host.
            assert p.evaluate("$('appVersion').textContent==='Web' && $('updateCheck').disabled")
            p.locator('#options').screenshot(path='artifacts/prefs.png')
            for size in [(1536,793),(1100,750),(390,640)]:
                p.set_viewport_size(dict(zip(['width','height'],size)))
                assert p.evaluate("""() => {
                    const d=document.getElementById('options'), l=document.getElementById('layerLibrary');
                    l.style.display='block';
                    const equal=d.offsetWidth===l.offsetWidth && d.offsetHeight===l.offsetHeight;
                    l.style.removeProperty('display');
                    return equal
                }"""),size
                for name in ['generalPrefs','scenePrefs','formatPrefs','networkPrefs','aboutApp']:
                    if p.is_visible('#prefsCategory'):
                        p.select_option('#prefsCategory',name)
                    else:
                        p.locator('[data-section="'+name+'"]').click()
                    assert p.evaluate("id=>document.getElementById(id).getBoundingClientRect().top < document.getElementById('prefsScroll').getBoundingClientRect().top+30",name),name
                    assert p.evaluate("document.getElementById('prefsScroll').scrollWidth<=document.getElementById('prefsScroll').clientWidth")
            p.select_option('#updateFrequency','manual')
            p.select_option('#prefsCategory','formatPrefs')
            p.select_option('#precision','6')
            p.click('#settingsForm button[type=submit]')
            assert p.evaluate("options.precision==='6' && options.updateFrequency==='manual'")
            p.evaluate("openSettings('updateCheck')")
            assert p.evaluate("$('updateCheck').disabled && $('options').open")
            p.click('#cancelSettings')
            p.evaluate('''() => {
                preferences.base='osm';preferences.terrain=false;saveLayerPreferences();
                localStorage.removeItem('geo.update.lastSuccess');
            }''')
            calls=[]
            p.on('request',lambda r:calls.append(r.url) if 'releases/latest' in r.url else None)
            p.reload(wait_until='domcontentloaded')
            p.wait_for_function("typeof preferences==='object' && typeof initUpdate==='function'")
            assert p.evaluate("options.precision==='6' && preferences.base==='osm' && !preferences.terrain && $('updateCheck').disabled")
            assert not calls,calls
            p.evaluate('atlasReady')
            p.evaluate('''() => {openSettings();$('defaults').click()}''')
            assert p.evaluate("!document.getElementById('detailFactor') && document.getElementById('terrainRange').value==='1' && document.getElementById('appearance').value==='dark'")
            p.evaluate("document.documentElement.dataset.theme='light';document.getElementById('appearance').value='light'")
            p.locator('#options').screenshot(path='artifacts/prefs-light.png')
            assert not errors,errors
            browser.close()
    finally:
        server.shutdown()

if __name__=='__main__': run()
