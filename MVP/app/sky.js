const skyCanvas=$('sky');
const earthKm=6371.0088,moonRadius=1737.4/earthKm,radSky=Math.PI/180;
// J2000 days. MapLibre axes are east at Greenwich, north, Greenwich.
// Rotate Earth-fixed vectors to equatorial XYZ using Greenwich sidereal time.
function equatorialFrame(days){
 const angle=(280.46061837+360.98564736629*days)*radSky;
 const c=Math.cos(angle),s=Math.sin(angle);
 return ([east,north,zero])=>[zero*c-east*s,zero*s+east*c,north]
}
// Leading lunar terms from https://www.aa.quae.nl/en/reken/hemelpositie.html
function moonPosition(days){
 const anomaly=(134.963+13.064993*days)*radSky;
 const lon=(218.316+13.176396*days+6.289*Math.sin(anomaly))*radSky;
 const lat=5.128*radSky*Math.sin((93.272+13.229350*days)*radSky);
 const r=(385001-20905*Math.cos(anomaly))/earthKm;
 const x=r*Math.cos(lat)*Math.cos(lon),y=r*Math.cos(lat)*Math.sin(lon),z=r*Math.sin(lat);
 const tilt=23.4393*radSky;
 return [x,y*Math.cos(tilt)-z*Math.sin(tilt),y*Math.sin(tilt)+z*Math.cos(tilt)]
}
let moonTexture=null;
function loadMoon(){
 const context=gl,tex=moonTexture=gl.createTexture(),img=new Image();
 gl.bindTexture(gl.TEXTURE_2D,tex);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([160,160,160,255]));
 img.onload=()=>{
  if(gl!==context||moonTexture!==tex)return;
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);
  gl.generateMipmap(gl.TEXTURE_2D);
  queueSky()
 };
 img.src='data/sky/moon.jpg'
}
let gl=null,skyProg=null,skyTex=null,skyReady=false,skyU={},skyLoading=false,skyImg=null,skyListeners=false;
function initSky(){
 if(gl||skyLoading)return;
 skyLoading=true;
 gl=skyCanvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance'});
 if(!gl){skyLoading=false;return}
 if(!skyListeners){
  skyListeners=true;
  skyCanvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gl=null;moonTexture=null;skyTex=null;skyProg=null;skyReady=false;skyLoading=false});
  skyCanvas.addEventListener('webglcontextrestored',()=>{if(spaceOn)initSky()});
 }
 const vs=`#version 300 es
layout(location=0) in vec2 aPos;
void main(){gl_Position=vec4(aPos,0.0,1.0);}`;
 const fs=`#version 300 es
precision highp float;
uniform sampler2D uTex;uniform vec3 uF,uR,uU;uniform vec2 uRes;uniform sampler2D uMoon;
uniform vec3 uCenter,uNear;
uniform float uRadius;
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
 // Closest point on the camera ray, in Earth radii.
 float t=dot(d,uCenter);
 vec3 offset=(t*d-uCenter)/uRadius;
 float dist=length(offset),aa=pixel*t/uRadius;
 if(t>0.0 && dist<1.0+0.5*aa){
  vec3 n=normalize(offset-d*sqrt(max(0.0,1.0-dist*dist)));
  vec3 east=normalize(cross(vec3(0,0,1),uNear));
  vec3 north=cross(uNear,east);
  vec2 st=vec2(0.5+atan(dot(n,east),dot(n,uNear))/(2.0*PI),
               0.5-asin(clamp(dot(n,north),-1.0,1.0))/PI);
  float level=log2(aa*float(textureSize(uMoon,0).x)/(2.0*PI));
  vec3 moon=textureLod(uMoon,st,max(0.0,level)).rgb;
  moon*=0.18+0.82*max(0.0,dot(n,normalize(-d+0.45*north-0.6*east)));
  color=mix(color,moon,1.0-smoothstep(1.0-0.5*aa,1.0+0.5*aa,dist));
 }
 outColor=vec4(color,1.0);}`;
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
 try{
  const prog=gl.createProgram();
  gl.attachShader(prog,compile(gl.VERTEX_SHADER,vs));
  gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,fs));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  skyProg=prog
 }catch(error){console.error(error);gl=null;skyLoading=false;return}
 for(const k of ['uF','uR','uU','uRes','uCenter','uNear','uRadius','uMoon','uTex'])skyU[k]=gl.getUniformLocation(skyProg,k);
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 loadSkyTexture()
}
function loadSkyTexture(){
 if(!gl||skyTex||skyImg)return;
 loadMoon();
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
 if(gl&&moonTexture)gl.deleteTexture(moonTexture);
 moonTexture=null;skyTex=null;skyReady=false
}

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
 const days=Date.now()/86400000-10957.5;
 const rotate=equatorialFrame(days),camera=rotate(map.transform.cameraPosition);
 const moon=moonPosition(days);
 for(const axis of ['F','R','U'])gl.uniform3fv(skyU['u'+axis],rotate(c[axis]));
 gl.uniform3fv(skyU.uCenter,moon.map((x,i)=>x-camera[i]));
 gl.uniform3fv(skyU.uNear,moon.map(x=>-x/Math.hypot(...moon)));
 gl.uniform1f(skyU.uRadius,moonRadius);
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,moonTexture);gl.uniform1i(skyU.uMoon,1);
 gl.uniform2f(skyU.uRes,skyCanvas.width,skyCanvas.height);
 gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,skyTex);gl.uniform1i(skyU.uTex,0);
 gl.drawArrays(gl.TRIANGLES,0,3)
}
let spaceOn=true,skyCovered=false,skyFrame=0,skyDims=[0,0],skyLast=0;
function resizeSky(){
 const dpr=Math.min(devicePixelRatio||1,1.5);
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
 const diameter=512*Math.pow(2,map.getZoom())/Math.PI;
 const cover=diameter>Math.hypot(w,h)*1.02&&
  [[0,0],[w,0],[0,h],[w,h]].every(([x,y])=>map.transform.isPointOnMapSurface(new maplibregl.Point(x,y)));
 if(cover){
  if(!skyCovered){skyCovered=true;showSky(false)}
  return
 }
 if(skyCovered){skyCovered=false;showSky(true)}
 const cam=skyCamera();
 if(cam)drawSky(cam)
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
 skyCanvas.hidden=!spaceOn;
 if(!spaceOn){skyCovered=false;showSky(false);releaseSkyTexture();return}
 if(!gl)initSky();else loadSkyTexture();
 skyDims=[innerWidth,innerHeight];resizeSky();updateSky()
}
$('space').onchange=()=>{preferences.space=$('space').checked;applyLayers()};
map.on('rotate',queueSky);map.on('move',queueSky);
window.addEventListener('resize',queueSky);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueSky()});
setInterval(()=>{if(!spaceOn||skyCovered||document.hidden)return;queueSky()},2000);
syncSpace();
