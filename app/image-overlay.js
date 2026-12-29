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
  const CORNERS=[
    {key:'TL',title:'СЗ · северо-запад',aria:'северо-западный угол (СЗ)'},
    {key:'TR',title:'СВ · северо-восток',aria:'северо-восточный угол (СВ)'},
    {key:'BR',title:'ЮВ · юго-восток',aria:'юго-восточный угол (ЮВ)'},
    {key:'BL',title:'ЮЗ · юго-запад',aria:'юго-западный угол (ЮЗ)'}
  ];

  const state={records:[],selectedId:null,db:null,memoryWarned:false,mapUsable:false,mapBound:false};
  let els=null, bootPromise=null, idSeq=0, opacityTimer=0, opacityTarget=null;
  let drag=null, hoverApplied=false, hoverSavedCursor='', suppressClickUntil=0;
  const storedIds=new Set(), deleting=new Set();
  let persistChain=Promise.resolve();
  let addQueue=Promise.resolve();
  let cornerQueue=Promise.resolve();

  const api={};
  const srcId=id=>'user-image-'+id;
  const layerId=id=>'user-image-layer-'+id;

  const elem=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
  const cloneCorners=c=>c.map(p=>[p[0],p[1]]);
  const clone=rec=>({...rec,corners:Array.isArray(rec.corners)?cloneCorners(rec.corners):[]});
  const applyCorners=(rec,corners)=>{rec.corners=cloneCorners(corners)};
  const byId=id=>state.records.find(r=>r.id===id)||null;
  const selectedRecord=()=>state.selectedId?byId(state.selectedId):null;
  const getMap=()=>{try{return typeof map!=='undefined'&&map?map:null}catch{return null}};

  function clamp(v,a,b){return Math.min(b,Math.max(a,v))}
  function wrapLon(lon){let x=((lon+180)%360+360)%360-180;if(x===-180&&lon>0)x=180;return x}
  function clampLat(lat){return clamp(lat,-LAT_LIMIT,LAT_LIMIT)}
  function clampWidth(w){return clamp(w,WIDTH_MIN,WIDTH_MAX)}
  function clampOpacity(o){return Math.round(clamp(o,0,100))}
  function sanitizeName(name){
    return String(name??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\\/]+/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'Изображение'
  }
  function formatNum(n,digits=7){
    const s=Number(n).toFixed(digits),t=s.replace(/0+$/,'').replace(/\.$/,'');
    return t==='-0'?'0':t
  }
  function parseNumber(text){
    const s=String(text??'').trim().replace(',','.').replace(/\s+/g,'');
    if(!s)return NaN;
    const n=Number(s);
    return Number.isFinite(n)?n:NaN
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
      corners,opacity,
      visible:raw.visible!==false,
      created:Number.isFinite(Number(raw.created))?Number(raw.created):Date.now()
    }
  }

  // Уведомления: общий тост приложения, иначе локальный статус секции.
  function showStatus(msg,error){
    if(!els||!els.status)return;
    els.status.hidden=!msg;
    els.status.textContent=msg||'';
    els.status.classList.toggle('error',!!error)
  }
  function notifyUser(msg){
    if(typeof notify==='function'){
      try{notify(msg,'image-overlay');return}catch{}
    }
    showStatus(msg,true)
  }
  function storageFailed(kind){
    if(state.db){try{state.db.close()}catch{}state.db=null}
    if(state.memoryWarned)return;
    state.memoryWarned=true;
    const msg=kind==='open'
      ?'Хранилище недоступно: изображения сохранятся только до перезапуска.'
      :'Не удалось сохранить изображение: оно останется только до перезапуска.';
    showStatus(msg,false);
    if(typeof notify==='function'){try{notify(msg,'image-overlay')}catch{}}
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
    if(drag?.rec===rec)data.corners=cloneCorners(drag.startCorners);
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
  function renderAllLayers(){
    for(const rec of state.records)addMapRecord(rec)
  }

  // UI секции в панели «Карта и слои».
  function buildUi(){
    if(els)return;
    const form=document.body;
    if(!form)return;
    let section=document.getElementById('imageOverlaySection');
    if(!section){
      section=elem('section','image-overlay-section');
      section.id='imageOverlaySection';
      section.setAttribute('aria-label','Свои изображения');
      form.append(section)
    }
    section.replaceChildren();
    section.hidden=true;

    const head=elem('h3','io-heading','Свои изображения');
    const hint=elem('p','io-hint','Перетащите файл сюда или вставьте из буфера · PNG, JPEG, WebP до 25 МБ');
    hint.id='imageOverlayHint';
    const file=elem('input','io-file');
    file.type='file';file.id='imageOverlayFile';file.hidden=true;file.tabIndex=-1;file.multiple=true;
    file.setAttribute('accept','image/png,image/jpeg,image/webp');
    file.setAttribute('aria-hidden','true');
    const status=elem('p','io-status','');
    status.id='imageOverlayStatus';status.setAttribute('role','status');status.hidden=true;
    const list=elem('ul','io-list');
    list.id='imageOverlayList';list.setAttribute('aria-label','Загруженные изображения');

    const editor=elem('div','io-editor');
    editor.id='imageOverlayEditor';editor.hidden=true;
    const cornersBox=elem('div','io-corners');
    cornersBox.id='imageOverlayCorners';
    cornersBox.setAttribute('role','group');
    cornersBox.setAttribute('aria-label','Координаты углов изображения');
    const fields=CORNERS.map(def=>{
      const group=elem('fieldset','io-corner');
      group.dataset.corner=def.key;
      group.append(elem('legend','io-corner-name',def.title));
      const row=elem('div','io-corner-fields');
      const makeField=(caption,key,suffix,min,max)=>{
        const label=elem('label','io-field');
        label.append(elem('span','',caption));
        const input=elem('input');
        input.type='number';input.step='any';input.inputMode='decimal';input.autocomplete='off';
        input.id='imageOverlay'+def.key+suffix;input.min=String(min);input.max=String(max);
        input.setAttribute('aria-label',caption+' — '+def.aria);
        label.append(input);
        return {label,input}
      };
      const lat=makeField('Широта','lat','lat',LAT_MIN,LAT_MAX);
      const lon=makeField('Долгота','lon','lon',LON_MIN,LON_MAX);
      row.append(lat.label,lon.label);
      group.append(row);
      cornersBox.append(group);
      return {lat:lat.input,lon:lon.input}
    });
    const opacityLabel=elem('label','io-opacity');
    opacityLabel.append(elem('span','','Непрозрачность'));
    const opacityOut=elem('output','','100%');
    opacityOut.id='imageOverlayOpacityOut';opacityOut.setAttribute('for','imageOverlayOpacity');
    const opacity=elem('input');
    opacity.type='range';opacity.id='imageOverlayOpacity';opacity.min='0';opacity.max='100';opacity.step='1';opacity.value='100';
    opacityLabel.append(opacityOut,opacity);
    const actions=elem('div','io-actions');
    const fit=elem('button','io-btn','По размеру вида');
    fit.type='button';fit.id='imageOverlayFit';
    const center=elem('button','io-btn','По центру карты');
    center.type='button';center.id='imageOverlayCenter';
    actions.append(fit,center);
    editor.append(cornersBox,opacityLabel,actions);

    const close=elem('button','io-btn','×'),pick=elem('button','io-btn io-add','＋ Добавить изображение');
    close.type=pick.type='button';close.title='Закрыть';close.setAttribute('aria-label','Закрыть');
    close.onclick=()=>{select(null);section.hidden=true};
    pick.onclick=()=>file.click();
    head.append(close);
    section.append(head,pick,hint,file,status,list,editor);
    section.tabIndex=-1;
    section.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close.click()}};
    section.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'};
    section.ondrop=e=>{e.preventDefault();e.stopPropagation();for(const f of e.dataTransfer.files)addFile(f)};
    section.onpaste=e=>{const f=e.clipboardData.files[0];if(f){e.preventDefault();addFile(f)}};
    document.getElementById('imageObjects')?.addEventListener('click',()=>api.openImport());
    head.onpointerdown=e=>{
      if(e.button||e.target.closest('button'))return;
      const r=section.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;
      head.setPointerCapture(e.pointerId);
      head.onpointermove=ev=>{
        section.style.left=clamp(ev.clientX-dx,0,Math.max(0,innerWidth-section.offsetWidth))+'px';
        section.style.top=clamp(ev.clientY-dy,0,Math.max(0,innerHeight-section.offsetHeight))+'px'
      };
      head.onlostpointercapture=()=>head.onpointermove=null
    };
    els={section,file,status,list,editor,corners:fields,opacity,opacityOut,fit,center};

    file.addEventListener('change',async()=>{
      const files=Array.from(file.files||[]);
      file.value='';
      if(!files.length)return;
      for(const f of files)await addFile(f)
    });
    fields.forEach((field,i)=>{
      for(const key of ['lat','lon']){
        const input=field[key];
        input.addEventListener('change',()=>queueCornerCommit(i,key));
        input.addEventListener('blur',()=>queueCornerCommit(i,key));
        input.addEventListener('keydown',e=>{
          if(e.key==='Enter'){e.preventDefault();queueCornerCommit(i,key)}
          else if(e.key==='Escape'){e.preventDefault();const r=selectedRecord();if(r)syncEditorValues(r)}
        });
        input.addEventListener('input',()=>input.removeAttribute('aria-invalid'))
      }
    });
    opacity.addEventListener('input',onOpacityInput);
    opacity.addEventListener('change',onOpacityChange);
    fit.addEventListener('click',()=>{if(state.selectedId)fitToView(state.selectedId)});
    center.addEventListener('click',()=>{if(state.selectedId)centerOnMap(state.selectedId)});

  }

  function renderList(){
    if(!els)return;
    const count=document.getElementById('imageCount');if(count)count.textContent=state.records.length;
    const scroll=els.list.scrollTop;
    els.list.replaceChildren();
    if(!state.records.length){
      els.list.scrollTop=0;
      return
    }
    for(const rec of state.records){
      const li=elem('li','io-item');
      li.dataset.id=rec.id;
      const selected=rec.id===state.selectedId;
      if(selected)li.classList.add('selected');
      const sel=elem('button','io-select');
      sel.type='button';sel.setAttribute('aria-pressed',String(selected));sel.title='Выбрать изображение';
      sel.addEventListener('click',()=>select(rec.id));
      const img=document.createElement('img');
      img.className='io-thumb';img.src=rec.dataUrl;img.alt='';img.draggable=false;
      const name=elem('span','io-name',rec.name);
      sel.append(img,name);

      const vis=elem('label','io-vis');
      vis.title=rec.visible?'Скрыть изображение':'Показать изображение';
      const cb=document.createElement('input');
      cb.type='checkbox';cb.checked=!!rec.visible;
      cb.setAttribute('aria-label',(rec.visible?'Скрыть «':'Показать «')+rec.name+'»');
      cb.addEventListener('change',()=>{update(rec.id,{visible:cb.checked})});
      vis.append(cb);

      const del=elem('button','io-del','×');
      del.type='button';del.title='Удалить';del.setAttribute('aria-label','Удалить «'+rec.name+'»');
      del.addEventListener('click',e=>{e.stopPropagation();remove(rec.id)});

      li.append(sel,vis,del);
      li.addEventListener('click',e=>{if(e.target===li)select(rec.id)});
      els.list.append(li)
    }
    els.list.scrollTop=scroll
  }

  function syncEditorValues(rec){
    if(!els||!rec||rec.id!==state.selectedId)return;
    const corners=cornersFor(rec);
    if(!corners)return;
    corners.forEach((p,i)=>{
      const f=els.corners[i];
      f.lat.value=formatNum(p[1]);
      f.lon.value=formatNum(p[0]);
      f.lat.removeAttribute('aria-invalid');
      f.lon.removeAttribute('aria-invalid')
    });
    els.opacity.value=String(Math.round(rec.opacity));
    els.opacityOut.textContent=Math.round(rec.opacity)+'%'
  }
  function syncEditor(){
    if(!els)return;
    const count=document.getElementById('imageCount');if(count)count.textContent=state.records.length;
    const rec=selectedRecord();
    els.editor.hidden=!rec;
    if(rec)syncEditorValues(rec)
  }

  function queueCornerCommit(index,key){
    const id=state.selectedId;
    const job=cornerQueue.then(()=>{commitCornerField(index,key,id)});
    cornerQueue=job.catch(()=>{});
    return job
  }
  function commitCornerField(index,key,id){
    const rec=selectedRecord();
    if(!rec||!els||(id&&rec.id!==id))return;
    const input=els.corners[index]?.[key];
    const corners=cornersFor(rec);
    if(!input||!corners)return;
    const coord=key==='lon'?0:1;
    const n=parseNumber(input.value);
    if(Number.isFinite(n)&&(n===corners[index][coord]||input.value.trim()===formatNum(corners[index][coord]))){
      input.value=formatNum(corners[index][coord]);
      return
    }
    const next=cloneCorners(corners);
    next[index][coord]=n;
    const check=validateCorners(next);
    if(!check.ok){
      notifyUser(check.msg);
      syncEditorValues(rec);
      input.setAttribute('aria-invalid','true');
      return
    }
    applyCorners(rec,check.corners);
    applyGeometryToMap(rec);
    syncEditorValues(rec);
    persistRecord(rec)
  }

  function onOpacityInput(){
    const rec=selectedRecord();
    if(!rec||!els)return;
    const v=Number(els.opacity.value);
    if(!Number.isFinite(v))return;
    rec.opacity=clampOpacity(v);
    els.opacityOut.textContent=rec.opacity+'%';
    applyAppearanceToMap(rec);
    clearTimeout(opacityTimer);
    opacityTarget=rec;
    opacityTimer=setTimeout(()=>{const target=opacityTarget;opacityTimer=0;opacityTarget=null;if(target&&byId(target.id))persistRecord(target)},180)
  }
  function onOpacityChange(){
    const rec=selectedRecord();
    if(!rec)return;
    clearTimeout(opacityTimer);opacityTimer=0;opacityTarget=null;
    persistRecord(rec)
  }

  // Координаты углов, совпадающие с текущим видом карты.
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
  function fitGeometryToView(rec){
    const corners=viewCorners();
    if(!corners)return false;
    applyCorners(rec,corners);
    return true
  }
  async function fitToView(id){
    await api.ready;
    await cornerQueue;
    const rec=typeof id==='string'?byId(id):resolveRecord(id)||selectedRecord();
    if(!rec)return null;
    if(!fitGeometryToView(rec)){notifyUser('Карта ещё не готова.');return null}
    applyGeometryToMap(rec);syncEditorValues(rec);
    await persistRecord(rec);
    return clone(rec)
  }
  async function centerOnMap(id){
    await api.ready;
    await cornerQueue;
    const rec=typeof id==='string'?byId(id):resolveRecord(id)||selectedRecord();
    if(!rec)return null;
    const m=getMap();
    if(!m){notifyUser('Карта ещё не готова.');return null}
    let c;
    try{c=m.getCenter()}catch{notifyUser('Карта ещё не готова.');return null}
    const corners=cornersFor(rec);
    if(!corners)return null;
    const cur=centerOfCorners(corners);
    const dx=wrapLon(c.lng)-cur[0],dy=clamp(Number(c.lat),LAT_MIN,LAT_MAX)-cur[1];
    const next=corners.map(([lon,lat])=>[lon+dx,lat+dy]);
    const check=validateCorners(next);
    if(!check.ok){notifyUser('Не удалось переместить изображение к центру карты: углы выйдут за пределы координат.');return null}
    applyCorners(rec,check.corners);
    applyGeometryToMap(rec);syncEditorValues(rec);
    await persistRecord(rec);
    return clone(rec)
  }

  // Публичные операции.
  function select(id){
    const rec=id==null?null:byId(id);
    const next=rec?rec.id:null;
    if(next!==state.selectedId){
      state.selectedId=next;
      restoreCursor();
      renderList();
      syncEditor()
    }
    return rec?clone(rec):null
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
    renderList();
    syncEditorValues(rec);
    await persistRecord(rec);
    return clone(rec)
  }
  async function remove(id){
    await api.ready;
    if(!byId(id)||deleting.has(id))return false;
    if(drag?.rec.id===id)cancelDrag();
    deleting.add(id);
    try{
      if(!await deleteStored(id)){
        notifyUser('Не удалось удалить изображение из хранилища. Повторите попытку.');
        return false
      }
      state.records=state.records.filter(r=>r.id!==id);
      removeMapRecord(id);
      if(state.selectedId===id){state.selectedId=null;restoreCursor()}
      renderList();syncEditor();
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
      if(addMapRecord(rec)===false)return null;
      state.records.push(rec);
      state.selectedId=rec.id;
      restoreCursor();
      renderList();
      syncEditor();
      await persistRecord(rec);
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

  // Перетаскивание выбранного изображения по карте.
  function localPoint(e){
    const m=getMap();
    const r=m.getContainer().getBoundingClientRect();
    return {x:e.clientX-r.left,y:e.clientY-r.top}
  }
  function isMapTarget(t){
    const m=getMap();
    return !!m&&(t===m.getCanvas()||t===m.getContainer()||t===m.getCanvasContainer())
  }
  function pointInQuad(p,quad){
    let inside=false;
    for(let i=0,j=quad.length-1;i<quad.length;j=i++){
      const xi=quad[i].x,yi=quad[i].y,xj=quad[j].x,yj=quad[j].y;
      if(((yi>p.y)!==(yj>p.y))&&(p.x<(xj-xi)*(p.y-yi)/(yj-yi)+xi))inside=!inside
    }
    return inside
  }
  function hitRecord(rec,pt){
    const m=getMap();
    if(!m||!rec||!rec.visible)return false;
    const coords=cornersFor(rec);
    if(!coords)return false;
    const quad=coords.map(([lng,lat])=>m.project([lng,clampLat(lat)]));
    return pointInQuad(pt,quad)
  }
  function mapToolBusy(){
    try{
      if(typeof mode!=='undefined'&&mode)return true;
      if(typeof Route!=='undefined'&&Route&&typeof Route.active==='function'&&Route.active())return true
    }catch{}
    return false
  }
  function hitSelected(pt){
    const rec=selectedRecord();
    if(!rec||!rec.visible||!rec.opacity||deleting.has(rec.id)||mapToolBusy())return null;
    return hitRecord(rec,pt)?rec:null
  }
  function setHoverCursor(on){
    const m=getMap();
    if(!m)return;
    const canvas=m.getCanvas();
    if(on){
      if(!hoverApplied){hoverSavedCursor=canvas.style.cursor||'';hoverApplied=true}
      if(canvas.style.cursor!=='move')canvas.style.cursor='move'
    }else if(hoverApplied){
      hoverApplied=false;
      // Не затираем курсор, если его успел сменить другой инструмент.
      if(canvas.style.cursor==='move')canvas.style.cursor=hoverSavedCursor
    }
  }
  function restoreCursor(){setHoverCursor(false)}

  function onHoverMove(e){
    if(drag)return;
    if(!isMapTarget(e.target)){restoreCursor();return}
    setHoverCursor(!!hitSelected(localPoint(e)))
  }
  function onLeave(){if(!drag)restoreCursor()}

  function onPointerDownCapture(e){
    if(!isMapTarget(e.target))return;
    if(e.type==='mousedown'&&drag){
      // Совместимый mousedown после нашего pointerdown не должен дойти до dragPan.
      e.stopImmediatePropagation();e.preventDefault();
      return
    }
    if(drag)return;
    if(e.button!==undefined&&e.button!==0)return;
    if(e.isPrimary===false)return;
    const m=getMap();
    if(!m)return;
    const pt=localPoint(e);
    const rec=hitSelected(pt);
    if(!rec)return;
    const corners=cornersFor(rec);
    if(!corners)return;
    let startLL;
    try{startLL=m.unproject([pt.x,pt.y])}catch{return}
    e.stopImmediatePropagation();e.preventDefault();
    if(performance.now()>suppressClickUntil)suppressClickUntil=0;
    drag={
      target:e.target,rec,family:e.type==='pointerdown'?'pointer':'mouse',
      pointerId:e.pointerId,startX:pt.x,startY:pt.y,startLL,
      startCorners:cloneCorners(corners),moved:false
    };
    if(drag.family==='pointer')try{e.target.setPointerCapture(e.pointerId)}catch{}
    setHoverCursor(true)
  }
  function onDragMove(e){
    if(!drag)return;
    if(drag.family==='pointer'){
      if(e.type!=='pointermove')return;
      if(drag.pointerId!==undefined&&e.pointerId!==undefined&&e.pointerId!==drag.pointerId)return
    }else if(e.type!=='mousemove')return;
    const m=getMap();
    if(!m)return;
    const pt=localPoint(e);
    if(!drag.moved){
      if(Math.hypot(pt.x-drag.startX,pt.y-drag.startY)<2)return;
      drag.moved=true
    }
    let cur;
    try{cur=m.unproject([pt.x,pt.y])}catch{return}
    let dlng=cur.lng-drag.startLL.lng;
    if(dlng>180)dlng-=360;else if(dlng<-180)dlng+=360;
    const dlat=cur.lat-drag.startLL.lat;
    const next=drag.startCorners.map(([lon,lat])=>[lon+dlng,lat+dlat]);
    const check=validateCorners(next);
    if(!check.ok)return;
    applyCorners(drag.rec,check.corners);
    applyGeometryToMap(drag.rec);
    syncEditorValues(drag.rec);
    e.preventDefault()
  }
  function cancelDrag(e){
    if(!drag||(e?.pointerId!=null&&drag.pointerId!==e.pointerId))return;
    const d=drag;drag=null;
    try{if(d.target.hasPointerCapture(d.pointerId))d.target.releasePointerCapture(d.pointerId)}catch{}
    if(byId(d.rec.id)){
      applyCorners(d.rec,d.startCorners);
      applyGeometryToMap(d.rec);syncEditorValues(d.rec)
    }
    restoreCursor()
  }
  function onDragEnd(e){
    if(!drag)return;
    if(drag.family==='pointer'){
      if(e.type!=='pointerup')return;
      if(drag.pointerId!==undefined&&e.pointerId!==undefined&&e.pointerId!==drag.pointerId)return
    }else if(e.type!=='mouseup')return;
    const d=drag;
    drag=null;
    suppressClickUntil=performance.now()+300;
    if(d.moved){
      persistRecord(d.rec);
      syncEditorValues(d.rec)
    }
    restoreCursor();
    const m=getMap();
    if(m&&e.clientX!==undefined){
      const r=m.getContainer().getBoundingClientRect();
      if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){
        setHoverCursor(!!hitSelected({x:e.clientX-r.left,y:e.clientY-r.top}))
      }
    }
  }
  function onClickCapture(e){
    if(!suppressClickUntil)return;
    if(performance.now()<suppressClickUntil&&isMapTarget(e.target)){
      e.stopImmediatePropagation();e.preventDefault()
    }
    suppressClickUntil=0
  }

  function bindMapEvents(){
    const m=getMap();
    if(!m||state.mapBound)return;
    state.mapBound=true;
    m.on('webglcontextlost',()=>{
      state.mapUsable=false;
      cancelDrag()
    });
    m.on('style.load',()=>{
      if(state.mapUsable)return;
      state.mapUsable=true;
      for(const id of pendingMapChanges)if(!byId(id))removeMapRecord(id);
      for(const rec of state.records){
        if(pendingMapChanges.has(rec.id)||!m.getLayer(layerId(rec.id)))addMapRecord(rec)
      }
      pendingMapChanges.clear()
    });
    const container=m.getContainer();
    container.addEventListener('dblclick',e=>{
      if(!isMapTarget(e.target)||mapToolBusy())return;
      const pt=localPoint(e);
      const rec=state.records.slice().reverse().find(r=>r.opacity&&hitRecord(r,pt));
      if(!rec)return;
      e.preventDefault();e.stopImmediatePropagation();
      select(rec.id);api.openImport()
    },true);
    container.addEventListener('pointerdown',onPointerDownCapture,true);
    container.addEventListener('mousedown',onPointerDownCapture,true);
    container.addEventListener('pointermove',onHoverMove);
    container.addEventListener('mousemove',onHoverMove);
    container.addEventListener('pointerleave',onLeave);
    container.addEventListener('mouseleave',onLeave);
    window.addEventListener('pointermove',onDragMove,true);
    window.addEventListener('pointerup',onDragEnd,true);
    window.addEventListener('pointercancel',cancelDrag,true);
    window.addEventListener('lostpointercapture',cancelDrag,true);
    window.addEventListener('blur',cancelDrag);
    window.addEventListener('keydown',e=>{
      if(drag&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancelDrag()}
    },true);
    window.addEventListener('mousemove',onDragMove,true);
    window.addEventListener('mouseup',onDragEnd,true);
    window.addEventListener('click',onClickCapture,true)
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
      const rows=await readAll(db);
      const out=[],seen=new Set(),migrated=[];
      for(const raw of rows){
        const legacy=raw&&typeof raw==='object'&&raw.corners==null;
        const rec=sanitizeStored(raw);
        if(!rec||seen.has(rec.id))continue;
        seen.add(rec.id);storedIds.add(rec.id);
        out.push(rec);
        if(legacy)migrated.push(rec.id);
        if(out.length>=MAX_FILES)break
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
    await Promise.all([loadInitial(),whenMapReady()]);
    if(getMap()){
      state.mapUsable=true;
      renderAllLayers();
      bindMapEvents()
    }
    renderList();
    syncEditor()
  }

  api.init=function(){
    if(!bootPromise)bootPromise=boot().catch(err=>console.warn('image-overlay:',err&&err.message||err));
    return bootPromise
  };
  api.openImport=function(){
    const file=els&&els.file;
    if(!file)return false;
    els.section.hidden=false;els.section.focus();return true
  };
  api.list=function(){return state.records.map(clone)};
  api.selected=function(){const r=selectedRecord();return r?clone(r):null};
  api.addFile=addFile;
  api.select=select;
  api.update=update;
  api.remove=remove;
  api.applyCorners=async function(id,corners){return update(id,{corners})};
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
  api.fitToView=fitToView;
  api.centerOnMap=centerOnMap;
  api.flush=async function(){await cornerQueue;await addQueue;await persistChain};

  window.ImageOverlay=api;
  api.ready=api.init()
})();
