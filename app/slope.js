// Terrarium heights in metres. Central differences inside the tile, one-sided
// at its edges, with ground spacing corrected for Web Mercator latitude.
function slopeRaster(raw,z,y,colors){
 const {width:w,height:h,data}=raw,out=new ImageData(w,h);
 const heights=new Float32Array(w*h);
 for(let i=0;i<heights.length;i++){
  const p=i*4;
  heights[i]=data[p]*256+data[p+1]+data[p+2]/256-32768
 }
 const scale=2**z;
 for(let j=0;j<h;j++){
  const metres=40075016.686/scale/Math.cosh(Math.PI*(1-2*(y+(j+.5)/h)/scale));
  const top=Math.max(0,j-1),bottom=Math.min(h-1,j+1);
  for(let i=0;i<w;i++){
   const left=Math.max(0,i-1),right=Math.min(w-1,i+1),p=j*w+i;
   const dx=(heights[j*w+right]-heights[j*w+left])*w/(right-left);
   const dy=(heights[bottom*w+i]-heights[top*w+i])*h/(bottom-top);
   const angle=Math.atan(Math.sqrt(dx*dx+dy*dy)/metres);
   const rgb=colors[Math.round(angle*2/Math.PI*(colors.length-1))];
   out.data[4*p]=rgb>>16;out.data[4*p+1]=(rgb>>8)&255;
   out.data[4*p+2]=rgb&255;out.data[4*p+3]=data[4*p+3]
  }
 }
 return out
}
function slopeGradientId(){
 return ColorLibrary.hasGradient(preferences.slopeGradient)?preferences.slopeGradient:'profile-slope'
}
function slopeOpacity(){
 const value=preferences.slopeTransparency;
 return Number.isFinite(value)?100-Math.max(0,Math.min(100,value)):62
}
function fillSlopeOptions(){
 $('slopeOpacity').value=slopeOpacity();
 $('slopePercent').textContent=slopeOpacity()+'%';
 const select=$('slopeGradient');
 select.replaceChildren(...ColorLibrary.list().map(g=>new Option(g.name,g.id)));
 select.value=slopeGradientId();
 $('slopeRamp').style.background=ColorLibrary.gradientCss(select.value)
}
let slopeKey='',slopeRevision=0,slopeColors=[];
maplibregl.addProtocol('slope',async({url},controller)=>{
 const [,rev,z,x,y]=url.match(/^slope:\/\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/).map(Number);
 const raw=await fetchDemTile(z,x,y,controller.signal);
 controller.signal.throwIfAborted();
 if(rev!==slopeRevision)throw new DOMException('Aborted','AbortError');
 const canvas=new OffscreenCanvas(raw.width,raw.height);
 canvas.getContext('2d').putImageData(slopeRaster(raw,z,y,slopeColors),0,0);
 return {data:canvas.transferToImageBitmap()}
});
function syncSlope(){
 const dem=activeDem(),id=slopeGradientId();
 const key=preferences.slope?JSON.stringify([demSourceKey(),ColorLibrary.stops(id)]):'';
 if(key===slopeKey&&!!map.getLayer('slope')===!!key)return;
 if(map.getLayer('slope'))map.removeLayer('slope');
 if(map.getSource('slope'))map.removeSource('slope');
 slopeKey=key;slopeRevision++;
 if(!key)return;
 slopeColors=ColorLibrary.sampleColors(id,64).map(c=>parseInt(c.slice(1),16));
 map.addSource('slope',{type:'raster',tiles:['slope://'+slopeRevision+'/{z}/{x}/{y}'],
  tileSize:dem.tileSize,minzoom:Math.min(dem.maxzoom,Math.max(6,dem.minzoom??0)),maxzoom:dem.maxzoom,attribution:dem.attribution});
 map.addLayer({id:'slope',type:'raster',source:'slope',minzoom:6,
  paint:{'raster-opacity':slopeOpacity()/100,'raster-opacity-transition':{duration:0,delay:0},'raster-fade-duration':0}},layerBefore('slope'))
}
$('slopeLibrary').onclick=()=>ColorLibrary.open({gradientId:slopeGradientId()});
$('slopeOpacity').oninput=()=>{
 const value=$('slopeOpacity').valueAsNumber;
 preferences.slopeTransparency=100-value;
 $('slopePercent').textContent=value+'%';
 if(map.getLayer('slope'))map.setPaintProperty('slope','raster-opacity',value/100)
};
$('slopeOpacity').onchange=()=>saveLayerPreferences();
$('slopeGradient').onchange=()=>{
 preferences.slopeGradient=$('slopeGradient').value;
 fillSlopeOptions();applyLayers()
};
document.addEventListener('colorlibrarychange',()=>{
 if(!$('slopeOptions').hidden)fillSlopeOptions();
 if(preferences.slope&&map.style?._loaded){syncSlope();syncLayersUI()}
});
