// Opt-in diagnostics. No map listeners, timers or graphics resources while disabled.
(()=>{
 const key='geo.debug.v1';
 const labels={
  enabled:'Режим отладки',performance:'Кадры и график FPS',camera:'Камера и высота',
  streaming:'Загрузка и кэш',inspector:'Инспектор под курсором',
  tiles:'Границы тайлов снимков',lod:'Потери LOD на рельефе',rings:'Расчётные радиусы детализации',
  rtt:'Размеры текстур RTT',dem:'Сетка и уровни DEM'
 };
 const defaults={enabled:false,performance:true,camera:true,streaming:true,inspector:true};
 let config={...defaults},unlocked=false,clicks=[],page,nav;
 try{
  const saved=JSON.parse(localStorage.getItem(key));
  if(saved?.unlocked===true){
   unlocked=true;
   for(const name in labels)if(typeof saved[name]==='boolean')config[name]=saved[name]
  }
 }catch{}
 function persist(){
  try{localStorage.setItem(key,JSON.stringify({unlocked,...config}))}
  catch{notify('Не удалось сохранить параметры отладки')}
 }
 function reveal(){
  if(page)return;
  nav=document.createElement('button');
  nav.type='button';nav.className='lui-cat';nav.dataset.section='devPrefs';
  nav.setAttribute('aria-controls','page-devPrefs');
  nav.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6 2 12l6 6m8-12 6 6-6 6M14 3l-4 18"/></svg>Для разработчиков';
  $('prefsNav').insertBefore(nav,$('prefsCategory'));
  page=document.createElement('div');page.className='prefsPage';page.id='page-devPrefs';page.hidden=true;
  page.innerHTML='<section id="devPrefs"><h3 tabindex="-1">Для разработчиков</h3><div class="prefsCard"></div><small>Панель обновляется 4 раза в секунду. Shift при движении мыши закрепляет точку. JSON содержит координаты камеры и точки, без содержимого проектов.</small><h3>Диагностика карты</h3><div class="prefsCard"></div><small>Зелёный — без потерь, оранжевый — один уровень, красный — два и более. Пунктир показывает расчётные границы колец.</small></section>';
  $('prefsScroll').append(page);
  const cards=page.querySelectorAll('.prefsCard');
  let group=0;
  for(const name in labels){
   if(name==='tiles')group=1;
   const label=document.createElement('label'),input=document.createElement('input');
   input.type='checkbox';input.id='dev-'+name;
   label.append(labels[name],input);cards[group].append(label)
  }
  // setupSettings also builds the narrow-screen category selector at startup.
  const category=$('prefsCategory');
  if(category)category.add(new Option(nav.textContent,'devPrefs'));
  nav.onclick=()=>jumpToPreference($('devPrefs'));
  fill(config)
 }
 function fill(values){
  if(page)for(const name in labels)$('dev-'+name).checked=!!values[name]
 }
 const mark=document.querySelector('#options .lui-mark');
 mark.style.userSelect='none';mark.style.touchAction='manipulation';
 mark.addEventListener('click',()=>{
  if(unlocked)return jumpToPreference($('devPrefs'));
  const now=performance.now();
  clicks=clicks.filter(t=>now-t<=4000);clicks.push(now);
  if(clicks.length<10)return;
  unlocked=true;clicks=[];reveal();persist();jumpToPreference($('devPrefs'));
  $('prefsSummary').textContent='Режим разработчика разблокирован'
 });
 $('options').addEventListener('close',()=>{clicks=[];fill(config)});
 $('defaults').addEventListener('click',()=>fill(defaults));
 $('settingsForm').addEventListener('submit',()=>{
  if(!page)return;
  for(const name in labels)config[name]=$('dev-'+name).checked;
  persist();apply()
 });
 let panel,overlay,timer,point,pinned,dirty,latest,prevRT,lastStamp,lastDraw;
 let frames=[],history=[],gpu;
 const rounded=(n,d=1)=>Number.isFinite(n)?Number(n.toFixed(d)):null;
 const mib=n=>rounded(n/1048576);
 const idText=c=>c?[c.z,c.x,c.y].join('/'):null;
 function contains(c,p){
  const n=2**c.z;
  return Math.floor((p.x-Math.floor(p.x))*n)===c.x&&Math.floor(p.y*n)===c.y
 }
 function levelAt(list,p){
  let best=null;
  for(const c of list)if(contains(c,p)&&(!best||best.z<c.z))best=c;
  return best
 }
 function getScene(){
  const managers=map.style?.tileManagers||{};
  const source=['hd','satellite','overview'].find(id=>managers[id]?.used&&managers[id].getRenderableIds().length);
  const m=managers[source],states={};
  if(m)for(const id of m.getIds()){
   const state=m.getTileByID(id)?.state||'unknown';
   states[state]=(states[state]||0)+1
  }
  const images=m?m.getRenderableIds().map(k=>m.getTileByID(k)?.tileID.canonical).filter(Boolean):[];
  const rt=map.painter?.renderToTexture,tm=map.terrain?.tileManager;
  const stack=rt?._stacks?.findIndex(ids=>ids.includes(source))??-1;
  const targets=[];
  if(rt&&tm)for(const tile of tm.getRenderableTiles()){
   const c=tile.tileID.canonical,slot=tile.rtt[stack];
   const pool=slot?.detail?rt.detailPool:rt.pool;
   const valid=slot&&pool?._objects[slot.id]?.stamp===slot.stamp;
   const size=valid?pool._tileSize:null;
   const dem=tm.getSourceTile(tile.tileID,true);
   const coords=rt._coordsAscending?.[source]?.[tile.tileID.key]||[];
   targets.push({c,size,ceiling:size?c.z+Math.log2(size/256):null,
    dem:dem?.dem?dem.tileID.canonical.z:null,images:coords.map(x=>x.canonical),pending:!!tile._rttDirty})
  }
  const bytes=rt?[rt.pool,rt.detailPool].reduce((n,p)=>n+(p&&(p===rt.pool||rt.detailFbo)?4*p._tileSize**2*(1+p._objects.length):0),0):0;
  return {source,images,targets,bytes,states}
 }
 function inspect(scene,ll){
  const p=maplibregl.MercatorCoordinate.fromLngLat(ll);
  const target=scene.targets.find(t=>contains(t.c,p));
  const image=levelAt(target?target.images:scene.images,p);
  const cap=target?.ceiling;
  const effective=!image||target?.pending||(map.terrain&&cap==null)?null:Math.min(image.z,cap??Infinity);
  const mpp=40075016.686*Math.cos(ll.lat*Math.PI/180)/256;
  return {lat:rounded(ll.lat,6),lng:rounded(ll.lng,6),ground:rounded(GeoScene.elevation(ll.toArray())),
   tile:idText(image),sourceZoom:image?.z??null,terrainTile:idText(target?.c),dem:target?.dem??null,
   size:target?.size??null,effective,loss:effective==null?null:image.z-effective,
   sourceMpp:image?rounded(mpp/2**image.z,2):null,effectiveMpp:effective==null?null:rounded(mpp/2**effective,2)}
 }
 function drawMap(scene){
  if(!overlay)return;
  const w=map.getCanvas().clientWidth,h=map.getCanvas().clientHeight;
  const ctx=overlay.getContext('2d'),labels=[];
  if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h}
  ctx.clearRect(0,0,w,h);
  ctx.font='bold 11px monospace';ctx.textAlign='center';ctx.textBaseline='middle';
  const project=(x,y)=>map.transform.locationToScreenPoint(new maplibregl.MercatorCoordinate(x,y).toLngLat(),map.terrain);
  function shape(pts,line,fill,label){
   if(pts.some(p=>!Number.isFinite(p.x+p.y)))return;
   const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
   const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
   if(l>w||r<0||t>h||b<0||r-l>w*3||b-t>h*3)return;
   ctx.beginPath();for(const p of pts)ctx.lineTo(p.x,p.y);ctx.closePath();
   if(fill){ctx.fillStyle=fill;ctx.fill()}
   if(line){ctx.strokeStyle=line;ctx.stroke()}
   if(label&&r-l>60&&b-t>24){
    const x=(l+r)/2,y=(t+b)/2,pad=ctx.measureText(label).width/2+4;
    if(labels.some(row=>Math.abs(row.y-y)<14&&Math.abs(row.x-x)<row.pad+pad))return;
    labels.push({x,y,pad});
    ctx.lineWidth=3;ctx.strokeStyle='#10212a';ctx.strokeText(label,x,y);
    ctx.lineWidth=1;ctx.fillStyle='white';ctx.fillText(label,x,y)
   }
  }
  function tile(c,...style){
   const n=2**c.z,x=c.x/n,y=c.y/n,d=1/n;
   shape([project(x,y),project(x+d,y),project(x+d,y+d),project(x,y+d)],...style)
  }
  if(config.lod)for(const t of scene.targets)for(const image of t.images){
   const loss=t.ceiling==null||t.pending?null:Math.max(0,image.z-t.ceiling);
   const color=loss==null?'#8297ae66':loss===0?'#29da8b55':loss===1?'#ffad3066':'#ff384f77';
   tile(image.z<t.c.z?t.c:image,null,color,config.tiles?null:loss==null?'…':loss?'−'+loss:'0')
  }

  if(config.rtt||config.dem)for(const t of scene.targets){
   const parts=[];
   if(config.rtt)parts.push('RTT '+(t.size??'—'));
   if(config.dem)parts.push('DEM '+(t.dem??'—'));
   tile(t.c,'#59e1ff',null,parts.join(' · '))
  }
  if(config.tiles)for(const c of scene.images)tile(c,'#f1ffffbb',null,'Z'+c.z);
  if(config.rings){
   const tr=map.transform,eye=maplibregl.MercatorCoordinate.fromLngLat(eyePoint(tr));
   const center=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
   const dx=Math.abs(eye.x-center.x),vertical=tr.cameraToCenterDistance/tr.worldSize*Math.cos(tr.pitchInRadians);
   const distance=Math.hypot(Math.min(dx,1-dx),eye.y-center.y,vertical);
   ctx.setLineDash([6,5]);ctx.strokeStyle='#ffe975';ctx.lineWidth=2;
   for(const drop of graphicsPreset().ringDrops){
    const radius=Math.sqrt((drop*distance)**2-vertical**2);
    if(radius>.5)continue;
    ctx.beginPath();let last;
    for(let i=0;i<=96;i++){
     const a=i*Math.PI/48,x=eye.x+radius*Math.cos(a),y=eye.y+radius*Math.sin(a);
     if(y<0||y>1){last=null;continue}
     const p=project(x,y);
     if(last&&p.dist(last)<w/2)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);
     last=p
    }
    ctx.stroke()
   }
   ctx.setLineDash([]);ctx.lineWidth=1
  }
  if(pinned&&point){
   const p=map.transform.locationToScreenPoint(point,map.terrain);
   ctx.beginPath();ctx.arc(p.x,p.y,8,0,Math.PI*2);
   ctx.lineWidth=5;ctx.strokeStyle='#082029';ctx.stroke();
   ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke();ctx.lineWidth=1
  }
 }
 function render(){
  const now=performance.now(),rt=map.painter?.renderToTexture;
  if(now-lastDraw>1000)frames=[];
  const stamp=(rt?.pool._stamp||0)+(rt?.detailPool?._stamp||0);
  frames.push({now,writes:prevRT===rt?stamp-lastStamp:0});
  if(frames.length>600)frames.shift();
  lastDraw=now;lastStamp=stamp;prevRT=rt;dirty=true
 }
 function mouse(e){
  if(e.originalEvent?.shiftKey){
   pinned=true;dirty=true;
   if(!overlay)createOverlay()
  }
  if(!pinned||e.originalEvent?.shiftKey)point=e.lngLat
 }
 function leave(){if(!pinned)point=null}
 function tick(){
  if(document.hidden||!map.style?._loaded)return;
  const now=performance.now(),scene=getScene(),stats=perfSnapshot(),ll=map.getCenter();
  const recent=frames.filter(f=>now-f.now<3000);
  const intervals=recent.slice(1).map((f,i)=>f.now-recent[i].now).sort((a,b)=>a-b);
  const live=now-lastDraw<750&&intervals.length>0;
  const percentile=p=>live?rounded(intervals[Math.ceil(intervals.length*p)-1]):null;
  const fps=live?rounded(intervals.length*1000/(lastDraw-recent[0].now)):null;
  const camera={lng:rounded(ll.lng,6),lat:rounded(ll.lat,6),zoom:rounded(map.getZoom(),3),
   pitch:rounded(map.getPitch()),bearing:rounded(map.getBearing()),altitude:rounded(cameraAltitude()),elevation:rounded(map.transform.elevation)};
  const probe=config.inspector?inspect(scene,point||ll):null;
  const targets=scene.targets;
  const rtt={count:targets.length,large:targets.filter(t=>t.size===1024).length,
   estimatedMiB:mib(scene.bytes),lastFrameWrites:frames.at(-1)?.writes??0};
  const q=stats.queue,c=stats.cache,dem=stats.dem;
  latest={schema:1,time:new Date().toISOString(),version:window.__geoLoomAppInfo?.version||'Web',
   hostRevision:window.__geoLoomAppInfo?.revision||null,backend:window.__geoLoomAppInfo?.backend||null,
   gpu,quality:options.graphicsQuality,camera,fps,p95:percentile(.95),p99:percentile(.99),
   source:scene.source||null,visible:scene.images.length,terrain:map.terrain?activeDem().name:null,
   rtt,probe,stats,diskMiB:mib(cacheBytes),tileStates:scene.states,
   viewport:{width:map.getCanvas().width,height:map.getCanvas().height},
   detail:detailFactor(),terrainRange:Number(options.terrainRange),
   targets:targets.map(t=>({tile:idText(t.c),size:t.size,ceiling:t.ceiling,dem:t.dem,pending:t.pending,
    images:t.images.map(idText)}))};
  if(!history.length||now-history.at(-1).at>=990){
   history.push({at:now,time:latest.time,fps,p95:latest.p95,queued:q.queued,active:q.active,rttMiB:rtt.estimatedMiB});
   if(history.length>60)history.shift()
  }
  if(dirty){drawMap(scene);dirty=false}
  if(panel.classList.contains('compact'))return;
  const lines=[];
  if(config.performance){
   lines.push(fps==null?'КАДРЫ   ·   покой':fps+' FPS   P95 '+latest.p95+'   P99 '+latest.p99+' мс');
   const graph=panel.querySelector('canvas'),g=graph.getContext('2d');
   g.clearRect(0,0,graph.width,graph.height);
   history.forEach((v,i)=>{
    const y=Math.min(30,(v.fps||0)/2);
    g.fillStyle=v.fps==null?'#455b61':v.fps<30?'#ff9865':'#63e6bc';
    g.fillRect((60-history.length+i)*5,32-y-1,4,1+y)
   })
  }
  if(config.camera)lines.push('КАМЕРА   z'+camera.zoom+'   '+camera.pitch+'°   '+camera.bearing+'°',
   camera.lat+'°  '+camera.lng+'°   '+camera.altitude+' м');
  if(config.streaming)lines.push('СНИМКИ   '+({hd:'Esri',satellite:'Sentinel',overview:'Обзор'}[latest.source]||'—')+'   '+latest.visible+' тайлов',
   'Запросы '+q.active+'   очередь '+q.queued+'   ошибки '+q.failed,
   'Сеть '+stats.network.rasterMs+' мс   диск '+latest.diskMiB+' МиБ',
   'Резерв '+mib(c.reserveBytes+c.hdReserveBytes)+'   DEM '+mib(c.demSampleBytes)+' МиБ',
   'РЕЛЬЕФ   '+(latest.terrain||'выкл.')+'   очередь '+dem.queued,
   'RTT '+rtt.count+'   1024² × '+rtt.large+'   ≈'+rtt.estimatedMiB+' МиБ',
   'Записей RTT за кадр   '+rtt.lastFrameWrites);
  if(probe)lines.push((pinned?'ЗАКРЕПЛЕНО':point?'КУРСОР':'ЦЕНТР')+'   '+(probe.tile||'нет снимка'),
   probe.lat+'°  '+probe.lng+'°   '+(probe.ground??'—')+' м',
   'DEM Z'+(probe.dem??'—')+'   RTT '+(probe.size??'—')+'   потеря '+(probe.loss??'—'),
   'Снимок → предел RTT',
   (probe.sourceMpp??'—')+' → '+(probe.effectiveMpp??'—')+' м/пкс');
  panel.querySelector('pre').textContent=lines.join('\n');
  panel.querySelector('[data-pin]').textContent=pinned?'Открепить':'Закрепить'
 }
 function snapshot(){
  if(!panel||!latest)return null;
  return structuredClone({...latest,history:history.map(({at,...sample})=>sample)})
 }
 function download(){
  const data=snapshot();if(!data)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='geoloom-debug-'+Date.now()+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000)
 }
 function createOverlay(){
  overlay=document.createElement('canvas');overlay.id='geoDebugMap';
  map.getCanvas().after(overlay)
 }
 function stop(){
  if(!panel)return;
  clearInterval(timer);map.off('render',render);map.off('mousemove',mouse);map.off('mouseout',leave);
  map.off('remove',stop);
  window.removeEventListener('resize',panel.onresizeDebug);
  panel.remove();overlay?.remove();panel=overlay=point=latest=prevRT=null;
  frames=[];history=[];pinned=false
 }
 function apply(){
  stop();
  if(!unlocked||!config.enabled)return;
  const gl=map.painter.context.gl,ext=gl.getExtension('WEBGL_debug_renderer_info');
  gpu=gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER);
  panel=document.createElement('div');panel.id='geoDebug';
  panel.innerHTML='<div class="devHead"><strong>GEOLOOM · DEV</strong><button title="Свернуть панель">−</button></div><div class="devBody"><canvas width="300" height="32"></canvas><pre></pre><div class="devActions"><button data-pin>Закрепить</button><button data-copy>Копировать</button><button data-save>JSON ↓</button></div><small></small></div>';
  document.body.append(panel);
  const head=panel.firstChild;
  head.querySelector('button').onclick=e=>{
   const small=panel.classList.toggle('compact');
   e.target.textContent=small?'+':'−';e.target.title=small?'Развернуть панель':'Свернуть панель';
   clamp()
  };
  function clamp(x=panel.offsetLeft,y=panel.offsetTop){
   panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,x))+'px';
   panel.style.top=Math.max(0,Math.min(innerHeight-panel.offsetHeight,y))+'px'
  }
  head.onpointerdown=e=>{
   if(e.target.closest('button'))return;
   const dx=e.clientX-panel.offsetLeft,dy=e.clientY-panel.offsetTop;
   head.setPointerCapture(e.pointerId);
   head.onpointermove=ev=>clamp(ev.clientX-dx,ev.clientY-dy)
  };
  head.onlostpointercapture=()=>{head.onpointermove=null};
  panel.onresizeDebug=()=>clamp();
  window.addEventListener('resize',panel.onresizeDebug);
  panel.querySelector('canvas').hidden=!config.performance;
  panel.querySelector('small').textContent=[window.__geoLoomAppInfo?.revision?.slice(0,8),gpu].filter(Boolean).join(' · ');
  panel.querySelector('[data-pin]').hidden=!config.inspector;
  panel.querySelector('[data-pin]').onclick=()=>{
   pinned=!pinned;point=pinned?(point||map.getCenter()):null;
   if(pinned&&!overlay)createOverlay();
   dirty=true;tick()
  };
  panel.querySelector('[data-save]').onclick=download;
  panel.querySelector('[data-copy]').onclick=async()=>{
   try{await navigator.clipboard.writeText(JSON.stringify(snapshot(),null,2));notify('Диагностика скопирована')}
   catch{notify('Буфер обмена недоступен. Сохраните JSON.')}
  };
  if(config.tiles||config.lod||config.rings||config.rtt||config.dem){
   createOverlay()
  }
  frames=[];lastDraw=-Infinity;dirty=true;
  map.on('render',render);map.on('remove',stop);
  if(config.inspector){map.on('mousemove',mouse);map.on('mouseout',leave)}
  tick();clamp();
  timer=setInterval(tick,250)
 }
 window.GeoLoomDebug=Object.freeze({snapshot});
 if(unlocked){reveal();atlasReady.then(apply)}
})();
