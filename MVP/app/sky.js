const skyCanvas=$('sky');
const radSky=Math.PI/180;
// MapLibre XYZ = east at Greenwich, north, Greenwich. Convert to mean
// equatorial axes of date, then undo IAU 1976 precession for the J2000 atlas.
function equatorialFrame(days){
 const T=days/36525,arcsec=radSky/3600;
 const gmst=280.46061837+360.98564736629*days+T*T*(.000387933-T/38710000);
 const zeta=T*(2306.2181+T*(.30188+.017998*T))*arcsec;
 const z=T*(2306.2181+T*(1.09468+.018203*T))*arcsec;
 const theta=T*(2004.3109-T*(.42665+.041833*T))*arcsec;
 const a=(gmst%360)*radSky-z,c=Math.cos(a),s=Math.sin(a);
 const ct=Math.cos(theta),st=Math.sin(theta),cz=Math.cos(zeta),sz=Math.sin(zeta);
 return ([east,north,zero])=>{
  const x=zero*c-east*s,y=zero*s+east*c,b=ct*x+st*north;
  return [cz*b+sz*y,cz*y-sz*b,ct*north-st*x]
 }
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
uniform float uStars;
uniform sampler2D uTex;uniform vec3 uF,uR,uU;uniform vec2 uRes;
out vec4 outColor;
const float PI=3.141592653589793;
void main(){
 vec2 p=gl_FragCoord.xy/uRes*2.0-1.0;
 vec3 d=normalize(uF+p.x*uR+p.y*uU);
 // Equatorial J2000 -> galactic. NASA panorama has l=0 at center, east left.
 vec3 g=vec3(dot(d,vec3(-0.05487556,-0.87343709,-0.48383502)),
             dot(d,vec3( 0.49410943,-0.44482963, 0.74698224)),
             dot(d,vec3(-0.86766615,-0.19807637, 0.45598378)));
 float rho=length(g.xy);
 float lon=rho<1e-7?0.0:atan(g.y,g.x);
 vec2 uv=vec2(0.5-lon/(2.0*PI),atan(rho,g.z)/PI);
 // Angular pixel footprint stays finite at the poles and across the longitude seam.
 float pixel=max(length(dFdx(d)),length(dFdy(d)));
 float width=float(textureSize(uTex,0).x);
 float lod=max(0.0,log2(pixel*width/(2.0*PI)));
 // Average along longitude only, preserving radial detail near either pole.
 float span=pixel/(2.0*PI*max(rho,pixel));
 int taps=int(clamp(ceil(span*width/exp2(lod)-0.25),1.0,12.0));
 vec3 color=vec3(0.0);
 for(int i=0;i<taps;i++){
  float du=((float(i)+0.5)/float(taps)-0.5)*span;
  color+=textureLod(uTex,uv+vec2(du,0.0),lod).rgb;
 }
 color*=(width>=8192.0?1.6:1.0)/float(taps);
 // Keep faint stars below the daylight background before the brightest ones.
 float bright=smoothstep(.15,1.,max(color.r,max(color.g,color.b)));
 float gain=mix(uStars*uStars,uStars,bright);
 outColor=vec4(min(color,vec3(1.))*gain,1.0);}`;
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
 try{
  const prog=gl.createProgram();
  gl.attachShader(prog,compile(gl.VERTEX_SHADER,vs));
  gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,fs));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  skyProg=prog
 }catch(error){console.error(error);gl=null;skyLoading=false;return}
 for(const k of ['uF','uR','uU','uRes','uTex','uStars'])skyU[k]=gl.getUniformLocation(skyProg,k);
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 loadSkyTexture()
}
let skyDetail;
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
 img.onerror=()=>{
  if(typeof logIssue==='function')logIssue('resource','Не удалось загрузить текстуру звёзд: '+img.src,null,{url:img.src});
  if(skyImg===img)skyImg=null
 };
 skyDetail=options.graphicsQuality;
 img.src=options.graphicsQuality==='high'&&gl.getParameter(gl.MAX_TEXTURE_SIZE)>=8192?'data/sky/stars8k.jpg':'data/sky/stars.jpg'
}
function releaseSkyTexture(){
 if(skyImg){skyImg.onload=null;skyImg.src='';skyImg=null}
 if(gl&&skyTex)gl.deleteTexture(skyTex);
 skyTex=null;skyReady=false
}

function skyCamera(){
 const virtual=typeof lookSkyBasis==='function'?lookSkyBasis():null;
 if(virtual)return virtual;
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
// Log height follows the zoom scale. The separate daylight pass already
// covers the stars completely below 18 km.
function stellarGain(heightMeters){
 if(!Number(options.airQuality))return 1;
 const km=Math.max(18,heightMeters/1000);
 const t=Math.min(1,Math.log(km/18)/Math.log(360/18));
 return t*t*(3-2*t)
}
function drawSky(c){
 if(!gl||!skyReady||!c)return;
 gl.viewport(0,0,skyCanvas.width,skyCanvas.height);
 gl.useProgram(skyProg);
 const days=Date.now()/86400000-10957.5;
 const rotate=equatorialFrame(days);
 for(const axis of ['F','R','U'])gl.uniform3fv(skyU['u'+axis],rotate(c[axis]));
 gl.uniform1f(skyU.uStars,stellarGain(cameraAltitude()));
 gl.uniform2f(skyU.uRes,skyCanvas.width,skyCanvas.height);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,skyTex);gl.uniform1i(skyU.uTex,0);
 gl.drawArrays(gl.TRIANGLES,0,3)
}
let spaceOn=true,skyCovered=false,skyFrame=0,skyDims=[0,0],skyLast=0;
function resizeSky(){
 const dpr=Math.min(devicePixelRatio||1,graphicsPreset().skyDpr);
 if(skyCanvas.width===Math.round(innerWidth*dpr)&&skyCanvas.height===Math.round(innerHeight*dpr))return;
 skyCanvas.width=Math.max(1,Math.round(innerWidth*dpr));
 skyCanvas.height=Math.max(1,Math.round(innerHeight*dpr))
}
function showSky(on){
 skyCanvas.style.display=on?'':'none'
}
function updateSky(){
 if(!spaceOn||document.hidden)return;
 const w=innerWidth,h=innerHeight;
 if(skyDims[0]!==w||skyDims[1]!==h){skyDims=[w,h];resizeSky()}
 const virtual=typeof lookSkyBasis==='function'&&lookSkyBasis();
 const diameter=512*Math.pow(2,map.getZoom())/Math.PI;
 const cover=!virtual&&diameter>Math.hypot(w,h)*1.02&&
  [[0,0],[w,0],[0,h],[w,h]].every(([x,y])=>map.transform.isPointOnMapSurface(new maplibregl.Point(x,y)));
 if(cover){
  if(!skyCovered){skyCovered=true;showSky(false)}
  return
 }
 skyCovered=false;showSky(true)
 // Preserve geometric coverage for navigation. Skip stellar rendering
 // behind the opaque daytime atmosphere without hiding the horizon.
 if(!virtual&&Number(options.airQuality)>0&&cameraAltitude()<18000)return;
 const cam=skyCamera();
 if(cam)drawSky(cam)
 skyLast=performance.now()
}
function queueSky(){
 if(!spaceOn||skyFrame||document.hidden)return;
 const moving=map.isMoving();
 // Avoid stepping through the fade at the terrain throttle rate.
 const height=moving&&Number(options.airQuality)>0?cameraAltitude():0;
 const fading=height>=18000&&height<360000;
 const gap=moving&&!fading?(map.terrain||map.getZoom()>12?80:33):0;
 if(moving&&performance.now()-skyLast<gap){
  skyFrame=requestAnimationFrame(()=>{skyFrame=0;queueSky()});
  return
 }
 skyFrame=requestAnimationFrame(()=>{skyFrame=0;updateSky()})
}
map.on('moveend',()=>{skyLast=0;queueSky()});
function syncSpace(){
 syncAtmosphere();
 const wasSpace=spaceOn;
 spaceOn=preferences.space!==false;
 if(wasSpace!==spaceOn&&typeof logEvent==='function')logEvent('info','sky','Ночное небо '+(spaceOn?'включено':'выключено'),{enabled:spaceOn});
 for(const el of document.querySelectorAll('[data-scene="space"]'))el.checked=spaceOn;
 document.body.classList.toggle('space',spaceOn);
 skyCanvas.hidden=!spaceOn;
 if(!spaceOn){skyCovered=false;showSky(false);releaseSkyTexture();return}
 if(skyDetail!==options.graphicsQuality)releaseSkyTexture();
 if(!gl)initSky();else loadSkyTexture();
 skyDims=[innerWidth,innerHeight];resizeSky();updateSky()
}
map.on('rotate',queueSky);map.on('move',queueSky);
window.addEventListener('resize',queueSky);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueSky()});
setInterval(()=>{if(!spaceOn||skyCovered||document.hidden)return;queueSky()},2000);
syncSpace();
