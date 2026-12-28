const LayerLegends=(()=>{
 const windows=new Map();
 let layers=new Map();
 const wc=document.getElementById('wcLegend');
 const notes={
  line:'Пунктир — государственные границы.',city:'Подписи — населённые пункты и природные объекты. Состав зависит от масштаба.',
  water:'Линии — реки, заливка — озёра; подписи — названия из OpenStreetMap. На мелком обзоре — обзорные данные Natural Earth.',
  hydrolakes:'Синие контуры и заливка — озёра и водохранилища HydroLAKES площадью от 10 га (внешний рендер UNEP-WCMC).',
  globathy:'Точка — водоём, цвет — оценка максимальной глубины GLOBathy (Dmax_use_m), м: 0 · 2 · 5 · 10 · 25 · 50 · 100 · 300+. Это оценка по таблице, не растровая батиметрия.',
  '3dlakes':'Точка — озеро или водохранилище, цвет — перепад высот кривой площадь–высота 3D-LAKES (L1), м: 0 · 2 · 5 · 10 · 25 · 50 · 100 · 300+. Производный слой, не 3D-растр.',contours:'Линии соединяют точки одинаковой высоты. Высоты указаны в метрах.',
  osm:'Линии — дороги и железные дороги, контуры — здания, заливка — суша и вода.',
  osmOverlay:'Линии — пути сообщения. Полигоны — здания. Подписи — названия объектов.',
  night:'Светлые участки — более яркие ночные огни. Данные VIIRS за 2012 год.',
  satellite:'Спутниковые снимки. Цвета отражают вид земной поверхности, числовой шкалы нет.',
  'jrc-gsw':'Синий — постоянная вода. Частота присутствия воды за 1984–2021 годы.',
  macrostrat:'Цвет обозначает возраст горных пород. Границы разделяют геологические единицы.',
  emodnet:'Цвет обозначает среднюю глубину морского дна. Шкала EMODnet mean_multicolour.',
  koppen:'Группы климата Кёппена — A тропический, B сухой, C умеренный, D континентальный, E полярный.'
 };
 function button(l){
  const b=document.createElement('button');
  b.type='button';b.dataset.keyLegend=l.id;b.className=l.id==='worldcover'?'legendBtn':'';
  b.title='Легенда · '+l.title;b.setAttribute('aria-label',b.title);
  b.setAttribute('aria-pressed',String(l.id==='worldcover'?!wc.hidden:windows.has(l.id)));
  b.textContent='▦';return b.outerHTML;
 }
 function fill(el,l){
  const body=el.lastElementChild;
  el.querySelector('strong').textContent=l.title;
  body.textContent=notes[l.id]||l.desc||'';
  function swatch(color,label){
   const line=document.createElement('div'),chip=document.createElement('i');
   line.className='legendSwatch';chip.style.backgroundColor=color;line.append(chip,label);body.append(line);
  }
  if(l.user){
   const items=rows.filter(r=>r.layerId===l.user.id&&!r.deleted);
   body.textContent=l.user.analysis?'Поверхность и изолинии · '+(l.user.analysis.unit||''):items.length?'':'Нет объектов';
   const seen=new Set();
   for(const r of items){
    const c=rowColor(r),label=kindLabel(r);
    if(!seen.has(c+label))swatch(c,label);
    seen.add(c+label);
   }
  }else if(l.group==='weather'){
   const cfg=WEATHER_LAYERS[l.id],bar=document.createElement('div');
   bar.className='legendRamp';
   bar.style.background='linear-gradient(to right,'+weatherPaletteStops(cfg.palette).map(s=>s.color+' '+s.pos*100+'%').join(',')+')';
   body.append(bar,cfg.range.join(' … ')+' '+cfg.unit);
  }else if(l.id==='ourairports')swatch('#ffd27a','Аэропорт');
  else if(l.id==='usgs-quakes')for(const [c,d] of [['#ff6b5a',0],['#ffb347',70],['#6ab0ff',300]])swatch(c,'Глубина '+d+' км');
  else if(l.id==='hydrolakes')swatch('#7acde8','Озёра и водохранилища HydroLAKES');
  else if(l.id==='globathy'||l.id==='3dlakes'){
   const bar=document.createElement('div');bar.className='legendRamp';
   bar.style.background=l.id==='globathy'
    ? 'linear-gradient(to right,#d9f0ff,#a8d8f5,#72b9e8,#4295d6,#226fba,#15509a,#0d3675,#071e4a)'
    : 'linear-gradient(to right,#d5f5ee,#9fe3d5,#67c9b8,#2fa99a,#12897a,#086b60,#004d40,#002e26)';
   body.append(bar,document.createTextNode('0 · 2 · 5 · 10 · 25 · 50 · 100 · 300+ м'));
  }
 }
 function clamp(el){
  const r=el.getBoundingClientRect();placeFloating(el,r.left,r.top);
 }
 function defaultPlacement(el){
  let y=innerHeight-el.offsetHeight-96;
  const others=[...document.querySelectorAll('.floatingLegend:not([hidden])')].filter(o=>o!==el&&o.getBoundingClientRect().width>0);
  for(let i=0;i<=others.length;i++){
   const r=others.map(o=>o.getBoundingClientRect()).find(r=>16<r.right+8&&16+el.offsetWidth+8>r.left&&y<r.bottom+8&&y+el.offsetHeight+8>r.top);
   if(!r)break;
   y=r.top-el.offsetHeight-8;
  }
  placeFloating(el,16,y);
 }
 function controls(el){
  const head=el.firstElementChild,fold=document.createElement('button');
  fold.type='button';head.insertBefore(fold,head.lastElementChild);
  el.addEventListener('pointerdown',()=>{
   for(const other of [wc,...windows.values()])other.style.zIndex=other===el?'10':'8';
  });
  function update(){
   const hidden=el.lastElementChild.hidden;
   el.classList.toggle('collapsed',hidden);
   fold.textContent=hidden?'+':'−';fold.title=hidden?'Развернуть':'Свернуть';
   fold.setAttribute('aria-expanded',String(!hidden));fold.setAttribute('aria-label',fold.title);
  }
  fold.onclick=()=>{el.lastElementChild.hidden=!el.lastElementChild.hidden;update();clamp(el)};
  update();
 }
 controls(wc);
 function toggle(id){
  if(id==='worldcover')return toggleWcLegend(wc.hidden);
  const old=windows.get(id),l=layers.get(id);
  if(old){old.remove();windows.delete(id)}
  else if(l){
   const el=document.createElement('section'),key='geo.legendPos.'+id;
   el.className='floatingLegend';el.setAttribute('aria-label','Легенда · '+l.title);
   el.innerHTML='<div class="floatingLegendHead"><strong></strong><button type="button" aria-label="Закрыть">×</button></div><div class="legendBody"></div>';
   el.querySelector('button').onclick=()=>toggle(id);
   controls(el);fill(el,l);document.body.append(el);
   makeDraggable(el,el.firstElementChild,()=>saveFloating(el,key));
   restoreFloating(el,key,()=>defaultPlacement(el));
   windows.set(id,el);
  }
  for(const b of document.querySelectorAll('[data-key-legend]'))if(b.dataset.keyLegend===id)b.setAttribute('aria-pressed',String(windows.has(id)));
 }
 window.addEventListener('resize',()=>windows.forEach(clamp));
 function refresh(list){
  layers=new Map(list.map(l=>[l.id,l]));
  for(const [id,el] of windows){
   if(!layers.has(id)){toggle(id);continue}
   fill(el,layers.get(id));clamp(el);
  }
 }
 return {button,toggle,refresh};
})();
