/* The editor and map export share one drawing routine and coordinate system. */
window.LegendEditor = (() => {
 const key='geo.legendArtwork.v1', width=480, height=560;
 const images=new Map();
 let artwork=[], savedGuides={x:[],y:[]}, enabled=false, changed=()=>{};
 try{
  const saved=JSON.parse(localStorage.getItem(key)||'null');
  if(Array.isArray(saved?.items))artwork=LegendBlocks.split(saved.items);
  enabled=saved?.enabled===true;
  for(const axis of ['x','y']){
   const values=saved?.guides?.[axis];
   if(Array.isArray(values))savedGuides[axis]=values.filter(p=>Number.isInteger(p)&&p>=0&&p<=(axis==='x'?width:16000)).slice(0,64)
  }
 }catch{}
 function imageFor(src){
  if(!images.has(src)){
   if(images.size>=100)images.delete(images.keys().next().value);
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
   if(['symbol','scale','text'].includes(item.type))LegendBlocks.paint(ctx,item);
   else if(item.type==='image'){
    const image=imageFor(item.src);
    if(image.complete&&image.naturalWidth)ctx.drawImage(image,x,y,w,h);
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
 const extent=items=>Math.min(16000,Math.ceil(items.reduce((h,a)=>Math.max(h,a.y+a.h+12),height)));
 function open(onSave,sections=[],title=true,mapImage){
  const current=LegendBlocks.split(LegendBlocks.fromMap(sections,title));
  const draft=structuredClone(current);
  let guides={x:[],y:[]};
  let selected=-1,drag=null,closed=false;
  const labels={symbol:'Знак',circle:'Эллипс',line:'Линия',rectangle:'Прямоугольник',text:'Текст',image:'Изображение'};
  const dialog=document.createElement('dialog');
  dialog.className='legend-art-editor';
  dialog.innerHTML=`
   <div class="legend-art-head"><h2>Редактор легенды</h2><label title="Вытяните линию с линейки. Alt — без привязки"><input type="checkbox" data-guides checked> Направляющие</label><button type="button" data-cancel aria-label="Закрыть">×</button></div>
   <div class="legend-art-body">
    <div class="legend-art-tools" aria-label="Инструменты">
     <div class="legend-menu">
      <details data-layout><summary>Макет</summary><div data-sources></div></details>
      <details data-insert><summary>Добавить</summary><div data-blocks></div><button data-add="circle">Эллипс</button><button data-add="line">Линия</button>
     <button data-add="rectangle">Прямоугольник</button><button data-add="text">Текст</button>
     <label>Фото / PDF · Ctrl+V<input type="file" accept=".pdf,image/png,image/jpeg,image/webp"></label>
      </details>
      <div class="legend-history"><button data-undo title="Ctrl+Z">↶ Отменить</button><button data-redo title="Ctrl+Y / Ctrl+Shift+Z">↷ Повторить</button></div>
     </div>
     <div data-items></div>
    </div>
    <div class="legend-art-stage"><div class="legend-paper">
     <canvas data-ruler-x aria-label="Горизонтальная линейка" title="Потяните вниз для горизонтальной направляющей"></canvas>
     <canvas data-ruler-y aria-label="Вертикальная линейка" title="Потяните вправо для вертикальной направляющей"></canvas>
     <canvas width="480" height="560" aria-label="Холст легенды"></canvas>
    </div></div>
    <div class="legend-art-properties"><h3>Свойства</h3><div data-properties></div></div>
   </div>
   <div class="legend-art-foot"><output role="alert"></output><label><input type="checkbox" data-use> Использовать в экспорте</label>
    <button data-cancel>Отмена</button><button data-save>Сохранить</button></div>`;
  const find=s=>dialog.querySelector(s), canvas=find('.legend-paper canvas[aria-label="Холст легенды"]'),ctx=canvas.getContext('2d');
  const use=find('[data-use]');
  use.checked=enabled||draft.length>0;
  const showGuides=find('[data-guides]');
  const rulers={x:find('[data-ruler-x]'),y:find('[data-ruler-y]')};
  let guideDrag=null,aligned={};
  const anchors=(origin,size)=>[origin,origin+size/2,origin+size];
  function axisSize(axis){
   return axis==='x'?width:canvas.height
  }
  function ruler(axis){
   const horizontal=axis==='x',r=rulers[axis],length=axisSize(axis);
   if(r.width!==(horizontal?length:20))r.width=horizontal?length:20;
   if(r.height!==(horizontal?20:length))r.height=horizontal?20:length;
   const g=r.getContext('2d');
   g.fillStyle='#24342f';
   g.fillRect(0,0,r.width,r.height);
   g.fillStyle='#d9e7df';
   g.font='10px system-ui';
   for(let p=0;p<length;p+=10){
    const major=p%50===0;
    const tick=major?8:4;
    g.fillRect(horizontal?p:20-tick,horizontal?20-tick:p,horizontal?1:tick,horizontal?tick:1);
    if(major){
     g.save();
     if(!horizontal){g.translate(10,p+2);g.rotate(Math.PI/2)}
     g.fillText(String(p),horizontal?p+2:0,9);
     g.restore()
    }
   }
   g.fillStyle='#22d3ee';
   for(const p of guides[axis]){
    if(horizontal)g.fillRect(p-3,13,7,7);
    else g.fillRect(13,p-3,7,7)
   }
  }
  function drawGuides(item){
   ctx.save();
   ctx.lineWidth=1;
   function line(axis,pos,color,dash){
    const x=axis==='x',p=Math.floor(pos)+.5;
    ctx.strokeStyle=color;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x?p:0,x?0:p);
    ctx.lineTo(x?p:width,x?canvas.height:p);
    ctx.stroke()
   }
   for(const axis of ['x','y']){
    const size=axis==='x'?'w':'h';
    line(axis,axisSize(axis)/2,'#297b8d85',[7,5]);
    for(const pos of guides[axis])line(axis,pos,'#0086a3',[]);
    if(item){
     const edges=anchors(item[axis],item[size]);
     edges.forEach((p,i)=>line(axis,p,'#2365d88c',i===1?[2,4]:[6,4]))
    }
    if(aligned[axis]!=null)line(axis,aligned[axis],'#c0268c',[])
   }
   ctx.restore()
  }
  function snap(axis,raw,item,resize,alt){
   const length=axisSize(axis);
   const size=item[axis==='x'?'w':'h'];
   const origin=resize?item[axis]:raw;
   const offsets=resize?[0]:[0,size/2,size];
   const min=resize?origin+1:0;
   const max=resize?Math.min(axis==='x'?width:16000,origin+(axis==='x'?width:1200)):length-size;
   let value=Math.max(min,Math.min(max,raw));
   if(alt||!showGuides.checked)return Math.round(value);
   const targets=[...guides[axis],...anchors(0,length)];
   for(const other of draft){
    if(other!==item)targets.push(...anchors(other[axis],other[axis==='x'?'w':'h']))
   }
   const rect=canvas.getBoundingClientRect();
   let distance=5*length/(axis==='x'?rect.width:rect.height);
   for(const target of targets){
    for(const offset of offsets){
     const candidate=Math.round(target-offset);
     const delta=Math.abs(candidate-raw);
     if(candidate>=min&&candidate<=max&&delta<distance){
      distance=delta;
      value=candidate;
      aligned[axis]=target
     }
    }
   }
   return Math.round(value)
  }
  function startGuide(event,axis){
   if(event.button!==0||drag||guideDrag)return;
   const pos=position(event)[axis==='x'?0:1];
   const list=guides[axis];
   const index=list.findIndex(p=>Math.abs(p-pos)<=5);
   if(index<0&&list.length>=64)return;
   remember();
   guideDrag={axis,index:index<0?list.length:index};
   if(index<0)list.push(Math.round(pos));
   event.currentTarget.setPointerCapture(event.pointerId);
   event.preventDefault()
  }
  function moveGuide(event){
   if(!guideDrag)return;
   const {axis,index}=guideDrag;
   const pos=position(event)[axis==='x'?0:1];
   guides[axis][index]=Math.round(pos);
   paint()
  }
  function endGuide(){
   if(!guideDrag)return;
   const {axis}=guideDrag;
   guides[axis]=[...new Set(guides[axis].filter(p=>p>=0&&p<=axisSize(axis)))];
   guideDrag=null;
   paint()
  }
  for(const axis of ['x','y']){
   const r=rulers[axis];
   r.onpointerdown=e=>{
    const pos=position(e)[axis==='x'?0:1];
    const marker=guides[axis].some(p=>Math.abs(p-pos)<=5);
    startGuide(e,marker?axis:axis==='x'?'y':'x')
   };
   r.onpointermove=moveGuide;
   r.onlostpointercapture=endGuide
  }
  showGuides.onchange=()=>{
   find('.legend-paper').classList.toggle('no-guides',!showGuides.checked);
   paint()
  };
  const history=[],redo=[];
  function trackInput(input){
   let changed=false;
   input.onfocus=()=>{changed=false};
   input.addEventListener('input',()=>{
    if(!changed){remember();changed=true}
   },true)
  }
  const snapshot=()=>({items:structuredClone(draft),guides:structuredClone(guides),selected,enabled:use.checked});
  const undoButton=find('[data-undo]'),redoButton=find('[data-redo]');
  function syncHistory(){
   undoButton.disabled=!history.length;
   redoButton.disabled=!redo.length
  }
  function restore(from,to){
   if(!from.length||drag||guideDrag||find('dialog[open]'))return;
   to.push(snapshot());
   const old=from.pop();
   draft.splice(0,draft.length,...old.items);
   guides=old.guides;
   use.checked=old.enabled;
   syncHistory();
   select(old.selected);
   dialog.focus()
  }
  undoButton.onclick=()=>restore(history,redo);
  redoButton.onclick=()=>restore(redo,history);
  syncHistory();
  dialog.onkeydown=e=>{
   if(!e.ctrlKey||e.altKey||e.metaKey||find('dialog[open]'))return;
   if(e.code!=='KeyZ'&&e.code!=='KeyY')return;
   e.preventDefault();
   e.stopPropagation();
   if(e.code==='KeyY'||e.shiftKey)redoButton.click();
   else undoButton.click()
  };
  dialog.addEventListener('click',e=>{
   const menu=e.target.closest('.legend-menu details');
   for(const d of dialog.querySelectorAll('.legend-menu details[open]')){
    if(d!==menu||e.target.closest('button'))d.open=false
   }
  });
  function remember(){
   history.push(snapshot());
   redo.length=0;
   syncHistory();
   if(history.length>35)history.shift()
  }
  function load(items){
   remember();
   guides=items===artwork?structuredClone(savedGuides):{x:[],y:[]};
   draft.splice(0,draft.length,...LegendBlocks.split(structuredClone(items)));use.checked=true;
   select(draft.length-1);
   for(const a of draft)if(a.src)imageFor(a.src).decode().then(paint).catch(()=>{})
  }
  function action(parent,text,fn){
   const b=document.createElement('button');b.textContent=text;b.onclick=fn;parent.append(b);return b
  }
  use.addEventListener('click',()=>{remember();history.at(-1).enabled=!use.checked});
  const sources=find('[data-sources]');
  action(sources,'Из карты',()=>load(current));
  action(sources,'Сохранённая',()=>load(artwork)).disabled=!artwork.length;
  action(sources,'Атлас',()=>load(LegendBlocks.atlas()));
  action(sources,'Чистый лист',()=>load([]));
  const tools=find('[data-blocks]');
  function insert(item){
   if(draft.length>=Math.max(100,current.length+30)){find('output').textContent='Лимит объектов';return}
   const objects=LegendBlocks.split([item]);
   remember();draft.push(...objects);use.checked=true;select(draft.length-objects.length)
  }
  action(tools,'+ Шкала',()=>insert(LegendBlocks.scale()));
  action(tools,'+ Знак и подпись',()=>insert(LegendBlocks.block('symbol','Дорога',24,24,320,36)));
  action(tools,'Обвести на карте',()=>studio(mapImage,true));
  function options(a,props){
   const menu=group(props,'Объект','object');
   const button=(name,fn)=>action(menu,name,()=>{remember();fn();select(selected)});
   action(menu,'Дублировать',()=>insert({...structuredClone(a),x:Math.min(width-a.w,a.x+8),y:a.y+a.h+4}));
   for(const [name,x] of [['Слева',12],['По центру',(width-a.w)/2],['Справа',width-a.w-12]])
    button(name,()=>a.x=Math.max(0,Math.round(x)));
   if(a.type==='symbol'){
    const grid=document.createElement('div');grid.className='legend-icons';group(props,'Библиотека знаков','icons').append(grid);
    for(const [shape,label] of Object.entries(LegendBlocks.icons)){
     const b=action(grid,label,()=>{remember();a.shape=shape;delete a.points;select(selected)});
     b.setAttribute('aria-pressed',String(!a.points&&shape===a.shape));
     const icon=document.createElement('canvas');icon.width=68;icon.height=30;
     LegendBlocks.paint(icon.getContext('2d'),{...a,x:0,y:0,w:68,h:30,shape,points:null});b.prepend(icon)
    }
   }
   if(a.type==='image'){
    action(props,'Кадрировать',()=>studio(imageFor(a.src),false,a));
    action(props,'Образец с подписью',()=>studio(imageFor(a.src),false,a,true))
   }
   if(a.type!=='scale')return;
   const scaleProps=group(props,'Шкала','scale');
   scaleProps.parentElement.open=true;
   function rows(key,title){
    const values=a[key],colors=key==='stops';
    const heading=document.createElement('strong');heading.textContent=title;scaleProps.append(heading);
    values.forEach((value,i)=>{
     const row=document.createElement('div');row.className='legend-stop';scaleProps.append(row);
     const input=document.createElement('input');input.type=colors?'color':'text';input.value=colors?value[1]:value.label;
     input.setAttribute('aria-label',title+' '+(i+1));input.maxLength=32;
     trackInput(input);input.oninput=()=>{value[colors?1:'label']=input.value;paint()};row.append(input);
     if(!colors||!a.steps){
      const p=document.createElement('input');p.type='number';p.min=0;p.max=100;p.step='any';p.title='Положение, %';
      p.value=+(100*value[colors?0:'at']).toFixed(2);trackInput(p);
      p.oninput=()=>{if(p.value&&p.validity.valid){value[colors?0:'at']=+p.value/100;paint()}};row.append(p)
     }
     action(row,'×',()=>{remember();values.splice(i,1);select(selected)}).disabled=values.length<=(colors?2:0)
    });
    action(scaleProps,'+ '+title,()=>{
     remember();
     values.push(colors?[1,'#5892bd']:{at:1,label:'0'});
     values.forEach((v,i)=>v[colors?0:'at']=i/Math.max(1,values.length-1))
     select(selected)
    }).disabled=values.length>=64
   }
   rows('ticks','Отметки');rows('stops','Цвета')
  }
  function studio(image,trace,target,sample=false){
   if(!image?.width){find('output').textContent='Нет изображения. Дождитесь загрузки карты.';return}
   const d=document.createElement('dialog');d.className='legend-studio';
   d.innerHTML='<p></p><canvas></canvas><input type="range" min="1" max="10" step=".05" value="1" aria-label="Увеличение">';
   d.querySelector('p').textContent=trace?'Обведите знак одним движением. Повторный штрих заменит предыдущий.':'Перетащите фото внутри рамки. Ползунок меняет масштаб.';
   const c=d.querySelector('canvas'),g=c.getContext('2d'),zoom=d.querySelector('input');
   const ratio=trace?image.width/image.height:sample?2:target.w/target.h;
   c.width=Math.max(1,Math.round(Math.min(960,600*ratio)));c.height=Math.max(1,Math.round(c.width/ratio));
   let dx=0,dy=0,start,points=[];
   function render(){
    const k=zoom.value*Math.max(c.width/image.width,c.height/image.height),w=image.width*k,h=image.height*k;
    dx=Math.max((c.width-w)/2,Math.min((w-c.width)/2,dx));dy=Math.max((c.height-h)/2,Math.min((h-c.height)/2,dy));
    g.clearRect(0,0,c.width,c.height);g.drawImage(image,(c.width-w)/2+dx,(c.height-h)/2+dy,w,h);
    g.beginPath();for(const [x,y] of points)g.lineTo(x,y);
    g.strokeStyle='#ff3460';g.lineWidth=3;g.stroke()
   }
   function pos(e){return [e.offsetX*c.width/c.clientWidth,e.offsetY*c.height/c.clientHeight]}
   c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);start=pos(e);if(trace)points=[start]};
   c.onpointermove=e=>{
    if(!start)return;
    const p=pos(e);
    if(trace){if(points.length<4096)points.push(p)}
    else{dx+=p[0]-start[0];dy+=p[1]-start[1]}
    start=p;render()
   };
   c.onlostpointercapture=()=>start=null;zoom.oninput=()=>{points=[];render()};
   action(d,'Отмена',()=>d.close());
   action(d,'Применить',()=>{
    if(trace){
     if(points.length<2)return;
     for(let i=0;i<2;i++){
      const values=points.map(p=>p[i]),min=Math.min(...values),range=Math.max(...values)-min;
      for(const p of points)p[i]=range?(p[i]-min)/range:.5
     }
     insert({...LegendBlocks.block('symbol','Мой знак',24,24,340,58),points})
    }else{
     remember();
     const src=c.toDataURL('image/webp',.94);
     if(sample){
      const item={...LegendBlocks.block('sample','Лес',Math.min(target.x,150),target.y,320,36),src};
      draft.splice(selected,1,...LegendBlocks.split([item]));
      selected++
     }else target.src=src;
     imageFor(src).decode().then(paint);
     select(selected)
    }
    d.close()
   });
   dialog.append(d);d.onclose=()=>d.remove();d.showModal();render()
  }
  function paint(){
   const H=extent(draft);
   if(canvas.height!==H)canvas.height=H;
   ctx.fillStyle='#fff';ctx.fillRect(0,0,width,H);
   draw(ctx,draft);
   const item=draft[selected];
   if(showGuides.checked){
    ruler("x");ruler("y");drawGuides(item)
   }
   if(item){
    ctx.save();ctx.strokeStyle='#2365d8';ctx.lineWidth=1;ctx.setLineDash([4,3]);
    ctx.strokeRect(item.x-2,item.y-2,item.w+4,item.h+4);ctx.restore();ctx.fillStyle="#2365d8";ctx.fillRect(item.x+item.w-9,item.y+item.h-9,9,9);
   }
  }
  function group(parent,label,id){
   const details=document.createElement('details');
   details.dataset[id]='';
   const summary=document.createElement('summary');
   summary.textContent=label;
   const content=document.createElement('div');
   details.append(summary,content);
   parent.append(details);
   return content
  }
  function select(index){
   selected=index;
   const item=draft[index],props=find('[data-properties]'),list=find('[data-items]');
   list.replaceChildren();props.replaceChildren();
   draft.forEach((value,i)=>{
    const button=document.createElement('button');
    button.type='button';
    const name=value.type==='symbol' ? LegendBlocks.icons[value.shape] || labels.symbol :
     ['text','scale'].includes(value.type) ? value.text : labels[value.type];
    button.append(document.createTextNode(name));
    button.title=name;
    if(value.type==='symbol'){
     const preview=document.createElement('canvas');
     preview.width=32;
     preview.height=20;
     LegendBlocks.paint(preview.getContext('2d'),{...value,x:0,y:0,w:32,h:20});
     button.prepend(preview)
    }else if(value.type==='text'){
     const icon=document.createElement('span');
     icon.textContent='T';
     icon.setAttribute('aria-hidden','true');
     button.prepend(icon)
    }
    button.setAttribute('aria-pressed',String(i===index));
    button.onclick=()=>select(i);list.append(button);
   });
   if(item){
    let fields=props;
    function field(label,key,type,min,max){
     const wrapper=document.createElement('label'),input=document.createElement('input');
     wrapper.textContent=label;input.type=type;
     if(type==='number'){input.min=min;input.max=max;input.step=1}
     if(type==='checkbox')input.checked=item[key];else input.value=item[key];
     trackInput(input);
     input.oninput=()=>{
      if(type==='number'&&(!input.validity.valid||!Number.isFinite(input.valueAsNumber)))return;
      if(type==='text'&&input.value.length>2000){input.value=item[key];return}
      item[key]=type==='number'?input.valueAsNumber:type==='checkbox'?input.checked:input.value;
      if(type==='text'){
       const row=list.children[index];
       row.lastChild.textContent=item.text;
       row.title=item.text
      }
      if(key==='vertical')[item.w,item.h]=[Math.min(width-item.x,item.h),item.w];
      if(key==='steps'||key==='vertical')select(index);else paint()
     };
     wrapper.append(input);fields.append(wrapper);
    }
    fields=group(props,'Положение и размер','geometry');
    field('X','x','number',0,width);field('Y','y','number',0,10000);
    field('Ширина','w','number',1,width);field('Высота','h','number',1,1200);
    fields=props;
    if(['text','scale'].includes(item.type)){field('Текст','text','text');field('Размер шрифта','size','number',8,96)}
    if(!['image','line','symbol'].includes(item.type))field('Цвет заливки','fill','color');
    if(item.type==='scale'){field('Вертикально','vertical','checkbox');field('Ступени','steps','checkbox')}
    if(item.type==='text'){field('Жирный','bold','checkbox');field('С засечками','serif','checkbox')}
    if(!['image','text','scale'].includes(item.type)){
     field('Обводка','stroke','color');field('Толщина','weight','number',0,24);
     if(!['line','symbol'].includes(item.type))field('Показывать заливку','filled','checkbox');
    }
    options(item,props);
    const objectMenu=find('[data-object] div');
    for(const [text,delta] of [['На уровень выше',1],['На уровень ниже',-1],['Удалить',0]]){
     const button=document.createElement('button');button.textContent=text;
     const target=index+delta;
     button.disabled=delta!==0&&(target<0||target>=draft.length);
     button.onclick=()=>{remember();draft.splice(index,1);if(delta)draft.splice(target,0,item);select(delta?target:Math.min(index,draft.length-1))};
     objectMenu.append(button);
    }
   }
   paint();
  }
  function add(type,asset){

   const item={type,x:24,y:24,w:100,h:48,fill:'#425d78',stroke:'#273746',weight:2,filled:true,text:'Подпись',size:24};
   if(type==='text'){item.fill='#222222';item.w=210;item.h=32}
   if(type==='circle')item.w=item.h=52;
   if(asset){
    item.src=asset.src;
    const scale=Math.min(432/asset.w,512/asset.h);
    item.w=Math.max(1,Math.round(asset.w*scale));item.h=Math.max(1,Math.round(asset.h*scale));
    imageFor(asset.src).addEventListener('load',paint,{once:true});
   }
   insert(item)
  }
  dialog.querySelectorAll('[data-add]').forEach(button=>button.onclick=()=>add(button.dataset.add));
  const fileInput=find('input[type=file]');
  fileInput.onchange=()=>importFile(fileInput.files[0]);
  dialog.onpaste=e=>{
   const f=e.clipboardData.files[0];
   if(f?.type.startsWith('image/')&&!dialog.querySelector('dialog[open]')){e.preventDefault();importFile(f)}
  };
  async function importFile(file){
   if(fileInput.disabled)return;if(!file)return;
   fileInput.disabled=true;find('output').textContent='';
   try{
    let asset;
    if(file.name.toLowerCase().endsWith('.pdf'))asset=await pdfPage(file,choosePage);
    else{
     if(file.size>12*1024*1024)throw Error('Изображение должно быть меньше 12 МБ.');
     if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Нужен PNG, JPEG или WebP.');
     const bitmap=await createImageBitmap(file);
     try{
      if(bitmap.width*bitmap.height>32000000)throw Error('Слишком много пикселей.');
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
   return [(event.clientX-r.left)*width/r.width,(event.clientY-r.top)*canvas.height/r.height]
  }
  canvas.onpointerdown=event=>{
   if(event.button!==0||guideDrag)return;
   const [x,y]=position(event);
   let i=draft.length-1;
   while(i>=0){const a=draft[i];if(x>=a.x&&x<=a.x+a.w&&y>=a.y&&y<=a.y+a.h)break;i--}
   if(i<0&&showGuides.checked){
    const axis=guides.x.some(p=>Math.abs(p-x)<=4)?'x':guides.y.some(p=>Math.abs(p-y)<=4)?'y':null;
    if(axis){startGuide(event,axis);return}
   }
   select(i);
   if(i>=0){const a=draft[i];drag=[x-a.x,y-a.y,x>a.x+a.w-13&&y>a.y+a.h-13];canvas.setPointerCapture(event.pointerId)}
  };
  canvas.onpointermove=event=>{
   if(guideDrag){moveGuide(event);return}
   if(!drag)return;
   const [x,y]=position(event),item=draft[selected];
   if(!drag[3]){remember();drag[3]=true}
   aligned={};
   if(drag[2]){
    item.w=snap('x',x,item,true,event.altKey)-item.x;
    item.h=snap('y',y,item,true,event.altKey)-item.y
   }else{
    item.x=snap('x',x-drag[0],item,false,event.altKey);
    item.y=snap('y',y-drag[1],item,false,event.altKey)
   }
   paint();
  };
  canvas.onlostpointercapture=()=>{
   if(guideDrag){endGuide();return}
   drag=null;aligned={};select(selected)
  };
  dialog.querySelectorAll('[data-cancel]').forEach(button=>button.onclick=()=>dialog.close());
  find('[data-save]').onclick=()=>{
   if(fileInput.disabled)return;
   const next={items:draft,guides,enabled:use.checked&&draft.length>0};
   try{localStorage.setItem(key,JSON.stringify(next))}
   catch{find('output').textContent='Недостаточно места. Удалите часть изображений.';return}
   artwork=draft;savedGuides=guides;enabled=next.enabled;changed=onSave;dialog.close();onSave()
  };
  dialog.addEventListener('close',()=>{closed=true;dialog.remove()});
  document.body.append(dialog);dialog.showModal();select(draft.length?0:-1);
  Promise.all(draft.filter(a=>a.src).map(a=>imageFor(a.src).decode().catch(()=>{}))).then(()=>{if(!closed)paint()});
 }
 return {open,draw,pdfPage,choosePage,imageFor,width,get height(){return extent(artwork)},active:()=>enabled&&artwork.length>0,onImageReady:fn=>{changed=fn}}
})();
