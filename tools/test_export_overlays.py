"""Check actual layer order and coloured line pixels in tile preview and PNG."""
import perf
from playwright.sync_api import sync_playwright


def run():
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            ctx, p, errors = perf.open_page(
                browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(),
                viewport=(1050, 700), options={'airQuality': '0'},
                layers=dict(base='satellite', satelliteMode='esri', contours=True,
                            contoursColor='#00ff00', contoursWidth=1, terrain=False, space=False),
                library=[dict(id='track', name='Track', kind='path', color='#ff0022',
                              pts=[[41.16,43.575],[41.18,43.585],[41.20,43.577]],
                              folder='', note='', opacity=100, divisions=False, showPoints=False, time=1)])
            p.evaluate('atlasReady')
            p.evaluate("""() => {
                map.jumpTo({center:[41.18,43.58],zoom:13,pitch:0});
                window.orders=[];
                map.on('render',()=>{
                    const ids=map.getLayersOrder(),i=ids.indexOf('geoloom-export-detail');
                    if(i>=0) orders.push([ids.indexOf('overview'),i,ids.indexOf('contours'),ids.indexOf('path')]);
                });
            }""")
            p.wait_for_function('contourLastCount>0',timeout=45000)
            p.evaluate('MapExport.open()')
            p.eval_on_selector('#mapExportLOD',"""el=>{el.value=14;el.dispatchEvent(new Event('input'))}""")
            p.wait_for_function('MapExport.snapshotInfo().ready',timeout=90000)
            assert p.evaluate('MapExport.snapshotInfo().tiles'),p.evaluate('MapExport.snapshotInfo()')
            assert p.evaluate("rows.length===1 && rows[0].kind==='path'")
            p.evaluate('''() => {
                mapExportFrameLines.value='3';
                mapExportFrameLines.dispatchEvent(new Event('change'));
                mapExportFrameInset.value='-5.5';
                mapExportFrameInset.dispatchEvent(new Event('input'));
            }''')
            assert p.evaluate("MapExport.state().frame.inset===-5.5 && JSON.parse(localStorage['geo.mapExport']).frame.inset===-5.5")
            p.locator('#mapExportPreview').screenshot(path='artifacts/export-tiles.png')
            stats=p.evaluate("""async () => {
                function pixels(canvas){
                    const {width:w,height:h}=canvas;
                    const d=canvas.getContext('2d').getImageData(0,0,w,h).data;
                    let red=0,green=0;
                    for(let i=0;i<d.length;i+=4){
                        if(d[i]>180&&d[i+1]<65&&d[i+2]<95)red++;
                        if(d[i+1]>150&&d[i]<85&&d[i+2]<85)green++;
                    }
                    return [red,green];
                }
                const original=CanvasRenderingContext2D.prototype.drawImage;
                const stroke=CanvasRenderingContext2D.prototype.strokeRect;
                const frames=[];
                CanvasRenderingContext2D.prototype.strokeRect=function(x,y,w,h){
                    if(w>180 && h>265)frames.push([x,y,w,h]);
                    return stroke.call(this,x,y,w,h);
                };
                let mark;
                CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
                    if(image.src?.endsWith('/brand/geoloom.png')){
                        const [x,y,w,h]=args,t=this.getTransform();
                        mark=[t.a*x+t.e,t.d*y+t.f,t.a*w,t.d*h];
                    }
                    return original.call(this,image,...args);
                };
                let png;
                try{png=await createImageBitmap(await MapExport.exportBlob())}
                finally{CanvasRenderingContext2D.prototype.drawImage=original;CanvasRenderingContext2D.prototype.strokeRect=stroke}

                const c=document.createElement('canvas');c.width=png.width;c.height=png.height;
                c.getContext('2d').drawImage(png,0,0);png.close();
                const d=c.getContext('2d').getImageData(...mark).data;
                let blue=0,orange=0;
                for(let i=0;i<d.length;i+=4){
                    if(d[i+2]>d[i]+50)blue++;
                    if(d[i]>200&&d[i+1]>80&&d[i+2]<100)orange++;
                }
                return {frames,order:orders.at(-1),preview:pixels(mapExportPreview),png:pixels(c),logo:[blue,orange]};
            }""")
            print(stats,flush=True)
            for offset in (6.5, 8, 9.5):
                assert [offset,offset,210-2*offset,297-2*offset] in stats['frames'],stats
            assert min(stats['logo'])>5,stats
            base,raster,contours,path=stats['order']
            assert 0<=base<raster<min(contours,path),stats
            assert min(stats['preview'])>150 and min(stats['png'])>1000,stats
            assert p.evaluate("!map.getLayer('geoloom-export-detail') && !map.getSource('geoloom-export-detail')")
            p.evaluate('MapExport.close()')
            result = p.evaluate("""async()=>{
                const requests=[];
                const c=document.createElement('canvas');
                c.width=c.height=256;
                const bytes=await (await new Promise(r=>c.toBlob(r))).arrayBuffer();
                maplibregl.addProtocol('detailtest',async({url})=>{
                    requests.push(url);
                    return {data:url.includes('roads/')?new ArrayBuffer(0):bytes.slice(0)};
                });
                for(const id of ['forest','water','hidden','roads']){
                    const vector=id==='roads';
                    map.addSource(id+'-test',{type:vector?'vector':'raster',tileSize:512,
                        tiles:['detailtest://'+id+'/{z}/{x}/{y}'],maxzoom:id==='water'?14:16});
                    map.addLayer({id:id+'-test',source:id+'-test',type:vector?'line':'raster',
                        ...(vector?{'source-layer':'roads'}:{}),
                        layout:{visibility:id==='hidden'?'none':'visible'}});
                }
                await new Promise(resolve=>map.once('idle',resolve));
                const originalVectorLevels=[...new Set(requests.filter(u=>u.includes('roads/')).map(u=>u.split('/')[3]))];
                const source=map.getSource('forest-test'), old=source.calculateTileZoom;
                const ctrl=new AbortController();
                const capture=()=>ExportTiles.capture(map,15,ctrl.signal,()=>{},async()=>({width:1,height:1}));
                const frame=await capture();
                for(const l of map.getStyle().layers){
                    if(l.source && !l.id.endsWith('-test'))map.setLayoutProperty(l.id,'visibility','none');
                }
                const standalone=await ExportTiles.capture(map,16,ctrl.signal,()=>{},async()=>({width:1,height:1}));
                const pending=capture();
                ctrl.abort();
                let cancelled=false;
                try{await pending}catch(e){cancelled=e.name==='AbortError'}
                return {originalVectorLevels,standalone:standalone.tiles.levels,cancelled,restored:source.tileSize===512&&source.calculateTileZoom===old,
                    levels:frame.tiles.levels,urls:[...new Set(requests.map(u=>u.split('/').slice(2,4).join('/')))]};
            }""")
            print(result,flush=True)
            assert {s['id']:s['z'] for s in result['standalone']} == {
                'forest-test':16,'water-test':14,'roads-test':13}
            assert {'forest/16','roads/13'} <= set(result['urls'])
            assert result['cancelled'] and result['restored']
            assert {'forest/15','water/14','roads/13'} <= set(result['urls'])
            assert {u.split('/')[1] for u in result['urls'] if u.startswith('roads/')} == set(result['originalVectorLevels'])
            assert not any(u.startswith('hidden/') for u in result['urls'])
            p.evaluate('MapExport.open()')
            p.wait_for_function('MapExport.snapshotInfo().ready')
            p.evaluate("""()=>{
                mapExportOrientation.value='landscape';
                mapExportOrientation.dispatchEvent(new Event('change'));
                mapExportDpi.value='300';
                mapExportDpi.dispatchEvent(new Event('change'));
                mapExportPrintLOD.click();
            }""")
            p.wait_for_function('MapExport.snapshotInfo().ready || !mapExportTileConfirm.hidden')
            if p.evaluate('!mapExportTileConfirm.hidden'):
                p.evaluate('mapExportTileConfirm.click()')
            p.wait_for_function('MapExport.snapshotInfo().ready', timeout=45000)
            output = p.evaluate("""async()=>{
                const shot=MapExport.snapshotInfo();
                const png=await createImageBitmap(await MapExport.exportBlob());
                return {width:png.width,height:png.height,tiles:shot.tiles,frame:shot.width};
            }""")
            print(output,flush=True)
            assert (output['width'],output['height']) == (3508,2480)
            assert output['frame'] > 1050
            assert next(l for l in output['tiles']['levels'] if l['id']=='roads-test')['z']==13
            assert not errors,errors
            ctx.close()
            browser.close()
    finally:
        server.shutdown()


if __name__=='__main__':
    run()
