"""Developer mode in isolated Edge, with mocked imagery and heights."""
import json
from pathlib import Path
import perf
from playwright.sync_api import sync_playwright


def run():
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge')
            ctx, p, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
                perf.Recorder(), layers=dict(base='satellite', satelliteMode='esri',
                modeVersion=2, terrain=True, space=False, contours=False),
                viewport=(1280, 800))
            perf.wait_ready_idle(p)
            p.set_default_timeout(10000)
            p.evaluate('openSettings()')
            icon = p.locator('#options .lui-mark')
            icon.click(click_count=9)
            assert not p.locator('#devPrefs').count()
            p.wait_for_timeout(4100)
            icon.click()
            assert not p.locator('#devPrefs').count()
            icon.click(click_count=9)
            assert p.is_visible('#devPrefs')
            assert not p.is_checked('#dev-enabled')
            p.click('#cancelSettings')
            assert p.evaluate('GeoLoomDebug.snapshot()===null')
            p.evaluate("openSettings('devPrefs')")
            for name in ['enabled','tiles','lod','rings','rtt','dem']:
                p.check('#dev-'+name)
            p.click('#settingsForm button[type=submit]')
            p.evaluate('void map.jumpTo({center:[6.79,45.836],zoom:12.4,pitch:55})')
            p.wait_for_function('GeoLoomDebug.snapshot()?.rtt.count>0 && GeoLoomDebug.snapshot().visible>0')
            p.mouse.move(770,430)
            p.wait_for_function('GeoLoomDebug.snapshot()?.probe?.tile')
            p.keyboard.down('Shift')
            p.mouse.move(810,440)
            p.keyboard.up('Shift')
            p.wait_for_function("document.querySelector('[data-pin]').textContent==='Открепить'")
            point = p.evaluate('GeoLoomDebug.snapshot().probe.lng')
            p.mouse.move(950,490)
            p.wait_for_timeout(400)
            assert p.evaluate('GeoLoomDebug.snapshot().probe.lng') == point
            with p.expect_download() as download:
                p.click('#geoDebug [data-save]')
            data = json.loads(Path(download.value.path()).read_text(encoding='utf8'))
            assert data['probe']['tile'] and data['history'] and 'http' not in str(data)
            assert p.evaluate("document.getElementById('geoDebugMap').width===map.getCanvas().clientWidth")
            Path('artifacts').mkdir(exist_ok=True)
            p.screenshot(path='artifacts/debug-panel.png')
            p.reload(wait_until='domcontentloaded')
            p.wait_for_selector('#geoDebug')
            assert p.locator('#prefsNav [data-section=devPrefs]').count()==1
            p.evaluate("openSettings('devPrefs')")
            assert p.is_checked('#dev-enabled')
            p.uncheck('#dev-enabled')
            p.click('#settingsForm button[type=submit]')
            assert p.evaluate("!document.getElementById('geoDebugMap') && GeoLoomDebug.snapshot()===null")
            assert not errors, errors[:4]
            print('Developer mode OK')
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    run()
