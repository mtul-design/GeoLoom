const LayerLegends=(()=>{
 const windows=new Map();
 let layers=new Map();
 const wc=document.getElementById('wcLegend');
 const clampUnit=v=>Math.max(0,Math.min(1,Number(v)||0));
 const hexColor=v=>{
  const s=String(v||'').trim();
  return /^#[0-9a-f]{3,8}$/i.test(s)?s:(/^[0-9a-f]{6}$/i.test(s)?'#'+s:'#888888');
 };

 // Source data checked 28.12.2026. Values are baked locally: no runtime requests.
 // EMODnet WMS GetLegendGraphic, emodnet:mean_multicolour (non-linear scale).
 const EMODNET_STOPS=[
  [0,'#fe5960'],[.125,'#f92e10'],[.25,'#faf308'],[.375,'#c9fb00'],[.5,'#71e044'],
  [.625,'#00e7d6'],[.75,'#0023f6'],[.875,'#000051'],[1,'#00003e']
 ];
 const EMODNET_TICKS=[['0',0],['10',.125],['50',.25],['150',.375],['450',.5],['1000',.625],['2000',.75],['3500',.875],['6000',1]];
 // DWD GeoServer GetStyles, dwd:Icon_reg025_fd_sl_TOTPREC (SLD ColorMap, 22 classes, 0.1–500 mm).
 const DWD_COLORS=[
  '#dcf7c3','#b9f77c','#00e601','#00bf01','#008017','#33b9ff','#007dff','#004ef2',
  '#0034d9','#000ebf','#010080','#ffc040','#cc8800','#ff0000','#cc0000','#b30000',
  '#fe00ff','#c7b3ff','#aa8cff','#8e66ff','#ffffff'
 ];
 const DWD_TICKS=[['0,1',0],['1',2/21],['5',4/21],['10',5/21],['20',7/21],['40',11/21],['70',13/21],['100',17/21],['300',20/21]];
 // SoilGrids 2.0 WMS GetLegendGraphic, soc_0-5cm_mean. Source values are dg/kg; shown in g/kg (÷10).
 const SOIL_COLORS=[
  '#ffffff','#ffffff','#fbf9f9','#f6f3f2','#f2edec','#ede7e5','#e9e1de','#e4dad8','#dfd4d1','#dbceca','#d6c8c4',
  '#d2c2bd','#cdbbb7','#c9b5b0','#c4afa9','#bfa9a3','#bba39c','#b69d95','#b2968f','#ad9088','#a98a82','#a4847b',
  '#9f7e74','#9b786e','#967167','#926b60','#8d655a','#895f53','#84594d','#7f5246','#7b4c3f','#764639','#724032'
 ];
 const SOIL_TICKS=[['0',0],['5',5/32],['14',10/32],['49',21/32],['131',28/32],['447',1]];
 // Beck et al. Köppen–Geiger service, ArcGIS MapServer/legend (28 named classes).
 const KOPPEN_GROUPS=[
  {title:'A · Тропический',items:[
   {code:'Af',color:'#0000ff',label:'Тропические леса'},
   {code:'Am',color:'#007aff',label:'Муссонный'},
   {code:'Aw',color:'#49a9fa',label:'Саванна'}
  ]},
  {title:'B · Сухой',items:[
   {code:'BWh',color:'#ffedb0',label:'Жаркая пустыня'},
   {code:'BWk',color:'#ff9696',label:'Холодная пустыня'},
   {code:'BSh',color:'#f6a400',label:'Жаркая степь'},
   {code:'BSk',color:'#ffdc61',label:'Холодная степь'}
  ]},
  {title:'C · Умеренный',items:[
   {code:'Csa',color:'#ffff00',label:'Жаркое сухое лето'},
   {code:'Csb',color:'#c9c900',label:'Тёплое сухое лето'},
   {code:'Cwa',color:'#96ff96',label:'Жаркое лето, сухая зима'},
   {code:'Cwb',color:'#61c961',label:'Тёплое лето, сухая зима'},
   {code:'Cfa',color:'#c9ff4f',label:'Влажный субтропический'},
   {code:'Cfb',color:'#61ff4f',label:'Морской'},
   {code:'Cfc',color:'#30c900',label:'Прохладное лето'}
  ]},
  {title:'D · Континентальный',items:[
   {code:'Dsa',color:'#ff00ff',label:'Сухое лето, жаркое'},
   {code:'Dsb',color:'#c900c9',label:'Сухое лето, тёплое'},
   {code:'Dsc',color:'#963096',label:'Сухое лето, прохладное'},
   {code:'Dsd',color:'#966196',label:'Сухое лето, очень холодная зима'},
   {code:'Dwa',color:'#a9b0ff',label:'Сухая зима, жаркое лето'},
   {code:'Dwb',color:'#5a7adc',label:'Сухая зима, тёплое лето'},
   {code:'Dwc',color:'#494fb5',label:'Сухая зима, прохладное лето'},
   {code:'Dwd',color:'#300086',label:'Сухая зима, очень холодная'},
   {code:'Dfa',color:'#00ffff',label:'Влажное, жаркое лето'},
   {code:'Dfb',color:'#3ac9ff',label:'Влажное, тёплое лето'},
   {code:'Dfc',color:'#007c7c',label:'Влажное, прохладное лето'},
   {code:'Dfd',color:'#00495f',label:'Влажное, очень холодная зима'}
  ]},
  {title:'E · Полярный',items:[
   {code:'ET',color:'#b4b4b4',label:'Тундра'},
   {code:'EF',color:'#666666',label:'Мороз'}
  ]}
 ];
 // Macrostrat API /defs/intervals?timescale_id=13&true_colors=true.
 const MACROSTRAT_ERAS=[
  {color:'#F2F91D',label:'Кайнозой'},{color:'#67C5CA',label:'Мезозой'},{color:'#99C08D',label:'Палеозой'},
  {color:'#FEB342',label:'Неопротерозой'},{color:'#FDB462',label:'Мезопротерозой'},{color:'#F74370',label:'Палеопротерозой'},
  {color:'#F99BC1',label:'Неоархей'},{color:'#F768A9',label:'Мезоархей'},{color:'#F444A9',label:'Палеоархей'},{color:'#DA037F',label:'Эоархей'}
 ];
 const GLOBATHY=[
  ['#d9f0ff','0–2 м'],['#a8d8f5','2–5 м'],['#72b9e8','5–10 м'],['#4295d6','10–25 м'],
  ['#226fba','25–50 м'],['#15509a','50–100 м'],['#0d3675','100–300 м'],['#071e4a','> 300 м']
 ];
 const THREE_LAKES=[
  ['#d5f5ee','0–2 м'],['#9fe3d5','2–5 м'],['#67c9b8','5–10 м'],['#2fa99a','10–25 м'],
  ['#12897a','25–50 м'],['#086b60','50–100 м'],['#004d40','100–300 м'],['#002e26','> 300 м']
 ];
 const OPEN_TOPO_SYMBOLS=[
  {label:'Лес',swatch:{shape:'fill',color:'#8efd67'}},
  {label:'Луг, пашня',swatch:{shape:'fill',color:'#d9efbd'}},
  {label:'Песок, пляж',swatch:{shape:'fill',color:'#fff8cd'}},
  {label:'Вода',swatch:{shape:'fill',color:'#84c5f4'}},
  {label:'Горизонтали',swatch:{shape:'line',color:'#a77d52',width:1}},
  {label:'Магистрали',swatch:{shape:'line',color:'#fdb548',width:3}},
  {label:'Тропы',swatch:{shape:'dash',color:'#5d5d5d',width:2}},
  {label:'Вершина, отметка высоты',swatch:{shape:'dot',color:'#252525',size:6}}
 ];
 const OSM_SYMBOLS=[
  {label:'Главные дороги',swatch:{shape:'line',color:'#f5ba66',width:3}},
  {label:'Улицы и второстепенные дороги',swatch:{shape:'line',color:'#cdd7de',width:2}},
  {label:'Железные дороги',swatch:{shape:'dash',color:'#efa9bf',width:2}},
  {label:'Вода',swatch:{shape:'fill',color:'#4f9dc9'}},
  {label:'Леса и парки',swatch:{shape:'fill',color:'#4b8c5c'}},
  {label:'Здания',swatch:{shape:'fill',color:'#9a958c'}}
 ];

 const LEGENDS={
  satellite:{type:'note',text:'Космический снимок в естественных цветах: растительность зелёная, вода синяя, снег и облака светлые; числовой шкалы нет.'},
  osm:{type:'symbols',items:OSM_SYMBOLS,note:'Цвета соответствуют стилю карты и зависят от выбранной темы и масштаба.'},
  osmOverlay:{type:'symbols',items:[
   {label:'Главные дороги',swatch:{shape:'line',color:'#f5ba66',width:3}},
   {label:'Улицы и второстепенные дороги',swatch:{shape:'line',color:'#cdd7de',width:2}},
   {label:'Железные дороги',swatch:{shape:'dash',color:'#efa9bf',width:2}},
   {label:'Здания',swatch:{shape:'fill',color:'#e0c9a1'}},
   {label:'Подписи',swatch:{shape:'text',color:'#eef4ff'}}
  ],note:'Цвета соответствуют стилю карты и зависят от выбранной темы и масштаба.'},
  city:{type:'note',text:'Подписи городов, сёл, рек, гор и других природных объектов. Состав и размер подписей зависят от масштаба.'},
  line:{type:'symbols',items:[{label:'Государственная граница',swatch:{shape:'dash',color:'#c7a5cf',width:2}}],note:'Линии показывают государственные границы; на мелком масштабе используются обобщённые данные Natural Earth.'},
  water:{type:'symbols',items:[
   {label:'Река',swatch:{shape:'line',color:'#6fb6e8',width:2}},
   {label:'Озеро, водоём',swatch:{shape:'fill',color:'#5c9fd6'}}
  ],note:'На мелком обзоре — обзорные данные Natural Earth, при приближении — OpenStreetMap.'},
  contours:{type:'symbols',items:[
   {label:'Основная изолиния',swatch:{shape:'line',color:'#b07a3f',width:2}},
   {label:'Промежуточная изолиния',swatch:{shape:'line',color:'#b07a3f',width:1}}
  ],note:'На суше и под водой основные линии проходят через 100 м, включая 0 м. Промежуточные линии через 2–10 м прореживаются при отдалении.'},
  night:{type:'scale',caption:'Яркость ночных огней',stops:[[0,'#15191e'],[.55,'#6c6250'],[1,'#fff1b8']],ticks:[],note:'VIIRS City Lights, 2012. Чем светлее участок, тем ярче ночные огни; числовой шкалы нет.'},
  opentopo:{type:'symbols',items:OPEN_TOPO_SYMBOLS,note:'Показаны основные обозначения OpenTopoMap; полная легенда — на сайте источника.',source:{label:'Полная легенда OpenTopoMap ↗',url:'https://opentopomap.org/about#legende'}},
  'mapterhorn-imagery':{type:'note',text:'Мозаика космических снимков в естественных цветах: Sentinel-2, Blue Marble и аэросъёмка Швейцарии; числовой шкалы нет.'},
  'nasa-gibs':{type:'note',text:'Дневной снимок MODIS Terra в естественных цветах за 1 июля 2024 года; числовой шкалы нет.'},
  gebco:{type:'scale',caption:'Высота и глубина (качественно)',stops:[[0,'#6d8f72'],[.28,'#b09a82'],[.42,'#b7d8d3'],[.64,'#4094c2'],[.84,'#1e5f9f'],[1,'#0e2d56']],ticks:[],note:'Цвет и светотень показывают рельеф суши и дна. Сервис GEBCO не отдаёт числовую легенду; оттенки зависят от рендера.'},
  emodnet:{type:'scale',caption:'Глубина, м',stops:EMODNET_STOPS,ticks:EMODNET_TICKS,note:'Нелинейная шкала EMODnet mean_multicolour.'},
  'jrc-gsw':{type:'scale',caption:'Частота воды, %',stops:[[0,'#dbe9ff'],[.35,'#7da8ff'],[.7,'#2f57ff'],[1,'#0000d8']],ticks:[['1',0],['25',.24],['50',.49],['75',.74],['100',1]],note:'1984–2021. Прозрачные участки — вода не обнаружена. Шкала соответствует фактическим тайлам occurrence.'},
  soilgrids:{type:'scale',caption:'Органический углерод, г/кг (0–5 см)',stepped:true,colors:SOIL_COLORS,ticks:SOIL_TICKS,note:'Почва, слой 0–5 см. В источнике значения в dg/kg; 10 dg/kg = 1 г/кг.'},
  macrostrat:{type:'classes',intro:'Возраст пород: от молодых к древним',items:MACROSTRAT_ERAS,note:'Упрощённая шкала по эрам; оттенки на карте зависят от конкретного геологического периода.',source:{label:'Macrostrat ↗',url:'https://macrostrat.org/'}},
  hydrolakes:{type:'symbols',items:[{label:'Озёра и водохранилища',swatch:{shape:'fill',color:'#7acde8'}}],note:'Голубые контуры и заливка — водоёмы площадью от 10 га (HydroLAKES v1.0).'},
  etopo:{type:'scale',caption:'Высота и глубина (качественно)',stops:[[0,'#4f7d50'],[.18,'#a48f6d'],[.34,'#e7dccf'],[.52,'#9fd2e4'],[.78,'#4c8db9'],[1,'#1f4f7c']],ticks:[],note:'Цвет — высота суши и глубина океана, светотень — рельеф. Точная шкала сервисом не задана.'},
  'dwd-icon':{type:'scale',caption:'Осадки, мм',stepped:true,colors:DWD_COLORS,ticks:DWD_TICKS,note:'DWD ICON, сумма осадков за шаг прогноза. Классы < 0,1 мм без заливки; верхняя граница шкалы — 500 мм.'},
  koppen:{type:'classes',groups:KOPPEN_GROUPS,intro:'Климатические классы Кёппена–Гейгера, 28 классов',note:'Источник: Beck et al. (2018), сервис ArcGIS Online.',source:{label:'gloh2o.org/koppen ↗',url:'https://www.gloh2o.org/koppen'}},
  worldpop:{type:'scale',caption:'Население, чел. на ячейку 1 км',stops:[[0,'#12052e'],[.35,'#31119a'],[.7,'#5416e8'],[1,'#7a3dff']],ticks:[['0',0],['672 315',1]],note:'Оценка WorldPop, 1 км. Чем ярче фиолетовый, тем больше людей; шкала сервиса.'},
  ourairports:{type:'symbols',items:[{label:'Аэропорт',swatch:{shape:'dot',color:'#ffd27a',ring:'#1a1d14',size:9}}],note:'Локальный срез 9 263 аэропортов (OurAirports).'},
  'usgs-quakes':{type:'symbols',items:[
   {label:'Магнитуда 2,5',swatch:{shape:'star',color:'#d7e0e8',size:5}},
   {label:'Магнитуда 4,5',swatch:{shape:'star',color:'#d7e0e8',size:9}},
   {label:'Магнитуда 7,0',swatch:{shape:'star',color:'#d7e0e8',size:15}},
   {label:'Глубина 0–70 км',swatch:{shape:'star',color:'#ff6b5a',size:8}},
   {label:'Глубина 70–300 км',swatch:{shape:'star',color:'#ffb347',size:8}},
   {label:'Глубина > 300 км',swatch:{shape:'star',color:'#6ab0ff',size:8}}
  ],note:'M2.5+ за 7 дней по данным USGS: размер звезды — магнитуда, цвет — глубина.'},
  globathy:{type:'classes',items:GLOBATHY.map(([color,label])=>({color,label})),note:'Оценка максимальной глубины Dmax_use_m. Это не батиметрическая съёмка.'},
  '3dlakes':{type:'classes',items:THREE_LAKES.map(([color,label])=>({color,label})),note:'Перепад высот кривой площадь–высота L1, метры; производный слой, не полная глубина.'}
 };

 function el(tag,cls,text){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!=null)n.textContent=text;
  return n;
 }
 function numText(v){
  const r=Math.round(v*10)/10;
  return String(r).replace('.',',').replace('-','−');
 }
 function niceTicks(min,max){
  if(!Number.isFinite(min)||!Number.isFinite(max))return [];
  if(max<=min)return [min];
  const span=max-min,rough=span/4;
  const pow=Math.pow(10,Math.floor(Math.log10(rough)));
  const norm=rough/pow;
  const step=(norm<=1?1:norm<=2?2:norm<=2.5?2.5:norm<=5?5:10)*pow;
  const base=[];
  for(let v=Math.ceil((min-1e-9)/step)*step;v<=max+1e-9;v+=step)base.push(Math.round(v/step)*step);
  if(!base.length)base.push((min+max)/2);
  if(base[0]-min>step*.55)base.unshift(min);
  if(max-base[base.length-1]>step*.55)base.push(max);
  const out=[];
  for(const v of base){
   if(!out.length||v-out[out.length-1]>=span*.11)out.push(v);
   else if(v===max)out[out.length-1]=max;
  }
  return out;
 }
 function weatherSpec(id){
  const cfg=typeof WEATHER_LAYERS!=='undefined'?WEATHER_LAYERS[id]:null;
  if(!cfg)return {type:'note',text:'Диапазон и палитра слоя недоступны.'};
  const stops=(typeof weatherPaletteStops==='function'?weatherPaletteStops(cfg.palette):[]).map(s=>({pos:clampUnit(s.pos),color:hexColor(s.color)}));
  const [min,max]=cfg.range;
  return {
   type:'scale',
   caption:(cfg.kind==='temp'?'Температура, °C':'Скорость ветра, м/с'),
   stops:stops.length?stops:[[0,'#888888'],[1,'#888888']],
   ticks:niceTicks(min,max).map(v=>({at:(v-min)/(max-min||1),label:numText(v)})),
   note:cfg.kind==='wind'?(id==='wind10m'?'Цвет — скорость, стрелки и частицы — направление потока.':'Цвет — скорость, стрелки — направление ветра.'):'Цветовая шкала соответствует текущей палитре слоя.'
  };
 }
 function worldcoverSpec(){
  const classes=typeof coverClasses!=='undefined'?coverClasses:[
   ['006400','Деревья'],['ffbb22','Кустарники'],['ffff4c','Травы'],['f096ff','Посевы'],
   ['fa0000','Застройка'],['b4b4b4','Открытый грунт'],['f0f0f0','Снег и лёд'],['0064c8','Вода'],
   ['0096a0','Болота'],['00cf75','Мангры'],['fae6a0','Мхи и лишайники']
  ];
  return {type:'classes',intro:'Земной покров · 10 м, 11 классов',items:classes.map(([color,label])=>({color:hexColor(color),label}))};
 }
 function userSpec(l){
  const user=l&&l.user;
  if(!user)return null;
  if(user.analysis)return {type:'note',text:'Поверхность и изолинии (анализ слоя)'+(user.analysis.unit?' · единица: '+user.analysis.unit:'')};
  const items=[],seen=new Set();
  if(typeof rows!=='undefined'&&typeof rowColor==='function'&&typeof kindLabel==='function'){
   for(const r of rows){
    if(r.layerId!==user.id||r.deleted)continue;
    const color=rowColor(r),label=kindLabel(r),key=color+'|'+label;
    if(seen.has(key))continue;
    seen.add(key);items.push({color,label});
    if(items.length>=12)break;
   }
  }
  if(!items.length)return {type:'note',text:'В слое нет объектов.'};
  return {type:'classes',intro:'Объекты слоя',items};
 }
 function spec(id){
  const l=layers.get(id);
  if(l?.custom)return {type:'classes',items:l.legend,sheet:l.legendSheet};
  if(l&&l.user)return userSpec(l)||{type:'note',text:''};
  if(id==='slope')return {type:'scale',caption:'Крутизна склона',stops:ColorLibrary.stops(slopeGradientId()),
   ticks:[0,30,60,90].map(v=>({at:v/90,label:v+'°'}))};
  if(id==='contours')return {...LEGENDS.contours,items:LEGENDS.contours.items.map(item=>({
   ...item,swatch:{...item.swatch,color:activeContourColor()}
  }))};
  if(id==='worldcover')return worldcoverSpec();
  if((String(id).startsWith('temp')||String(id).startsWith('wind'))&&typeof WEATHER_LAYERS!=='undefined'&&WEATHER_LAYERS[id])return weatherSpec(id);
  if(LEGENDS[id])return LEGENDS[id];
  return {type:'note',text:(l&&l.desc)||''};
 }

 function safeUrl(u){
  try{
   const url=new URL(String(u),location.href);
   return url.protocol==='https:'?url.href:'';
  }catch{return '';}
 }
 function swatch(text){
  const ic=el('i','legendSw');
  ic.setAttribute('aria-hidden','true');
  if(text==null)return ic;
  ic.classList.add('legendTextSw');
  ic.textContent=text;
  ic.style.setProperty('--sw-c',hexColor('#eef4ff'));
  return ic;
 }
 function symbolSwatch(s){
  const sw=s&&typeof s==='object'?s:{shape:'fill',color:'#888888'};
  const shape=['fill','line','dash','dot','star','text'].includes(sw.shape)?sw.shape:'fill';
  if(shape==='text')return swatch('Aa');
  const ic=el('i','legendSw legendSw-'+shape);
  ic.setAttribute('aria-hidden','true');
  ic.style.setProperty('--sw-c',hexColor(sw.color));
  if(sw.width)ic.style.setProperty('--sw-w',Math.max(1,Number(sw.width)||1)+'px');
  if(sw.size)ic.style.setProperty('--sw-size',Math.max(4,Number(sw.size)||8)+'px');
  if(sw.ring)ic.style.setProperty('--sw-ring',hexColor(sw.ring));
  return ic;
 }
 function renderScale(wrap,s){
  if(s.caption)wrap.append(el('div','legendCaption',s.caption));
  const bar=el('div','legendScaleBar');
  if(s.stepped){
   bar.classList.add('is-stepped');
   for(const color of s.colors||[]){
    const seg=el('span');
    seg.style.background=hexColor(color);
    bar.append(seg);
   }
  }else{
   const stops=(s.stops||[]).map(st=>{
    const pos=Array.isArray(st)?st[0]:st.pos;
    const color=Array.isArray(st)?st[1]:st.color;
    return hexColor(color)+' '+Math.round(clampUnit(pos)*10000)/100+'%';
   }).join(',');
   bar.style.background=stops?'linear-gradient(90deg,'+stops+')':'#888';
  }
  wrap.append(bar);
  const ticks=(s.ticks||[]).map(t=>Array.isArray(t)?{at:t[1],label:t[0]}:t);
  if(ticks.length){
   const tk=el('div','legendScaleTicks');
   for(const t of ticks){
    const at=clampUnit(t.at);
    const sp=el('span',at<=.015?'is-first':at>=.985?'is-last':'',t.label);
    sp.style.left=(at*100).toFixed(2)+'%';
    tk.append(sp);
   }
   wrap.append(tk);
  }
 }
 function renderClasses(container,s){
  if(s.intro)container.append(el('p','legendIntro',s.intro));
  const groups=s.groups||[{title:'',items:s.items||[]}];
  const wrap=el('div','legendGroups');
  for(const group of groups){
   const sec=el('section','legendGroup');
   if(group.title)sec.append(el('h4','legendGroupTitle',group.title));
   const grid=el('div','legendGrid');
   for(const item of group.items||[]){
    const row=el('div','legendItem');
    const sw=el('i','legendSw legendFill');
    sw.setAttribute('aria-hidden','true');
    sw.style.background=hexColor(item.color);
    row.append(sw);
    const txt=el('span','legendItemText');
    if(item.code)txt.append(el('b','legendCode',item.code+' · '));
    txt.append(document.createTextNode(item.label||''));
    row.append(txt);
    grid.append(row);
   }
   sec.append(grid);
   wrap.append(sec);
  }
  container.append(wrap);
 }
 function renderSymbols(container,s){
  const wrap=el('div','legendSymbols');
  for(const item of s.items||[]){
   const row=el('div','legendSymRow');
   row.append(symbolSwatch(item.swatch));
   row.append(el('span','legendSymLabel',item.label||''));
   wrap.append(row);
  }
  container.append(wrap);
 }
 function renderSpec(body,s){
  body.replaceChildren();
  if(!s)return;
  if(s.type==='note'){
   if(s.text)body.append(el('p','legendNote legendNoteLead',s.text));
   return;
  }
  if(s.type==='scale')renderScale(body,s);
  else if(s.type==='classes')renderClasses(body,s);
  else if(s.type==='symbols')renderSymbols(body,s);
  if(s.sheet){
   const image=el('img','legendSheet');image.src=s.sheet.src;image.alt='Страница легенды';
   image.style.cssText='max-width:100%;height:auto';body.append(image);
  }
  if(s.note)body.append(el('p','legendNote',s.note));
  if(s.source&&safeUrl(s.source.url)){
   const a=el('a','legendSource',s.source.label||'Источник ↗');
   a.href=safeUrl(s.source.url);
   a.target='_blank';a.rel='noopener noreferrer';
   body.append(a);
  }
 }
 function fill(el,l){
  const body=el.lastElementChild;
  el.querySelector('strong').textContent=l.title;
  renderSpec(body,spec(l.id));
 }
 function button(l){
  const b=document.createElement('button');
  b.type='button';b.dataset.keyLegend=l.id;b.className=l.id==='worldcover'?'legendBtn':'';
  b.title='Легенда · '+l.title;b.setAttribute('aria-label',b.title);
  b.setAttribute('aria-pressed',String(l.id==='worldcover'?!!(wc&&!wc.hidden):windows.has(l.id)));
  b.textContent='▦';return b.outerHTML;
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
   for(const other of [wc,...windows.values()])if(other)other.style.zIndex=other===el?'10':'8';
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
 if(wc)controls(wc);
 function toggle(id){
  if(id==='worldcover'&&wc)return toggleWcLegend(wc.hidden);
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
 return {button,toggle,refresh,spec};
})();
