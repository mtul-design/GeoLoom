const skyCanvas=$('sky'),moonBack=$('moonBack'),moonFront=$('moonFront');
const moonCanvases=[moonBack,moonFront];
function renderMoonSphere(img){
 if(!img.complete||!img.naturalWidth)return;
 const size=192,texCanvas=document.createElement('canvas');
 texCanvas.width=img.naturalWidth;texCanvas.height=img.naturalHeight;
 const tctx=texCanvas.getContext('2d',{willReadFrequently:true});
 tctx.drawImage(img,0,0);
 const tex=tctx.getImageData(0,0,texCanvas.width,texCanvas.height).data,tw=texCanvas.width,th=texCanvas.height;
 const L=[-0.58,0.30,0.76],lm=Math.hypot(...L),lx=L[0]/lm,ly=L[1]/lm,lz=L[2]/lm;
 const out=moonCanvases[0].getContext('2d').createImageData(size,size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const nx=(x+.5)/size*2-1,ny=-((y+.5)/size*2-1),r2=nx*nx+ny*ny,o=(y*size+x)*4;
  if(r2>=1)continue;
  const r=Math.sqrt(r2),nz=Math.sqrt(1-r2);
  const lat=Math.asin(Math.max(-1,Math.min(1,ny))),lon=Math.atan2(nx,nz);
  const u=((lon/(Math.PI*2)+.5)%1+1)%1,v=.5-lat/Math.PI;
  const tx=Math.min(tw-1,Math.max(0,Math.floor(u*tw))),ty=Math.min(th-1,Math.max(0,Math.floor(v*th))),ti=(ty*tw+tx)*4;
  const diffuse=Math.max(0,nx*lx+ny*ly+nz*lz);
  const shade=(.07+.93*diffuse)*(.9+.1*nz);
  out.data[o]=Math.min(255,tex[ti]*shade*.88);
  out.data[o+1]=Math.min(255,tex[ti+1]*shade*.87);
  out.data[o+2]=Math.min(255,tex[ti+2]*shade*.86);
  out.data[o+3]=Math.min(255,Math.max(0,(1-r)*size*.85)*255)
 }
 for(const cv of moonCanvases)cv.getContext('2d').putImageData(out,0,0)
}
const moonTex=new Image();
let moonLoaded=false;
function loadMoon(){
 if(moonLoaded)return;
 moonLoaded=true;
 moonTex.onload=()=>renderMoonSphere(moonTex);
 moonTex.src='data/sky/moon.jpg';
}

let gl=null,skyProg=null,skyTex=null,skyReady=false,skyU={},skyLoading=false,skyImg=null,skyListeners=false;
function initSky(){
 if(gl||skyLoading)return;
 skyLoading=true;
 gl=skyCanvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance'});
 if(!gl){skyLoading=false;return}
 if(!skyListeners){
  skyListeners=true;
  skyCanvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gl=null;skyTex=null;skyProg=null;skyReady=false;skyLoading=false});
  skyCanvas.addEventListener('webglcontextrestored',()=>{if(spaceOn)initSky()});
 }
 const vs=`#version 300 es
layout(location=0) in vec2 aPos;
void main(){gl_Position=vec4(aPos,0.0,1.0);}`;
 const fs=`#version 300 es
precision highp float;
uniform sampler2D uTex;uniform vec3 uF,uR,uU;uniform vec2 uRes;uniform float uLon;
out vec4 outColor;
const float PI=3.141592653589793;
void main(){
 vec2 p=gl_FragCoord.xy/uRes*2.0-1.0;
 vec3 d=normalize(uF+p.x*uR+p.y*uU);
 float lat=asin(clamp(d.y,-1.0,1.0));
 float lon=atan(d.x,d.z);
 vec2 uv=vec2(lon/(2.0*PI)+0.5+uLon,0.5-lat/PI);
 outColor=vec4(texture(uTex,uv).rgb*(textureSize(uTex,0).x>=8192?1.6:1.0),1.0);}`;
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
 try{
  const prog=gl.createProgram();
  gl.attachShader(prog,compile(gl.VERTEX_SHADER,vs));
  gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,fs));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  skyProg=prog
 }catch{gl=null;skyLoading=false;return}
 for(const k of ['uF','uR','uU','uRes','uLon','uTex'])skyU[k]=gl.getUniformLocation(skyProg,k);
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 loadSkyTexture()
}
function loadSkyTexture(){
 if(!gl||skyTex||skyImg)return;
 const img=new Image();
 skyImg=img;
 img.onload=()=>{
  if(skyImg!==img)return;
  skyImg=null;
  if(!gl||!spaceOn)return;
  skyTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,skyTex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
  gl.generateMipmap(gl.TEXTURE_2D);
  skyReady=true;skyLoading=false;if(spaceOn&&!skyCovered)updateSky()
 };
 img.onerror=()=>{if(skyImg===img)skyImg=null};
 img.src=gl.getParameter(gl.MAX_TEXTURE_SIZE)>=8192?'data/sky/stars8k.jpg':'data/sky/stars.jpg'
}
function releaseSkyTexture(){
 if(skyImg){skyImg.onload=null;skyImg.src='';skyImg=null}
 if(gl&&skyTex)gl.deleteTexture(skyTex);
 skyTex=null;skyReady=false
}
const SKY_LON=0.0;
function skyCamera(){
 const w=innerWidth,h=innerHeight,t=map.transform;
 if(!t||typeof t.getRayDirectionFromPixel!=='function'||map.getProjection?.()?.type==='mercator')return null;
 const F=t.getRayDirectionFromPixel(new maplibregl.Point(w/2,h/2));
 const Rr=t.getRayDirectionFromPixel(new maplibregl.Point(w,h/2));
 const Ut=t.getRayDirectionFromPixel(new maplibregl.Point(w/2,0));
 if(!F||!Rr||!Ut)return null;
 const df=Rr[0]*F[0]+Rr[1]*F[1]+Rr[2]*F[2],du=Ut[0]*F[0]+Ut[1]*F[1]+Ut[2]*F[2];
 if(!df||!du)return null;
 return {F,R:[Rr[0]/df-F[0],Rr[1]/df-F[1],Rr[2]/df-F[2]],U:[Ut[0]/du-F[0],Ut[1]/du-F[1],Ut[2]/du-F[2]]}
}
function drawSky(c){
 if(!gl||!skyReady||!c)return;
 gl.viewport(0,0,skyCanvas.width,skyCanvas.height);
 gl.useProgram(skyProg);
 gl.uniform3f(skyU.uF,c.F[0],c.F[1],c.F[2]);
 gl.uniform3f(skyU.uR,c.R[0],c.R[1],c.R[2]);
 gl.uniform3f(skyU.uU,c.U[0],c.U[1],c.U[2]);
 gl.uniform2f(skyU.uRes,skyCanvas.width,skyCanvas.height);
 gl.uniform1f(skyU.uLon,SKY_LON);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,skyTex);gl.uniform1i(skyU.uTex,0);
 gl.drawArrays(gl.TRIANGLES,0,3)
}
const R_EARTH=6371008.8,SIDEREAL_MONTH=27.321661*86400,MOON_R=.085,ORBIT_INC=23.44*Math.PI/180,ORBIT_NODE=2.15,MOON_PHASE=0.6;
const OB=[Math.cos(ORBIT_NODE),0,-Math.sin(ORBIT_NODE)];
const OV=[-Math.cos(ORBIT_INC)*Math.sin(ORBIT_NODE),Math.sin(ORBIT_INC),-Math.cos(ORBIT_INC)*Math.cos(ORBIT_NODE)];
function orbitRadius(){
 const r=512*Math.pow(2,map.getZoom())/(2*Math.PI);
 return Math.max(1.12,Math.min(1.45,Math.min(innerWidth,innerHeight)*.45/Math.max(1,r)))
}
function moonPosition(){
 const a=MOON_PHASE+2*Math.PI*((Date.now()/1000)%SIDEREAL_MONTH)/SIDEREAL_MONTH,orb=orbitRadius();
 const c=Math.cos(a)*orb,s=Math.sin(a)*orb;
 return [c*OB[0]+s*OV[0],c*OB[1]+s*OV[1],c*OB[2]+s*OV[2]]
}
function projectSpace(v){
 const r=Math.hypot(v[0],v[1],v[2]);
 if(!(r>0))return null;
 const lng=Math.atan2(v[0],v[2])*180/Math.PI,lat=Math.asin(Math.max(-1,Math.min(1,v[1]/r)))*180/Math.PI,alt=(r-1)*R_EARTH;
 const fake={getElevationForLngLatZoom:()=>alt,getElevationForLngLat:()=>alt};
 return map.transform.locationToScreenPoint(new maplibregl.LngLat(lng,lat),fake)
}
function updateMoon(F){
 const pos=moonPosition(),c=projectSpace(pos);
 if(!c){moonBack.style.display='none';moonFront.style.display='none';return}
 const hl=Math.hypot(pos[0],pos[2])||1,east=[pos[2]/hl,0,-pos[0]/hl];
 const p2=projectSpace([pos[0]+east[0]*MOON_R,pos[1]+east[1]*MOON_R,pos[2]+east[2]*MOON_R]);
 let rad=p2?Math.hypot(p2.x-c.x,p2.y-c.y):innerWidth*.025;
 if(!isFinite(rad)||rad<2)rad=innerWidth*.025;
 const far=F?pos[0]*F[0]+pos[1]*F[1]+pos[2]*F[2]>0:true;
 const el=far?moonBack:moonFront,other=far?moonFront:moonBack;
 other.style.display='none';
 el.style.transform='translate('+(c.x-rad).toFixed(1)+'px,'+(c.y-rad).toFixed(1)+'px)';
 el.style.width=el.style.height=(rad*2).toFixed(1)+'px';
 el.style.display=c.x+rad<0||c.x-rad>innerWidth||c.y+rad<0||c.y-rad>innerHeight?'none':'block'
}
let spaceOn=true,skyCovered=false,skyFrame=0,skyDims=[0,0],skyLast=0,moonAt=0;
function resizeSky(){
 const dpr=Math.min(devicePixelRatio||1,1.5);
 skyCanvas.width=Math.max(1,Math.round(innerWidth*dpr));
 skyCanvas.height=Math.max(1,Math.round(innerHeight*dpr))
}
function showSky(on){
 for(const el of [skyCanvas,moonBack,moonFront])el.style.display=on?'':'none'
}
function updateSky(){
 if(!spaceOn||document.hidden)return;
 const w=innerWidth,h=innerHeight;
 if(skyDims[0]!==w||skyDims[1]!==h){skyDims=[w,h];resizeSky()}
 const diameter=512*Math.pow(2,map.getZoom())/Math.PI;
 const cover=diameter>Math.hypot(w,h)*1.02&&
  [[0,0],[w,0],[0,h],[w,h]].every(([x,y])=>map.transform.isPointOnMapSurface(new maplibregl.Point(x,y)));
 if(cover){
  if(!skyCovered){skyCovered=true;showSky(false)}
  return
 }
 if(skyCovered){skyCovered=false;showSky(true)}
 const cam=skyCamera();
 if(cam){
  drawSky(cam);
  const now=performance.now();
  if(!map.isMoving()||now-moonAt>450){moonAt=now;updateMoon(cam.F)}
 }
 skyLast=performance.now()
}
function queueSky(){
 if(!spaceOn||skyFrame||document.hidden)return;
 const moving=map.isMoving(),gap=moving?(map.terrain||map.getZoom()>12?80:33):0;
 if(moving&&performance.now()-skyLast<gap){
  skyFrame=requestAnimationFrame(()=>{skyFrame=0;queueSky()});
  return
 }
 skyFrame=requestAnimationFrame(()=>{skyFrame=0;updateSky()})
}
map.on('moveend',()=>{skyLast=0;queueSky()});
function syncSpace(){
 spaceOn=preferences.space!==false;
 $('space').checked=spaceOn;
 document.body.classList.toggle('space',spaceOn);
 for(const el of [skyCanvas,moonBack,moonFront])el.hidden=!spaceOn;
 if(!spaceOn){skyCovered=false;showSky(false);releaseSkyTexture();return}
 loadMoon();
 if(!gl)initSky();else loadSkyTexture();
 skyDims=[innerWidth,innerHeight];resizeSky();updateSky()
}
$('space').onchange=()=>{preferences.space=$('space').checked;applyLayers()};
map.on('rotate',queueSky);map.on('move',queueSky);
window.addEventListener('resize',queueSky);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueSky()});
setInterval(()=>{if(!spaceOn||skyCovered||document.hidden)return;const cam=skyCamera();if(cam)updateMoon(cam.F)},2000);
syncSpace();
