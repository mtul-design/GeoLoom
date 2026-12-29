'use strict';
// Свои геопривязанные изображения на карте: загрузка, редактор, IndexedDB и перетаскивание.
(() => {
  const DB_NAME='geoloom-images', STORE='images', DB_VERSION=1;
  const MAX_FILES=12, MAX_FILE_BYTES=25*1024*1024, MAX_DIM=2048, MAX_DATA_URL=8*1024*1024;
  const IMAGE_TYPES=new Set(['image/png','image/jpeg','image/webp']);
  // Старые записи хранили центр и ширину в пределах проекции Меркатора.
  const LAT_LIMIT=85.051129, WIDTH_MIN=0.001, WIDTH_MAX=20000;
  const LAT_MIN=-90, LAT_MAX=90, LON_MIN=-180, LON_MAX=180, CORNER_EPS=1e-9;
  // Те же коэффициенты, что и в формулах геопривязки (метры на градус).
  const DEG_KM_LAT=110.574, DEG_KM_LON=111.32;
  const DATA_URL_RE=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
  const ID_RE=/^[A-Za-z0-9_-]{1,64}$/;
  const state={records:[],selectedId:null,db:null,memoryWarned:false,mapUsable:false,mapBound:false};
  let bootPromise=null,idSeq=0;
  const storedIds=new Set(), deleting=new Set();
  let persistChain=Promise.resolve();
  let addQueue=Promise.resolve();


  const api={};
  const srcId=id=>'user-image-'+id;
  const layerId=id=>'user-image-layer-'+id;

  const cloneCorners=c=>c.map(p=>[p[0],p[1]]);
  const clone=rec=>({...rec,corners:Array.isArray(rec.corners)?cloneCorners(rec.corners):[]});
  const applyCorners=(rec,corners)=>{rec.corners=cloneCorners(corners)};
  const byId=id=>state.records.find(r=>r.id===id)||null;

  const getMap=()=>{try{return typeof map!=='undefined'&&map?map:null}catch{return null}};

  function clamp(v,a,b){return Math.min(b,Math.max(a,v))}
  function wrapLon(lon){let x=((lon+180)%360+360)%360-180;if(x===-180&&lon>0)x=180;return x}
  function clampLat(lat){return clamp(lat,-LAT_LIMIT,LAT_LIMIT)}
  function clampWidth(w){return clamp(w,WIDTH_MIN,WIDTH_MAX)}
  function clampOpacity(o){return Math.round(clamp(o,0,100))}
  function sanitizeName(name){
    return String(name??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\\/]+/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'Изображение'
  }
  // Четырёхугольник изображения: углы в порядке СЗ, СВ, ЮВ, ЮЗ (TL, TR, BR, BL).
  function orient(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])}
  function onSegment(a,b,p){
    return Math.abs(orient(a,b,p))<=1e-12 &&
      p[0]>=Math.min(a[0],b[0])-1e-12&&p[0]<=Math.max(a[0],b[0])+1e-12&&
      p[1]>=Math.min(a[1],b[1])-1e-12&&p[1]<=Math.max(a[1],b[1])+1e-12
  }
  function segmentsIntersect(a,b,c,d){
    const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
    if(((o1>0&&o2<0)||(o1<0&&o2>0))&&((o3>0&&o4<0)||(o3<0&&o4>0)))return true;
    return onSegment(a,b,c)||onSegment(a,b,d)||onSegment(c,d,a)||onSegment(c,d,b)
  }
  function validateCorners(input){
    if(!Array.isArray(input)||input.length!==4)return {ok:false,msg:'Нужно задать четыре угла изображения: СЗ, СВ, ЮВ и ЮЗ.'};
    const pts=[];
    for(const p of input){
      if(!Array.isArray(p)||p.length<2||!Number.isFinite(Number(p[0]))||!Number.isFinite(Number(p[1]))){
        return {ok:false,msg:'Координаты всех углов изображения должны быть числами.'}
      }
      const lon=Number(p[0]),lat=Number(p[1]);
      if(lon<LON_MIN||lon>LON_MAX)return {ok:false,msg:'Долгота должна быть числом от −180 до 180°.'};
      if(lat<LAT_MIN||lat>LAT_MAX)return {ok:false,msg:'Широта должна быть числом от −90 до 90°.'};
      pts.push([lon,lat])
    }
    for(let i=0;i<4;i++){
      const a=pts[i],b=pts[(i+1)%4];
      if(Math.hypot(a[0]-b[0],a[1]-b[1])<CORNER_EPS)return {ok:false,msg:'Углы изображения не должны совпадать.'}
    }
    for(let i=0;i<4;i++){
      const prev=pts[(i+3)%4],cur=pts[i],next=pts[(i+1)%4];
      const cross=orient(prev,cur,next);
      const scale=Math.hypot(cur[0]-prev[0],cur[1]-prev[1])*Math.hypot(next[0]-cur[0],next[1]-cur[1]);
      if(!(scale>0)||Math.abs(cross)<=1e-12*scale){
        return {ok:false,msg:'Углы изображения вырождены: проверьте, что они не лежат на одной прямой.'}
      }
    }
    for(let i=0;i<2;i++){
      const a=pts[i],b=pts[(i+1)%4],c=pts[(i+2)%4],d=pts[(i+3)%4];
      if(segmentsIntersect(a,b,c,d))return {ok:false,msg:'Стороны изображения пересекаются: проверьте порядок углов СЗ → СВ → ЮВ → ЮЗ.'}
    }
    return {ok:true,corners:cloneCorners(pts)}
  }
  function centerOfCorners(c){return [(c[0][0]+c[1][0]+c[2][0]+c[3][0])/4,(c[0][1]+c[1][1]+c[2][1]+c[3][1])/4]}

  // Совместимость со старыми записями: центр, ширина и четыре угла (TL, TR, BR, BL).
  function normalizeGeometry(center,widthKm){
    const lon=wrapLon(Number(center?.[0])||0),lat=clampLat(Number(center?.[1])||0);
    const w=Number(widthKm);
    return {center:[lon,lat],widthKm:clampWidth(Number.isFinite(w)&&w>0?w:WIDTH_MIN)}
  }
  function maxWidth(center,width,height){
    const lat=center[1],cos=Math.cos(lat*Math.PI/180);
    return Math.max(0,Math.min(WIDTH_MAX,
      2*(LAT_LIMIT-Math.abs(lat))*DEG_KM_LAT*width/height,
      2*(180-Math.abs(center[0]))*DEG_KM_LON*cos))
  }
  function fitSafe(g,width,height){
    const delta=WIDTH_MIN*height/width/(2*DEG_KM_LAT)+1e-9;
    const lat=clamp(g.center[1],-LAT_LIMIT+delta,LAT_LIMIT-delta);
    const edge=180-WIDTH_MIN/(2*DEG_KM_LON*Math.cos(lat*Math.PI/180))-1e-9;
    const center=[clamp(g.center[0],-edge,edge),lat];
    return {center,widthKm:Math.min(g.widthKm,maxWidth(center,width,height))}
  }
  function legacyCornersStrict(center,widthKm,width,height){
    const lon=Number(center?.[0]),lat=Number(center?.[1]);
    if(!Number.isFinite(lon)||!Number.isFinite(lat)||!Number.isFinite(widthKm)||
       widthKm<WIDTH_MIN||widthKm>WIDTH_MAX||!(width>0)||!(height>0))return null;
    if(Math.abs(lon)>180||Math.abs(lat)>LAT_LIMIT)return null;
    const dLat=widthKm*height/width/(2*DEG_KM_LAT);
    const cos=Math.cos(lat*Math.PI/180);
    if(!(cos>0))return null;
    const dLon=widthKm/(2*DEG_KM_LON*cos);
    if(!Number.isFinite(dLat)||!Number.isFinite(dLon))return null;
    if(lon-dLon<-180-1e-10||lon+dLon>180+1e-10)return null;
    if(lat-dLat<-LAT_LIMIT-1e-10||lat+dLat>LAT_LIMIT+1e-10)return null;
    const quad=[[lon-dLon,lat+dLat],[lon+dLon,lat+dLat],[lon+dLon,lat-dLat],[lon-dLon,lat-dLat]];
    if(!quad.every(([x,y])=>Math.abs(x)<=180+1e-10&&Math.abs(y)<=LAT_LIMIT+1e-10))return null;
    return quad.map(([x,y])=>[clamp(x,-180,180),clampLat(y)])
  }
  function legacyFitCorners(center,widthKm,width,height){
    const g=fitSafe(normalizeGeometry(center,widthKm),width,height);
    return legacyCornersStrict(g.center,g.widthKm,width,height)
  }
  function cornersFor(record){
    if(!record||typeof record!=='object')return null;
    if(record.corners!=null){
      const check=validateCorners(record.corners);
      return check.ok?check.corners:null
    }
    const width=Number(record.width),height=Number(record.height);
    if(!(width>0)||!(height>0))return null;
    return legacyCornersStrict(record.center,Number(record.widthKm),width,height)
  }
  function resolveRecord(x){
    if(typeof x==='string')return byId(x);
    if(x&&typeof x==='object'){
      if(x.id&&byId(x.id))return byId(x.id);
      if(Array.isArray(x.corners)&&x.corners.length===4)return x;
      if(Array.isArray(x.center)&&x.center.length>=2&&Number.isFinite(Number(x.center[0]))&&Number.isFinite(Number(x.center[1])))return x;
    }
    return null
  }

  function sanitizeStored(raw){
    if(!raw||typeof raw!=='object')return null;
    if(typeof raw.id!=='string'||!ID_RE.test(raw.id))return null;
    if(typeof raw.dataUrl!=='string'||raw.dataUrl.length>MAX_DATA_URL||!DATA_URL_RE.test(raw.dataUrl))return null;
    const width=Number(raw.width),height=Number(raw.height);
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width>MAX_DIM||height>MAX_DIM||!Number.isInteger(width)||!Number.isInteger(height))return null;
    let corners;
    if(raw.corners!=null){
      const check=validateCorners(raw.corners);
      if(!check.ok)return null;
      corners=check.corners
    }else{
      if(!Array.isArray(raw.center)||raw.center.length<2)return null;
      const lon=Number(raw.center[0]),lat=Number(raw.center[1]),wkm=Number(raw.widthKm);
      if(!Number.isFinite(lon)||!Number.isFinite(lat)||!Number.isFinite(wkm)||wkm<=0)return null;
      corners=legacyFitCorners([lon,lat],wkm,width,height);
      if(!corners)return null
    }
    const opacity=Number.isFinite(Number(raw.opacity))?clampOpacity(Number(raw.opacity)):100;
    return {
      id:raw.id,name:sanitizeName(raw.name),dataUrl:raw.dataUrl,
      width:Math.round(width),height:Math.round(height),
      corners,opacity,linked:raw.linked===true,
      visible:raw.visible!==false,
      created:Number.isFinite(Number(raw.created))?Number(raw.created):Date.now()
    }
  }

  function notifyUser(msg){
    if(typeof notify==='function')notify(msg,'image-overlay')
  }
  function storageFailed(kind){
    if(state.db){try{state.db.close()}catch{}state.db=null}
    if(state.memoryWarned)return;
    state.memoryWarned=true;
    notifyUser(kind==='open'?'Хранилище изображений недоступно.':'Не удалось сохранить файл изображения.')
  }

  // IndexedDB с безопасным переходом в память при любой ошибке хранилища.
  function openDb(){
    return new Promise((resolve,reject)=>{
      let settled=false,timer=0;
      const finish=(ok,val)=>{if(settled)return;settled=true;clearTimeout(timer);ok?resolve(val):reject(val)};
      timer=setTimeout(()=>finish(false,new Error('timeout')),2500);
      try{
        const idb=window.indexedDB;
        if(!idb)throw new Error('no-idb');
        const req=idb.open(DB_NAME,DB_VERSION);
        req.onupgradeneeded=()=>{
          const db=req.result;
          if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'id'})
        };
        req.onsuccess=()=>{
          const db=req.result;
          if(settled){try{db.close()}catch{}return}
          db.onversionchange=()=>{try{db.close()}catch{};if(state.db===db)state.db=null};
          finish(true,db)
        };
        req.onerror=()=>finish(false,req.error||new Error('idb-open'));
        req.onblocked=()=>finish(false,new Error('idb-blocked'))
      }catch(err){finish(false,err)}
    })
  }
  function readAll(db){
    return new Promise((resolve,reject)=>{
      let tx;
      try{tx=db.transaction(STORE,'readonly')}catch(err){reject(err);return}
      const req=tx.objectStore(STORE).getAll();
      req.onsuccess=()=>resolve(Array.isArray(req.result)?req.result:[]);
      req.onerror=()=>reject(req.error||new Error('idb-read'));
      tx.onabort=()=>reject(tx.error||new Error('idb-read-abort'))
    })
  }
  function idbWrite(db,mode,fn){
    return new Promise((resolve,reject)=>{
      let tx;
      try{tx=db.transaction(STORE,mode)}catch(err){reject(err);return}
      tx.oncomplete=()=>resolve(true);
      tx.onerror=()=>reject(tx.error||new Error('idb-write'));
      tx.onabort=()=>reject(tx.error||new Error('idb-write-abort'));
      try{fn(tx.objectStore(STORE))}catch(err){try{tx.abort()}catch{}reject(err)}
    })
  }
  function queueWrite(task){
    const job=persistChain.then(task,task);
    persistChain=job.catch(()=>{});
    return job
  }
  function persistRecord(rec){
    if(!rec)return Promise.resolve();
    const data=clone(rec);

    return queueWrite(async()=>{
      const db=state.db;
      if(!db||!byId(data.id)||deleting.has(data.id))return;
      try{await idbWrite(db,'readwrite',store=>store.put(data));storedIds.add(data.id)}
      catch{storageFailed('save')}
    })
  }
  function deleteStored(id){
    return queueWrite(async()=>{
      if(!storedIds.has(id))return true;
      if(!state.db)return false;
      try{
        await idbWrite(state.db,'readwrite',store=>store.delete(id));
        storedIds.delete(id);
        return true
      }catch{return false}
    })
  }

  // Слои и источники карты.
  function beforeLayerId(){
    const m=getMap();
    return m&&m.getLayer('editor-scene')?'editor-scene':undefined
  }
  // IndexedDB operations can complete between context loss and style.load.
  const pendingMapChanges=new Set();
  function removeMapRecord(id){
    if(!state.mapUsable){pendingMapChanges.add(id);return}
    const m=getMap();
    if(!m)return;
    try{
      if(m.getLayer(layerId(id)))m.removeLayer(layerId(id));
      if(m.getSource(srcId(id)))m.removeSource(srcId(id))
    }catch{}
  }
  function addMapRecord(rec){
    const m=getMap();
    if(!m||!state.mapUsable){pendingMapChanges.add(rec.id);return}
    const coords=cornersFor(rec);
    if(!coords)return false;
    try{
      if(m.getLayer(layerId(rec.id)))m.removeLayer(layerId(rec.id));
      if(m.getSource(srcId(rec.id)))m.removeSource(srcId(rec.id));
      m.addSource(srcId(rec.id),{type:'image',url:rec.dataUrl,coordinates:coords});
      // MapLibre рисует image-источник только растровым слоем (типа слоя 'image' в стиле нет).
      m.addLayer({
        id:layerId(rec.id),type:'raster',source:srcId(rec.id),
        layout:{visibility:rec.visible?'visible':'none'},
        paint:{'raster-opacity':rec.opacity/100,'raster-fade-duration':0}
      },beforeLayerId());return true
    }catch{
      try{
        if(m.getLayer(layerId(rec.id)))m.removeLayer(layerId(rec.id));
        if(m.getSource(srcId(rec.id)))m.removeSource(srcId(rec.id))
      }catch{}
      notifyUser('Не удалось отобразить изображение на карте.');return false
    }
  }
  function applyGeometryToMap(rec){
    const m=getMap();
    if(!m||!state.mapUsable){pendingMapChanges.add(rec.id);return}
    const coords=cornersFor(rec);
    if(!coords)return;
    const src=m.getSource(srcId(rec.id));
    if(src&&typeof src.setCoordinates==='function'){
      try{src.setCoordinates(coords);return}catch{}
    }
    removeMapRecord(rec.id);
    addMapRecord(rec)
  }
  function applyAppearanceToMap(rec){
    const m=getMap();
    if(!m||!state.mapUsable){pendingMapChanges.add(rec.id);return}
    const lid=layerId(rec.id);
    if(!m.getLayer(lid)||!m.getSource(srcId(rec.id))){addMapRecord(rec);return}
    try{
      m.setPaintProperty(lid,'raster-opacity',rec.opacity/100);
      m.setLayoutProperty(lid,'visibility',rec.visible?'visible':'none')
    }catch{addMapRecord(rec)}
  }
  const integrated=typeof makeShape==='function'&&typeof commit==='function';
  const rendered=new Map();
  let picker;
  function buildUi(){
    if(!integrated)return;
    picker=document.createElement('input');
    picker.type='file';picker.id='imageOverlayFile';picker.hidden=true;picker.multiple=true;
    picker.accept='image/png,image/jpeg,image/webp';
    document.body.append(picker);
    picker.onchange=()=>{for(const f of picker.files)addFile(f);picker.value=''};
    document.getElementById('imageObjects')?.addEventListener('click',()=>api.openImport());
    document.addEventListener('paste',e=>{
      if(e.defaultPrevented||document.querySelector('dialog:modal')||e.target.closest?.('input,textarea,[contenteditable]'))return;
      const files=Array.from(e.clipboardData?.files||[]).filter(f=>IMAGE_TYPES.has(f.type));
      if(files.length){e.preventDefault();for(const f of files)addFile(f)}
    });
  }
  // Raster bytes stay in IndexedDB. Project rows own transformations and metadata.
  function imageObject(rec,legacy=false){
    const c=rec.corners,center=centerOfCorners(c);
    const r=makeShape('rectangle',false,center,rec.name);
    const width=Math.max(.01,meters(c[0],c[1])),depth=Math.max(.01,meters(c[0],c[3]));
    const fit=Math.min(1,500000/Math.max(width,depth));
    Object.assign(r,{imageId:rec.id,width:width*fit,depth:depth*fit,lockRatio:true,
      strokeOpacity:0,opacity:rec.opacity,hidden:!rec.visible,time:rec.created});
    if(legacy){
      r.layerId='home';r.folderId='';r.folder='';
      if(!layerOf(r.layerId))r.layerId=book.activeLayer;
      r.imageQuad=Geo.imageProfile(center,c,r.width,r.depth);
    }else{
      const ratio=rec.width/rec.height;
      r.width=Math.min(r.width,r.depth*ratio);r.depth=r.width/ratio;
      r.pts=[getMap().getCenter().toArray()];
    }
    return r
  }
  api.syncObjects=function(visible){
    const m=getMap();if(!state.mapUsable||!m?.style)return;
    const keep=new Set();
    for(const row of visible){
      if(!row.imageId||row.kind!=='rectangle')continue;
      const asset=byId(row.imageId);if(!asset)continue;
      const id=row.id,old=rendered.get(id);
      keep.add(id);
      LayerStack.custom.set(layerId(id),'user:'+row.layerId);
      if(old?.row===row&&m.getLayer(layerId(id)))continue;
      const corners=Geo.ring(row).slice(0,4).reverse();
      const rec={...asset,id,corners,opacity:row.opacity??100,visible:true};
      if(!old||old.row.imageId!==row.imageId||!m.getLayer(layerId(id))){
        if(!addMapRecord(rec))continue;
      }else{
        if(JSON.stringify(old.corners)!==JSON.stringify(corners))applyGeometryToMap(rec);
        if(old.row.opacity!==row.opacity)applyAppearanceToMap(rec);
      }
      rendered.set(id,{row,corners});
    }
    for(const id of rendered.keys())if(!keep.has(id)){LayerStack.custom.delete(layerId(id));removeMapRecord(id);rendered.delete(id)}
  };
  function syncProject(){api.syncObjects($('mine').checked?rows.filter(isVisible):[])}
  async function linkAssets(){
    const legacy=state.records.filter(a=>!a.linked&&!rows.some(r=>r.imageId===a.id));
    if(legacy.length&&!await commit([...legacy.map(a=>imageObject(a,true)),...rows],true))return;
    for(const asset of state.records)if(!asset.linked){
      asset.linked=true;await persistRecord(asset)
    }
  }
  function viewCorners(){
    const m=getMap();
    if(!m)return null;
    let b;
    try{b=m.getBounds()}catch{return null}
    let west=b.getWest(),east=b.getEast(),south=b.getSouth(),north=b.getNorth();
    if(![west,east,south,north].every(Number.isFinite))return null;
    let span=east-west;
    if(span<0)span+=360;
    if(!(span>0)||span>360)span=360;
    if(span>=360-1e-9){
      west=-180;east=180
    }else{
      const inWorld=x=>x>=-180-1e-9&&x<=180+1e-9;
      if(inWorld(west)&&inWorld(east)&&east>west){
        west=clamp(west,-180,180);east=clamp(east,-180,180)
      }else{
        const center=wrapLon(west+span/2);
        west=clamp(center-span/2,-180,180-span);
        east=west+span
      }
    }
    // Границы вида в проекции глобуса могут доходить до полюсов; image-источник MapLibre живёт в Меркаторе.
    south=clamp(south,-LAT_LIMIT,LAT_LIMIT);north=clamp(north,-LAT_LIMIT,LAT_LIMIT);
    if(east-west<1e-9||north-south<1e-9)return null;
    const corners=[[west,north],[east,north],[east,south],[west,south]];
    const check=validateCorners(corners);
    return check.ok?check.corners:null
  }
  async function update(id,patch){
    await api.ready;
    const stored=byId(id);
    if(!stored||deleting.has(id))return null;
    const rec=clone(stored);
    if(!patch||typeof patch!=='object')return clone(rec);
    let geometryChanged=false;
    if('name' in patch)rec.name=sanitizeName(patch.name);
    if('corners' in patch){
      const check=validateCorners(patch.corners);
      if(!check.ok){notifyUser(check.msg);return null}
      applyCorners(rec,check.corners);geometryChanged=true
    }
    if('opacity' in patch){
      const o=Number(patch.opacity);
      if(Number.isFinite(o))rec.opacity=clampOpacity(o);
      else notifyUser('Некорректная непрозрачность изображения.')
    }
    if('visible' in patch)rec.visible=!!patch.visible;
    if(!cornersFor(rec)){notifyUser('Некорректные координаты изображения.');return null}
    Object.assign(stored,rec);
    if(geometryChanged)applyGeometryToMap(rec);
    applyAppearanceToMap(rec);

    await persistRecord(rec);
    return clone(rec)
  }
  async function remove(id){
    await api.ready;
    if(!byId(id)||deleting.has(id))return false;

    deleting.add(id);
    try{
      if(!await deleteStored(id)){
        notifyUser('Не удалось удалить изображение из хранилища. Повторите попытку.');
        return false
      }
      state.records=state.records.filter(r=>r.id!==id);
      removeMapRecord(id);


      return true
    }finally{deleting.delete(id)}
  }

  // Read only headers before handing compressed input to the browser decoder.
  async function checkHeader(file,type){
    const data=new DataView(await file.slice(0,1024*1024).arrayBuffer());
    const u=i=>data.getUint8(i),word=i=>data.getUint16(i);
    const le24=i=>u(i)+256*u(i+1)+65536*u(i+2);
    let w=0,h=0;
    if(type==='image/png'&&data.getUint32(0)===0x89504e47&&data.getUint32(4)===0x0d0a1a0a&&data.getUint32(12)===0x49484452){
      w=data.getUint32(16);h=data.getUint32(20)
    }else if(type==='image/jpeg'&&word(0)===0xffd8){
      for(let i=2;i+8<data.byteLength&&u(i)===255;){
        while(u(i)===255)i++;
        const marker=u(i++),length=word(i);
        if(marker===0xda||length<2)break;
        if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)){
          h=word(i+3);w=word(i+5);break
        }
        i+=length
      }
    }else if(type==='image/webp'&&data.getUint32(0)===0x52494646&&data.getUint32(8)===0x57454250){
      const kind=data.getUint32(12);
      if(kind===0x56503858){w=le24(24)+1;h=le24(27)+1}
      if(kind===0x56503820){w=data.getUint16(26,true)&16383;h=data.getUint16(28,true)&16383}
      if(kind===0x5650384c){const bits=data.getUint32(21,true);w=(bits&16383)+1;h=((bits>>>14)&16383)+1}
    }
    return w>0&&h>0&&w*h<=64000000
  }
  function decodeFile(file){
    return new Promise((resolve,reject)=>{
      let url='';
      try{url=URL.createObjectURL(file)}catch(err){reject(err);return}
      const img=new Image();
      let done=false;
      const finish=ok=>{
        if(done)return;
        done=true;
        try{URL.revokeObjectURL(url)}catch{}
        ok?resolve(img):reject(new Error('decode'))
      };
      img.onload=()=>finish(true);
      img.onerror=()=>finish(false);
      img.decoding='async';
      img.src=url
    })
  }
  function uniqueId(){
    let id;
    do{id=Date.now().toString(36)+'-'+(++idSeq).toString(36)+'-'+Math.random().toString(36).slice(2,7)}while(byId(id));
    return id
  }
  async function doAddFile(file){
    try{
      if(!file||typeof file!=='object'){notifyUser('Файл не выбран.');return null}
      if(state.records.length>=MAX_FILES){notifyUser('Достигнут предел: не более 12 изображений.');return null}
      const type=String(file.type||'').toLowerCase();
      if(!IMAGE_TYPES.has(type)){notifyUser('Можно добавить только изображения PNG, JPEG или WebP.');return null}
      const size=Number(file.size);
      if(!Number.isFinite(size)||size<=0){notifyUser('Файл пуст или повреждён.');return null}
      if(size>MAX_FILE_BYTES){notifyUser('Файл больше 25 МБ.');return null}
      if(!await checkHeader(file,type)){notifyUser('Проверьте формат изображения и размер до 64 Мп.');return null}
      const name=sanitizeName(file.name);
      let img;
      try{img=await decodeFile(file)}catch{notifyUser('Не удалось прочитать изображение.');return null}
      const nw=img.naturalWidth||img.width,nh=img.naturalHeight||img.height;
      if(!(nw>0&&nh>0)){notifyUser('Не удалось прочитать изображение.');return null}
      const scale=Math.min(1,MAX_DIM/Math.max(nw,nh));
      const w=Math.max(1,Math.round(nw*scale)),h=Math.max(1,Math.round(nh*scale));
      if(state.records.reduce((n,r)=>n+r.width*r.height,w*h)>32*1024*1024){
        notifyUser('Недостаточно места для текстур. Удалите часть изображений.');return null
      }
      const mime=type==='image/png'?'image/png':type==='image/webp'?'image/webp':'image/jpeg';
      const canvas=document.createElement('canvas');
      canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d');
      if(!ctx){notifyUser('Не удалось обработать изображение.');return null}
      ctx.imageSmoothingEnabled=true;
      if('imageSmoothingQuality' in ctx)ctx.imageSmoothingQuality='high';
      if(mime==='image/jpeg'){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h)}
      ctx.drawImage(img,0,0,w,h);
      let dataUrl;
      try{
        const quality=mime==='image/webp'?.9:.88;
        if(canvas.toBlob&&typeof FileReader!=='undefined'){
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,quality));
          if(!blob)throw Error();
          dataUrl=await new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)
          })
        }else dataUrl=canvas.toDataURL(mime,quality)
      }catch{notifyUser('Не удалось обработать изображение.');return null}
      if(typeof dataUrl!=='string'||!DATA_URL_RE.test(dataUrl)){notifyUser('Не удалось обработать изображение.');return null}
      if(dataUrl.length>MAX_DATA_URL){notifyUser('Изображение слишком большое после обработки (более 8 МБ).');return null}
      if(state.records.length>=MAX_FILES){notifyUser('Достигнут предел: не более 12 изображений.');return null}
      const m=getMap(),canvasEl=m?.getCanvas?.()||{},cx=canvasEl.clientWidth/2,cy=canvasEl.clientHeight/2;
      const ratio=Math.min(cx*.95/w,cy*.95/h),dx=w*ratio/2,dy=h*ratio/2;
      let corners;
      try{corners=[[-dx,-dy],[dx,-dy],[dx,dy],[-dx,dy]].map(([x,y])=>m.unproject([cx+x,cy+y]).toArray())}catch{}
      if(!corners||!validateCorners(corners).ok)corners=viewCorners()||legacyFitCorners([0,0],1,w,h);
      const check=validateCorners(corners);
      if(!check.ok){notifyUser(check.msg);return null}
      const rec={
        id:uniqueId(),name,dataUrl,width:w,height:h,
        corners:check.corners,opacity:100,visible:true,created:Date.now()
      };
      if(integrated&&!canTarget(book.activeLayer,book.activeFolder))return null;
      rec.linked=integrated;
      state.records.push(rec);
      await persistRecord(rec);
      if(integrated){
        if(!storedIds.has(rec.id)){
          state.records=state.records.filter(a=>a!==rec);
          notifyUser('Не удалось сохранить файл изображения.');return null
        }
        const row=imageObject(rec);
        if(!await commit([row,...rows])){
          await deleteStored(rec.id);state.records=state.records.filter(a=>a!==rec);return null
        }
        startShapeEdit(row);
      }
      return clone(rec)
    }catch{
      notifyUser('Не удалось прочитать изображение.');
      return null
    }
  }
  function addFile(file){
    const job=addQueue.then(()=>api.ready).then(()=>doAddFile(file));
    addQueue=job.catch(()=>null);
    return job
  }

  async function whenMapReady(){
    try{
      if(typeof atlasReady!=='undefined'&&atlasReady&&typeof atlasReady.then==='function')await atlasReady
    }catch{}
    const m=getMap();
    if(!m)return;
    try{if(m.isStyleLoaded&&m.isStyleLoaded())return}catch{}
    try{
      if(typeof mapReady!=='undefined'&&mapReady&&typeof mapReady.then==='function'){await mapReady;return}
    }catch{}
    await new Promise(res=>{
      try{if(m.loaded&&m.loaded())res();else m.once('load',res)}catch{res()}
    })
  }
  async function loadInitial(){
    try{
      const db=await openDb();
      state.db=db;
      const assets=await readAll(db);
      const out=[],seen=new Set(),migrated=[];
      for(const raw of assets){
        const legacy=raw&&typeof raw==='object'&&raw.corners==null;
        const rec=sanitizeStored(raw);
        if(!rec||seen.has(rec.id))continue;
        seen.add(rec.id);storedIds.add(rec.id);
        out.push(rec);
        if(legacy)migrated.push(rec.id);
        if(integrated&&rec.linked&&!rows.some(r=>r.imageId===rec.id)&&snapshot!==null)out.pop()
      }
      out.sort((a,b)=>a.created-b.created);
      state.records=out;
      for(const id of migrated)await persistRecord(byId(id))
    }catch{
      state.db=null;
      state.records=[];
      storageFailed('open')
    }
  }
  async function boot(){
    buildUi();
    await whenMapReady();await loadInitial();
    if(!integrated||!getMap())return;
    state.mapUsable=true;
    await linkAssets();syncProject();renderLibrary();window.syncLayersUI?.();
    map.on('webglcontextlost',()=>{state.mapUsable=false});
    map.on('style.load',()=>{state.mapUsable=true;rendered.clear();syncProject()});
  }

  api.init=function(){
    if(!bootPromise)bootPromise=boot().catch(err=>console.warn('image-overlay:',err&&err.message||err));
    return bootPromise
  };
  api.thumbnail=id=>byId(id)?.dataUrl;
  api.editCorners=(row,box)=>{
    const panel=document.createElement('details'),title=document.createElement('summary');
    panel.className='image-registration';title.textContent='Привязка по четырём углам';panel.append(title);
    const inputs=Geo.ring(row).slice(0,4).reverse().map(([x,y],i)=>{
      const group=document.createElement('div'),name=document.createElement('span');
      name.textContent=['СЗ','СВ','ЮВ','ЮЗ'][i];group.append(name);panel.append(group);
      return [x,y].map((n,k)=>{
        const field=document.createElement('input');field.value=String(+n.toFixed(8));
        field.setAttribute('aria-label',name.textContent+(k?' · широта':' · долгота'));
        field.title=field.getAttribute('aria-label');group.append(field);return field
      })
    });
    const save=document.createElement('button');save.type='button';save.textContent='Применить координаты';
    save.onclick=()=>{
      try{
        const check=validateCorners(inputs.map(pair=>pair.map(el=>decimal(el.value))));
        if(!check.ok)return notifyUser(check.msg);
        const {pts,width,depth,imageQuad}=imageObject({...byId(row.imageId),corners:check.corners},true);
        applyObject({...row,pts,width,depth,imageQuad,angle:0})
      }catch(err){notifyUser(err.message)}
    };
    panel.append(save);box.append(panel)
  };
  api.openImport=function(){
    if(!picker)return false;
    picker.click();return true
  };
  api.list=function(){return state.records.map(clone)};
  api.selected=()=>integrated?rows.find(r=>r.id===editId&&r.imageId)||null:null;
  api.addFile=addFile;

  if(!integrated)api.update=update;
  if(!integrated)api.remove=remove;
  if(!integrated)api.applyCorners=async function(id,corners){return update(id,{corners})};
  api.centerFor=function(record){
    const rec=resolveRecord(record);
    if(!rec)return null;
    const corners=cornersFor(rec);
    return corners?centerOfCorners(corners):null
  };
  api.cornersFor=function(record){
    const rec=resolveRecord(record);
    if(!rec)return null;
    return cornersFor(rec)
  };
  api.coordinatesFor=api.cornersFor;


  api.flush=async function(){await addQueue;await persistChain};

  window.ImageOverlay=api;
  api.ready=api.init()
})();
