// Transparent foreground above MapLibre, using its globe camera in Earth radii.
const syncAtmosphere=(()=>{
 const canvas=$('air'),quality=$('airQuality'),source=$('cloudMode'),status=$('cloudStatus');
 let ctx,program,texture,uniforms,frame=0,mode='',level=0,request,loaded='',refresh;
 const vertex=`#version 300 es
 out vec2 p;
 void main(){
  p=vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);
  gl_Position=vec4(p,0,1);
 }`;
 const fragment=`#version 300 es
 precision highp float;
 in vec2 p;
 uniform vec3 F,R,U,eye;
 uniform int steps;
 uniform float opacity;
 uniform sampler2D clouds;
 out vec4 result;
 void main(){
  vec3 ray=normalize(F+p.x*R+p.y*U);
  float mid=-dot(eye,ray);
  vec3 tangent=eye+mid*ray;
  float b=length(tangent),foot=max(fwidth(b),0.00001);
  float cloudR=1.0014;
  vec3 normal=normalize(tangent-ray*sqrt(max(0.0,cloudR*cloudR-b*b)));
  vec2 uv=vec2(0.5+atan(normal.x,normal.z)/6.2831853,
               0.5-asin(clamp(normal.y,-1.0,1.0))/3.14159265);
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=round(dx.x);dy.x-=round(dy.x);
  if(mid<=0.0||b>1.035+foot){result=vec4(0);return;}
  float mask=0.0;
  if(opacity>0.0&&b<cloudR+foot){
   float density=textureGrad(clouds,uv,dx,dy).r;
   mask=opacity*smoothstep(0.035,0.96,density)*(1.0-smoothstep(cloudR-foot*.5,cloudR+foot*.5,b));
  }
  vec3 rgb=vec3(.97,.985,1.0)*mask;
  float haze=0.0;
  if(steps>0){
   // Integrate an exponentially thinning shell up to the ground or far limb.
   float outer=sqrt(max(0.0,1.035*1.035-b*b));
   float end=b<1.0?-sqrt(1.0-b*b):outer;
   float start=max(-mid,-outer),ds=(end-start)/float(steps);
   float depth=0.0;
   for(int i=0;i<steps;i++){
    float x=start+(float(i)+.5)*ds;
    float altitude=max(0.0,sqrt(b*b+x*x)-1.0);
    depth+=exp(-altitude*140.0)*ds;
   }
   haze=1.0-exp(-depth*5.2);
   vec3 tint=mix(vec3(.12,.43,1.0),vec3(.63,.86,1.0),smoothstep(.15,.7,haze));
   rgb=mix(rgb,tint,haze);
  }
  result=vec4(rgb,haze+mask*(1.0-haze));
 }`;
 function init(){
  ctx=canvas.getContext('webgl2',{alpha:true,depth:false,antialias:false});
  if(!ctx)return;
  program=ctx.createProgram();
  for(const [type,code] of [[ctx.VERTEX_SHADER,vertex],[ctx.FRAGMENT_SHADER,fragment]]){
   const shader=ctx.createShader(type);
   ctx.shaderSource(shader,code);ctx.compileShader(shader);
   if(!ctx.getShaderParameter(shader,ctx.COMPILE_STATUS))throw Error(ctx.getShaderInfoLog(shader));
   ctx.attachShader(program,shader);ctx.deleteShader(shader)
  }
  ctx.linkProgram(program);
  if(!ctx.getProgramParameter(program,ctx.LINK_STATUS))throw Error(ctx.getProgramInfoLog(program));
  uniforms={};
  for(const name of ['F','R','U','eye','steps','opacity'])uniforms[name]=ctx.getUniformLocation(program,name);
  texture=ctx.createTexture();ctx.bindTexture(ctx.TEXTURE_2D,texture);
  ctx.texParameteri(ctx.TEXTURE_2D,ctx.TEXTURE_WRAP_T,ctx.CLAMP_TO_EDGE);
  ctx.texImage2D(ctx.TEXTURE_2D,0,ctx.R8,1,1,0,ctx.RED,ctx.UNSIGNED_BYTE,new Uint8Array(1))
 }
 function draw(){
  frame=0;
  if(document.hidden)return;
  const cam=(level||mode!=='off')&&skyCamera();
  const eye=cam&&map.transform.cameraPosition;
  const km=eye?cameraAltitude()/1000:0;
  canvas.hidden=!cam||km<=(level?80:2000);
  if(canvas.hidden)return;
  if(!ctx)init();
  if(!ctx)return;
  if(mode!=='off'&&!loaded&&!request&&!refresh&&km>2000)load(mode);
  const scale=Math.min(devicePixelRatio||1,[1,.65,1,1.5][level]);
  const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  ctx.viewport(0,0,w,h);ctx.useProgram(program);
  for(const axis of ['F','R','U'])ctx.uniform3fv(uniforms[axis],cam[axis]);
  ctx.uniform3fv(uniforms.eye,eye);
  ctx.uniform1i(uniforms.steps,[0,3,7,15][level]);
  const fade=Math.min(1,Math.max(0,(km-2000)/1000));
  ctx.uniform1f(uniforms.opacity,loaded ? .88*fade*fade*(3-2*fade) : 0);
  ctx.drawArrays(ctx.TRIANGLES,0,3)
 }
 function queue(){if(!frame)frame=requestAnimationFrame(draw)}
 function note(message){status.textContent=message;status.hidden=!message}
 function scheduleIfVisible(){
  if(document.hidden||canvas.hidden)refresh=setTimeout(scheduleIfVisible,60000);
  else load('live')
 }
 function schedule(){
  clearTimeout(refresh);
  refresh=setTimeout(scheduleIfVisible,3*3600000)
 }
 async function load(kind){
  const live=kind==='live',controller=request=new AbortController();
  const timer=setTimeout(()=>controller.abort(),20000);
  let bitmap;
  try{
   if(live)note('Загрузка спутниковой карты…');
   const size=ctx.getParameter(ctx.MAX_TEXTURE_SIZE)>=8192?8192:4096;
   const url=live?'https://clouds.matteason.co.uk/images/'+size+'x'+size/2+'/clouds.jpg':'data/sky/clouds.webp';
   const response=await fetch(url,{signal:controller.signal,credentials:'omit'});
   if(!response.ok)throw Error(response.status);
   bitmap=await createImageBitmap(await response.blob(),{resizeWidth:size,resizeHeight:size/2});
   if(request!==controller)return;
   ctx.bindTexture(ctx.TEXTURE_2D,texture);
   ctx.texImage2D(ctx.TEXTURE_2D,0,ctx.R8,ctx.RED,ctx.UNSIGNED_BYTE,bitmap);
   ctx.generateMipmap(ctx.TEXTURE_2D);
   if(ctx.getError())throw Error('Cloud texture upload');
   loaded=kind;
   note(live?'Обновление каждые 3 ч · Contains modified EUMETSAT data':mode==='live'?'Спутник недоступен · локальная карта':'');
   if(live)schedule();
   queue()
  }catch(error){
   if(request!==controller)return;
   if(live){schedule();return load('local')}
   note('Не удалось загрузить облака');
   clearTimeout(refresh);refresh=setTimeout(()=>{refresh=0;queue()},60000)
  }finally{
   bitmap?.close();clearTimeout(timer);
   if(request===controller)request=null
  }
 }
 function reset(){
  request?.abort();request=null;loaded='';clearTimeout(refresh);refresh=0;
  if(ctx)ctx.texImage2D(ctx.TEXTURE_2D,0,ctx.R8,1,1,0,ctx.RED,ctx.UNSIGNED_BYTE,new Uint8Array(1))
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ctx=null;reset()});
 canvas.addEventListener('webglcontextrestored',queue);
 quality.onchange=()=>{preferences.airQuality=Number(quality.value);applyLayers()};
 source.onchange=()=>{preferences.cloudMode=source.value;applyLayers()};
 map.on('move',queue);map.on('moveend',queue);
 window.addEventListener('resize',queue);document.addEventListener('visibilitychange',queue);
 return ()=>{
  level=[0,1,2,3].includes(preferences.airQuality)?preferences.airQuality:2;
  quality.value=String(level);
  const next=['off','local','live'].includes(preferences.cloudMode)?preferences.cloudMode:'local';
  if(next!==mode){
   reset();mode=source.value=next;
   note(mode==='live'?'Спутниковая карта · обновление каждые 3 ч':'')
  }
  queue()
 }
})();
