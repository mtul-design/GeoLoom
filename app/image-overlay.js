'use strict';
// Свои геопривязанные изображения на карте: загрузка, редактор, IndexedDB и перетаскивание.
(() => {
  const DB_NAME='geoloom-images', STORE='images', DB_VERSION=1;
  const MAX_FILES=12, MAX_FILE_BYTES=25*1024*1024, MAX_DIM=2048, MAX_DATA_URL=8*1024*1024;
  const IMAGE_TYPES=new Set(['image/png','image/jpeg','image/webp']);
  const LAT_LIMIT=85.051129, WIDTH_MIN=0.001, WIDTH_MAX=20000;
  // Те же коэффициенты, что и в формулах геопривязки (метры на градус).
  const DEG_KM_LAT=110.574, DEG_KM_LON=111.32;
  const DATA_URL_RE=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
  const ID_RE=/^[A-Za-z0-9_-]{1,64}$/;

  const state={records:[],selectedId:null,db:null,memoryWarned:false,mapUsable:false,mapBound:false};
  let els=null, bootPromise=null, idSeq=0, opacityTimer=0, opacityTarget=null;
  let drag=null, hoverApplied=false, hoverSavedCursor='', suppressClickUntil=0;
  const storedIds=new Set(), deleting=new Set();
  let persistChain=Promise.resolve();
  let addQueue=Promise.resolve();

  const api={};
  const srcId=id=>'user-image-'+id;
  const layerId=id=>'user-image-layer-'+id;

  const elem=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
  const clone=rec=>({...rec,center:[rec.center[0],rec.center[1]]});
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

  // Геометрия: центр, ширина и четыре угла (TL, TR, BR, BL).
  function normalizeGeometry(center,widthKm){
    const lon=wrapLon(Number(center?.[0])||0),lat=clampLat(Number(center?.[1])||0);
    const w=Number(widthKm);
    return {center:[lon,lat],widthKm:clampWidth(Number.isFinite(w)&&w>0?w:WIDTH_MIN)}
  }
  // Fit may shrink the image. Explicit edits and dragging must preserve its width.
  function maxWidth(center,width,height){
    const lat=center[1],cos=Math.cos(lat*Math.PI/180);
    return Math.max(0,Math.min(WIDTH_MAX,
      2*(LAT_LIMIT-Math.abs(lat))*DEG_KM_LAT*width/height,
      2*(180-Math.abs(center[0]))*DEG_KM_LON*cos))
  }
  function fitSafe(g,width,height){
    // Leave room for the minimum footprint even at a projection boundary.
    const delta=WIDTH_MIN*height/width/(2*DEG_KM_LAT)+1e-9;
    const lat=clamp(g.center[1],-LAT_LIMIT+delta,LAT_LIMIT-delta);
    const edge=180-WIDTH_MIN/(2*DEG_KM_LON*Math.cos(lat*Math.PI/180))-1e-9;
    const center=[clamp(g.center[0],-edge,edge),lat];
    return {center,widthKm:Math.min(g.widthKm,maxWidth(center,width,height))}
  }
  function coordinatesForRecord(rec,center=rec.center,widthKm=rec.widthKm){
    if(!Array.isArray(center)||!center.every(Number.isFinite)||!Number.isFinite(widthKm)||
       widthKm<WIDTH_MIN||widthKm>maxWidth(center,rec.width,rec.height))return null;
    const [lon,lat]=center;
    const dLat=widthKm*rec.height/rec.width/(2*DEG_KM_LAT);
    const dLon=widthKm/(2*DEG_KM_LON*Math.cos(lat*Math.PI/180));
    const quad=[[lon-dLon,lat+dLat],[lon+dLon,lat+dLat],[lon+dLon,lat-dLat],[lon-dLon,lat-dLat]];
    return quad.every(([x,y])=>Math.abs(x)<=180+1e-10&&Math.abs(y)<=LAT_LIMIT+1e-10)
      ?quad.map(([x,y])=>[clamp(x,-180,180),clampLat(y)]):null
  }
  const boundsMessage='Изображение выходит за границы карты. Уменьшите ширину или измените центр.';
  function resolveRecord(x){
    if(typeof x==='string')return byId(x);
    if(x&&typeof x==='object'){
      if(x.id&&byId(x.id))return byId(x.id);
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
    if(!Array.isArray(raw.center)||raw.center.length<2)return null;
    const lon=Number(raw.center[0]),lat=Number(raw.center[1]),wkm=Number(raw.widthKm);
    if(!Number.isFinite(lon)||!Number.isFinite(lat)||!Number.isFinite(wkm)||wkm<=0)return null;
    const g=fitSafe(normalizeGeometry([lon,lat],wkm),width,height);
    const opacity=Number.isFinite(Number(raw.opacity))?clampOpacity(Number(raw.opacity)):100;
    return {
      id:raw.id,name:sanitizeName(raw.name),dataUrl:raw.dataUrl,
      width:Math.round(width),height:Math.round(height),
      center:g.center,widthKm:g.widthKm,opacity,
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
    if(drag?.rec===rec)data.center=drag.startCenter.slice();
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
  function removeMapRecord(id){
    const m=getMap();
    if(!m)return;
    try{
      if(m.getLayer(layerId(id)))m.removeLayer(layerId(id));
      if(m.getSource(srcId(id)))m.removeSource(srcId(id))
    }catch{}
  }
  function addMapRecord(rec){
    const m=getMap();
    if(!m||!state.mapUsable)return;
    try{
      if(m.getLayer(layerId(rec.id)))m.removeLayer(layerId(rec.id));
      if(m.getSource(srcId(rec.id)))m.removeSource(srcId(rec.id));
      m.addSource(srcId(rec.id),{type:'image',url:rec.dataUrl,coordinates:coordinatesForRecord(rec)});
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
    if(!m||!state.mapUsable)return;
    const coords=coordinatesForRecord(rec);
    const src=m.getSource(srcId(rec.id));
    if(src&&typeof src.setCoordinates==='function'){
      try{src.setCoordinates(coords);return}catch{}
    }
    removeMapRecord(rec.id);
    addMapRecord(rec)
  }
  function applyAppearanceToMap(rec){
    const m=getMap();
    if(!m||!state.mapUsable)return;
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
    const form=document.getElementById('layersForm');
    if(!form)return;
    let section=document.getElementById('imageOverlaySection');
    if(!section){
      section=elem('section','image-overlay-section');
      section.id='imageOverlaySection';
      section.setAttribute('aria-label','Свои изображения');
      form.append(section)
    }
    section.replaceChildren();

    const head=elem('h3','io-heading','Свои изображения');
    const bar=elem('div','io-bar');
    const add=elem('button','io-btn io-add','Добавить изображение…');
    add.disabled=true;add.type='button';add.id='imageOverlayAdd';
    const file=elem('input','io-file');
    file.type='file';file.id='imageOverlayFile';file.hidden=true;file.tabIndex=-1;file.multiple=true;
    file.setAttribute('accept','image/png,image/jpeg,image/webp');
    file.setAttribute('aria-hidden','true');
    bar.append(add,file);
    const hint=elem('p','io-hint','PNG, JPEG или WebP · до 25 МБ и 64 Мп · до 12 изображений');
    const status=elem('p','io-status','');
    status.id='imageOverlayStatus';status.setAttribute('role','status');status.hidden=true;
    const list=elem('ul','io-list');
    list.id='imageOverlayList';list.setAttribute('aria-label','Загруженные изображения');

    const editor=elem('div','io-editor');
    editor.id='imageOverlayEditor';editor.hidden=true;
    const grid=elem('div','io-grid');
    const makeField=(labelText,inputId,wide)=>{
      const label=elem('label','io-field'+(wide?' wide':''));
      label.append(elem('span','',labelText));
      const input=elem('input');
      input.type='number';input.step='any';input.inputMode='decimal';input.autocomplete='off';input.id=inputId;
      label.append(input);
      return {label,input}
    };
    const latF=makeField('Широта','imageOverlayLat');
    const lonF=makeField('Долгота','imageOverlayLon');
    // «Ширина, км» занимает всю строку под координатами.
    const widthF=makeField('Ширина, км','imageOverlayWidth',true);
    grid.append(latF.label,lonF.label);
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
    editor.append(grid,widthF.label,opacityLabel,actions);

    section.append(head,bar,hint,status,list,editor);
    els={section,add,file,status,list,editor,lat:latF.input,lon:lonF.input,width:widthF.input,opacity,opacityOut,fit,center};

    add.addEventListener('click',()=>{file.click()});
    file.addEventListener('change',async()=>{
      const files=Array.from(file.files||[]);
      file.value='';
      if(!files.length)return;
      add.disabled=true;
      try{for(const f of files)await addFile(f)}finally{add.disabled=false}
    });
    const bindCommit=(input,kind)=>{
      input.addEventListener('change',()=>commitField(kind));
      input.addEventListener('keydown',e=>{
        if(e.key==='Enter'){e.preventDefault();commitField(kind)}
      });
      input.addEventListener('input',()=>input.removeAttribute('aria-invalid'))
    };
    bindCommit(els.lat,'lat');bindCommit(els.lon,'lon');bindCommit(els.width,'width');
    opacity.addEventListener('input',onOpacityInput);
    opacity.addEventListener('change',onOpacityChange);
    fit.addEventListener('click',()=>{if(state.selectedId)fitToView(state.selectedId)});
    center.addEventListener('click',()=>{if(state.selectedId)centerOnMap(state.selectedId)});

    const layers=document.getElementById('layers');
    if(layers){
      let wasHidden=layers.hidden;
      const obs=new MutationObserver(()=>{
        if(layers.hidden&&!wasHidden&&state.selectedId)select(null);
        wasHidden=layers.hidden
      });
      obs.observe(layers,{attributes:true,attributeFilter:['hidden']})
    }
  }

  function renderList(){
    if(!els)return;
    const scroll=els.list.scrollTop;
    els.list.replaceChildren();
    if(!state.records.length){
      els.list.append(elem('li','io-empty','Пока нет изображений'));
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
    els.lat.value=formatNum(rec.center[1]);
    els.lon.value=formatNum(rec.center[0]);
    els.width.value=formatNum(rec.widthKm);
    els.opacity.value=String(Math.round(rec.opacity));
    els.opacityOut.textContent=Math.round(rec.opacity)+'%';
    els.lat.removeAttribute('aria-invalid');
    els.lon.removeAttribute('aria-invalid');
    els.width.removeAttribute('aria-invalid')
  }
  function syncEditor(){
    if(!els)return;
    const rec=selectedRecord();
    els.editor.hidden=!rec;
    if(rec)syncEditorValues(rec)
  }

  function commitField(kind){
    const rec=selectedRecord();
    if(!rec||!els)return;
    const input=kind==='lat'?els.lat:kind==='lon'?els.lon:els.width;
    const n=parseNumber(input.value);
    const prev=clone(rec);
    let ok=true,msg='';
    if(kind==='lat'){
      if(!Number.isFinite(n)||n<-LAT_LIMIT||n>LAT_LIMIT){ok=false;msg='Широта должна быть числом от −85,051 до 85,051°.'}
      else rec.center=[rec.center[0],clampLat(n)]
    }else if(kind==='lon'){
      if(!Number.isFinite(n)){ok=false;msg='Долгота должна быть числом.'}
      else rec.center=[wrapLon(n),rec.center[1]]
    }else{
      if(!Number.isFinite(n)||n<WIDTH_MIN||n>WIDTH_MAX){ok=false;msg='Ширина должна быть числом от 0,001 до 20 000 км.'}
      else rec.widthKm=clampWidth(n)
    }
    if(ok&&!coordinatesForRecord(rec)){ok=false;msg=boundsMessage;Object.assign(rec,prev)}
    if(!ok){
      notifyUser(msg);
      syncEditorValues(rec);
      input.setAttribute('aria-invalid','true');
      return
    }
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

  function viewFitGeometry(imgW,imgH){
    const m=getMap();
    if(!m)return null;
    let b;
    try{b=m.getBounds()}catch{return null}
    let west=b.getWest(),east=b.getEast(),south=b.getSouth(),north=b.getNorth();
    let span=east-west;
    if(span<0)span+=360;
    const centerLon=wrapLon(west+span/2);
    const centerLat=clampLat((south+north)/2);
    const cos=Math.max(Math.cos(centerLat*Math.PI/180),0);
    const lonKm=span*DEG_KM_LON*cos;
    const latKm=(north-south)*DEG_KM_LAT;
    const aspect=imgW/imgH;
    return fitSafe({center:[centerLon,centerLat],widthKm:clampWidth(Math.max(lonKm,latKm*aspect))},imgW,imgH)
  }
  function fitGeometryToView(rec){
    const g=viewFitGeometry(rec.width,rec.height);
    if(!g)return false;
    rec.center=g.center;rec.widthKm=g.widthKm;
    return true
  }
  async function fitToView(id){
    await api.ready;
    const rec=typeof id==='string'?byId(id):resolveRecord(id)||selectedRecord();
    if(!rec)return null;
    if(!fitGeometryToView(rec)){notifyUser('Карта ещё не готова.');return null}
    applyGeometryToMap(rec);syncEditorValues(rec);
    await persistRecord(rec);
    return clone(rec)
  }
  async function centerOnMap(id){
    await api.ready;
    const rec=typeof id==='string'?byId(id):resolveRecord(id)||selectedRecord();
    if(!rec)return null;
    const m=getMap();
    if(!m){notifyUser('Карта ещё не готова.');return null}
    let c;
    try{c=m.getCenter()}catch{notifyUser('Карта ещё не готова.');return null}
    const center=[wrapLon(c.lng),clampLat(c.lat)];
    if(!coordinatesForRecord(rec,center)){notifyUser(boundsMessage);return null}
    rec.center=center;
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
    if('center' in patch){
      if(Array.isArray(patch.center)&&patch.center.length>=2&&Number.isFinite(Number(patch.center[0]))&&Number.isFinite(Number(patch.center[1]))){
        const g=normalizeGeometry([Number(patch.center[0]),Number(patch.center[1])],rec.widthKm);
        rec.center=g.center;geometryChanged=true
      }else notifyUser('Некорректные координаты изображения.')
    }
    if('widthKm' in patch){
      const w=Number(patch.widthKm);
      if(Number.isFinite(w)&&w>0){rec.widthKm=clampWidth(w);geometryChanged=true}
      else notifyUser('Некорректная ширина изображения.')
    }
    if('opacity' in patch){
      const o=Number(patch.opacity);
      if(Number.isFinite(o))rec.opacity=clampOpacity(o)
      else notifyUser('Некорректная непрозрачность изображения.')
    }
    if('visible' in patch)rec.visible=!!patch.visible;
    if(!coordinatesForRecord(rec)){notifyUser(boundsMessage);return null}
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
        dataUrl=mime==='image/png'?canvas.toDataURL('image/png')
          :mime==='image/webp'?canvas.toDataURL('image/webp',0.9)
          :canvas.toDataURL('image/jpeg',0.88)
      }catch{notifyUser('Не удалось обработать изображение.');return null}
      if(typeof dataUrl!=='string'||!DATA_URL_RE.test(dataUrl)){notifyUser('Не удалось обработать изображение.');return null}
      if(dataUrl.length>MAX_DATA_URL){notifyUser('Изображение слишком большое после обработки (более 8 МБ).');return null}
      if(state.records.length>=MAX_FILES){notifyUser('Достигнут предел: не более 12 изображений.');return null}
      const view=viewFitGeometry(w,h)||{center:[0,0],widthKm:1};
      const rec={
        id:uniqueId(),name,dataUrl,width:w,height:h,
        center:view.center,widthKm:view.widthKm,opacity:100,visible:true,created:Date.now()
      };
      if(!coordinatesForRecord(rec)){notifyUser(boundsMessage);return null}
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
    const quad=coordinatesForRecord(rec).map(([lng,lat])=>m.project([lng,clampLat(lat)]));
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
    let startLL;
    try{startLL=m.unproject([pt.x,pt.y])}catch{return}
    e.stopImmediatePropagation();e.preventDefault();
    if(performance.now()>suppressClickUntil)suppressClickUntil=0;
    drag={
      target:e.target,rec,family:e.type==='pointerdown'?'pointer':'mouse',
      pointerId:e.pointerId,startX:pt.x,startY:pt.y,startLL,
      startCenter:[rec.center[0],rec.center[1]],moved:false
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
    const g=normalizeGeometry([drag.startCenter[0]+dlng,drag.startCenter[1]+dlat],drag.rec.widthKm);
    if(!coordinatesForRecord(drag.rec,g.center))return;
    drag.rec.center=g.center;
    applyGeometryToMap(drag.rec);
    syncEditorValues(drag.rec);
    e.preventDefault()
  }
  function cancelDrag(e){
    if(!drag||(e?.pointerId!=null&&drag.pointerId!==e.pointerId))return;
    const d=drag;drag=null;
    try{if(d.target.hasPointerCapture(d.pointerId))d.target.releasePointerCapture(d.pointerId)}catch{}
    d.rec.center=d.startCenter;
    if(byId(d.rec.id)){applyGeometryToMap(d.rec);syncEditorValues(d.rec)}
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
    const container=m.getContainer();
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
      const out=[],seen=new Set();
      for(const raw of rows){
        const rec=sanitizeStored(raw);
        if(!rec||seen.has(rec.id))continue;
        seen.add(rec.id);storedIds.add(rec.id);
        out.push(rec);
        if(out.length>=MAX_FILES)break
      }
      out.sort((a,b)=>a.created-b.created);
      state.records=out
    }catch{
      state.db=null;
      state.records=[];
      storageFailed('open')
    }
  }
  async function boot(){
    buildUi();
    await Promise.all([loadInitial(),whenMapReady()]);
    if(els)els.add.disabled=false;
    if(getMap()){
      state.mapUsable=true;
      renderAllLayers();
      bindMapEvents()
    }
    renderList();
    syncEditor()
  }

  api.init=function(){
    if(!bootPromise)bootPromise=boot().catch(err=>{console.warn('image-overlay:',err&&err.message||err)});
    return bootPromise
  };
  api.list=function(){return state.records.map(clone)};
  api.selected=function(){const r=selectedRecord();return r?clone(r):null};
  api.addFile=addFile;
  api.select=select;
  api.update=update;
  api.remove=remove;
  api.centerFor=function(record){
    const rec=resolveRecord(record);
    if(!rec)return null;
    const g=normalizeGeometry(rec.center,rec.widthKm);
    return [g.center[0],g.center[1]]
  };
  api.coordinatesFor=function(record){
    const rec=resolveRecord(record);
    if(!rec)return null;
    const widthKm=Number(rec.widthKm);
    if(!Number.isFinite(widthKm)||!(rec.width>0)||!(rec.height>0))return null;
    return coordinatesForRecord(rec)
  };
  api.fitToView=fitToView;
  api.centerOnMap=centerOnMap;
  api.flush=async function(){await addQueue;await persistChain};

  window.ImageOverlay=api;
  api.ready=api.init()
})();
