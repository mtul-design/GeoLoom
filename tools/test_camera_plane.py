"""Exercise the camera against a ridge with a 400 m drop to the south."""
import io
import math
import perf
from PIL import Image
from playwright.sync_api import sync_playwright


def run(pw,port):
    perf.mock_assets()
    for size in (256,512):
        img=Image.new('RGB',(size,size))
        for y in range(size):
            h=500-round(max(0,min(400,(y*256/size-128)*40)))
            img.paste((128+h//256,h%256,0),(0,y,size,y+1))
        buf=io.BytesIO()
        img.save(buf,'PNG')
        perf.MOCK_DEM[f'p{size}']=buf.getvalue()
    b=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-gpu','--use-angle=d3d11'])
    ctx,p,errors=perf.open_page(b,f'http://127.0.0.1:{port}/index.html',perf.Recorder(),
        layers=dict(terrain=True,space=False,water=False,contours=False),viewport=(960,540))
    ev=p.evaluate
    ev('atlasReady')
    lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*1478.5/4096))))
    ev('lat=>map.jumpTo({center:[38.398,lat],zoom:16,bearing:0,pitch:70})',lat)
    p.wait_for_function('terrainActive&&demReady')
    perf.wait_ready_idle(p)
    p.wait_for_timeout(800)
    def state():
        return ev("""()=>{const t=map.transform;return [t.pitch,t.bearing,t.zoom,t.elevation,
          ...Array.from(t.cameraPosition,n=>n*6371008.8)]}""")
    start=state()
    print('start',start,flush=True)
    p.mouse.move(480,270)
    p.keyboard.down('Shift')
    p.mouse.down()
    # Raise the eye far enough to pick the upper plateau with the 70 m guard.
    p.mouse.move(530,555,steps=12)
    p.mouse.up()
    p.keyboard.up('Shift')
    p.wait_for_timeout(400)
    moved=state()
    print('shift',moved,flush=True)
    assert moved[3]>start[3]+30 and abs(moved[0]-start[0])<.01 and abs(moved[1])<.01
    assert abs(moved[2]-start[2])<.001
    assert not ev('map.boxZoom.isActive()')
    p.mouse.move(480,270)
    p.mouse.down(button='middle')
    ev('window.probeOrbit=orbit')
    print('pivot',ev('[orbit.ll,orbit.h,orbit.depth]'),flush=True)
    last=state()
    for j in range(12):
        p.mouse.move(480+j*2,260-j*10)
        p.wait_for_timeout(50)
        current=state()
        assert math.dist(current[4:],last[4:])<150,(last,current)
        last=current
    p.mouse.up(button='middle')
    p.wait_for_timeout(350)
    p.screenshot(path=perf.ROOT/'artifacts'/'camera-up.png')
    end=state()
    print('orbit',end,flush=True)
    assert 90<end[0]<180 and math.dist(end[4:],last[4:])<2
    assert ev("""()=>{const a=probeOrbit,t=map.transform;
        const pixel=t.locationToScreenPoint(a.ll,{getElevationForLngLatZoom:()=>a.h});
        return pixel.dist(a.p)<1 && Math.abs(orbitDepth(t,a.ll,a.h,a.p)-a.initialDepth)<2}""")
    # Continue to the clearance limit, then orbit back down from the uphill view.
    p.mouse.move(480,270)
    p.mouse.down(button='middle')
    p.mouse.move(480,110,steps=12)
    p.mouse.up(button='middle')
    p.wait_for_timeout(250)
    clearance=ev("""()=>{const t=map.transform,[x,y,z]=t.cameraPosition;
        const ll=[Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI];
        return (Math.hypot(x,y,z)-1)*6371008.8-map.queryTerrainElevation(ll)}""")
    print('clearance',clearance,state()[:4],flush=True)
    assert 69.95<=clearance and 90<state()[0]<180
    p.mouse.move(480,270)
    p.mouse.down(button='middle')
    p.mouse.move(480,430,steps=12)
    p.mouse.up(button='middle')
    p.wait_for_timeout(300)
    print('returned',state()[:4],flush=True)
    assert state()[0]<85 and not ev('!!orbit')
    # Test the singular case directly, including an off-centre pivot.
    p.mouse.move(570,270)
    p.mouse.down(button='middle')
    ev("rotateOrbit(orbit,0,(map.getPitch()-90)/(.38*options.sensitivity))")
    p.wait_for_timeout(500)
    assert abs(state()[0]-90)<.001
    assert ev("""()=>map.transform.locationToScreenPoint(orbit.ll,
        {getElevationForLngLatZoom:()=>orbit.h}).dist(orbit.p)<1""")
    p.mouse.up(button='middle')
    ev('setLocked(true)')
    before=state()
    p.keyboard.down('Shift')
    p.mouse.move(450,270)
    p.mouse.down()
    p.mouse.move(500,350)
    p.mouse.up()
    p.keyboard.up('Shift')
    assert state()==before
    assert not errors,errors
    ev('setLocked(false)')
    assert ev("""()=>{
        const q=new map._renderTaskQueue.constructor();
        let next=false;
        q.add(()=>{throw Error('test frame')});
        try{q.run();return false}catch(e){if(e.message!=='test frame')throw e}
        q.add(()=>{next=true});q.run();
        return next
    }""")
    ev('void map.setMaxPitch(179.9)')
    # Same zoom, mouse position and wheel notch, with open ground ahead.
    # Compare real eye travel, not the zoom value or screen displacement.
    ev("""()=>{
        window.originalGround=GeoScene.elevation;
        GeoScene.elevation=()=>0;
        window.originalPoint=map.terrain.pointCoordinate;
        map.terrain.pointCoordinate=()=>null;
    }""")
    distances=[]
    for pitch in (0,78,90):
        ev('pitch=>{map.jumpTo({zoom:14,pitch,bearing:0,elevation:70})}',pitch)
        p.wait_for_timeout(800)
        before=state()
        p.mouse.move(480,270)
        p.mouse.wheel(0,-120)
        p.wait_for_timeout(900)
        end=state()
        distances.append(math.dist(before[4:],end[4:]))
        print('wheel travel',pitch,distances[-1],flush=True)
        p.wait_for_timeout(300)
        assert math.dist(state()[4:],end[4:])<.05
        assert ev('cameraAltitude()')>=69.99
    ev('GeoScene.elevation=originalGround;map.terrain.pointCoordinate=originalPoint;footprint=null')
    assert min(distances)>0 and max(distances)/min(distances)<1.07,distances
    for pitch,y in [(95.3,150),(95.3,430),(90,270),(107,150),(85,270)]:
        ev('pitch=>{map.jumpTo({zoom:9.7,pitch,bearing:91.8})}',pitch)
        p.wait_for_timeout(1200)
        initial=state()
        p.mouse.move(480,y)
        p.mouse.wheel(0,120)
        p.wait_for_timeout(1500)
        after=state()
        print('wheel',pitch,y,initial[:3],after[:3],errors[:2],flush=True)
        assert not errors,errors[:2]
        assert all(map(math.isfinite,after)) and after[2]<initial[2]-.001
        p.mouse.wheel(0,-120)
        p.wait_for_timeout(800)
        assert not errors,errors[:2]
        assert ev("""async()=>{const rendered=new Promise(r=>map.once('render',()=>r(true)));
            map.triggerRepaint();
            return Promise.race([rendered,new Promise(r=>setTimeout(()=>r(false),3000))])}""")
    b.close()


if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
