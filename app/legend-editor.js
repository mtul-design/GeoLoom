/* The editor and map export share one drawing routine and coordinate system. */
window.LegendEditor = (() => {
 const key='geo.legendArtwork.v1', width=480, height=560;
 const images=new Map();
 let artwork=[], enabled=false, changed=()=>{};
 try{
  const saved=JSON.parse(localStorage.getItem(key)||'null');
  if(Array.isArray(saved?.items))artwork=saved.items;
  enabled=saved?.enabled===true;
 }catch{}
 function imageFor(src){
  if(!images.has(src)){
   const image=new Image();
   image.onload=()=>changed();
   image.src=src;
   images.set(src,image);
  }
  return images.get(src)
 }
 function draw(ctx,items=artwork){
  for(const item of items){
   const {x,y,w,h,fill,stroke,weight}=item;
   ctx.save();
   ctx.fillStyle=fill;
   ctx.strokeStyle=stroke;
   ctx.lineWidth=weight;
   ctx.beginPath();
   if(item.type==='image'){
    const image=imageFor(item.src);
    if(image.complete&&image.naturalWidth)ctx.drawImage(image,x,y,w,h);
   }else if(item.type==='text'){
    ctx.font=item.size+'px system-ui';
    ctx.textBaseline='top';
    ctx.fillText(item.text,x,y,w);
   }else{
    if(item.type==='line'){ctx.moveTo(x,y+h/2);ctx.lineTo(x+w,y+h/2)}
    if(item.type==='circle')ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);
    if(item.type==='rectangle')ctx.rect(x,y,w,h);
    if(item.type!=='line'&&item.filled)ctx.fill();
    if(weight>0)ctx.stroke();
   }
   ctx.restore();
  }
 }
 async function pdfPage(file,choosePage){
  if(file.size>20*1024*1024)throw Error('PDF должен быть меньше 20 МБ.');
  const pdf=await import('./vendor/pdfjs/build/pdf.min.js');
  pdf.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs/build/pdf.worker.min.js',location.href).href;
  const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,useWasm:false,enableXfa:false});
  try{
   const doc=await task.promise;
   const pageNumber=await choosePage(doc.numPages);
   if(pageNumber===null)return null;
   const page=await doc.getPage(pageNumber);
   const base=page.getViewport({scale:1});
   const viewport=page.getViewport({scale:Math.min(3,1200/Math.max(base.width,base.height))});
   const canvas=document.createElement('canvas');
   canvas.width=Math.ceil(viewport.width);
   canvas.height=Math.ceil(viewport.height);
   await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   return {src:canvas.toDataURL('image/webp',.9),w:canvas.width,h:canvas.height};
  }finally{await task.destroy()}
 }
 function choosePage(total){
  if(total===1)return Promise.resolve(1);
  return new Promise(resolve=>{
   const dlg=document.createElement('dialog');
   dlg.innerHTML='<form method="dialog"><label>Страница PDF <input type="number" min="1" value="1" required></label> <button value="ok">Добавить</button> <button value="cancel" formnovalidate>Отмена</button></form>';
   const input=dlg.querySelector('input');input.max=total;
   dlg.addEventListener('close',()=>{resolve(dlg.returnValue==='ok'?input.valueAsNumber:null);dlg.remove()});
   document.body.append(dlg);dlg.showModal();
  })
 }
 function open(onSave){
  const draft=structuredClone(artwork);
  let selected=-1,drag=null,closed=false;
  const labels={circle:'Эллипс',line:'Линия',rectangle:'Прямоугольник',text:'Текст',image:'Изображение'};
  const dialog=document.createElement('dialog');
  dialog.className='legend-art-editor';
  dialog.innerHTML=`
   <div class="legend-art-head"><h2>Редактор легенды</h2><button type="button" data-cancel aria-label="Закрыть">×</button></div>
   <div class="legend-art-body">
    <div class="legend-art-tools" aria-label="Инструменты">
     <button data-add="circle">Эллипс</button><button data-add="line">Линия</button>
     <button data-add="rectangle">Прямоугольник</button><button data-add="text">Текст</button>
     <label>Изображение или PDF<input type="file" accept=".pdf,image/png,image/jpeg,image/webp"></label>
     <div data-items></div>
    </div>
    <div class="legend-art-stage"><canvas width="480" height="560" aria-label="Холст легенды"></canvas></div>
    <div class="legend-art-properties"><h3>Свойства</h3><div data-properties></div></div>
   </div>
   <div class="legend-art-foot"><output role="alert"></output><label><input type="checkbox" data-use> Использовать в экспорте</label>
    <button data-cancel>Отмена</button><button data-save>Сохранить</button></div>`;
  const find=s=>dialog.querySelector(s), canvas=find('canvas'),ctx=canvas.getContext('2d');
  const use=find('[data-use]');
  use.checked=enabled;
  function paint(){
   ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
   draw(ctx,draft);
   const item=draft[selected];
   if(item){
    ctx.save();ctx.strokeStyle='#2365d8';ctx.lineWidth=1;ctx.setLineDash([4,3]);
    ctx.strokeRect(item.x-2,item.y-2,item.w+4,item.h+4);ctx.restore();
   }
  }
  function select(index){
   selected=index;
   const item=draft[index],props=find('[data-properties]'),list=find('[data-items]');
   list.replaceChildren();props.replaceChildren();
   draft.forEach((value,i)=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=(i+1)+'. '+(value.type==='text'?value.text:labels[value.type]);
    button.setAttribute('aria-pressed',String(i===index));
    button.onclick=()=>select(i);list.append(button);
   });
   if(item){
    function field(label,key,type,min,max){
     const wrapper=document.createElement('label'),input=document.createElement('input');
     wrapper.textContent=label;input.type=type;
     if(type==='number'){input.min=min;input.max=max;input.step=1}
     if(type==='checkbox')input.checked=item[key];else input.value=item[key];
     input.oninput=()=>{
      if(type==='number'&&(!input.validity.valid||!Number.isFinite(input.valueAsNumber)))return;
      if(type==='text'&&input.value.length>160)return;
      item[key]=type==='number'?input.valueAsNumber:type==='checkbox'?input.checked:input.value;
      if(type==='text')list.children[index].textContent=(index+1)+'. '+item.text;
      paint()
     };
     wrapper.append(input);props.append(wrapper);
    }
    field('X','x','number',0,width);field('Y','y','number',0,height);
    field('Ширина','w','number',1,width);field('Высота','h','number',1,height);
    if(item.type==='text'){field('Текст','text','text');field('Размер шрифта','size','number',8,96)}
    if(item.type!=='image'&&item.type!=='line')field('Цвет заливки','fill','color');
    if(item.type!=='image'&&item.type!=='text'){
     field('Обводка','stroke','color');field('Толщина','weight','number',0,24);
     if(item.type!=='line')field('Показывать заливку','filled','checkbox');
    }
    for(const [text,delta] of [['На уровень выше',1],['На уровень ниже',-1],['Удалить',0]]){
     const button=document.createElement('button');button.textContent=text;
     const target=index+delta;
     button.disabled=delta!==0&&(target<0||target>=draft.length);
     button.onclick=()=>{draft.splice(index,1);if(delta)draft.splice(target,0,item);select(delta?target:Math.min(index,draft.length-1))};
     props.append(button);
    }
   }
   paint();
  }
  function add(type,asset){
   if(draft.length>=100){find('output').textContent='Допустимо до 100 объектов.';return}
   const item={type,x:24,y:24,w:100,h:48,fill:'#425d78',stroke:'#273746',weight:2,filled:true,text:'Подпись',size:24};
   if(type==='text'){item.fill='#222222';item.w=210;item.h=32}
   if(type==='circle')item.w=item.h=52;
   if(asset){
    item.src=asset.src;
    const scale=Math.min(432/asset.w,512/asset.h);
    item.w=Math.max(1,Math.round(asset.w*scale));item.h=Math.max(1,Math.round(asset.h*scale));
    imageFor(asset.src).addEventListener('load',paint,{once:true});
   }
   draft.push(item);use.checked=true;select(draft.length-1)
  }
  dialog.querySelectorAll('[data-add]').forEach(button=>button.onclick=()=>add(button.dataset.add));
  const fileInput=find('input[type=file]');
  fileInput.onchange=async()=>{
   const file=fileInput.files[0];if(!file)return;
   fileInput.disabled=true;find('output').textContent='';
   try{
    let asset;
    if(file.name.toLowerCase().endsWith('.pdf'))asset=await pdfPage(file,choosePage);
    else{
     if(file.size>12*1024*1024)throw Error('Изображение должно быть меньше 12 МБ.');
     const bitmap=await createImageBitmap(file);
     try{
      const c=document.createElement('canvas'),factor=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));
      c.width=Math.max(1,Math.round(bitmap.width*factor));c.height=Math.max(1,Math.round(bitmap.height*factor));
      c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);
      asset={src:c.toDataURL('image/webp',.9),w:c.width,h:c.height};
     }finally{bitmap.close()}
    }
    if(asset&&!closed)add('image',asset);
   }catch(error){find('output').textContent='Не удалось открыть файл. '+error.message}
   finally{fileInput.disabled=false;fileInput.value=''}
  };
  function position(event){
   const r=canvas.getBoundingClientRect();
   return [(event.clientX-r.left)*width/r.width,(event.clientY-r.top)*height/r.height]
  }
  canvas.onpointerdown=event=>{
   if(event.button!==0)return;
   const [x,y]=position(event);
   let i=draft.length-1;
   while(i>=0){const a=draft[i];if(x>=a.x&&x<=a.x+a.w&&y>=a.y&&y<=a.y+a.h)break;i--}
   select(i);
   if(i>=0){drag=[x-draft[i].x,y-draft[i].y];canvas.setPointerCapture(event.pointerId)}
  };
  canvas.onpointermove=event=>{
   if(!drag)return;
   const [x,y]=position(event),item=draft[selected];
   item.x=Math.round(Math.max(0,Math.min(width-item.w,x-drag[0])));
   item.y=Math.round(Math.max(0,Math.min(height-item.h,y-drag[1])));paint();
  };
  canvas.onlostpointercapture=()=>{drag=null;select(selected)};
  dialog.querySelectorAll('[data-cancel]').forEach(button=>button.onclick=()=>dialog.close());
  find('[data-save]').onclick=()=>{
   const next={items:draft,enabled:use.checked&&draft.length>0};
   try{localStorage.setItem(key,JSON.stringify(next))}
   catch{find('output').textContent='Недостаточно места. Удалите часть изображений.';return}
   artwork=draft;enabled=next.enabled;changed=onSave;dialog.close();onSave()
  };
  dialog.addEventListener('close',()=>{closed=true;dialog.remove()});
  document.body.append(dialog);dialog.showModal();select(draft.length?0:-1);
  Promise.all(draft.filter(a=>a.type==='image').map(a=>imageFor(a.src).decode().catch(()=>{}))).then(()=>{if(!closed)paint()});
 }
 return {open,draw,pdfPage,choosePage,imageFor,width,height,active:()=>enabled&&artwork.length>0,onImageReady:fn=>{changed=fn}}
})();
