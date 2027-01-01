const LegendBlocks=(()=>{
 const icons={line:'Дорога',dash:'Граница',rail:'Железная дорога',river:'Река',fill:'Площадь',dot:'Город',star:'Столица',plane:'Аэропорт',tree:'Лес',text:'Подписи',mountain:'Вершина'};
 const block=(type,text,x,y,w,h)=>({type,text,x,y,w,h,size:17,fill:'#172331',stroke:'#37679b',weight:3,shape:'line'});
 function scale(){
  return {...block('scale','Высоты, м',16,16,136,510),vertical:true,steps:true,
   stops:['#b68b41','#d4c38b','#e6e5ad','#bad49a','#91bd90','#dcf2ff','#b3d6ef','#759fc8'].map((c,i)=>[i/7,c]),
   ticks:['2000','1500','1000','500','100','0','−500','−1000','−5000'].map((label,i)=>({at:i/8,label}))}
 }
 function atlas(){
  const title=block('text','ЛИБЕРИЯ',164,28,300,42);
  title.size=36;title.bold=true;title.serif=true;
  return [scale(),title,...['line','rail','river','dash','plane','dot','star','tree','mountain'].map((shape,i)=>({
   ...block('symbol',icons[shape],164,94+i*44,305,34),shape,stroke:['#dc4439','#856542','#448bc9'][i]||'#182330'}))]
 }
 function fromMap(sections,title){
  let y=18;
  const items=[];
  for(const s of title&&sections.length?[{kind:'heading',label:'Легенда'},...sections]:sections){
   const text=s.text||s.caption||s.label||'';
   const type=({symbol:'symbol',row:'symbol',scale:'scale',image:'image'})[s.kind]||'text';
   const h=type==='scale'?78:type==='image'?Math.min(430,420*s.sheet.h/s.sheet.w):s.kind==='note'?23*Math.ceil(text.length/43)+5:32;
   const a=block(type,text,26,y,428,h);
   a.layer=LegendPresets.source(s);
   if(type==='image'){a.src=s.sheet.src;a.w=h*s.sheet.w/s.sheet.h}
   if(type==='symbol')Object.assign(a,{stroke:s.color,shape:s.shape||'fill',weight:Math.round((s.width||1.5)*3)});
   if(type==='scale')Object.assign(a,{ticks:s.ticks||[],steps:s.steps,stops:s.colors?.length?s.colors.map((c,i)=>[i/Math.max(1,s.colors.length-1),c]):s.stops});
   a.bold=['heading','subhead'].includes(s.kind);
   if(a.bold)a.size=20;
   items.push(a);y+=h+3;
  }
  return items
 }
 function split(items){
  return items.flatMap(item=>{
   if(!['symbol','sample'].includes(item.type)||!item.text)return [item];
   const w=Math.min(62,item.w*.33);
   const sign={...item,w,type:item.type==='sample'?'image':'symbol'};
   delete sign.text;
   const caption=block('text',item.text,item.x+w+10,item.y,Math.max(1,item.w-w-10),item.h);
   caption.size=item.size;
   caption.fill=item.fill;
   caption.centered=true;
   caption.layer=item.layer;
   return [sign,caption]
  })
 }
 function family(a){
  if(a.type==='text')return 'text';
  if(a.type==='line'||a.type==='symbol'&&(a.points||['rail','river','dash','line'].includes(a.shape)))return 'line';
  return 'block'
 }
 function paint(c,a){
  const {w,h,size,shape,stroke,weight}=a;
  c.translate(a.x,a.y);c.beginPath();c.rect(0,0,w,h);c.clip();
  c.font=(a.fontWeight||(a.bold?700:400))+' '+size+'px '+(a.font||(a.serif?'Georgia':'system-ui'));
  c.textBaseline='middle';c.fillStyle=a.fill;
  if(a.type==='text'){
   function write(value){
    if(a.outlineWidth>0){
     c.strokeStyle=a.outline||'#172331';
     c.lineWidth=a.outlineWidth*2;
     c.lineJoin='round';
     c.strokeText(value,0,y,w)
    }
    c.fillText(value,0,y,w)
   }
   let line='',y=a.centered?h/2:size*.7;
   for(const word of a.text.split(' ')){
    if(line&&c.measureText(line+' '+word).width>w){write(line);line='';y+=size*1.3}
    line+=(line?' ':'')+word
   }
   write(line);return
  }
  if(a.type==='scale'){
   c.fillText(a.text,0,size*.65,w);
   const v=a.vertical,x=v?w*.71:0,y=size*1.65,bw=v?w*.26:w,bh=v?h-y-size*.65:Math.max(3,h-y-size*1.55);
   const g=c.createLinearGradient(x,y,v?x:x+bw,v?y+bh:y);
   a.stops.forEach(([p,color])=>g.addColorStop(p,color));
   c.fillStyle=g;c.fillRect(x,y,bw,bh);
   if(a.steps)a.stops.forEach(([,color],i)=>{
    const n=a.stops.length;c.fillStyle=color;
    c.fillRect(v?x:x+i*bw/n,v?y+i*bh/n:y,v?bw:bw/n,v?bh/n:bh)
   });
   c.strokeStyle='#0005';c.lineWidth=1;c.strokeRect(x,y,bw,bh);
   c.fillStyle=a.fill;
   for(const {at,label} of a.ticks){
    c.textAlign=v||at===1?'right':at===0?'left':'center';
    c.fillText(label,v?x-6:at*bw,v?y+at*bh:y+bh+size*.7,v?x-7:w/Math.max(1,a.ticks.length))
   }
   return
  }
  const sw=w,mid=h/2;
  c.strokeStyle=c.fillStyle=stroke;c.lineWidth=weight;c.lineCap='round';c.lineJoin='round';
  c.beginPath();
  function strokeLine(){
   if(a.outlineWidth>0){
    c.save();c.strokeStyle=a.outline||'#172331';c.lineWidth=weight+2*a.outlineWidth;c.stroke();c.restore()
   }
   c.stroke()
  }
  if(a.points){
   for(const [x,y] of a.points)c.lineTo(3+x*(sw-6),3+y*(h-6));strokeLine()
  }else if(shape==='tree'){
   c.translate(sw/2,mid);c.scale(Math.min(sw,h)/32,Math.min(sw,h)/32);
   c.moveTo(0,-14);c.lineTo(9,0);c.lineTo(5,0);c.lineTo(12,10);
   c.lineTo(-12,10);c.lineTo(-5,0);c.lineTo(-9,0);c.closePath();c.fill();
   c.fillRect(-2,8,4,6)
  }else if(shape==='fill')c.fillRect(2,3,sw-4,h-6);
  else if(['line','rail','river','dash'].includes(shape)){
   if(shape==='dash')c.setLineDash([8,6]);
   for(let i=3;i<sw-2;i++)c.lineTo(i,mid+(shape==='river'?4*Math.sin(i*.22):0));
   if(shape==='rail')for(let i=10;i<sw;i+=14){c.moveTo(i,mid-6);c.lineTo(i,mid+6)}
   strokeLine()
  }else{
   c.textAlign='center';c.font='bold '+Math.min(h*.83,30)+'px "Segoe UI Symbol",sans-serif';
   if(shape==='text'){c.lineWidth=2;c.strokeStyle='#334155';c.strokeText('Aa',sw/2,mid,sw)}
   c.fillText(({star:'✪',plane:'✈',dot:'●',mountain:'▲',text:'Aa'})[shape]||'●',sw/2,mid,sw)
  }
 }
 return {family,icons,block,scale,atlas,fromMap,paint,split}
})();
