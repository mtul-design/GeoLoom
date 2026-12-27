'use strict';
// Pure calculations shared by the wizard (validation only), Worker and Node.
const IDW = (() => {
 const rad=Math.PI/180, metres=6371008.8*rad;
 const palettes={
  thermal:['#2453ae','#36add2','#ffed99','#f68747','#ac2647'],
  ocean:['#e0f6ea','#64c7bf','#3387bb','#183674'],
  forest:['#472e70','#25648c','#299877','#9bcf54','#f4e058']
 };
 function paletteOf(settings){
  const custom=settings&&settings.paletteColors;
  if(Array.isArray(custom)&&custom.length>=2&&custom.length<=64&&custom.every(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)))return custom.map(c=>c.toLowerCase());
  return settings&&Object.hasOwn(palettes,settings.palette)?palettes[settings.palette]:null
 }
 const finite=Number.isFinite;
 const measurementsOf=r=>{
  if(r.kind!=='pin')return [];
  if(Array.isArray(r.measurements))return r.measurements.filter(m=>m&&typeof m.typeId==='string'&&finite(m.value));
  return r.typeId&&finite(r.value)?[{typeId:r.typeId,value:r.value}]:[];
 };
 function checkSelection(selection,folder){
  if(!folder?.id||folder.deleted)throw Error('Для анализа выберите существующую папку.');
  let common=null;
  for(const row of selection){
   if(row.folderId!==folder.id||row.layerId!==folder.layerId)
    throw Error('Выберите точки из одной папки. Соседние папки не участвуют.');
   const ms=measurementsOf(row);
   if(row.deleted||!ms.length)
    throw Error('Выберите только измерения одного типа с одинаковой единицей.');
   const ids=new Set(ms.map(m=>m.typeId));
   common=common===null?ids:new Set([...common].filter(id=>ids.has(id)));
   if(!common.size)
    throw Error('Выберите только измерения одного типа с одинаковой единицей.');
  }
  if(!common)return undefined;
  return common.size===1?[...common][0]:undefined;
 }
 function select(rows,folder,typeId,visible=()=>true){
  const points=[];
  let hidden=0,excluded=0;
  for(const r of rows){
   if(r.layerId!==folder.layerId||r.folderId!==folder.id||r.kind!=='pin')continue;
   const m=typeId?measurementsOf(r).find(x=>x.typeId===typeId):null;
   if(!typeId||r.deleted||!m){excluded++;continue}
   points.push([r.id,r.pts[0][0],r.pts[0][1],m.value]);
   if(!visible(r))hidden++;
  }
  points.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  return {points,hidden,excluded};
 }
 function status(source,rows,folder){
  if(!folder||folder.deleted||folder.id!==source.folderId||folder.layerId!==source.layerId)
   return 'Источник удалён. Сохранён последний результат.';
  const current=select(rows,folder,source.typeId).points;
  return current.length===source.points.length&&current.every((p,i)=>p.every((v,k)=>v===source.points[i][k]))
   ?'':'Требуется пересчёт';
 }
 // Monotone chain. Use local offsets to preserve precision on small plots.
 const side=([x,y],[u,v],[p,q])=>(u-x)*(q-y)-(v-y)*(p-x);
 function hull(pts){
  function half(list){
   const out=[];
   for(const p of list){
    while(out.length>=2&&side(out.at(-2),out.at(-1),p)<=0)out.pop();
    out.push(p);
   }
   out.pop();
   return out;
  }
  const sorted=[...pts].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  return half(sorted).concat(half(sorted.reverse()));
 }
 function domain(points){
  if(!Array.isArray(points)||points.length>50000)throw Error('Лимит анализа — 50 000 измерений.');
  const locations=new Map();
  let west=180,east=-180,south=90,north=-90,min=Infinity,max=-Infinity;
  for(const [id,x,y,v] of points){
   if(![x,y,v].every(finite)||Math.abs(x)>180||Math.abs(y)>90)throw Error('Проверьте координаты и значения точек.');
   const key=x+','+y,existing=locations.get(key);
   if(existing&&existing[3]!==v){
    const error=Error('Разные значения в одной точке. Исправьте записи '+existing[0]+' и '+id+'.');
    error.conflicts=[existing[0],id];throw error;
   }
   locations.set(key,[id,x,y,v]);
   west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);
   min=Math.min(min,v);max=Math.max(max,v);
  }
  if(locations.size<3)throw Error('Нужны минимум три разные позиции.');
  if(east-west>=180)throw Error('Область пересекает ±180°. Разделите точки на локальные папки.');
  if(Math.max(Math.abs(south),Math.abs(north))>85||east-west>5||north-south>5||
    Math.abs(Math.cos(south*rad)/Math.cos(north*rad)-1)>.05)
   throw Error('Слишком большая область или высокая широта для местной проекции. Выберите меньший участок до ±85°.');
  const scale=metres*Math.cos((north+south)*rad/2);
  const dx=(east-west)*scale,dy=(north-south)*metres;
  const unique=Array.from(locations.values(),([,x,y,v])=>[(x-west)*scale,(y-south)*metres,v]);
  const border=hull(unique);
  const area=border.reduce((sum,[x,y],i)=>sum+x*border[(i+1)%border.length][1]-y*border[(i+1)%border.length][0],0);
  if(border.length<3||area<=1e-10*Math.max(dx,dy)**2)
   throw Error('Точки лежат на одной прямой. Добавьте измерение в стороне.');
  return {west,east,south,north,scale,dx,dy,unique,border,min,max};
 }
 function plan(points,settings){
  const d=domain(points);
  const {step,interval,mode,opacity}=settings;
  if(!['color','lines','both'].includes(mode)||!paletteOf(settings)||!finite(opacity)||opacity<0||opacity>100)
   throw Error('Проверьте оформление и непрозрачность (0–100 %).');
  if(!finite(step)||step<=0||!finite(interval)||interval<=0)throw Error('Шаг сетки и изолиний должен быть положительным.');
  const width=Math.max(2,Math.ceil(d.dx/step)),height=Math.max(2,Math.ceil(d.dy/step));
  const size=(width+1)*(height+1);
  if(width>1024||height>1024||size>512*1024||size*d.unique.length>40000000)
   throw Error('Сетка '+width+' × '+height+' слишком велика. Увеличьте шаг сетки.');
  const levels=[];
  let warning='';
  if(d.min===d.max)warning='Поле постоянное. Изолиний нет, показан один цвет.';
  else if(mode!=='color'){
   const first=Math.floor(d.min/interval)+1,last=Math.ceil(d.max/interval)-1;
   if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||last-first>=128||size*(last-first+1)>12000000)
    throw Error('Слишком много уровней. Увеличьте шаг изолиний.');
   // Multiply as decimals before rounding to a double. A fixed number of
   // significant digits can collapse adjacent levels or move them to min/max.
   const [mantissa,exponent]=interval.toExponential().split('e');
   const digits=mantissa.replace('.',''),factor=BigInt(digits),power=Number(exponent)-digits.length+1;
   for(let i=first;i<=last;i++){
    const v=Number(String(BigInt(i)*factor)+'e'+power);
    if(v>d.min&&v<d.max&&v!==levels.at(-1))levels.push(v);
   }
   if(!levels.length)warning='Нет уровней внутри диапазона. Уменьшите шаг изолиний.';
  }
  return {...d,width,height,levels,warning};
 }
 function inside(border,p){
  for(let i=0;i<border.length;i++)if(side(border[i],border[(i+1)%border.length],p)<0)return false;
  return true;
 }
 function interpolate(d,x,y){
  let sum=0,result=0;
  for(let i=0;i<d.unique.length;i++){
   const p=d.unique[i],dist=(x-p[0])**2+(y-p[1])**2;
   if(!dist)return p[2];
   const weight=1/dist;
   sum+=weight;
   result+=p[2]*weight;
  }
  if(finite(result))return result/sum;
  // Avoid overflow for large but valid finite measurements.
  const norm=Math.max(Math.abs(d.min),Math.abs(d.max));
  result=0;
  for(const [u,v,z] of d.unique)result+=(z/norm)/((x-u)**2+(y-v)**2);
  return (result/sum)*norm;
 }
 function valueAt(points,lon,lat){
  const d=domain(points),x=(lon-d.west)*d.scale,y=(lat-d.south)*metres;
  return inside(d.border,[x,y])?interpolate(d,x,y):null;
 }
 // Clip each contour segment against the same convex mask as the raster.
 function clip(border,a,b){
  let lo=0,hi=1;
  for(let i=0;i<border.length;i++){
   const p=border[i],q=border[(i+1)%border.length],s=side(p,q,a),t=side(p,q,b);
   if(s<0&&t<0)return null;
   if(s<0)lo=Math.max(lo,s/(s-t));
   if(t<0)hi=Math.min(hi,s/(s-t));
  }
  const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  return hi>lo?[lo?at(lo):a,hi===1?b:at(hi)]:null;
 }
 function contours(d,grid,ys,progress){
  const {width:w,height:h,border,levels}=d;
  const paths=[];
  let budget=100000;
  for(const level of levels){
   const nodes=new Map();
   function node(p){
    const key=Math.round(p[0]/d.dx*1e10)+','+Math.round(p[1]/d.dy*1e10);
    if(!nodes.has(key))nodes.set(key,{point:[d.west+p[0]/d.scale,d.south+p[1]/metres],links:new Set()});
    return nodes.get(key);
   }
   function crossing(i,j){
    const t=(level-grid[i])/(grid[j]-grid[i]);
    const xi=i%(w+1),xj=j%(w+1),a=ys[Math.floor(i/(w+1))],b=ys[Math.floor(j/(w+1))];
    return [(xi+t*(xj-xi))*d.dx/w,a+t*(b-a)];
   }
   // Split each grid cell along the same diagonal, including saddle cells.
   function triangle(i,j,k){
    const a=grid[i]>=level,b=grid[j]>=level,c=grid[k]>=level;
    if(a===b&&b===c)return;
    const edge=clip(border,a!==b?crossing(i,j):crossing(i,k),b!==c?crossing(j,k):crossing(i,k));
    if(!edge)return;
    const first=node(edge[0]),second=node(edge[1]);
    if(first===second)return;
    if(--budget<0)throw Error('Слишком много сегментов. Увеличьте шаг изолиний или сетки.');
    first.links.add(second);second.links.add(first);
   }
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const a=j*(w+1)+i,b=a+w+1;
    triangle(a,a+1,b+1);triangle(a,b,b+1);
   }
   function trace(start){
    let current=start;
    const pts=[current.point];
    while(current.links.size){
     const next=current.links.values().next().value;
     current.links.delete(next);next.links.delete(current);
     pts.push(next.point);current=next;
     if(current===start||current.links.size!==1)break;
    }
    if(pts.length>1)paths.push({level,pts});
   }
   for(const p of nodes.values())if(p.links.size===1)trace(p);
   for(const p of nodes.values())while(p.links.size)trace(p);
   progress(70+Math.floor(29*(levels.indexOf(level)+1)/levels.length));
  }
  return paths;
 }
 function compute(points,settings,progress=()=>{}){
  const d=plan(points,settings),{width:w,height:h,min,max}=d;
  const grid=new Float64Array((w+1)*(h+1)),ys=[];
  const pixels=settings.mode==='lines'&&min!==max?null:new Uint8ClampedArray(w*h*4);
  const values=pixels?new Float32Array(w*h).fill(NaN):null;
  const colors=paletteOf(settings).map(c=>c.slice(1).match(/../g).map(s=>parseInt(s,16)));
  const merc=y=>Math.asinh(Math.tan(y*rad)),top=merc(d.north),bottom=merc(d.south);
  let count=0;
  // Sample rows at the Y positions of MapLibre canvas pixels. IDW itself
  // operates in ground metres, independently of zoom, bearing and terrain.
  for(let j=0;j<=h;j++){
   const y=j===0?d.dy:j===h?0:(Math.atan(Math.sinh(top+(bottom-top)*j/h))/rad-d.south)*metres;
   ys.push(y);
   for(let i=0;i<=w;i++){
    const x=i*d.dx/w,k=j*(w+1)+i;
    grid[k]=interpolate(d,x,y);
    if(!pixels||!i||!j)continue;
    const left=(i-1)*d.dx/w,up=ys[j-1];
    // Require all four corners inside, so nearest-neighbour rendering
    // cannot leak a partial cell over the convex boundary.
    if(!inside(d.border,[x,y])||!inside(d.border,[left,y])||
       !inside(d.border,[x,up])||!inside(d.border,[left,up]))continue;
    const value=(grid[k]/2+grid[k-w-2]/2);
    const f=min===max?.5:(value/2-min/2)/(max/2-min/2);
    const t=Math.max(0,Math.min(1,f))*(colors.length-1),index=Math.min(colors.length-2,Math.floor(t));
    const cell=(j-1)*w+i-1,offset=cell*4;
    values[cell]=value;
    for(let c=0;c<3;c++)pixels[offset+c]=colors[index][c]+(colors[index+1][c]-colors[index][c])*(t-index);
    pixels[offset+3]=255;count++;
   }
   if(j%8===0)progress(Math.floor(70*j/h));
  }
  if(pixels&&!count)throw Error('Внутри границы нет целых ячеек. Уменьшите шаг сетки.');
  const lines=contours(d,grid,ys,progress);
  progress(100);
  return {width:w,height:h,pixels,values,lines,min,max,
   coordinates:[[d.west,d.north],[d.east,d.north],[d.east,d.south],[d.west,d.south]]};
 }
 return {select,status,checkSelection,domain,plan,valueAt,compute,palettes};
})();
if(typeof module!=='undefined')module.exports=IDW;
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 self.onmessage=({data})=>{
  try{
   const result=IDW.compute(data.points,data.settings,progress=>self.postMessage({progress}));
   self.postMessage({result},result.pixels?[result.pixels.buffer,result.values.buffer]:[]);
  }catch(error){self.postMessage({error:error.message})}
 };
}
