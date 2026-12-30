"""Verify settings independently of the WebView host, with an isolated Edge profile."""
import perf
from playwright.sync_api import sync_playwright

BRIDGE = """
window.chrome ??= {};
const web = window.chrome.webview = new EventTarget();
window.integrationRequests = [];
web.postMessage = m => {
  if (m.type !== 'integrations') return;
  window.integrationRequests.push(m);
  const data = {type:'integration-state', api:false, mcp:false, port:8765,
      active:[], log:[], tokens:[], running:false};
  if (m.action === 'issue') {
    data.secret = 'test-secret';
    data.tokens = [{id:'test-id',scopes:m.scopes,mcp:m.mcp}];
  }
  web.dispatchEvent(new MessageEvent('message',{data}));
};
"""


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), extra_init=BRIDGE,
                                       layers={'terrain': False, 'contours': False, 'space': False})
    page.evaluate('atlasReady')
    page.evaluate('openSettings()')
    page.set_default_timeout(4000)
    page.locator('[data-section="integrationPrefs"]').click()
    page.locator('#integrationPort').fill('8989')
    page.locator('#integrationApi').check()
    page.locator('#integrationApply').click()
    assert page.evaluate('window.integrationRequests.at(-1)') == dict(type='integrations', action='configure', api=True,
                                                  mcp=False, port=8989)
    page.locator('#integrationIssue').click()
    assert page.evaluate('window.integrationRequests.at(-1).scopes') == ['map']
    assert page.locator('#integrationSecret').input_value() == 'test-secret'
    page.locator('#integrationTokens button').click()
    assert page.evaluate('window.integrationRequests.at(-1).action') == 'revoke'
    assert page.locator('#integrationSecret').input_value() == ''
    page.locator('#integrationIssue').click()
    page.locator('#cancelSettings').click()
    page.wait_for_function('document.getElementById("integrationSecret").value === ""')
    page.set_viewport_size(dict(width=830, height=580))
    page.evaluate('openSettings()')
    page.locator('#prefsCategory').select_option('integrationPrefs')
    page.locator('#integrationRefresh').click()
    assert page.evaluate('window.integrationRequests.at(-1).action') == 'state'
    assert page.locator('#prefsScroll').evaluate('el => el.scrollWidth <= el.clientWidth')
    assert not errors, errors
    ctx.close()
    browser.close()
    print('Integration settings / Edge OK')


if __name__ == '__main__':
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        server.shutdown()
