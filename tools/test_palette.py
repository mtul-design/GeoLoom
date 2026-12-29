"""Exercise P8 in isolated, offline Edge profiles. Snapshots go to artifacts/palette."""
import perf
from playwright.sync_api import sync_playwright


SHELL = """<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="ui.css"><link rel="stylesheet" href="palette.css">
<nav><button id="shapes" title="Объекты" aria-controls="shapeMenu">Объекты</button>
<button id="style">Цвет</button></nav>
<div id="shapeMenu" hidden></div>
<script src="project.js"></script><script>
const $=id=>document.getElementById(id);
function choose(tool){mode=tool}
function toggleLibrary(){}
function previewObject(row){preview=row}
function notify(text){window.notice=text}
let target={kind:'circle',color:'#a8390b',opacity:100},save=true;
async function applyObject(row){if(save)target=row;return save}
$('style').onclick=()=>Palette.color($('style'),target);
</script>
<script src="palette.js"></script>"""


def tools(page, artifacts, theme):
    page.evaluate('t=>document.documentElement.dataset.theme=t', theme)
    button, panel = page.locator('#shapes'), page.locator('#shapeMenu')
    button.click()
    assert not button.get_attribute('title')
    assert panel.get_by_role('tab').count() == 2
    assert panel.locator('[data-shape-mode]:visible').count() == 11
    box = panel.bounding_box()
    assert box['width'] <= 350 and box['height'] <= 270, box
    assert box['y'] >= button.bounding_box()['y'] + button.bounding_box()['height']
    page.keyboard.press('Tab')
    assert page.evaluate('document.activeElement.dataset.shapeMode') == 'image'
    page.locator('[data-shape-mode=polygon]').hover()
    assert page.evaluate("""() => {
      const area=$('shapeMenu').getBoundingClientRect();
      const tip=$('paletteHelp').getBoundingClientRect();
      return area.left>=0 && area.right<=innerWidth && area.bottom<=innerHeight &&
       tip.height>0 && tip.bottom<=innerHeight && tip.width>0 &&
       [...document.querySelectorAll('[data-shape-mode]')].every(b=>b.getBoundingClientRect().bottom<=tip.top);
    }""")
    assert panel.evaluate('''el=>new Set([...el.querySelectorAll('#objectPanel2D button')]
        .map(b=>b.offsetWidth+'x'+b.offsetHeight)).size===1''')
    panel.screenshot(path=artifacts / f'{theme}-2d.png')
    page.keyboard.press('Escape')
    assert panel.is_hidden() and button.evaluate('el=>document.activeElement===el')
    page.keyboard.press('Enter')
    page.keyboard.press('ArrowRight')
    assert panel.locator('[data-shape-mode]:visible').count() == 6
    assert panel.locator('[data-shape-mode=sphere3d]').is_visible()
    assert panel.evaluate('''el=>new Set([...el.querySelectorAll('#objectPanel3D button')]
        .map(b=>b.offsetWidth+'x'+b.offsetHeight)).size===1''')
    panel.screenshot(path=artifacts / f'{theme}-3d.png')
    page.keyboard.press('Tab')
    page.keyboard.press('Enter')
    assert panel.is_hidden() and page.evaluate('mode') == 'circle3d'
    page.reload()
    button.click()
    assert panel.locator('[data-shape-mode=circle3d]').is_visible()
    panel.get_by_role('tab', name='2D').click()
    panel.locator('[data-shape-mode=pentagon]').click()
    assert page.evaluate('mode') == 'pentagon'


def colors(page, artifacts):
    panel = page.locator('#objectColor')
    def start():
        page.locator('#style').click()
    def apply():
        panel.get_by_role('button', name='Применить').click()
    entry = panel.locator('[name=hex]')
    number = panel.locator('[name=opacity]')
    start()
    assert panel.locator('.preset-grid button').count() == 14
    assert panel.locator('.preset-grid button').evaluate_all('''buttons=>{
      const rects=buttons.map(b=>b.getBoundingClientRect());
      return new Set(rects.map(r=>r.x)).size===7 && new Set(rects.map(r=>r.y)).size===2 &&
        rects.every(r=>r.height>=24 && r.width>=24);
    }''')
    panel.locator('.preset-grid button').nth(1).click()
    assert page.evaluate("preview.color==='#df5b39'&&target.color==='#a8390b'")
    assert panel.locator('.preset-grid i').first.evaluate('el=>el.style.backgroundColor') == 'rgb(168, 57, 11)'
    assert panel.locator('.color-code i').evaluate('el=>el.style.backgroundColor') == 'rgb(223, 91, 57)'
    page.keyboard.press('Escape')
    assert page.evaluate("preview===null&&target.color==='#a8390b'")
    start()
    panel.get_by_role('button', name='Свой цвет').click()
    panel.locator('.sv-field').click(position={'x': 40, 'y': 35})
    assert page.evaluate('preview.color!==target.color')
    panel.screenshot(path=artifacts / 'custom.png')
    entry.fill('wrong')
    assert panel.get_by_role('button', name='Применить').is_disabled()
    page.keyboard.press('Escape')
    start()
    entry.fill('#123456')
    number.fill('101')
    assert panel.get_by_role('button', name='Применить').is_disabled()
    number.fill('50')
    assert panel.locator('.color-code i').evaluate('el=>el.style.opacity') == '0.5'
    page.evaluate('save=false')
    apply()
    assert panel.is_visible() and panel.locator('.color-error').inner_text()
    page.keyboard.press('Escape')
    page.evaluate('save=true')
    start()
    assert not panel.locator('.recent-grid button').count()
    page.keyboard.press('Escape')
    for i in range(11):
        start()
        entry.fill(f'#c033{i:02x}')
        number.fill(str(i*10))
        apply()
        assert page.evaluate('target.opacity') == i*10
    page.reload()
    start()
    recent=panel.locator('.recent-grid button')
    assert recent.count() == 10
    recent.nth(5).click()
    assert entry.input_value().lower() == '#c03305' and number.input_value() == '50'
    apply()
    start()
    recent.first.click()
    assert recent.count() == 10 and entry.input_value().lower() == '#c03305'
    panel.get_by_role('button', name='Обводка').click()
    entry.fill('#abcdef')
    number.fill('0')
    apply()
    assert page.evaluate("target.stroke==='#abcdef'&&target.strokeOpacity===0&&target.opacity===50")
    start()
    panel.locator('.preset-grid button').nth(2).click()
    apply()
    start()
    recent.first.click()
    assert recent.count()==10 and entry.input_value().lower() == '#abcdef'
    page.keyboard.press('Escape')


def editor_colors(browser, port, artifacts):
    # Exercise the real preview, command history and persistence across a page restart.
    perf.mock_assets()
    objects = perf.make_library(3)
    objects[1]['baseMode'] = 'sea'
    ctx, page, errors = perf.open_page(
        browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(),
        layers={'space': False, 'terrain': False, 'contours': False}, library=objects,
        viewport=(1040, 680))
    page.evaluate('atlasReady')
    page.set_default_timeout(6000)
    page.click('#shapes')
    page.locator('[data-shape-mode=path]').hover()
    page.screenshot(path=artifacts / 'map-2d.png')
    page.click('#objectTab3D')
    page.locator('[data-shape-mode=circle3d]').hover()
    page.screenshot(path=artifacts / 'map-3d.png')
    page.keyboard.press('Escape')
    page.evaluate('startShapeEdit(rows[1])')
    button = page.locator('#barColor')
    original = button.locator('span').evaluate('el=>el.style.backgroundColor')
    button.click()
    panel = page.locator('#objectColor')
    card_box, panel_box = page.locator('#editorBar').bounding_box(), panel.bounding_box()
    assert abs(panel_box['x'] - (card_box['x'] + card_box['width'] + 8)) <= 2, 'Color panel should sit beside the card'
    assert panel_box['x'] + panel_box['width'] <= 1040 - 8
    panel.locator('[name=hex]').fill('#ff9933')
    page.keyboard.press('Escape')
    assert button.locator('span').evaluate('el=>el.style.backgroundColor') == original
    assert page.evaluate('preview===null && undoStack.length===0')
    for index, opacity in enumerate([0, 50, 100]):
        page.evaluate('i=>startShapeEdit(rows[i])', index)
        button.click()
        panel.locator('[name=hex]').fill('#335577')
        panel.locator('[name=opacity]').fill(str(opacity))
        panel.get_by_role('button', name='Применить').click()
        panel.wait_for(state='detached')
        assert page.evaluate('undoStack.length') == index + 1
    page.reload()
    page.evaluate('atlasReady')
    assert page.evaluate('rows.map(r=>r.opacity)') == [0, 50, 100]
    assert page.evaluate('rows.every(r=>r.color==="#335577")')
    page.evaluate("choose('sphere3d');stepShape([40,50]);stepShape([40.0005,50])")
    page.wait_for_function("rows.some(r=>r.kind==='sphere')")
    sphere = page.evaluate("""() => {
      const r=rows.find(x=>x.kind==='sphere');
      return {threeD:r.threeD,radius:r.size,diameter:r.height,faces:Geo.sphere(r).faces.length,
        label:kindLabel(r),mode:!!SHAPE_MODES.sphere3d}
    }""")
    assert sphere['threeD'] and sphere['label'] == 'Шар' and sphere['mode'], sphere
    assert abs(sphere['diameter'] - 2*sphere['radius']) < 1e-6 and sphere['faces'] > 0, sphere
    page.evaluate("startShapeEdit(rows.find(r=>r.kind==='sphere'))")
    assert page.locator('#dimРадиус').count() == 1 and page.locator('#dimДиаметр').count() == 1
    assert page.locator('#dimВысота').count() == 0
    page.fill('#dimРадиус', '120')
    page.locator('#dimРадиус').press('Enter')
    page.wait_for_function("(()=>{const r=rows.find(x=>x.kind==='sphere');return Math.abs(r.size-120)<1e-6&&Math.abs(r.height-240)<1e-6})()")
    page.locator('#editModes [data-tool=size]').click()
    page.wait_for_function("document.querySelectorAll('.geo-gizmo [data-axis]').length===1")
    assert page.locator('.geo-gizmo [data-axis]').count() == 1
    assert not errors, errors
    ctx.close()


def run(pw, port):
    browser = pw.chromium.launch(channel='msedge', headless=True)
    artifacts = perf.ROOT / 'artifacts' / 'palette'
    artifacts.mkdir(parents=True, exist_ok=True)
    for scale,theme in [(1,'light'),(1.5,'dark'),(1.5,'light'),(1,'dark')]:
        page=browser.new_page(viewport={'width': 780, 'height': 510}, device_scale_factor=scale)
        page.set_default_timeout(4500)
        page.route('**/__palette__',lambda route:route.fulfill(content_type='text/html',body=SHELL))
        failures=[]
        page.on('pageerror',lambda e:failures.append(str(e)))
        page.goto(f'http://127.0.0.1:{port}/__palette__')
        tools(page, artifacts, f'{theme}-{int(100*scale)}')
        if theme=='light' and scale==1:
            colors(page, artifacts)
        assert not failures,failures
        page.close()
    editor_colors(browser, port, artifacts)
    browser.close()


if __name__ == '__main__':
    server, number = perf.start_server()
    try:
        with sync_playwright() as playwright:
            run(playwright, number)
        print('P8 Edge OK')
    finally:
        server.shutdown()
