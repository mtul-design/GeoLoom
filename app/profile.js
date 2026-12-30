'use strict';
// Elevation and slope profile for routes, lines, rulers and paths.
const Profile=(()=>{
 const MODES={
  height:{label:'Высота',title:'Высота · градиент и максимум',icon:'profileHeight'},
  slope:{label:'Уклоны',title:'Уклоны · раскраска профиля по крутизне',icon:'profileSlope'},
  mono:{label:'Моно',title:'Моно · линия одним цветом',icon:'profileMono'}
 };
 const panel=$('profilePanel'),headEl=panel.querySelector('.profileHead'),chartEl=$('profileChart'),summaryEl=$('profileSummary'),subtitleEl=$('profileSubtitle');
 const titleEl=$('profileTitle'),statusEl=$('profileStatus'),modesEl=panel.querySelector('.profileModes');
 const exportBtn=$('profileExport'),closeBtn=$('profileClose'),exportMenu=$('profileExportMenu'),downloadBtn=$('profileDownload');
 const ratioWInput=$('profileRatioW'),ratioHInput=$('profileRatioH');
 const state={
  visible:false,source:'',key:'',title:'',kind:'',coords:[],samples:null,stats:null,
  loading:false,awaitingData:false,error:'',statusText:'',serial:0,controller:null,
  mode:'height',ratio:{w:16,h:9},format:'png',exportOpen:false,hover:-1,layout:null,exporting:false,pos:null
 };
 function validPoint(p){return Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90}
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const wrapLon=x=>((x+540)%360+360)%360-180;
 function sameCoords(a,b){
  if(a===b)return true;
  if(!a||!b||a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(a[i][0]!==b[i][0]||a[i][1]!==b[i][1])return false;
  return true
 }
 function parseRatio(value){
  const m=String(value||'').trim().match(/^(\d{1,2})\s*:\s*(\d{1,2})$/);
  if(!m)return null;
  const w=Number(m[1]),h=Number(m[2]);
  if(!(w>=1&&w<=99&&h>=1&&h<=99))return null;
  if(w/h>4||h/w>4)return null;
  return {w,h}
 }
 try{
  const savedMode=localStorage.getItem('geo.profileMode');
  if(MODES[savedMode])state.mode=savedMode;
  const savedRatio=parseRatio(localStorage.getItem('geo.profileAspect'));
  if(savedRatio)state.ratio=savedRatio
 }catch{}
 function themeColors(){
  const css=getComputedStyle(document.documentElement);
  const v=(name,fallback)=>css.getPropertyValue(name).trim()||fallback;
  return {
   bg:v('--bg','#101a15'),surface:v('--surface','#17241e'),text:v('--text','#e8efe6'),muted:v('--muted','#a7b8ac'),
   border:v('--border','#708479'),water:v('--water','#86b4ff'),accent:v('--accent','#ff9a6b'),danger:v('--danger','#ff948c')
  }
 }
 const FALLBACK_HEIGHT_STOPS=[{pos:0,color:'#1857c4'},{pos:.5,color:'#7c9be8'},{pos:1,color:'#ff9a6b'}];
 const FALLBACK_SLOPE_STOPS=[{pos:0,color:'#64748b'},{pos:.45,color:'#f59e0b'},{pos:1,color:'#dc2626'}];
 function colorLib(){return typeof ColorLibrary!=='undefined'?ColorLibrary:null}
 function profileHeightStops(){
  const lib=colorLib();if(!lib)return FALLBACK_HEIGHT_STOPS;
  return lib.stops(lib.assignments().profileHeight)
 }
 function profileSlopeStops(){
  const lib=colorLib();if(!lib)return FALLBACK_SLOPE_STOPS;
  return lib.stops(lib.assignments().profileSlope)
 }
 function profileMonoColor(){
  const lib=colorLib();if(!lib)return '#2563eb';
  return lib.colorValue(lib.assignments().profileMono)
 }
 function chartColorAt(stopsList,t){
  const lib=colorLib();
  if(lib&&typeof lib.colorAt==='function')return lib.colorAt(stopsList,t);
  return stopsList[0]?.color||'#1857c4'
 }
 function avgEmit(){
  if(typeof document!=='undefined'&&typeof CustomEvent==='function')document.dispatchEvent(new CustomEvent('profilechange',{detail:{source:state.source,key:state.key,visible:state.visible}}))
 }
 const raf=typeof requestAnimationFrame==='function'?requestAnimationFrame:(fn=>setTimeout(fn,0));
 function fmtDist(m){
  if(typeof formatDistance==='function')return formatDistance(m);
  return Math.abs(m)>=1000?(m/1000).toLocaleString('ru-RU',{maximumFractionDigits:2})+' км':Math.round(m).toLocaleString('ru-RU')+' м'
 }
 function fmtNum(n,d=0){
  if(!Number.isFinite(n))return '0';
  const r=Number(Number(n).toFixed(d));
  if(Object.is(r,-0))return '0';
  return r.toLocaleString('ru-RU',{maximumFractionDigits:d})
 }
 function fmtPct(n,d=1){
  if(!Number.isFinite(n)||Math.abs(n)<0.05)return '0%';
  return (n>0?'+':'−')+fmtNum(Math.abs(n),d)+'%'
 }
 function fmtDeg(n,d=1){
  if(!Number.isFinite(n)||Math.abs(n)<0.05)return '0°';
  return (n>0?'+':'−')+fmtNum(Math.abs(n),d)+'°'
 }
 function summaryParts(stats){
  // Keep the summary compact and readable: length, range, ascent/descent, steepest slopes.
  return [
   ['Длина',fmtDist(stats.length)],
   ['Высоты',Math.round(stats.minH).toLocaleString('ru-RU')+'–'+Math.round(stats.maxH).toLocaleString('ru-RU')+' м'],
   ['Набор',fmtNum(stats.ascent,0)+' м'],
   ['Сброс',fmtNum(stats.descent,0)+' м'],
   ['Подъём',fmtPct(stats.maxUpPct)+' ('+fmtDeg(stats.maxUpDeg)+')'],
   ['Спуск',fmtPct(stats.maxDownPct)+' ('+fmtDeg(stats.maxDownDeg)+')']
  ]
 }
 function summaryPlain(stats){
  return summaryParts(stats).map(([k,v])=>k+' '+v).join(' · ')
 }
 function summaryHtml(stats){
  return summaryParts(stats).map(([k,v])=>{const s=document.createElement('span');s.textContent=k+' '+v;return s})
 }
 function downloadBlob(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;a.style.display='none';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1200)
 }
 function safeSlug(s){
  return String(s||'профиль').trim().replace(/\s+/g,'_').replace(/[\\/:*?"<>|\x00-\x1f]+/g,'').slice(0,48)||'профиль'
 }
 function xmlEscape(s){
  return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
 }
 function niceStep(span,target=4){
  if(!(span>0)||!Number.isFinite(span))return 1;
  const raw=span/target,mag=10**Math.floor(Math.log10(raw)),r=raw/mag;
  return (r<=1?1:r<=2?2:r<=2.5?2.5:r<=5?5:10)*mag
 }
 function niceRange(min,max,target=4,includeZero=false){
  if(!Number.isFinite(min)||!Number.isFinite(max)){min=0;max=1}
  if(includeZero){min=Math.min(0,min);max=Math.max(0,max)}
  if(max-min<1e-9){const pad=Math.max(1,Math.abs(max)*.1);min-=pad;max+=pad}
  const pad=(max-min)*.06;min-=pad;max+=pad;
  const step=niceStep(max-min,target);
  let lo=Math.floor(min/step)*step,hi=Math.ceil(max/step)*step;
  const ticks=[];
  for(let v=lo;v<=hi+step*.01;v+=step){
   const r=Number(v.toPrecision(12));ticks.push(Object.is(r,-0)?0:r);
   if(ticks.length>9)break
  }
  return {min:lo,max:hi,step,ticks}
 }
 function niceTicks(min,max,target=4){
  const step=niceStep(max-min,target);
  const out=[];
  for(let v=Math.ceil(min/step)*step;v<=max+step*.001;v+=step)out.push(Number(v.toPrecision(12)));
  if(!out.length||Math.abs(out[0]-min)>step*.2)out.unshift(min);
  if(Math.abs(out.at(-1)-max)>step*.2)out.push(max);
  return out.slice(0,7)
 }
 function escAttr(s){return xmlEscape(s)}
 function wrapText(text,maxChars,maxLines){
  const words=String(text??'').split(/\s+/).filter(Boolean),lines=[];
  let cur='';
  for(const w of words){
   if(!cur)cur=w;
   else if(cur.length+1+w.length<=maxChars)cur+=' '+w;
   else{lines.push(cur);cur=w}
   if(lines.length>=maxLines)break
  }
  if(lines.length<maxLines&&cur)lines.push(cur);
  else if(cur&&lines.length===maxLines){
   const last=lines.at(-1)||'';
   if(last.length+cur.length+1<=maxChars)lines[lines.length-1]=last+' '+cur
  }
  if(lines.length===maxLines&&cur&&!lines.includes(cur)){
   const last=lines.at(-1)||'';
   if(last.length>1)lines[lines.length-1]=last.slice(0,Math.max(1,last.length-1))+'…'
  }
  return lines.length?lines:['']
 }

 // ---------- DEM sampling ----------
 function haversine(a,b){
  const [lon1,lat1]=a,[lon2,lat2]=b;
  const dLat=(lat2-lat1)*Math.PI/180;
  let dLon=lon2-lon1;if(dLon>180)dLon-=360;if(dLon<-180)dLon+=360;
  dLon=dLon*Math.PI/180;
  const s=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return 2*6371008.8*Math.asin(Math.min(1,Math.sqrt(s)))
 }
 function cleanCoords(coords){
  const out=[];
  for(const p of coords||[]){
   if(!validPoint(p))continue;
   const q=[Number(p[0].toFixed(6)),Number(p[1].toFixed(6))];
   const prev=out.at(-1);
   if(!prev||haversine(prev,q)>1e-7)out.push(q)
  }
  return out
 }
 function samplePositions(coords,requested){
  const pts=cleanCoords(coords);
  if(pts.length<2)throw Error('too-short');
  const segDist=[];
  let total=0;
  for(let i=1;i<pts.length;i++){const d=haversine(pts[i-1],pts[i]);segDist.push(d);total+=d}
  if(!(total>0))throw Error('too-short');
  const count=requested??Math.max(24,Math.min(480,Math.ceil(total/20)+1));
  const out=[];
  let seg=0,acc=0;
  for(let k=0;k<count;k++){
   const target=total*k/(count-1);
   while(seg<segDist.length-1&&acc+segDist[seg]<target){acc+=segDist[seg];seg++}
   const f=segDist[seg]>0?clamp((target-acc)/segDist[seg],0,1):0;
   const a=pts[seg],b=pts[seg+1];
   out.push({d:target,lon:wrapLon(a[0]+wrapLon(b[0]-a[0])*f),lat:a[1]+(b[1]-a[1])*f})
  }
  return out
 }
 function pointTile(lon,lat,z){
  const n=2**z,x=((lon+180)/360)*n;
  const latc=clamp(lat,-85.05112878,85.05112878),latRad=latc*Math.PI/180;
  const y=(1-Math.log(Math.tan(latRad)+1/Math.cos(latRad))/Math.PI)/2*n;
  const fxRaw=x-Math.floor(x),tx=((Math.floor(x)%n)+n)%n;
  const fyRaw=y-Math.floor(y),ty=clamp(Math.floor(y),0,n-1);
  return {tx,ty,fx:fxRaw,fy:fyRaw}
 }
 function heightAt(tile,fx,fy){
  if(!tile||!tile.data||!tile.width||!tile.height)throw Error('dem');
  const w=tile.width,h=tile.height,d=tile.data;
  const px=fx*w-.5,py=fy*h-.5;
  const x0=Math.floor(px),y0=Math.floor(py);
  const tx=px-x0,ty=py-y0;
  const at=(ix,iy)=>{
   ix=((ix%w)+w)%w;iy=clamp(iy,0,h-1);
   const i=4*(iy*w+ix);
   return d[i]*256+d[i+1]+d[i+2]/256-32768
  };
  const top=at(x0,y0)*(1-tx)+at(x0+1,y0)*tx;
  const bot=at(x0,y0+1)*(1-tx)+at(x0+1,y0+1)*tx;
  return top*(1-ty)+bot*ty
 }
 async function computeProfile(coords,signal,onProgress,requested){
  const positions=samplePositions(coords,requested);
  const total=positions.at(-1).d;
  const zBase=total>150000?8:total>40000?10:12;
  const maxZ=typeof activeDem==='function'?Math.min(12,Number(activeDem().maxzoom)||12):12;
  const zoom=Math.max(4,Math.min(zBase,maxZ));
  const tiles=new Map();
  for(const p of positions){
   const t=pointTile(p.lon,p.lat,zoom);
   const key=zoom+'/'+t.tx+'/'+t.ty;
   p.tileKey=key;p.fx=t.fx;p.fy=t.fy;
   if(!tiles.has(key))tiles.set(key,{tx:t.tx,ty:t.ty})
  }
  if(typeof fetchDemTile!=='function')throw Error('dem');
  const keys=[...tiles.keys()];
  let loaded=0;
  if(onProgress)onProgress(0,keys.length);
  const fetched=await Promise.all(keys.map(async key=>{
   if(signal&&signal.aborted)throw new DOMException('Aborted','AbortError');
   const info=tiles.get(key),img=await fetchDemTile(zoom,info.tx,info.ty,signal,'high');
   loaded++;if(onProgress)onProgress(loaded,keys.length);
   return [key,img]
  }));
  if(signal&&signal.aborted)throw new DOMException('Aborted','AbortError');
  const tileMap=new Map(fetched);
  const samples=positions.map(p=>({d:p.d,h:heightAt(tileMap.get(p.tileKey),p.fx,p.fy),lon:p.lon,lat:p.lat}));
  for(let i=0;i<samples.length;i++){
   let ratio=0;
   if(samples.length>1){
    const prev=samples[Math.max(0,i-1)],next=samples[Math.min(samples.length-1,i+1)],dd=next.d-prev.d;
    ratio=dd>0?(next.h-prev.h)/dd:0
   }
   if(!Number.isFinite(ratio))ratio=0;
   samples[i].slopePct=ratio*100;
   samples[i].slopeDeg=Math.atan(ratio)*180/Math.PI
  }
  let minH=Infinity,maxH=-Infinity,minIndex=0,maxIndex=0,ascent=0,descent=0;
  let maxSlope=-Infinity,minSlope=Infinity,maxUpIndex=0,maxDownIndex=0;
  samples.forEach((s,i)=>{
   if(s.h<minH){minH=s.h;minIndex=i}
   if(s.h>maxH){maxH=s.h;maxIndex=i}
   if(i>0){const delta=s.h-samples[i-1].h;if(delta>0)ascent+=delta;else descent-=delta}
   if(s.slopePct>maxSlope){maxSlope=s.slopePct;maxUpIndex=i}
   if(s.slopePct<minSlope){minSlope=s.slopePct;maxDownIndex=i}
  });
  const maxUpPct=Math.max(0,maxSlope),maxDownPct=Math.min(0,minSlope);
  const stats={
   length:total,minH,maxH,minIndex,maxIndex,ascent,descent,
   maxUpPct,maxUpDeg:Math.atan(maxUpPct/100)*180/Math.PI,maxUpIndex,
   maxDownPct,maxDownDeg:Math.atan(maxDownPct/100)*180/Math.PI,maxDownIndex,
   minSlope:Math.min(0,minSlope),maxSlope:Math.max(0,maxSlope)
  };
  return {samples,stats}
 }

 // ---------- SVG chart ----------
 function getLayout(opts){
  const {width,height,isExport}=opts;
  if(isExport){
   const s=clamp(Math.min(width/1200,height/760)*1.25,.75,2.2);
   const pad=Math.max(14,Math.round(26*s));
   const titleSize=22*s,subSize=11.5*s,lineGap=titleSize*1.18,subGap=subSize*1.45;
   const titleLines=wrapText(opts.meta.title,Math.max(10,Math.floor((width-pad*2)/(titleSize*.58))),2);
   const subLines=wrapText(MODES[opts.mode].label+' · '+summaryPlain(opts.stats),Math.max(18,Math.floor((width-pad*2)/(subSize*.6))),3);
   let y=pad+titleSize*.9;const title=[],sub=[];
   for(const line of titleLines){title.push({x:pad,y,text:line,size:titleSize});y+=lineGap}
   y+=2*s;
   for(const line of subLines){sub.push({x:pad,y,text:line,size:subSize});y+=subGap}
   const headerBottom=y+5*s;
   return {width,height,scale:s,pad,x0:Math.max(42,Math.round(50*s)),x1:width-pad,y0:headerBottom+14*s,y1:height-Math.max(28*s,pad*.8),title,sub,titleSize,subSize,isExport}
  }
  return {width,height,scale:1,pad:0,x0:40,x1:width-12,y0:10,y1:height-22,title:[],sub:[],titleSize:0,subSize:0,isExport:false}
 }
 function buildSvg(opts){
  const {width,height,mode,samples,stats,colors,isExport=false,meta}=opts;
  const L=getLayout(opts);
  const xs=d=>L.x0+(d/stats.length)*(L.x1-L.x0);
  const isSlope=mode==='slope';
  const range=niceRange(stats.minH,stats.maxH,isExport?5:4,false);
  const ys=v=>L.y1-((v-range.min)/(range.max-range.min))*(L.y1-L.y0);
  const font="'IBM Plex Mono',monospace";
  const uiFont="'IBM Plex Sans','Segoe UI',sans-serif";
  const tickSize=isExport?10.5*L.scale:9;
  const parts=[];
  const svgStops=list=>list.slice().sort((a,b)=>a.pos-b.pos).map(s=>`<stop offset="${(clamp(Number(s.pos)||0,0,1)*100).toFixed(1)}%" stop-color="${escAttr(s.color)}"/>`).join('');
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"${isExport?` role="img" aria-label="${escAttr(summaryPlain(stats))}"`:' aria-hidden="true"'}>`);
  parts.push(`<defs><clipPath id="profilePlotClip"><rect x="${L.x0}" y="${L.y0}" width="${Math.max(1,L.x1-L.x0)}" height="${Math.max(1,L.y1-L.y0)}"/></clipPath>`);
  if(mode==='height'){
   const stopsSvg=svgStops(profileHeightStops());
   parts.push(`<linearGradient id="profileGrad" x1="0" y1="1" x2="0" y2="0">${stopsSvg}</linearGradient>`);
   parts.push(`<linearGradient id="profileLineGrad" x1="0" y1="1" x2="0" y2="0">${stopsSvg}</linearGradient>`)
  }else if(mode==='slope'){
   const slopeStops=profileSlopeStops();
   const maxAbs=Math.max(12,stats.maxUpPct,Math.abs(stats.maxDownPct));
   const stepN=Math.max(1,Math.floor(samples.length/56));
   const horizontal=[];
   for(let i=0;i<samples.length;i+=stepN){
    const s=samples[i];
    horizontal.push({pos:Math.min(1,s.d/stats.length),color:chartColorAt(slopeStops,clamp(Math.abs(s.slopePct)/maxAbs,0,1))})
   }
   const lastS=samples[samples.length-1];
   horizontal.push({pos:1,color:chartColorAt(slopeStops,clamp(Math.abs(lastS.slopePct)/maxAbs,0,1))});
   const stopsSvg=svgStops(horizontal);
   parts.push(`<linearGradient id="profileGrad" x1="0" y1="0" x2="1" y2="0">${stopsSvg}</linearGradient>`);
   parts.push(`<linearGradient id="profileLineGrad" x1="0" y1="0" x2="1" y2="0">${stopsSvg}</linearGradient>`)
  }
  parts.push('</defs>');
  if(isExport){
   parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${escAttr(colors.surface)}"/>`);
   for(const t of L.title)parts.push(`<text x="${t.x}" y="${t.y.toFixed(2)}" fill="${escAttr(colors.text)}" font-family="${escAttr(uiFont)}" font-size="${t.size.toFixed(2)}" font-weight="600">${xmlEscape(t.text)}</text>`);
   for(const t of L.sub)parts.push(`<text x="${t.x}" y="${t.y.toFixed(2)}" fill="${escAttr(colors.muted)}" font-family="${escAttr(font)}" font-size="${t.size.toFixed(2)}">${xmlEscape(t.text)}</text>`)
  }
  // Horizontal grid and y tick labels.
  for(const t of range.ticks){
   const yy=ys(t).toFixed(2),label=Math.round(t).toLocaleString('ru-RU')+' м';
   parts.push(`<line x1="${L.x0}" y1="${yy}" x2="${L.x1}" y2="${yy}" stroke="${escAttr(colors.border)}" stroke-opacity=".2" stroke-width="1"/>`);
   parts.push(`<text x="${L.x0-6}" y="${(Number(yy)+3).toFixed(2)}" fill="${escAttr(colors.muted)}" font-family="${escAttr(font)}" font-size="${tickSize.toFixed(2)}" text-anchor="end">${xmlEscape(label)}</text>`)
  }
  // X ticks and labels.
  const xTicks=niceTicks(0,stats.length,isExport?5:4);
  for(const t of xTicks){
   const xx=xs(t),label=fmtDist(t);
   const anchor=t<=stats.length*.02?'start':t>=stats.length*.98?'end':'middle';
   const tx=t<=stats.length*.02?L.x0:t>=stats.length*.98?L.x1:xx;
   parts.push(`<line x1="${xx.toFixed(2)}" y1="${L.y1}" x2="${xx.toFixed(2)}" y2="${L.y1+4}" stroke="${escAttr(colors.border)}" stroke-opacity=".45" stroke-width="1"/>`);
   parts.push(`<text x="${tx.toFixed(2)}" y="${(L.y1+(isExport?18*L.scale:13)).toFixed(2)}" fill="${escAttr(colors.muted)}" font-family="${escAttr(font)}" font-size="${tickSize.toFixed(2)}" text-anchor="${anchor}">${xmlEscape(label)}</text>`)
  }
  const linePath=samples.map((s,i)=>(i?'L':'M')+xs(s.d).toFixed(2)+','+ys(s.h).toFixed(2)).join(' ');
  const strokeW=isExport?3*L.scale:2.2;
  parts.push(`<g clip-path="url(#profilePlotClip)">`);
  if(mode==='height'||isSlope){
   const base=L.y1,area=linePath+` L ${L.x1.toFixed(2)},${base.toFixed(2)} L ${L.x0.toFixed(2)},${base.toFixed(2)} Z`;
   parts.push(`<path d="${area}" fill="url(#profileGrad)" fill-opacity=".34"/>`);
   parts.push(`<path d="${linePath}" fill="none" stroke="url(#profileLineGrad)" stroke-width="${strokeW.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"/>`)
  }else{
   parts.push(`<path d="${linePath}" fill="none" stroke="${escAttr(profileMonoColor())}" stroke-width="${strokeW.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"/>`)
  }
  parts.push('</g>');
  // Max markers.
  const markerSize=isExport?11*L.scale:9;
  const halo=`paint-order="stroke" stroke="${escAttr(colors.surface)}" stroke-width="${(isExport?3.5:3)}" stroke-linejoin="round"`;
  const dotR=isExport?4.5*L.scale:3.3;
  function marker(s,color,label,preferAbove){
   const xx=xs(s.d),yy=ys(s.h);
   const right=xx<L.x0+(L.x1-L.x0)*.72;
   const tx=clamp(xx+(right?5:-5),L.x0+2,L.x1-2),anchor=right?'start':'end';
   let ty=preferAbove?yy-8:yy+markerSize+4;
   if(ty<L.y0+markerSize)ty=L.y0+markerSize+2;
   if(ty>L.y1-2)ty=L.y1-3;
   parts.push(`<circle cx="${xx.toFixed(2)}" cy="${yy.toFixed(2)}" r="${dotR.toFixed(2)}" fill="${escAttr(color)}" stroke="${escAttr(colors.surface)}" stroke-width="1.5"/>`);
   parts.push(`<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" fill="${escAttr(color)}" font-family="${escAttr(font)}" font-size="${markerSize.toFixed(2)}" font-weight="600" text-anchor="${anchor}" ${halo}>${xmlEscape(label)}</text>`)
  }
  if(mode==='height'){
   marker(samples[stats.maxIndex],colors.accent,'макс. '+Math.round(stats.maxH).toLocaleString('ru-RU')+' м',true)
  }else if(isSlope){
   if(stats.maxUpPct>.05)marker(samples[stats.maxUpIndex],colors.accent,'↑ '+fmtPct(stats.maxUpPct)+' · '+fmtDeg(stats.maxUpDeg),true);
   if(stats.maxDownPct<-.05)marker(samples[stats.maxDownIndex],colors.water,'↓ '+fmtPct(stats.maxDownPct)+' · '+fmtDeg(stats.maxDownDeg),false)
  }
  if(!isExport){
   parts.push(`<line id="profileCross" x1="0" y1="${L.y0.toFixed(2)}" x2="0" y2="${L.y1.toFixed(2)}" stroke="${escAttr(colors.water)}" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/>`);
   parts.push(`<circle id="profileCrossDot" cx="0" cy="0" r="3.7" fill="${escAttr(isSlope?colors.accent:colors.water)}" stroke="${escAttr(colors.surface)}" stroke-width="1.5" visibility="hidden"/>`)
  }
  parts.push('</svg>');
  return parts.join('')
 }
 function exportSize(ratio){
  const w=Math.max(1,ratio.w),h=Math.max(1,ratio.h);
  if(w>=h)return {W:1600,H:Math.max(240,Math.round(1600*h/w))};
  return {H:1600,W:Math.max(240,Math.round(1600*w/h))}
 }
 function panelSvg(){
  const colors=themeColors();
  const width=Math.max(260,Math.round(chartEl.clientWidth||720)),height=Math.max(116,Math.round(chartEl.clientHeight||158));
  return buildSvg({width,height,mode:state.mode,samples:state.samples,stats:state.stats,colors,isExport:false})
 }
 function buildPanelChart(){
  if(!state.stats||!state.samples){chartEl.replaceChildren();state.layout=null;hideMapMarker();return}
  const savedHover=state.hover;
  chartEl.innerHTML=panelSvg()+'<div id="profileTip" class="profileTip" role="status" hidden></div>';
  const width=Math.max(260,Math.round(chartEl.clientWidth||720)),height=Math.max(116,Math.round(chartEl.clientHeight||158));
  const L=getLayout({width,height,mode:state.mode,stats:state.stats,isExport:false});
  const range=niceRange(state.stats.minH,state.stats.maxH,4,false);
  state.layout={L,range,width,height};
  if(savedHover>=0&&savedHover<state.samples.length)setHover(savedHover);else{state.hover=-1;hideMapMarker()}
 }
 let mapMarker=null,mapMarkerEl=null;
 function hideMapMarker(){if(mapMarkerEl)mapMarkerEl.hidden=true}
 function showMapMarker(sample){
  if(!sample||!Number.isFinite(sample.lon)||!Number.isFinite(sample.lat)||typeof maplibregl==='undefined'||typeof map==='undefined'||!map){hideMapMarker();return}
  if(!mapMarkerEl){
   mapMarkerEl=document.createElement('div');
   mapMarkerEl.className='profileMapMarker';mapMarkerEl.hidden=true;mapMarkerEl.setAttribute('aria-hidden','true');
   mapMarker=new maplibregl.Marker({element:mapMarkerEl,anchor:'center'}).setLngLat([sample.lon,sample.lat]).addTo(map)
  }
  if(mapMarkerEl.parentNode!==map.getContainer())mapMarker.addTo(map);
  mapMarkerEl.hidden=false;
  mapMarker.setLngLat([sample.lon,sample.lat])
 }
 function mapValue(v){
  const {L,range}=state.layout;
  return L.y1-((v-range.min)/(range.max-range.min))*(L.y1-L.y0)
 }
 function mapDistance(d){
  const {L}=state.layout;
  return L.x0+(d/state.stats.length)*(L.x1-L.x0)
 }
 function setHover(index){
  if(!state.stats||!state.samples||!state.layout)return;
  const n=state.samples.length;
  index=clamp(Math.round(index),0,n-1);
  state.hover=index;
  const s=state.samples[index],isSlope=state.mode==='slope';
  const x=mapDistance(s.d),y=mapValue(s.h);
  const cross=chartEl.querySelector('#profileCross'),dot=chartEl.querySelector('#profileCrossDot'),tip=chartEl.querySelector('#profileTip');
  if(cross){cross.setAttribute('x1',x.toFixed(2));cross.setAttribute('x2',x.toFixed(2));cross.setAttribute('visibility','visible')}
  if(dot){dot.setAttribute('cx',x.toFixed(2));dot.setAttribute('cy',y.toFixed(2));dot.setAttribute('visibility','visible')}
  if(tip){
   tip.textContent=fmtDist(s.d)+' · '+Math.round(s.h).toLocaleString('ru-RU')+' м · '+fmtPct(s.slopePct)+' ('+fmtDeg(s.slopeDeg)+')';
   tip.hidden=false;
   const {width,height}=state.layout;
   tip.style.left=clamp(x,78,width-78)+'px';
   tip.style.top=clamp(y-10,28,height-6)+'px'
  }
  chartEl.setAttribute('aria-label',fmtDist(s.d)+', высота '+Math.round(s.h)+' м, уклон '+fmtPct(s.slopePct)+' ('+fmtDeg(s.slopeDeg)+')');
  showMapMarker(s)
 }
 function clearHover(){
  state.hover=-1;
  const cross=chartEl.querySelector('#profileCross'),dot=chartEl.querySelector('#profileCrossDot'),tip=chartEl.querySelector('#profileTip');
  if(cross)cross.setAttribute('visibility','hidden');
  if(dot)dot.setAttribute('visibility','hidden');
  if(tip)tip.hidden=true;
  hideMapMarker()
 }
 function renderHeader(){
  titleEl.textContent=state.title||'Профиль';
  const modeLabel=MODES[state.mode].label;
  subtitleEl.textContent=state.stats?modeLabel+' · '+fmtDist(state.stats.length):state.loading?'Высоты рельефа':'Профиль';
  for(const b of panel.querySelectorAll('[data-profile-mode]')){
   const on=b.dataset.profileMode===state.mode;
   b.setAttribute('aria-pressed',String(on));b.classList.toggle('on',on);b.disabled=!state.stats&&!state.loading
  }
  exportBtn.disabled=!state.stats||state.loading
 }
 function renderSummary(){
  summaryEl.replaceChildren();
  if(state.stats)summaryEl.append(...summaryHtml(state.stats));
  else summaryEl.textContent=state.loading?(state.statusText||'Загрузка высот рельефа…'):state.error?'Нет данных профиля':'';
 }
 function renderStatus(){
  statusEl.replaceChildren();
  if(state.loading){
   statusEl.hidden=false;statusEl.className='profileStatus';
   const span=document.createElement('span');span.textContent=state.statusText||'Загрузка высот рельефа…';statusEl.append(span)
  }else if(state.error){
   statusEl.hidden=false;statusEl.className='profileStatus is-error';
   const span=document.createElement('span');span.textContent=state.error;
   const retry=document.createElement('button');retry.type='button';retry.textContent='Повторить';retry.onclick=()=>{if(state.visible)recompute()};
   statusEl.append(span,retry)
  }else{statusEl.hidden=true;statusEl.replaceChildren()}
  chartEl.hidden=!state.stats||state.loading||!!state.error
 }
 function renderAll(){
  renderHeader();renderSummary();renderStatus();
  if(state.stats)buildPanelChart();else{chartEl.replaceChildren();state.layout=null;hideMapMarker()}
  renderModeRatios()
 }
 function cancelRequest(){
  if(state.controller){state.controller.abort();state.controller=null}
 }
 function recompute(){
  if(!state.visible||!state.coords.length)return;
  cancelRequest();
  const serial=++state.serial,ctrl=new AbortController();
  state.controller=ctrl;state.loading=true;state.awaitingData=false;state.error='';state.statusText='Загрузка высот рельефа…';
  state.samples=null;state.stats=null;state.hover=-1;hideMapMarker();
  renderAll();
  computeProfile(state.coords,ctrl.signal,(done,total)=>{
   if(serial!==state.serial)return;
   state.statusText='Загрузка высот рельефа… '+(total?done+'/'+total:'');
   renderSummary();renderStatus()
  }).then(result=>{
   if(serial!==state.serial||!state.visible)return;
   state.samples=result.samples;state.stats=result.stats;state.loading=false;state.error='';state.statusText='';
   state.controller=null;renderAll();
   if(typeof logEvent==='function')logEvent('info','profile','Профиль построен',{kind:state.kind,samples:result.samples.length});
   emit()
  }).catch(err=>{
   if(serial!==state.serial||!state.visible)return;
   if(err&&err.name==='AbortError')return;
   state.loading=false;state.controller=null;state.samples=null;state.stats=null;
   state.error=err&&err.message==='too-short'?'Линия слишком короткая для профиля':'Не удалось получить высоты рельефа. Проверьте соединение с интернетом.';
   renderAll()
  })
 }
 // Separate from emit() so compute progress does not drive checkbox sync.
 function emit(){
  try{avgEmit()}catch{}
 }
 function open(source,key,data){
  if(!data||!Array.isArray(data.coords)||data.coords.length<2)return false;
  const coords=cleanCoords(data.coords);
  if(coords.length<2)return false;
  const title=String(data.title||'Профиль').slice(0,120),kind=String(data.kind||'line');
  const same=state.visible&&state.source===source&&state.key===String(key);
  const coordsChanged=!same||!sameCoords(state.coords,coords)||state.kind!==kind;
  state.source=source;state.key=String(key);state.title=title;state.kind=kind;state.coords=coords;
  const wasVisible=state.visible;
  state.visible=true;panel.hidden=false;document.body.classList.add('has-profile');
  if(!same){state.error='';state.samples=null;state.stats=null;state.hover=-1}
  if(coordsChanged||!state.samples&&!state.loading&&!state.error||state.error)recompute();
  else{renderHeader();renderSummary();renderStatus();buildPanelChart();renderModeRatios()}
  if(!wasVisible||!same)emit();
  updateProfileHeight();
  return true
 }
 function update(source,key,data){
  if(!state.visible||state.source!==source||state.key!==String(key))return false;
  if(!data||!Array.isArray(data.coords)||data.coords.length<2){hide(source,key);return false}
  const coords=cleanCoords(data.coords);
  if(coords.length<2){hide(source,key);return false}
  const title=String(data.title||'Профиль').slice(0,120),kind=String(data.kind||state.kind||'line');
  const coordsChanged=!sameCoords(state.coords,coords)||state.kind!==kind;
  state.coords=coords;state.title=title;state.kind=kind;
  if(coordsChanged){recompute()}
  else if(state.awaitingData){state.awaitingData=false;recompute()}
  else if(!state.loading){renderHeader();renderSummary();if(state.stats)buildPanelChart()}
  return true
 }
 function loading(source,key,title){
  if(!state.visible||state.source!==source||state.key!==String(key))return false;
  cancelRequest();state.serial++;
  state.loading=true;state.awaitingData=true;state.error='';state.statusText=title||'Загрузка высот рельефа…';
  state.samples=null;state.stats=null;state.hover=-1;hideMapMarker();
  renderHeader();renderSummary();renderStatus();chartEl.replaceChildren();state.layout=null;renderModeRatios();
  return true
 }
 function hide(source,key){
  if(!state.visible)return true;
  if(source&&state.source!==source)return false;
  if(key!=null&&state.key!==String(key))return false;
  cancelRequest();state.serial++;
  state.visible=false;state.loading=false;state.awaitingData=false;state.error='';state.samples=null;state.stats=null;state.hover=-1;state.layout=null;
  state.source='';state.key='';state.coords=[];
  panel.hidden=true;document.body.classList.remove('has-profile');
  closeExportMenu();chartEl.replaceChildren();clearHover();
  updateProfileHeight();emit();
  return true
 }
 function active(source,key){
  return state.visible&&(!source||state.source===source)&&(key==null||state.key===String(key))
 }
 function applyPanelPosition(){
  if(!state.pos||!state.visible)return;
  const w=panel.offsetWidth||0,h=panel.offsetHeight||0;
  const left=clamp(state.pos.left,8,Math.max(8,innerWidth-w-8));
  const top=clamp(state.pos.top,36,Math.max(36,innerHeight-h-8));
  state.pos={left,top};
  panel.style.left=left+'px';panel.style.top=top+'px';panel.style.right='auto';panel.style.bottom='auto';panel.style.transform='none'
 }
 function updateProfileHeight(){
  if(!state.visible)return;
  const h=panel.offsetHeight;
  if(h>0)document.documentElement.style.setProperty('--profile-h',h+'px');
  if(state.pos)applyPanelPosition()
 }

 // ---------- Export ----------
 function renderExportMenu(){
  if(!exportMenu)return;
  for(const b of exportMenu.querySelectorAll('[data-profile-format]'))b.setAttribute('aria-pressed',String(b.dataset.profileFormat===state.format));
  for(const b of exportMenu.querySelectorAll('[data-profile-ratio]')){
   const r=parseRatio(b.dataset.profileRatio);
   b.setAttribute('aria-pressed',String(!!r&&r.w===state.ratio.w&&r.h===state.ratio.h))
  }
  if(downloadBtn)downloadBtn.disabled=!state.stats||state.loading||state.exporting;
  if(exportBtn)exportBtn.disabled=!state.stats||state.loading
 }
 function renderModeRatios(){renderExportMenu()}
 function closeExportMenu(){
  if(!state.exportOpen)return;
  state.exportOpen=false;if(exportMenu)exportMenu.hidden=true;if(exportBtn)exportBtn.setAttribute('aria-expanded','false');
  if(ratioWInput)ratioWInput.value=String(state.ratio.w);
  if(ratioHInput)ratioHInput.value=String(state.ratio.h)
 }
 function toggleExportMenu(){
  if(!state.stats||state.loading)return;
  state.exportOpen=!state.exportOpen;
  if(exportMenu)exportMenu.hidden=!state.exportOpen;
  if(exportBtn)exportBtn.setAttribute('aria-expanded',String(state.exportOpen));
  if(state.exportOpen){
   if(ratioWInput)ratioWInput.value=String(state.ratio.w);
   if(ratioHInput)ratioHInput.value=String(state.ratio.h);
   renderExportMenu()
  }
 }
 function setMode(next){
  if(!MODES[next]||state.mode===next)return;
  state.mode=next;
  try{localStorage.setItem('geo.profileMode',next)}catch{}
  renderAll();if(state.hover>=0)setHover(state.hover);
  updateProfileHeight()
 }
 function setRatio(w,h){
  w=Number(w);h=Number(h);
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||w>99||h<1||h>99)return false;
  if(w/h>4||h/w>4)return false;
  state.ratio={w,h};
  try{localStorage.setItem('geo.profileAspect',w+':'+h)}catch{}
  if(ratioWInput)ratioWInput.value=String(w);
  if(ratioHInput)ratioHInput.value=String(h);
  renderExportMenu();return true
 }
 function exportSvg(){
  const {W,H}=exportSize(state.ratio),colors=themeColors();
  return buildSvg({width:W,height:H,mode:state.mode,samples:state.samples,stats:state.stats,colors,isExport:true,meta:{title:state.title||'Профиль'}})
 }
 function buildHtml(svg,W){
  const colors=themeColors(),title=xmlEscape(state.title||'Профиль');
  return '<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
   +'<title>'+title+' — профиль</title><style>html,body{margin:0;background:'+colors.bg+';color:'+colors.text+";font-family:'IBM Plex Sans','Segoe UI',sans-serif}"
   +'main{max-width:'+W+'px;margin:0 auto;padding:20px}figure{margin:0}svg{display:block;width:100%;height:auto;border-radius:12px}</style></head>'
   +'<body><main><figure>'+svg+'</figure></main></body></html>'
 }
 async function svgToPng(svg,W,H){
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  try{
   const img=new Image();
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('svg'));img.src=url});
   const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
   const ctx=canvas.getContext('2d');
   if(!ctx)throw Error('canvas');
   ctx.drawImage(img,0,0,W,H);
   return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('png')),'image/png'))
  }finally{URL.revokeObjectURL(url)}
 }
 async function doExport(){
  if(!state.stats||!state.samples||state.loading||state.exporting)return;
  const fmt=state.format,{W,H}=exportSize(state.ratio);
  const ext=fmt,fileName='geoloom-profile-'+safeSlug(state.title)+'-'+state.mode+'-'+state.ratio.w+'x'+state.ratio.h+'.'+ext;
  state.exporting=true;renderExportMenu();
  try{
   const svg=exportSvg();
   if(fmt==='svg')downloadBlob(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),fileName);
   else if(fmt==='html')downloadBlob(new Blob([buildHtml(svg,W)],{type:'text/html;charset=utf-8'}),fileName);
   else downloadBlob(await svgToPng(svg,W,H),fileName);
   if(typeof notify==='function')notify('Профиль экспортирован: '+fileName,'profile');
   closeExportMenu()
  }catch{
   if(typeof notify==='function')notify('Не удалось экспортировать профиль','profile')
  }finally{state.exporting=false;renderExportMenu()}
 }

 // ---------- UI wiring ----------
 function setupUI(){
  const glyph=panel.querySelector('.profileGlyph');
  if(glyph)glyph.append(icon('profile'));
  for(const b of panel.querySelectorAll('[data-profile-mode]')){
   b.append(icon(MODES[b.dataset.profileMode].icon));
   b.onclick=()=>setMode(b.dataset.profileMode)
  }
  exportBtn.append(icon('export'));closeBtn.append(icon('cross'));
  const colorsBtn=$('profileColors');
  if(colorsBtn){colorsBtn.append(icon('palette'));colorsBtn.onclick=()=>{if(typeof ColorLibrary!=='undefined')ColorLibrary.open('profile')}}
  exportBtn.onclick=toggleExportMenu;
  closeBtn.onclick=()=>hide();
  const commitRatio=()=>{
   const w=Number(ratioWInput.value),h=Number(ratioHInput.value);
   if(w===state.ratio.w&&h===state.ratio.h)return true;
   if(!setRatio(w,h)){
    if(typeof notify==='function'&&(w/h>4||h/w>4||w<1||h<1||w>99||h>99))notify('Соотношение сторон — от 1:4 до 4:1');
    ratioWInput.value=String(state.ratio.w);ratioHInput.value=String(state.ratio.h);return false
   }
   return true
  };
  downloadBtn.onclick=()=>{if(commitRatio())doExport()};
  for(const b of exportMenu.querySelectorAll('[data-profile-format]'))b.onclick=()=>{if(['png','svg','html'].includes(b.dataset.profileFormat)){state.format=b.dataset.profileFormat;renderExportMenu()}};
  for(const b of exportMenu.querySelectorAll('[data-profile-ratio]')){
   b.onclick=()=>{const r=parseRatio(b.dataset.profileRatio);if(r)setRatio(r.w,r.h)}
  }
  ratioWInput.onkeydown=ratioHInput.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commitRatio()}};
  document.addEventListener('pointerdown',e=>{
   if(!state.exportOpen)return;
   if(exportMenu.contains(e.target)||exportBtn.contains(e.target))return;
   closeExportMenu()
  },true);
  document.addEventListener('keydown',e=>{
   if(e.key!=='Escape')return;
   if(state.exportOpen){e.preventDefault();e.stopPropagation();closeExportMenu();exportBtn.focus();return}
   if(state.visible&&panel.contains(document.activeElement)){e.preventDefault();e.stopPropagation();hide()}
  },true);
  chartEl.addEventListener('pointermove',e=>{
   if(!state.samples||!state.layout)return;
   const rect=chartEl.getBoundingClientRect(),L=state.layout.L;
   const x=clamp(e.clientX-rect.left,L.x0,L.x1),f=(x-L.x0)/Math.max(1,L.x1-L.x0);
   setHover(f*(state.samples.length-1))
  });
  chartEl.addEventListener('pointerdown',e=>{
   if(!state.samples||!state.layout)return;
   const rect=chartEl.getBoundingClientRect(),L=state.layout.L;
   const x=clamp(e.clientX-rect.left,L.x0,L.x1),f=(x-L.x0)/Math.max(1,L.x1-L.x0);
   setHover(f*(state.samples.length-1))
  });
  chartEl.addEventListener('pointerleave',()=>{if(state.hover>=0)clearHover()});
  chartEl.addEventListener('blur',()=>{if(state.hover>=0)clearHover()});
  chartEl.addEventListener('keydown',e=>{
   if(!state.samples||!state.layout)return;
   const n=state.samples.length,step=Math.max(1,Math.round(n/50));
   let next=state.hover;
   if(e.key==='ArrowLeft')next=(state.hover<0?n-1:state.hover-step);
   else if(e.key==='ArrowRight')next=(state.hover<0?0:state.hover+step);
   else if(e.key==='Home')next=0;
   else if(e.key==='End')next=n-1;
   else return;
   e.preventDefault();setHover(clamp(next,0,n-1))
  });
  if(headEl){
   headEl.title='Перетащите панель за шапку';
   headEl.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('button,input,a,select,textarea'))return;
    e.preventDefault();
    const rect=panel.getBoundingClientRect();
    state.pos={left:rect.left,top:rect.top};applyPanelPosition();
    const id=e.pointerId,startX=e.clientX,startY=e.clientY,startLeft=rect.left,startTop=rect.top;
    headEl.classList.add('dragging');
    try{headEl.setPointerCapture(id)}catch{}
    const move=ev=>{if(ev.pointerId!==id)return;state.pos={left:startLeft+ev.clientX-startX,top:startTop+ev.clientY-startY};applyPanelPosition()};
    const end=ev=>{
     if(ev.pointerId!==id)return;
     headEl.classList.remove('dragging');
     headEl.removeEventListener('pointermove',move);headEl.removeEventListener('pointerup',end);headEl.removeEventListener('pointercancel',end);
     try{if(headEl.hasPointerCapture(id))headEl.releasePointerCapture(id)}catch{}
    };
    headEl.addEventListener('pointermove',move);headEl.addEventListener('pointerup',end);headEl.addEventListener('pointercancel',end)
   })
  }
  window.addEventListener('resize',()=>{if(state.visible&&state.pos)applyPanelPosition()});
  if(typeof ResizeObserver!=='undefined'){
   new ResizeObserver(()=>{
    if(!state.visible)return;
    updateProfileHeight();
    if(state.stats)buildPanelChart()
   }).observe(chartEl);
   new ResizeObserver(()=>{if(state.visible)updateProfileHeight()}).observe(panel)
  }
  if(typeof MutationObserver!=='undefined')new MutationObserver(()=>{
   if(state.visible&&state.stats)buildPanelChart()
  }).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  document.addEventListener('colorlibrarychange',()=>{if(state.visible&&state.stats)buildPanelChart()});
  renderExportMenu()
 }
 setupUI();
 return {open,update,loading,hide,active,computeProfile}
})();
