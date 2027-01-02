"""Privacy boundary, experimental update channel and map provider regression checks."""
import perf
from playwright.sync_api import sync_playwright


def main():
    perf.mock_assets()
    server, port = perf.start_server()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge')
        rec = perf.Recorder()
        ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html', rec,
            extra_init="window.__geoLoomAppInfo={updateChannel:'Development',profile:'DesktopVulkan',host:true,canInstall:false}")
        perf.wait_ready_idle(page)
        out = page.evaluate(r"""async () => {
          const message='HTTP 503 https://maps.eox.at/12/1234/5678.jpg?BBOX=secretA&token=secretB';
          const sample={profile:'W:\\Users\\secretC\\map',url:message,detail:{token:'secretD',center:[32.98765,51.87654]},ms:19,status:503};
          const e=logEvent('warn','network',message,sample,'Error at C:\\Users\\secretE\\dir\\ui.js');
          logMerge([{...e,seq:e.seq-500,message:'file:///C:/Users/secretF/notes?key=secretG',data:sample}]);
          const text=logsText(logEntries)+logsJsonl(logEntries)+JSON.stringify(logPending);
          $('updateCheck').click();
          return {leak:text.match(/secret[A-Z]|1234\/5678|32\.98765|51\.87654/g),provider:text.includes('maps.eox.at'),
                  status:e.data.status,ms:e.data.ms,channel:$('appVersionMeta').textContent};
        }""")
        assert out['leak'] is None and out['provider'] and out['status']==503 and out['ms']==19, out
        assert page.locator('#updateCheck').is_disabled() and 'Development' in out['channel'] and not any('releases/latest' in r['url'] for r in rec.requests), out
        page.route("https://mapproxy.terrascope.be/**", lambda route: route.fulfill(status=503))
        cover = """async () => {
          const protocol=maplibregl.config.REGISTERED_PROTOCOLS.worldcover;
          const {data}=await protocol({url:'worldcover://5/16/12'},new AbortController());
          const bitmap=await createImageBitmap(new Blob([data]));
          const size=[bitmap.width,bitmap.height];
          bitmap.close();
          return size;
        }"""
        assert page.evaluate("("+cover+")().catch(e=>e.message)") == 'WorldCover HTTP 503'
        page.route("https://mapproxy.terrascope.be/**", lambda route: route.fulfill(
            content_type="image/png", body=perf.make_dem_png(256)))
        assert page.evaluate(cover) == [256, 256]
        assert page.evaluate("""async () => {
          const controller=new AbortController();
          controller.abort();
          try {await maplibregl.config.REGISTERED_PROTOCOLS.worldcover({url:'worldcover://5/16/12'},controller)}
          catch(e){return e.name}
        }""") == 'AbortError'
        assert not errors, errors
        ctx.close()
        browser.close()
    server.shutdown()
    print('Privacy, local history and experimental channel OK')


if __name__ == '__main__':
    main()
