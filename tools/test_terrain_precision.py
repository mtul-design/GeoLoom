"""At z16 a straight line on a uniform slope must stay continuous."""
import io
from PIL import Image
from playwright.sync_api import sync_playwright
import perf


def run(pw, port):
    perf.mock_assets()
    for size in (256,512):
        buf=io.BytesIO()
        im=Image.new('RGB',(size,size))
        for x in range(size):
            h=int(500+min(400,max(-400,2*((x*256/size+5+128)%256-128))))
            im.paste((128+h//256,h%256,0),(x,0,x+1,size))
        im.save(buf,'PNG')
        perf.MOCK_DEM[f'p{size}']=buf.getvalue()
    browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-gpu','--use-angle=d3d11'])
    ctx,p,errors=perf.open_page(browser,f'http://127.0.0.1:{port}/index.html',perf.Recorder(),
        layers=dict(terrain=True,space=False,contours=False,water=False),viewport=(960,540))
    perf.wait_ready_idle(p)
    p.evaluate("""()=>{
      window.probePose={center:[38.4066,44.657],zoom:16,elevation:500,pitch:65,bearing:10};
      map.jumpTo(window.probePose);
      map.addSource('probe',{type:'geojson',data:{type:'LineString',coordinates:[[38.37,44.657],[38.44,44.657]]}});
      map.addLayer({id:'probe',source:'probe',type:'line',paint:{'line-color':'#ff00ff','line-width':12}})
    }""")
    p.wait_for_function('terrainActive&&demReady')
    perf.wait_ready_idle(p)
    p.wait_for_timeout(1200)
    # DEM loading may rebase the orbit pivot. Restore the entire measured pose.
    p.evaluate("panElevation=500;map.jumpTo(window.probePose);map.transform.setElevation(500);map.triggerRepaint()")
    p.wait_for_timeout(900)
    data=p.screenshot()
    (perf.ROOT/'artifacts'/'terrain-probe.png').write_bytes(data)
    px=Image.open(io.BytesIO(data)).convert('RGB').load()
    heights=[]
    for x in range(120,840):
        ys=[y for y in range(90,460) if px[x,y][0]>180 and px[x,y][2]>180 and px[x,y][1]<100]
        if ys:
            heights.append((min(ys)+max(ys))/2)
    assert not errors,errors
    n=len(heights)
    assert n>700
    slope=sum((i-(n-1)/2)*h for i,h in enumerate(heights))*12/(n*(n*n-1))
    deviations=[h-i*slope for i,h in enumerate(heights)]
    spread=max(deviations)-min(deviations)
    print('spread',spread,flush=True)
    assert spread<=2
    browser.close()


if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
