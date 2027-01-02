"""Exercise the actual layer switches in Edge."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", args=["--allow-file-access-from-files"])
    page = browser.new_page(viewport={"width":920,"height":620})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((Path(__file__).resolve().parents[1]/"app/index.html").as_uri(), wait_until="domcontentloaded")
    page.wait_for_function("window.LayersUI && map.getLayer('land') && !document.body.inert")
    assert page.evaluate("LayersUI.layers.filter(l=>l.group==='world3d').length") == 5
    page.set_default_timeout(30000)
    assert page.evaluate("""() => {
      const raw=new ImageData(3,3);
      // At the equator z12, a 3261 m rise per pixel is almost exactly 45°.
      for(let i=0;i<9;i++){
        const v=32768+(i%3)*3261;
        raw.data.set([v>>8,v&255,0,255],4*i)
      }
      const ramp=Array.from({length:91},(_,i)=>i);
      return slopeRaster(raw,12,2048,ramp).data[18]===45 &&
        !LayersUI.layers.some(l=>l.id==='terrain') &&
        ['contours','slope'].every(id=>LayersUI.layers.some(l=>l.id===id&&l.group==='world3d'))
    }""")
    page.evaluate("""() => {
      window.overlayErrors=[];
      map.on('error',e=>{if(['slope','contours'].includes(e.sourceId)||!e.sourceId)overlayErrors.push(e.error.message)});
      map.jumpTo({center:[42.4343,43.324],zoom:11.2});
      LayersUI.setLayerOn('contours',true);
      layerDetails('contours')
    }""")
    page.locator('#contourThickness').press('Home')
    page.locator('#contourLabels').check()
    page.locator('#contourColor').click()
    page.locator('#objectColor [name=hex]').fill('#dd2255')
    page.locator('#objectColor .actions button').last.click()
    assert page.evaluate("activeContourWidth()===.1 && activeContourColor()==='#dd2255' && !!map.getLayer('contourLabels')")
    page.evaluate("LayersUI.setLayerOn('slope',true);layerDetails('slope')")
    page.select_option('#slopeGradient','thermal')
    assert page.input_value('#slopeTransparency') == '38'
    revision = page.evaluate('slopeRevision')
    page.locator('#slopeTransparency').press('End')
    assert page.evaluate("map.getPaintProperty('slope','raster-opacity')===0")
    page.locator('#slopeTransparency').press('Home')
    assert page.evaluate("map.getPaintProperty('slope','raster-opacity')===1")
    page.locator('#slopeTransparency').press('ArrowRight')
    assert page.evaluate('slopeRevision') == revision
    page.click('#slopeLibrary')
    assert page.locator('#colorLibrary .clGradItem.on').get_attribute('data-grad-id') == 'thermal'
    page.click('#colorLibrary .clClose')
    assert page.is_visible('#slopeTransparency')
    page.wait_for_function("overlayErrors.length || map.style.tileManagers.slope.getRenderableIds().length>0")
    page.wait_for_function("overlayErrors.length || map.queryRenderedFeatures({layers:['contourLabels']}).length>0")
    assert not page.evaluate('overlayErrors'), page.evaluate('overlayErrors')
    assert page.evaluate("slopeGradientId()==='thermal' && !!map.getLayer('slope')")
    page.reload(wait_until='domcontentloaded')
    page.wait_for_function("map.getLayer('slope') && !!map.getLayer('contourLabels')")
    assert page.evaluate("map.getPaintProperty('slope','raster-opacity')===.99")
    assert page.evaluate("activeContourWidth()===.1 && activeContourColor()==='#dd2255' && slopeGradientId()==='thermal'")
    page.evaluate("LayersUI.setLayerOn('slope',false);LayersUI.setLayerOn('contours',false)")
    assert page.evaluate("!map.getSource('slope') && !map.getSource('contours') && !map.getLayer('contourLabels')")
    assert not errors, errors
    print('overlays OK')
    browser.close()
