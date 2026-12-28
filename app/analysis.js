'use strict';
const Analysis=(()=>{
 const records=new Map();
 let wizard=null,sequence=0;
 const sourceFolder=id=>{
  const folder=folderOf(id),layer=folder&&layerOf(folder.layerId);
  return layer&&!layer.deleted&&!folder.deleted?folder:null;
 };
 const unitOf=t=>t.name.includes(',')?t.name.slice(t.name.lastIndexOf(',')+1).trim():'';
 const number=s=>s.trim()?Number(s.trim().replace(',','.')):NaN;
 const fmt=v=>String(v).replace('.',',');
 const msgRemoved='Источник удалён. Сохранён последний результат.';
 function paletteFor(analysis){
  const id=analysis?.settings?.palette;
  if(typeof ColorLibrary!=='undefined'&&ColorLibrary.hasGradient(id))return ColorLibrary.sampleColors(id,9);
  const saved=analysis?.settings?.paletteColors;
  return Array.isArray(saved)?saved:null
 }
 function settingsFor(analysis){
  const colors=paletteFor(analysis);
  return colors?{...analysis.settings,paletteColors:colors}:analysis.settings
 }
 function recolorPixels(result,colors){
  if(!result?.pixels||!result.values)return false;
  const rgb=colors.map(c=>[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)]);
  if(rgb.length<2)return false;
  const pixels=new Uint8ClampedArray(result.values.length*4),{min,max}=result,span=rgb.length-1;
  for(let i=0;i<result.values.length;i++){
   const value=result.values[i];if(!Number.isFinite(value))continue;
   const f=min===max?.5:(value/2-min/2)/(max/2-min/2);
   const t=Math.max(0,Math.min(1,f))*span,index=Math.min(span-1,Math.floor(t)),offset=i*4;
   for(let c=0;c<3;c++)pixels[offset+c]=rgb[index][c]+(rgb[index+1][c]-rgb[index][c])*(t-index);
   pixels[offset+3]=255
  }
  result.pixels=pixels;return true
 }
 function recolor(record){
  const colors=paletteFor(record.analysis);
  if(!Array.isArray(colors)||colors.length<2)return false;
  const key=colors.join(',');
  if(record.paletteKey===key)return false;
  if(!recolorPixels(record.result,colors))return false;
  record.paletteKey=key;return true
 }
 function status(layer){
  const a=layer.analysis;
  if(!a)return '';
  if(!Array.isArray(a.points))return 'Невозможно прочитать снимок измерений';
  const warning=IDW.status(a,rows,sourceFolder(a.folderId));
  return warning||records.get(layer.id)?.error||'';
 }
 function ready(layer){
  const rec=records.get(layer.id);
  return rec?.analysis===layer.analysis&&!!rec?.result;
 }
 function lines(layer){
  if(!ready(layer))return [];
  const {unit}=layer.analysis;
  return records.get(layer.id).result.lines.map(({level,pts})=>({
   ...item('path',pts,(fmt(level)+' '+unit).trim()),layerId:layer.id,folderId:'',folder:'',
   level,unit,divisions:false,hidden:!!layer.hidden
  }));
 }
 function stop(record){
  record.worker?.terminate();
  record.worker=null;
 }
 function calculate(record,done,progress=()=>{}){
  const fail=reason=>{stop(record);record.error=reason;done()};
  try{
   const worker=record.worker=new Worker('analysis-core.js?v=5');
   worker.onmessage=({data})=>{
    if(worker!==record.worker)return;
    if(data.error)return fail(data.error);
    if(data.result){
     stop(record);record.result=data.result;
     record.paletteKey=paletteFor(record.analysis)?.join(',')||'';
     done()
    }else progress(data.progress);
   };
   worker.onerror=event=>{
    event.preventDefault();
    if(record.worker===worker)fail('Не удалось рассчитать поверхность. Проверьте данные и шаг.');
   };
   worker.postMessage({points:record.analysis.points,settings:settingsFor(record.analysis)});
  }catch{fail('Не удалось запустить локальный расчёт.')}
 }
 function remove(record){
  if(!record.layers)return;
  for(const id of record.layers.slice().reverse()){LayerStack.custom.delete(id);if(map.getLayer(id))map.removeLayer(id)}
  for(const id of record.sources)if(map.getSource(id))map.removeSource(id);
  record.layers=null;
 }
 function paint(record,before){
  if(record.layers){
   // Vector layers may have been rebuilt with the same IDs in a different order.
   const order=map.getLayersOrder();
   if(order[order.indexOf(record.layers.at(-1))+1]!==before){
    for(const id of record.layers)map.moveLayer(id,before);
   }
   return;
  }
  const prefix='idw-'+(++sequence),r=record.result,{settings,unit}=record.analysis;
  record.layers=[];record.sources=[];
  function source(id,spec){map.addSource(id,spec);record.sources.push(id)}
  function add(spec){map.addLayer(spec,before);record.layers.push(spec.id)}
  const opacity=settings.opacity/100;
  if(r.pixels){
   const canvas=document.createElement('canvas');
   canvas.width=r.width;canvas.height=r.height;
   canvas.getContext('2d').putImageData(new ImageData(r.pixels,r.width,r.height),0,0);
   source(prefix,{type:'canvas',canvas,coordinates:r.coordinates,animate:false});
   add({id:prefix,type:'raster',source:prefix,paint:{
    'raster-resampling':'nearest','raster-opacity':opacity,'raster-fade-duration':0
   }});
  }
  if(!r.lines.length)return;
  const line=prefix+'-paths';
  source(line,{type:'geojson',tolerance:0,data:{type:'FeatureCollection',features:r.lines.map(l=>({
   type:'Feature',properties:{title:(fmt(l.level)+' '+unit).trim()},geometry:{type:'LineString',coordinates:l.pts}
  }))}});
  add({id:line,type:'line',source:line,paint:{'line-color':'#192e42','line-width':1.65,'line-opacity':opacity}});
  if(settings.labels)add({id:line+'-labels',type:'symbol',source:line,layout:{
   'symbol-placement':'line','symbol-spacing':145,'text-field':['get','title'],'text-font':['Arial Regular'],'text-size':12
  },paint:{'text-color':'#192e42','text-halo-color':'#ffffff','text-halo-width':1.6,'text-opacity':opacity}});
 }
 function update(){
  const layers=book.layers.filter(l=>l.analysis&&!l.deleted);
  const byId=new Map(layers.map(l=>[l.id,l]));
  for(const [id,rec] of records)if(rec.analysis!==byId.get(id)?.analysis){
   stop(rec);remove(rec);records.delete(id);
  }
  // Serialize restoration to keep worker memory bounded after reopening a project.
  let busy=Array.from(records.values()).some(r=>r.worker);
  const anchors=new Map();
  for(const layer of layers){
   let rec=records.get(layer.id);
   if(!rec){
    rec={analysis:layer.analysis};
    records.set(layer.id,rec);
    if(layer.analysis===wizard?.pending?.analysis){rec.result=wizard.pending.result;rec.paletteKey=wizard.pending.paletteKey}
   }
   if(!busy&&!rec.worker&&!rec.error&&!rec.result){
    busy=true;
    calculate(rec,()=>{
     if(rec.error)notify(rec.error);
     queueMicrotask(update);
    });
   }
   if(layer.hidden||wizard?.pending?.result&&wizard.target===layer.id)remove(rec);
   else if(rec.result){
    const anchor=drawingAnchor(layer);
    paint(rec,anchors.get(anchor)||anchor);
    for(const id of rec.layers)LayerStack.custom.set(id,'user:'+layer.id);
    if(rec.layers.length)anchors.set(anchor,rec.layers[0]);
   }
  }
  if(wizard?.pending?.result)paint(wizard.pending);
  if(layers.length)window.LayersUI?.syncOrder();
 }
 function refreshPalettes(){
  let changed=false;
  for(const rec of records.values()){
   if(!rec.result?.pixels)continue;
   if(recolor(rec)){remove(rec);changed=true}
  }
  if(changed)update()
 }
 if(typeof document!=='undefined')document.addEventListener('colorlibrarychange',refreshPalettes);
 function open(folderId,selection=[],resultLayerId=null){
  if(wizard)return;
  const folder=sourceFolder(folderId),target=layerOf(resultLayerId);
  const old=target?.analysis;
  if(resultLayerId&&(!old||target.deleted||target.locked))return notify('Слой удалён или заблокирован.');
  if(old&&(!folder||old.folderId!==folderId||old.layerId!==folder.layerId))return notify(msgRemoved);
  let requested;
  try{requested=IDW.checkSelection(selection,folder)}catch(error){return notify(error.message)}
  const ids=new Set();
  for(const r of rows){
   if(r.deleted||r.layerId!==folder.layerId||r.folderId!==folder.id||r.kind!=='pin')continue;
   for(const m of rowMeasurements(r))ids.add(m.typeId);
  }
  const types=book.types.filter(t=>ids.has(t.id)||old?.typeId===t.id);
  if(!types.length)return notify('В папке нет измерений. Укажите значение и тип у точек.');
  const dialog=document.createElement('dialog');
  dialog.id='analysisWizard';dialog.dataset.private='';
  dialog.setAttribute('aria-labelledby','analysisTitle');
  dialog.innerHTML=`
   <h2 id="analysisTitle">Построить поверхность</h2>
   <div class="analysis-source"></div>
   <div class="analysis-fields">
    <label class="analysis-full">Показатель и единица<select name="indicator"></select></label>
    <div class="analysis-full analysis-count"></div>
    <label>Шаг сетки, м<input inputmode="decimal" name="step"></label>
    <label>Шаг изолиний<input inputmode="decimal" name="interval"></label>
    <label>Вид результата<select name="mode">
     <option value="both">Цвет и изолинии</option><option value="color">Цвет</option><option value="lines">Изолинии</option>
    </select></label>
    <label>Палитра<select name="palette">
     <option value="thermal">Тепловая</option><option value="ocean">Океан</option><option value="forest">Лес</option>
    </select></label>
    <label>Непрозрачность, %<input inputmode="decimal" name="opacity"></label>
    <label class="analysis-check"><input type="checkbox" name="labels">Подписи</label>
   </div>
   <div class="analysis-grid"></div>
   <div class="analysis-legend"><div></div><span></span></div>
   <progress max="100" aria-label="Расчёт" hidden></progress>
   <div class="analysis-message" role="status"></div>
   <div class="actions">
    <button id="analysisCancel">Отмена</button>
    <button id="analysisRun">Предпросмотр</button>
    <button class="on" id="analysisApply" disabled>Применить</button>
   </div>`;
  document.body.append(dialog);
  const get=selector=>dialog.querySelector(selector);
  const field=name=>get('[name="'+name+'"]');
  const message=get('.analysis-message'),progress=get('progress'),legend=get('.analysis-legend');
  const run=get('#analysisRun'),apply=get('#analysisApply'),cancel=get('#analysisCancel');
  const current=wizard={target:resultLayerId,pending:null};
  const sourceLayer=layerOf(folder.layerId);
  get('.analysis-source').textContent=sourceLayer.name+' / '+folder.name+' · IDW²'+
   (old?' · '+new Date(old.calculatedAt).toLocaleString('ru-RU'):'');
  if(old)get('h2').textContent='Обновить поверхность';
  const indicator=field('indicator');
  for(const type of types)indicator.add(new Option((type.icon||'')+' '+type.name,type.id));
  indicator.value=old?.typeId||requested||types[0].id;
  field('opacity').value=old?.settings.opacity??75;
  field('labels').checked=old?.settings.labels??true;
  const paletteSelect=field('palette');
  if(typeof ColorLibrary!=='undefined'){
   paletteSelect.replaceChildren();
   for(const g of ColorLibrary.list())paletteSelect.add(new Option(g.name,g.id));
   if(!old&&paletteSelect.querySelector('option[value="thermal"]'))paletteSelect.value='thermal';
  }
  if(old){
   for(const name of ['step','interval','mode','palette'])field(name).value=old.settings[name];
   if(!paletteSelect.value&&old.settings.palette){paletteSelect.add(new Option(old.settings.palette,old.settings.palette));paletteSelect.value=old.settings.palette}
  }
  let candidate=null;
  function clear(){
   const rec=current.pending;
   current.pending=null;
   if(rec){stop(rec);remove(rec);update()}
   progress.hidden=true;apply.disabled=true;
  }
  function close(){
   if(wizard!==current||current.saving)return;
   clear();wizard=null;dialog.close();dialog.remove();
  }
  function validate(defaults=false){
   clear();candidate=null;run.disabled=true;
   const type=typeOf(indicator.value);
   const {points,excluded,hidden}=IDW.select(rows,folder,indicator.value,isVisible);
   get('.analysis-count').textContent='Вся папка · подходит '+points.length+', скрытых '+hidden+', исключено '+excluded;
   get('.analysis-grid').textContent='';
   legend.hidden=true;message.textContent='';
   field('labels').disabled=field('mode').value==='color';
   field('interval').disabled=field('mode').value==='color';
   try{
    const d=IDW.domain(points);
    if(defaults){
     const n=Math.min(180,Math.floor(Math.sqrt(30000000/d.unique.length)));
     field('step').value=fmt(Number((Math.max(d.dx,d.dy)/n).toPrecision(8)));
     field('interval').value=fmt(Number(((d.max-d.min)/6||1).toPrecision(8)));
    }
    const paletteId=paletteSelect.value;
    const paletteColors=typeof ColorLibrary!=='undefined'?ColorLibrary.sampleColors(paletteId,9):undefined;
    const settings={mode:field('mode').value,palette:paletteId,paletteColors,labels:field('labels').checked,
     step:number(field('step').value),interval:field('interval').disabled?1:number(field('interval').value),
     opacity:number(field('opacity').value)};
    const spec=IDW.plan(points,settings),unit=unitOf(type);
    get('.analysis-grid').textContent='Сетка '+spec.width+' × '+spec.height+' · позиций '+spec.unique.length+
     (settings.mode==='color'?'':' · уровней '+spec.levels.length);
    legend.hidden=false;
    const gradStops=typeof ColorLibrary!=='undefined'&&ColorLibrary.hasGradient(paletteId)?ColorLibrary.stops(paletteId).sort((a,b)=>a.pos-b.pos):null;
    if(gradStops)get('.analysis-legend div').style.background=d.min===d.max?ColorLibrary.colorAt(gradStops,.5):'linear-gradient(to right,'+gradStops.map(s=>s.color+' '+Math.round(s.pos*100)+'%').join(',')+')';
    else{
     const colors=IDW.palettes[settings.palette]||['#64748b','#2563eb'];
     get('.analysis-legend div').style.background=d.min===d.max?colors[Math.floor(colors.length/2)]:'linear-gradient(to right,'+colors.join(',')+')'
    }
    get('.analysis-legend span').textContent=fmt(d.min)+' — '+fmt(d.max)+' '+unit;
    message.textContent=spec.warning;
    if(settings.mode==='lines'&&d.min!==d.max&&!spec.levels.length)return;
    candidate={folderId,layerId:folder.layerId,typeId:type.id,typeName:type.name,unit,points,settings};
    run.disabled=false;
   }catch(error){
    message.textContent=error.conflicts?'Разные значения в одной точке. Исправьте записи '+
     error.conflicts.map(id=>{
      const row=rows.find(r=>r.id===id);
      const m=row?rowMeasurements(row).find(x=>x.typeId===indicator.value):null;
      return '«'+row.name+'» ('+(m?m.value:row.value)+')';
     }).join(' и ')+'.':error.message;
   }
  }
  function validSource(rec){
   return sourceFolder(folderId)===folder&&typeOf(rec.analysis.typeId)&&
    (!target||layerOf(target.id)===target)&&!IDW.status(rec.analysis,rows,folder);
  }
  dialog.oninput=event=>validate(event.target===indicator);
  dialog.oncancel=event=>{event.preventDefault();close()};
  cancel.onclick=close;
  run.onclick=()=>{
   if(!candidate)return;
   clear();run.disabled=true;progress.hidden=false;progress.value=0;
   const rec=current.pending={analysis:candidate};
   calculate(rec,()=>{
    if(current.pending!==rec)return;
    progress.hidden=true;run.disabled=false;
    if(rec.error){message.textContent=rec.error;return}
    if(!validSource(rec)){close();notify('Источник изменился. Откройте расчёт повторно.');return}
    const {coordinates,lines}=rec.result;
    if(candidate.settings.mode==='lines'&&!lines.length&&!rec.result.pixels){
     clear();message.textContent='Изолиний нет. Уменьшите шаг сетки или изолиний.';return;
    }
    update();
    map.fitBounds([coordinates[3],coordinates[1]],{padding:{left:Math.min(innerWidth*.6,dialog.offsetWidth+44),right:30,top:60,bottom:50},duration:0,maxZoom:21});
    apply.disabled=false;
   },value=>progress.value=value);
  };
  apply.onclick=async()=>{
   const rec=current.pending;
   if(!rec?.result||current.saving)return;
   if(!validSource(rec)){close();notify('Источник изменился. Откройте расчёт повторно.');return}
   current.saving=true;
   dialog.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
   rec.analysis.calculatedAt=Date.now();
   const layer=target||{id:uid(),name:rec.analysis.typeName+' · '+folder.name,hidden:false,locked:false,deleted:false};
   const next={...layer,analysis:rec.analysis};
   const layers=target?book.layers.map(l=>l===target?next:l):[next,...book.layers];
   const ok=await commit(rows,false,true,{...book,layers});
   current.saving=false;
   if(ok)close();
   else{
    dialog.querySelectorAll('button,input,select').forEach(el=>el.disabled=false);
    message.textContent='Слой не сохранён. Проверьте доступность хранилища.';
   }
  };
  validate(!old);
  dialog.showModal();
 }
 return {open,update,status,lines,ready,refreshPalettes};
})();
