// Transparent foreground above MapLibre, using its globe camera in Earth radii.
const syncAtmosphere=(()=>{
 const canvas=$('air'),source=$('cloudMode'),status=$('cloudStatus');
 let ctx,program,texture,uniforms,dirty=true,mode='',level=0,request,loaded='',refresh;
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
 uniform int sampleCount;
 uniform float extinction0;
 uniform float opacity;
 uniform sampler2D clouds;
 uniform highp sampler2D terrainDepth;
 uniform vec2 depthProjection;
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
  bool high=steps==24;
  // Shared optical top, independent of quality. Distances use Earth radii.
  const float radius=1.+90./6371.;
  float nearView=1.-smoothstep(.012,.11,length(eye)-1.);
  if((mid<=0.0&&nearView==0.)||b>radius+foot){result=vec4(0);return;}
  float mask=0.0;
  if(opacity>0.0&&b<cloudR+foot){
   float density=textureGrad(clouds,uv,dx,dy).r;
   mask=opacity*smoothstep(0.035,0.96,density)*(1.0-smoothstep(cloudR-foot*.5,cloudR+foot*.5,b));
  }
  vec3 rgb=vec3(.97,.985,1.0)*mask;
  float haze=0.0;
  if(steps>0){
   vec3 tint=vec3(0);
   if(nearView<1.&&mid>0.){
    // Integrate an exponentially thinning shell up to the ground or far limb.
    float outer=sqrt(max(0.0,radius*radius-b*b));
    float end=b<1.0?-sqrt(1.0-b*b):outer;
    float start=max(-mid,-outer);
    vec3 light=normalize(normalize(U)-.85*normalize(R)-.48*F);
    float sun=dot(tangent,light);
    float depth=0.,aerosol=0.,lit=0.;
    for(int i=0;i<sampleCount;i++){
     // Concentrate samples near the surface on rays hitting the disk.
     vec2 edges=(vec2(float(i))+vec2(0.,1.))/float(sampleCount);
     if(b<1.)edges*=2.-edges;
     float x=mix(start,end,(edges.x+edges.y)*.5);
     float ds=(edges.y-edges.x)*(end-start)*6371.;
     float h=max(0.,sqrt(b*b+x*x)-1.)*6371.;
     float column=exp(-h/8.)*ds;
     depth+=column;
     if(high){
      float illumination=smoothstep(-.4,.95,sun+x*dot(ray,light));
      lit+=column*illumination;
      aerosol+=exp(-h/2.5)*illumination*ds;
     }
    }
    // Fade distant air into the atlas imagery, which already includes haze.
    float daylight=high?lit/max(depth,1e-6):.5;
    float optical=depth*(.0012+.0016*daylight)+aerosol*.0015;
    haze=1.-exp(-optical);
    vec3 blue=mix(vec3(.07,.20,.53),vec3(.23,.48,.86),daylight);
    vec3 lower=mix(vec3(.32,.54,.87),vec3(.72,.83,.97),daylight);
    tint=mix(blue,lower,smoothstep(.15,.80,haze));
   }
   if(nearView>0.){
    // Integrate in km from the camera to the first terrain hit or top of air.
    float disc=1.-b*b;
    float distanceKm=mid>0.&&disc>=0.?max(0.,mid-sqrt(disc))*6371.:1e5;
    if(depthProjection.y>0.){
     // MapLibre terrainDepth packs clip z/w in base 256 into RGBA8.
     vec4 packedDepth=texture(terrainDepth,p*.5+.5);
     // The packed channels are multiples of 1/256 stored as UNORM8.
     // Recover the high bit lost to rounding, otherwise distant terrain
     // appears hundreds of km too close when z approaches one.
     vec4 digits=packedDepth*255.+step(vec4(.5),packedDepth);
     float z=dot(digits,vec4(1./16777216.,1./65536.,1./256.,1.))/256.;
     if(z>0.){
      float terrainKm=depthProjection.y/(max(1e-7,depthProjection.x-z)*dot(ray,F));
      float altitudeKm=(length(eye)-1.)*6371.;
      // Fade the elevation correction to zero before the depth pass ends.
      float weight=1.-smoothstep(20.,75.,altitudeKm);
      if(distanceKm<1e5)distanceKm=mix(distanceKm,terrainKm,weight);
      else if(terrainKm<mid*6371.)distanceKm=mix((mid+sqrt(max(0.,radius*radius-b*b)))*6371.,terrainKm,weight);
     }
    }
    float halfChord=sqrt(max(0.,radius*radius-b*b));
    float entry=max(0.,mid-halfChord)*6371.;
    float exitKm=min(distanceKm,(mid+halfChord)*6371.);
    float span=max(0.,exitKm-entry);
    float transmittance=1.;
    vec3 incoming=vec3(0);
    float shine=pow(max(0.,dot(ray,normalize(F-.48*normalize(R)+.2*normalize(U)))),12.);
    // Quadratic spacing resolves the denser end of long paths.
    bool descending=mid*6371.>(entry+exitKm)*.5;
    for(int i=0;i<sampleCount;i++){
     float u=float(i)/float(sampleCount),v=float(i+1)/float(sampleCount);
     float t0=descending?u*(2.-u):u*u,t1=descending?v*(2.-v):v*v;
     float t=entry+span*(t0+t1)*.5;
     float h=max(0.,(length(eye+ray*(t/6371.))-1.)*6371.);
     float molecular=.0075*exp(-h/8.);
     float dust=(extinction0-.0075)*exp(-h/2.5);
     float extinction=molecular+dust;
     float absorbed=1.-exp(-extinction*span*(t1-t0));
     vec3 air=mix(vec3(.16,.36,.74),vec3(.45,.65,.94),exp(-h/6.));
     vec3 mist=vec3(.60,.755,.95)+shine*vec3(.105,.075,.035);
     vec3 source=mix(air,mist,dust/max(1e-8,dust+molecular));
     incoming+=transmittance*absorbed*source;
     transmittance*=1.-absorbed;
    }
    float lowHaze=1.-transmittance;
    incoming=mix(incoming,vec3(.63,.81,.985)*lowHaze,smoothstep(.55,1.,lowHaze)*(.66+.19*shine));
    // Use one daylight color on both sides of the skyline. Only dense
    // haze on distant terrain should approach the color of the sky.
    float altitudeKm=max(0.,(length(eye)-1.)*6371.);
    float horizon=sqrt(max(0.,dot(eye,eye)-1.));
    float angle=(horizon-mid)/length(eye);
    float elevation=max(0.,angle);
    vec3 daylight=mix(vec3(.09,.34,.81),vec3(.59,.805,.99),exp(-elevation*8.25));
    daylight+=vec3(0.,.019,.044)*smoothstep(0.,.07,elevation)*(1.-smoothstep(.07,.20,elevation));
    float band=1.-smoothstep(.0,.085,abs(angle));
    float distant=smoothstep(.55,.98,lowHaze);
    float skyWeight=distanceKm>=1e5 ? .73 : 0.;
    float matchWeight=mix(skyWeight,.96,band*distant);
    incoming=mix(incoming,daylight*lowHaze,matchWeight*(1.-smoothstep(6.,28.,altitudeKm)));
    // From above the lower atmosphere, keep the pale grazing band
    // narrow and let the thicker air below it retain its blue color.
    float upper=smoothstep(8.,50.,altitudeKm);
    float limb=exp(-abs(angle)*32.);
    vec3 aerial=mix(vec3(.32,.54,.88),vec3(.61,.79,.99),limb);
    float skySide=smoothstep(.0,.034,angle);
    aerial=mix(aerial,vec3(.10,.30,.79),skySide);
    incoming=mix(incoming,aerial*lowHaze,upper*(.78+.18*distant));
    if(distanceKm>=1e5){
     float day=1.-smoothstep(18.,85.,altitudeKm);
     daylight*=1.-.84*smoothstep(5.,68.,altitudeKm);
     incoming+=transmittance*day*daylight;
     lowHaze+=transmittance*day;
    }
    float blend=mix(haze,lowHaze,nearView);
    tint=mix(tint*haze,incoming,nearView)/max(blend,1e-6);
    haze=blend;
   }
   rgb=mix(rgb,tint,haze);
  }
  result=vec4(rgb,haze+mask*(1.0-haze));
 }`;
 function compileAir(ctx){
  const program=ctx.createProgram();
  for(const [type,code] of [[ctx.VERTEX_SHADER,vertex],[ctx.FRAGMENT_SHADER,fragment]]){
   const shader=ctx.createShader(type);
   ctx.shaderSource(shader,code);ctx.compileShader(shader);
   if(!ctx.getShaderParameter(shader,ctx.COMPILE_STATUS))throw Error(ctx.getShaderInfoLog(shader));
   ctx.attachShader(program,shader);ctx.deleteShader(shader)
  }
  ctx.linkProgram(program);
  if(!ctx.getProgramParameter(program,ctx.LINK_STATUS))throw Error(ctx.getProgramInfoLog(program));
  const uniforms={};
  for(const name of ['F','R','U','eye','steps','sampleCount','extinction0','opacity','terrainDepth','depthProjection'])uniforms[name]=ctx.getUniformLocation(program,name);
  return {program,uniforms}
 }
 // Sample the renderer's depth texture directly on the GPU. Keep the
 // standalone globe pass as a fallback while terrain is loading.
 const samples=[0,3,15,24],preview=[0,3,5,7];
 let moving=false,settle;
 function setQuality(gpu,u){
  gpu.uniform1i(u.steps,samples[level]);
  gpu.uniform1i(u.sampleCount,(moving?preview:samples)[level]);
  // Beer-Lambert: 2% contrast remains after the selected sea-level distance.
  gpu.uniform1f(u.extinction0,-Math.log(.02)/(Number(options.visibilityKm)||50))
 }
 let terrainPass,usingDepth=false;
 function depthTexture(){
  return level&&cameraAltitude()<76000&&map.terrain?._fboDepthTexture?.texture
 }
 mapReady.then(()=>map.addLayer({
  id:'air-volume',type:'custom',renderingMode:'2d',
  onAdd(){terrainPass=null},
  onRemove(_,gpu){if(terrainPass)gpu.deleteProgram(terrainPass.program);terrainPass=null},
  render(gpu){
   if(typeof lookSkyBasis==='function'&&lookSkyBasis())return;
   const depth=depthTexture();
   if(usingDepth!==!!depth){usingDepth=!!depth;dirty=true}
   if(!depth)return;
   const cam=skyCamera();
   if(!cam)return;
   if(!terrainPass){terrainPass=compileAir(gpu);dirty=true}
   const {program,uniforms:u}=terrainPass;
   const t=map.transform,m=t.modelViewProjectionMatrix;
   const along=k=>cam.F.reduce((v,x,i)=>v+x*m[k+4*i],0);
   // Convert clip z/w to axial distance in km, then correct for ray angle in GLSL.
   const scale=along(3);
   const projection=t.projectionMatrix;
   gpu.useProgram(program);
   gpu.activeTexture(gpu.TEXTURE0);gpu.bindTexture(gpu.TEXTURE_2D,depth);
   gpu.uniform2f(u.depthProjection,along(2)/scale,-projection[14]*6371/scale);
   for(const axis of ['F','R','U'])gpu.uniform3fv(u[axis],cam[axis]);
   gpu.uniform3fv(u.eye,t.cameraPosition);
   setQuality(gpu,u);
   gpu.drawArrays(gpu.TRIANGLES,0,3);
  }
 }));
 function init(){
  ctx=canvas.getContext('webgl2',{alpha:true,depth:false,antialias:false});
  if(!ctx)return;
  ({program,uniforms}=compileAir(ctx));
  texture=ctx.createTexture();ctx.bindTexture(ctx.TEXTURE_2D,texture);
  ctx.texParameteri(ctx.TEXTURE_2D,ctx.TEXTURE_WRAP_T,ctx.CLAMP_TO_EDGE);
  ctx.texImage2D(ctx.TEXTURE_2D,0,ctx.R8,1,1,0,ctx.RED,ctx.UNSIGNED_BYTE,new Uint8Array(1))
 }
 const cloudFloorKm=80,cloudFadeStartKm=500;
 function draw(){
  dirty=false;
  if(document.hidden)return;
  const virtual=typeof lookSkyBasis==='function'&&lookSkyBasis();
  const cam=(level||mode!=='off')&&skyCamera();
  const eye=cam&&map.transform.cameraPosition;
  const km=eye?cameraAltitude()/1000:0;
  canvas.hidden=!cam||(!level&&km<=cloudFloorKm)||!!(!virtual&&terrainPass&&depthTexture());
  if(canvas.hidden)return;
  if(!ctx)init();
  if(!ctx)return;
  if(mode!=='off'&&!loaded&&!request&&!refresh&&km>cloudFloorKm)load(mode);
  const scale=Math.min(devicePixelRatio||1,[1,.65,1.5,2][level]);
  const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  ctx.viewport(0,0,w,h);ctx.useProgram(program);
  for(const axis of ['F','R','U'])ctx.uniform3fv(uniforms[axis],cam[axis]);
  ctx.uniform3fv(uniforms.eye,eye);
  setQuality(ctx,uniforms);
  const fade=Math.min(1,Math.max(0,(km-cloudFloorKm)/(cloudFadeStartKm-cloudFloorKm)));
  ctx.uniform1f(uniforms.opacity,loaded ? .88*fade*fade*(3-2*fade) : 0);
  ctx.drawArrays(ctx.TRIANGLES,0,3)
 }
 // MapLibre advances easeTo and drag inertia inside its own animation frame.
 // Draw with that frame's camera before compositing the two canvases.
 map.on('render',()=>{if(dirty)draw()});
 function queue(){dirty=true;map.triggerRepaint()}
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

 source.onchange=()=>{preferences.cloudMode=source.value;applyLayers()};
 map.on('move',()=>{
  moving=true;clearTimeout(settle);
  settle=setTimeout(()=>{moving=false;queue()},160);
  if(!usingDepth)dirty=true
 });
 map.on('moveend',()=>{dirty=true});
 window.addEventListener('atmosphere-refresh',queue);
 window.addEventListener('resize',queue);document.addEventListener('visibilitychange',queue);
 return ()=>{
  level=[0,1,2,3].includes(Number(options.airQuality))?Number(options.airQuality):2;
  const next=['off','local','live'].includes(preferences.cloudMode)?preferences.cloudMode:'local';
  if(next!==mode){
   reset();mode=source.value=next;
   note(mode==='live'?'Спутниковая карта · обновление каждые 3 ч':'')
  }
  queue()
 }
})();
