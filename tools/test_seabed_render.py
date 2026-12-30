"""Compare actual WebGL pixels and wheel travel at two terrain clearances."""
import io
import math
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
import perf


def run(pw,port):
    perf.mock_assets()
    for size in (256,512):
        buf=io.BytesIO()
        img=Image.new("RGB",(size,size))
        for x in range(size):
            value=32768-500+round(180*math.sin(12*math.pi*x/size))
            img.paste((value//256,value%256,0),(x,0,x+1,size))
        img.save(buf,"PNG")
        perf.MOCK_DEM[f"p{size}"]=buf.getvalue()
    browser=pw.chromium.launch(channel="msedge",headless=True,args=["--enable-gpu","--use-angle=d3d11"])
    _,p,errors=perf.open_page(browser,f"http://127.0.0.1:{port}/index.html",perf.Recorder(),
        layers=dict(terrain=True,space=False,contours=False,water=False,oceanSurface=False),viewport=(960,540))
    perf.wait_ready_idle(p)
    p.evaluate("void map.jumpTo({center:[-150,30],zoom:13,pitch:0,elevation:0})")
    p.wait_for_function("GeoScene.elevation([-150,30])<0")
    perf.wait_ready_idle(p)
    def frame(value):
        p.evaluate("""value=>{
          const el=document.querySelector('[data-bottom-shade]');
          el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
          el.dispatchEvent(new Event('change',{bubbles:true}))
        }""",value)
        p.wait_for_timeout(1200)
        return Image.open(io.BytesIO(p.screenshot(clip=dict(x=220,y=110,width=510,height=300)))).convert("RGB")
    off,on,off2=frame(0),frame(100),frame(0)
    diff=lambda a,b: sum(ImageStat.Stat(ImageChops.difference(a,b)).mean)/3
    print("shade",diff(off,on),"repeat",diff(off,off2),flush=True)
    assert diff(off,on)>diff(off,off2)+1
    def travel(z):
        p.evaluate("z=>{map.jumpTo({zoom:z})}",z)
        perf.wait_ready_idle(p)
        p.wait_for_timeout(500)
        p.mouse.move(480,270)
        p.evaluate("""()=>{
          for(let i=0;i<8;i++)canvas.dispatchEvent(new WheelEvent('wheel',
            {clientX:480,clientY:270,deltaY:-120,bubbles:true,cancelable:true}))
        }""")
        p.wait_for_timeout(650)
        return p.evaluate("map.getZoom()")-z
    far,near=travel(13),travel(18)
    print("zoom delta",far,near,flush=True)
    assert 0<near<far<=.451
    # A full-water Shortbread polygon, extent 16. Force the actual ocean pass.
    geom=bytes([9,0,0,26,32,0,0,32,31,0,15])
    feature=bytes([24,3,34,len(geom)])+geom
    layer=bytes([10,5])+b"ocean"+bytes([40,16,18,len(feature)])+feature
    tile=bytes([26,len(layer)])+layer
    p.route("**/shortbread_v1/**",lambda r:r.fulfill(body=tile,headers={"Access-Control-Allow-Origin":"*"}))
    p.evaluate("void map.jumpTo({zoom:13})")
    perf.wait_ready_idle(p)
    before=frame(0)
    p.evaluate("preferences.oceanSurface=true; syncOceanSurface()")
    p.wait_for_timeout(2500)
    water=frame(0)
    print("water",diff(before,water),flush=True)
    assert diff(before,water)>1
    assert p.evaluate("""()=>{
      const img=new ImageData(2,1);
      img.data.set([112,0,0,255,127,254,128,255]);
      const data=packOceanDepth(new Uint8Array([255,255,255,255]),img,0,0,1,2);
      return (data[1]*256+data[2])/4===4096&&(data[5]*256+data[6])/4===1.5
    }""")
    assert not errors,errors[:2]
    browser.close()


if __name__=="__main__":
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
