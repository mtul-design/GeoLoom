'use strict';
const Palette=(()=>{
 const menu=$('shapeMenu'),trigger=$('shapes');
 const tabKey='geo.objects.tab',recentKey='geo.objects.customColors';
 const plane=[
  ['image','Изображение','Загрузите PNG, JPEG или WebP и привяжите его к карте.'],
  ['pin','Точка','Поставьте метку щелчком или введите координаты.'],
  ['line','Линия','Укажите две точки для измерения расстояния.'],
  ['path','Путь','Добавляйте узлы. Нажмите Enter, чтобы закончить путь.'],
  ['circle','Круг','Укажите центр, затем границу круга.'],
  ['ellipse','Эллипс','Укажите центр. Ширину и высоту можно задать отдельно.'],
  ['square','Квадрат','Укажите центр и угол или задайте длину стороны.'],
  ['rectangle','Прямоугольник','Укажите центр и угол, затем уточните размеры.'],
  ['polygon','Полигон','Обведите границу. Щёлкните первый узел, чтобы замкнуть её.'],
  ['ngon','N-угольник','Задайте число сторон правильного многоугольника.'],
  ['pentagon','Пятиугольник','Правильный многоугольник с пятью сторонами.']
 ];
 const solid=[
  ['circle3d','Цилиндр','Задайте радиус и высоту. Поверните тело кольцами осей.'],
  ['square3d','Куб','Укажите центр основания и длину ребра.'],
  ['rectangle3d','Прямоугольная призма','Укажите основание, затем ширину, глубину и высоту.'],
  ['ngon3d','N-угольная призма','Выберите число сторон основания и высоту.'],
  ['pentagon3d','Пятиугольная призма','Призма с правильным пятиугольником в основании.'],
  ['sphere3d','Шар','Укажите центр и радиус шара.']
 ];
 const dots=points=>points.map(([x,y])=>'<circle class="joint" cx="'+x+'" cy="'+y+'" r="2.1"/>').join('');
 const svg=shapes=>'<svg aria-hidden="true" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+shapes+'</svg>';
 function prism(top,front,right){
  return '<path class="top" d="'+top+'"/><path class="front" d="'+front+'"/><path class="side" d="'+right+'"/>';
 }
 const drawings={
  image:'<rect x="4" y="6" width="28" height="24" rx="3"/><circle cx="23" cy="13" r="3"/><path d="M5 26l9-10 7 8 4-4 6 6"/>',
  pin:'<path class="top" d="M18 32C15 28 7 20 7 14a11 11 0 0 1 22 0c0 6-8 14-11 18Z"/><circle cx="18" cy="14" r="4" class="joint"/>',
  line:'<path d="M6 28 30 8"/>'+dots([[6,28],[30,8]]),
  path:'<path d="M4 28 11 11 23 23 31 6"/>'+dots([[4,28],[11,11],[23,23],[31,6]]),
  circle:'<circle class="top" cx="18" cy="18" r="13"/>',
  ellipse:'<ellipse class="top" cx="18" cy="18" rx="15" ry="9"/>',
  square:'<rect class="top" x="6" y="6" width="24" height="24"/>',
  rectangle:'<rect class="top" x="3" y="9" width="30" height="18"/>',
  polygon:'<path class="top" d="M6 8 30 5 23 17 30 28 9 31Z"/>'+dots([[6,8],[30,5],[23,17],[30,28],[9,31]]),
  ngon:'<path class="top" d="M4 18 11 6H25L32 18 25 30H11Z"/><path d="M15 22V14L21 22V14"/>',
  pentagon:'<path class="top" d="M18 4 32 14 26 30H10L4 14Z"/>',
  circle3d:'<path class="front" d="M6 9v18a12 5 0 0 0 24 0V9"/><path class="side" stroke="none" d="M20 13Q26 13 29 10V27Q27 30 20 31Z"/><ellipse class="top" cx="18" cy="9" rx="12" ry="5"/>',
  square3d:prism('M5 10 18 3 31 10 18 17Z','M5 10 18 17V33L5 26Z','M18 17 31 10V26L18 33Z'),
  rectangle3d:prism('M2 12 13 6 34 15 23 21Z','M2 12 23 21V31L2 22Z','M23 21 34 15V25L23 31Z'),
  ngon3d:prism('M4 10 11 4H25L32 10 25 16H11Z','M4 10V25L11 31H25V16H11ZM11 16V31','M25 16 32 10V25L25 31Z'),
  pentagon3d:prism('M3 9 18 3 33 9 27 16H9Z','M3 9V24L9 31H27V16H9ZM9 16V31','M27 16 33 9V24L27 31Z'),
  sphere3d:'<circle class="top" cx="18" cy="18" r="13"/><path class="front" d="M18 5a13 13 0 0 1 9.2 22.2A10 9 0 0 0 18 5Z"/><path d="M11.5 12.5a9 9 0 0 1 4.5-4.2"/>'
 };
 const make=(tag,cls,parent,text)=>{
  const el=document.createElement(tag);el.className=cls;
  if(tag==='button')el.type='button';
  if(text)el.textContent=text;
  parent.append(el);return el;
 };
 const store=(key,value)=>{
  try{localStorage.setItem(key,value)}catch{notify('Не удалось сохранить настройки палитры.')}
 };
 trigger.removeAttribute('title');
 trigger.setAttribute('aria-label','Объекты');
 trigger.setAttribute('aria-haspopup','dialog');
 menu.setAttribute('role','dialog');
 menu.setAttribute('aria-label','Объекты');
 menu.replaceChildren();
 const tabs=make('div','object-tabs',menu);
 tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Тип геометрии');
 const lists=make('div','object-lists',menu);
 const help=make('div','object-help',menu);
 help.id='paletteHelp';
 let active=0,closeColor=null;
 try{active=Number(localStorage.getItem(tabKey)==='3D')}catch{}
 const guidance='Выберите инструмент для создания объекта.';
 function tab(index,focus){
  active=index;
  for(const [i,t] of Array.from(tabs.children).entries()){
   t.setAttribute('aria-selected',String(index===i));
   t.tabIndex=index===i?0:-1;
   lists.children[i].hidden=index!==i;
  }
  help.textContent=guidance;
  if(focus){
   tabs.children[index].focus();
   store(tabKey,index?'3D':'2D');
  }
 }
 function close(restore=false){
  if(closeColor)closeColor();
  if(menu.hidden)return;
  menu.hidden=true;trigger.setAttribute('aria-expanded','false');
  if(restore)trigger.focus();
 }
 for(const [i,group] of [plane,solid].entries()){
  const id=i?'3D':'2D',t=make('button','',tabs);
  const panel=make('div','object-grid',lists);
  t.innerHTML=svg(drawings[i?'square3d':'square'])+id;
  t.id='objectTab'+id;t.setAttribute('role','tab');
  panel.id='objectPanel'+id;panel.setAttribute('role','tabpanel');
  t.setAttribute('aria-controls',panel.id);panel.setAttribute('aria-labelledby',t.id);
  t.onclick=()=>tab(i,true);
  for(const [key,name,hint] of group){
   const b=make('button','object-tool',panel);
   b.dataset.shapeMode=key;
   b.innerHTML=svg(drawings[key]);
   make('span','',b,name);
   b.setAttribute('aria-description',hint);
   b.onpointerenter=b.onfocus=()=>help.textContent=hint;
   b.onpointerleave=b.onblur=()=>{
    if(!b.matches(':focus-visible,:hover'))help.textContent=guidance;
   };
   b.onclick=()=>{close();if(key==="image")ImageOverlay.openImport();else choose(key)};
  }
 }
 menu.onkeydown=e=>{
  if(['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){
   e.preventDefault();e.stopPropagation();
   tab(e.key==='Home'?0:e.key==='End'?1:1-active,true);
  }
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true)}
 };
 menu.onfocusout=e=>{if(e.relatedTarget&&!menu.contains(e.relatedTarget)&&e.relatedTarget!==trigger)close()};
 function locate(){
  const {bottom}=trigger.getBoundingClientRect();
  menu.style.top=Math.min(bottom+8,Math.max(8,innerHeight-172))+'px';
  menu.style.maxHeight=Math.max(150,innerHeight-parseFloat(menu.style.top)-8)+'px';
 }
 trigger.onclick=()=>{
  if(!menu.hidden)return close(true);
  toggleLibrary(false);
  trigger.removeAttribute('title');trigger.setAttribute('aria-expanded','true');
  menu.hidden=false;locate();tab(active,false);tabs.children[active].focus();
  for(const b of menu.querySelectorAll('[data-shape-mode]'))b.setAttribute('aria-pressed',String(b.dataset.shapeMode===mode));
 };
 window.addEventListener('resize',()=>{if(!menu.hidden)locate()});
 document.addEventListener('pointerdown',e=>{
  if(!menu.hidden&&!menu.contains(e.target)&&!trigger.contains(e.target))close();
 },true);
 const clamp=(v,max)=>Math.max(0,Math.min(v,max));
 function hsv(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(c=>parseInt(c,16)/255);
  const v=Math.max(r,g,b),delta=v-Math.min(r,g,b);
  const h=!delta?0:v===r?(g-b)/delta:v===g?(b-r)/delta+2:(r-g)/delta+4;
  return [(h*60+360)%360,v?delta/v:0,v];
 }
 function rgb(h,s,v){
  return '#'+[5,3,1].map(n=>{
   const k=(n+h/60)%6;
   return Math.round(255*v*(1-s*clamp(Math.min(k,4-k),1))).toString(16).padStart(2,'0');
  }).join('');
 }
 function recent(){
  try{
   return JSON.parse(localStorage.getItem(recentKey)).filter(c=>validColor(c?.color)&&Number.isFinite(c.opacity)&&c.opacity>=0&&c.opacity<=100).slice(0,10);
  }catch{return []}
 }
 function color(button,row,opts={}){
  close();
  const preview=typeof opts.preview==='function'?opts.preview:previewObject;
  const applyColor=typeof opts.apply==='function'?opts.apply:applyObject;
  const panel=make('dialog','',document.body);
  panel.id='objectColor';panel.dataset.private='';panel.setAttribute('aria-label','Цвет объекта');
  panel.innerHTML=`
   <div class="color-heading">
    <strong>Цвет</strong><div class="style-tabs"><button type="button">Заливка</button><button type="button">Обводка</button></div>
   </div>
   <div class="preset-grid" role="group" aria-label="Образцы"></div>
   <div class="color-code">
    <button type="button" class="color-more" aria-expanded="false">Свой цвет</button>
    <div class="swatch"><i></i></div><input name="hex" aria-label="Код HEX" spellcheck="false" autocomplete="off">
   </div>
   <div class="hsv" hidden>
    <div class="sv-field" tabindex="0" role="group" aria-label="Насыщенность и яркость. Управляйте стрелками."><i></i></div>
    <input name="hue" type="range" min="0" max="359" aria-label="Оттенок">
   </div>
   <div class="opacity-label"><label for="colorAlpha">Непрозрачность</label>
    <input id="colorAlpha" name="opacity" type="number" min="0" max="100" step="1"> %
   </div>
   <input type="range" name="alpha" min="0" max="100" aria-label="Непрозрачность, ползунок">
   <div class="recent-colors"><small>Недавние</small><div class="recent-grid"></div></div>
   <div class="color-error" role="status"></div>
   <div class="actions"><button type="button">Отмена</button><button class="on" type="button">Применить</button></div>`;
  const find=s=>panel.querySelector(s),field=n=>find('[name='+n+']');
  const hex=field('hex'),alpha=field('alpha'),opacity=field('opacity'),hue=field('hue');
  const sv=find('.sv-field'),more=find('.color-more'),custom=find('.hsv');
  const styleTabs=find('.style-tabs'),[cancel,apply]=find('.actions').children;
  const fillKey=row.kind==='polygon'?'fillOpacity':'opacity';
  const draft={...row},touched=new Set();
  let key='color',ak='opacity',s,v,saving=false;
  function place(){
   const width=panel.offsetWidth,height=panel.offsetHeight,gap=8,vw=innerWidth,vh=innerHeight;
   const card=button.closest('#editorBar'),anchor=(card||button).getBoundingClientRect();
   const clampX=x=>Math.max(gap,Math.min(x,vw-width-gap)),clampY=y=>Math.max(gap,Math.min(y,vh-height-gap));
   const top=clampY(anchor.top),leftX=anchor.left-width-gap,rightX=anchor.right+gap;
   let left,topPos;
   if(leftX>=gap){left=leftX;topPos=top}
   else if(rightX+width<=vw-gap){left=rightX;topPos=top}
   else if(anchor.bottom+gap+height<=vh-gap){left=clampX(anchor.left);topPos=anchor.bottom+gap}
   else if(anchor.top-gap-height>=gap){left=clampX(anchor.left);topPos=anchor.top-gap-height}
   else{
    const spaceLeft=anchor.left-gap,spaceRight=vw-anchor.right-gap;
    left=spaceRight>spaceLeft?clampX(rightX):clampX(leftX);
    topPos=top
   }
   panel.style.left=left+'px';panel.style.top=topPos+'px';
  }
  function finish(){
   if(saving||!panel.isConnected)return;
   closeColor=null;preview(null);
   window.removeEventListener('resize',place);
   panel.close();panel.remove();
   if(button.isConnected)button.focus({preventScroll:true});
  }
  closeColor=finish;
  panel.oncancel=e=>{e.preventDefault();finish()};
  panel.onclick=e=>{
   if(e.target!==panel)return;
   const rect=panel.getBoundingClientRect();
   if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)finish();
  };
  cancel.onclick=finish;
  function render(change,fromHSV=false){
   const valid=validColor(hex.value),n=opacity.valueAsNumber,ok=Number.isFinite(n)&&n>=0&&n<=100;
   hex.setAttribute('aria-invalid',String(!valid));opacity.setAttribute('aria-invalid',String(!ok));
   find('.color-error').textContent=!valid?'Укажите цвет в формате #RRGGBB.':!ok?'Введите число от 0 до 100.':'';
   apply.disabled=!valid||!ok;
   if(apply.disabled)return;
   const code=hex.value.toLowerCase();
   if(!fromHSV){
    const [hueAngle,sat,value]=hsv(code);
    hue.value=Math.round(hueAngle);s=sat;v=value;
   }
   sv.style.setProperty('--h',hue.value);
   sv.firstChild.style.left=(s*100)+'%';sv.firstChild.style.top=((1-v)*100)+'%';
   sv.setAttribute('aria-description','Насыщенность '+Math.round(s*100)+' %, яркость '+Math.round(v*100)+' %');
   alpha.value=n;
   const sample=find('.color-code i');
   sample.style.backgroundColor=code;sample.style.opacity=n/100;
   for(const b of panel.querySelectorAll('[data-sample]')){
    b.setAttribute('aria-pressed',String(b.dataset.sample===code&&(!b.dataset.opacity||Number(b.dataset.opacity)===n)));
   }
   if(change){
    draft[key]=code;draft[ak]=n;
    touched.delete(key);touched.add(key);
    preview({...draft});
   }
  }
  function set(code,n){
   hex.value=code;opacity.value=n;render(true);
  }
  function channel(stroke){
   key=stroke?'stroke':'color';ak=stroke?'strokeOpacity':fillKey;
   hex.value=validColor(draft[key])?draft[key]:validColor(draft.color)?draft.color:PALETTE[0];
   opacity.value=draft[ak]??draft.opacity??100;
   for(const [i,b] of Array.from(styleTabs.children).entries())b.setAttribute('aria-pressed',String(!!i===stroke));
   render(false);
  }
  styleTabs.hidden=!areaRow(row);
  styleTabs.children[0].onclick=()=>channel(false);styleTabs.children[1].onclick=()=>channel(true);
  function swatch(grid,code,n){
   const b=make('button','swatch',find(grid));
   b.dataset.sample=code;
   if(n!==undefined)b.dataset.opacity=n;
   b.setAttribute('aria-label',code+(n!==undefined?' · '+n+' %':''));
   const sample=make('i','',b);sample.style.backgroundColor=code;sample.style.opacity=(n??100)/100;
   b.onclick=()=>set(code,n??opacity.valueAsNumber);
  }
  for(const code of PALETTE)swatch('.preset-grid',code);
  const history=recent();
  for(const entry of history)swatch('.recent-grid',entry.color,entry.opacity);
  find('.recent-colors').hidden=!history.length;
  hex.oninput=opacity.oninput=()=>render(true);
  alpha.oninput=()=>{opacity.value=alpha.value;render(true)};
  function fromHSV(){
   hex.value=rgb(Number(hue.value),s,v);render(true,true);
  }
  hue.oninput=fromHSV;
  function drag(e){
   const box=sv.getBoundingClientRect();
   s=clamp((e.clientX-box.left)/box.width,1);v=1-clamp((e.clientY-box.top)/box.height,1);
   fromHSV();
  }
  sv.onpointerdown=e=>{
   if(e.button!==0)return;
   sv.setPointerCapture(e.pointerId);drag(e);
  };
  sv.onpointermove=e=>{if(sv.hasPointerCapture(e.pointerId))drag(e)};
  sv.onkeydown=e=>{
   if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();
   const step=e.shiftKey?.1:.01;
   s=clamp(s+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),1);
   v=clamp(v+step*((e.key==='ArrowUp')-(e.key==='ArrowDown')),1);
   fromHSV();
  };
  more.onclick=()=>{
   custom.hidden=!custom.hidden;more.setAttribute('aria-expanded',String(!custom.hidden));place();
  };
  apply.onclick=async()=>{
   if(saving||apply.disabled)return;
   saving=true;panel.inert=true;
   preview(null);
   const ok=await applyColor({...draft});
   saving=false;panel.inert=false;
   if(!ok){find('.color-error').textContent='Не удалось применить цвет.';return}
   let entries=recent(),changed=false;
   for(const prop of touched){
    const color=draft[prop],opacity=draft[prop==='color'?fillKey:'strokeOpacity'];
    if(PALETTE.includes(color))continue;
    entries=[{color,opacity},...entries.filter(c=>c.color!==color)].slice(0,10);
    changed=true;
   }
   if(changed)store(recentKey,JSON.stringify(entries));
   finish();
  };
  channel(false);
  panel.showModal();place();window.addEventListener('resize',place);
 }
 return {close,color};
})();
