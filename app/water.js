// Animated 0 m ocean surface drawn above the terrain, masked by OSM ocean tiles with wave strength from DEM depth.
// RGBA8 stores coverage, a 16-bit depth in quarter metres, and validity.
// Interpolate signed DEM heights at mask pixel centres, including child tiles.
function packOceanDepth(mask,dem,dx,dy,scale,size){
 const out=new Uint8Array(mask.length*4);
 const d=dem?.data,w=dem?.width,h=dem?.height;
 const elevation=k=>d[k]*256+d[k+1]+d[k+2]/256-32768;
 for(let v=0;v<size;v++){
  const y=Math.min(h-1,Math.max(0,(dy+(v+.5)/size)*h/scale-.5));
  const row=Math.floor(y),next=Math.min(h-1,row+1),fy=y-row;
  for(let u=0;u<size;u++){
   const k=v*size+u;
   if(!mask[k])continue;
   out[k*4]=mask[k];
   if(!d)continue;
   const x=Math.min(w-1,Math.max(0,(dx+(u+.5)/size)*w/scale-.5));
   const col=Math.floor(x),fx=x-col,a=4*(row*w+col),b=4*(next*w+col),step=col<w-1?4:0;
   const top=elevation(a)*(1-fx)+elevation(a+step)*fx;
   const bottom=elevation(b)*(1-fx)+elevation(b+step)*fx;
   const depth=Math.min(65535,Math.max(0,Math.round(-4*(top*(1-fy)+bottom*fy))));
   out[k*4+1]=depth>>8;out[k*4+2]=depth&255;out[k*4+3]=255
  }
 }
 return out
}
(() => {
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
 uniform highp sampler2DArray oceanMask;
 uniform vec4 maskRect;
 uniform float maskN;
 uniform float uOpacity,uTime;
 uniform float uWaveFade;
 uniform float uMacroAlt;
 out vec4 result;
 const float PI=3.14159265359;
 const float R_EARTH=6371.0;
 const float WIND=0.35;
 const int NW=11;
 // kx, ky in cycles/km: 850 m swell down to 6 m chop, stretched 3-4x along wind.
 const vec4 WAVES[11]=vec4[11](
  vec4( 0.22, 1.15, .10, .0150),
  vec4(-0.32, 1.75, .14, .0125),
  vec4( 0.60, 3.40, .22, .0100),
  vec4(-0.90, 4.60, .18, .0080),
  vec4( 1.80, 8.20, .52, .0065),
  vec4(-3.00,12.50, .40, .0050),
  vec4( 5.20,18.50, .33, .0038),
  vec4(-9.00,28.00, .25, .0028),
  vec4(15.00,44.00, .19, .0020),
  vec4(-27.0,70.00, .125,.0013),
  vec4(45.00,108.0, .080,.0009)
 );
 // High-altitude LOD swell, in screen-pixel wavelengths (12-25 px): visible only
 // where real 6-850 m waves fall below pixel resolution.
 const vec4 MACRO[5]=vec4[5](
  vec4( .052, .028, .22, .070),
  vec4(-.021, .061, .19,-.055),
  vec4( .074,-.034, .16, .045),
  vec4(-.047,-.039, .14,-.035),
  vec4( .018, .036, .12, .095)
 );
 float hashWater(vec2 x){
  vec3 p3=fract(x.xyx*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
 }
 float waterNoise(vec2 x){
  vec2 i=floor(x),f=fract(x);
  f=f*f*f*(f*(f*6.0-15.0)+10.0);
  return mix(mix(hashWater(i),hashWater(i+vec2(1,0)),f.x),
   mix(hashWater(i+vec2(0,1)),hashWater(i+vec2(1,1)),f.x),f.y)-.5;
 }
 void main(){
  vec3 ray=normalize(F+p.x*R+p.y*U);
  float r2=dot(eye,eye);
  // Transparent fragments must not count towards the visibility query.
  if(r2<=1.0)discard;
  float mid=-dot(eye,ray);
  float disc=mid*mid-(r2-1.0);
  if(disc<=0.0||mid<=0.0)discard;
  float tOcean=mid-sqrt(disc);
  if(tOcean<=0.0)discard;
  vec3 ocean=eye+ray*tOcean;
  vec3 N=normalize(ocean);
  float lat=asin(clamp(N.y,-1.0,1.0));
  float lon=atan(N.x,N.z);
  vec2 merc=vec2((lon+PI)/(2.0*PI),0.5-log(tan(PI*.25+lat*.5))/(2.0*PI));
  vec2 tc=merc*maskN;
  float tx=floor(tc.x),ty=floor(tc.y);
  float dx=mod(tx-maskRect.x+maskN,maskN),dy=ty-maskRect.y;
  if(dx<0.0||dx>=maskRect.z||dy<0.0||dy>=maskRect.w)discard;
  vec2 tileUv=fract(tc);
  int layer=int(dy*maskRect.z+dx+0.5);
  vec4 maskData=texture(oceanMask,vec3(tileUv,float(layer)));
  float water=maskData.r;
  if(water<0.35)discard;
  float depthMeters=maskData.a>.01?dot(maskData.gb,vec2(256.0,1.0))*63.75/maskData.a:0.0;
  float strength=mix(0.05,1.0,smoothstep(5.0,100.0,depthMeters));
  vec3 east=vec3(N.z,0.0,-N.x);
  east=length(east)>1e-5?normalize(east):vec3(1.0,0.0,0.0);
  vec3 north=normalize(cross(N,east));
  vec2 q=vec2(lon*cos(lat),lat)*R_EARTH;
  q=vec2(cos(WIND)*q.x+sin(WIND)*q.y,-sin(WIND)*q.x+cos(WIND)*q.y);
  float t=uTime;
  float foot=max(length(dFdx(q)),length(dFdy(q)));
  float macroPresence=smoothstep(.18,.58,foot)*uMacroAlt;
  vec2 grad=vec2(0.0);
  float crest=0.0;
  for(int i=0;i<NW;i++){
   vec2 k=WAVES[i].xy;
   float mag=length(k);
   vec2 kd=k/mag,kp=vec2(-kd.y,kd.x);
   float fi=float(i);
   float fade=1.0-smoothstep(.26,.68,foot*mag);
   if(fade==0.0)continue;
   float cw=1.35*sin(PI*2.0*dot(kp,q)*(.35+.07*fi)+fi*1.9+t*.07*(fi+1.0))
           +.75*sin(PI*2.0*(dot(kp,q)*.63+dot(kd,q)*.21)+fi*3.1-t*.11)
           +.42*sin(PI*2.0*(dot(kp,q)*1.7+dot(kd,q)*.6)+fi*4.3+t*.17);
   float packet=.50+.50*sin(PI*2.0*dot(kp,q)*(.42+.05*fi)+fi*2.3+t*.05
              +.8*sin(PI*2.0*dot(kd,q)*.37+fi*1.2-t*.04));
   float amp=WAVES[i].z*fade*packet;
   float phase=PI*2.0*(dot(k,q)-mag*WAVES[i].w*t)+fi*1.37+cw;
   float c=cos(phase),sn=sin(phase);
   grad+=amp*c*kd;
   crest+=amp*sn;
  }
  if(macroPresence>0.0){
   vec2 mq=q/max(foot,1e-4);
   vec2 mw=mq+vec2(sin(dot(mq,vec2(.021,.017))+t*.09),cos(dot(mq,vec2(-.017,.023))-t*.07))*9.0;
   for(int i=0;i<5;i++){
    vec2 k=MACRO[i].xy;
    float mag=length(k);
    vec2 kd=k/mag,kp=vec2(-kd.y,kd.x);
    float fi=float(i);
    float packet=.55+.45*sin(PI*2.0*dot(kp,mw)*(.07+.012*fi)+fi*2.1+t*.05*(fi+1.0));
    float mod=.75+.25*sin(PI*2.0*(dot(kp,mw)*.13+dot(kd,mw)*.09)+fi*1.7-t*.04);
    float amp=MACRO[i].z*packet*mod*macroPresence*3.6;
    float phase=PI*2.0*(dot(k,mw)-MACRO[i].w*t)+fi*1.3;
    grad+=amp*cos(phase)*kd;
    crest+=amp*sin(phase)*.6;
   }
  }
  grad*=.58*(.4+.6*strength);
  vec3 Nw=normalize(N-(east*grad.x+north*grad.y));
  vec3 V=-ray;
  float NdV=max(dot(Nw,V),0.0);
  float fres=0.025+0.975*pow(1.0-NdV,5.0);
  vec3 sun=normalize(east*.45+north*.38+N*.80);
  vec3 Rd=reflect(ray,Nw);
  float sunDot=max(dot(Rd,sun),0.0);
  float spec=pow(sunDot,180.0)*(1.0-0.35*clamp(macroPresence,0.0,1.0));
  float sheen=pow(sunDot,16.0)*.20;
  vec3 sky=mix(vec3(.16,.32,.50),vec3(.62,.80,.95),clamp(dot(Rd,N)*.5+.5,0.0,1.0));
  float diff=clamp(dot(Nw,sun),0.0,1.0);
  vec3 deep=mix(vec3(.008,.050,.115),vec3(.035,.150,.255),smoothstep(.25,.95,diff));
  vec3 col=deep+sky*fres*.85+vec3(1.0,.96,.86)*(spec*.85+sheen);
  col+=vec3(.10,.18,.23)*clamp(crest*.6,0.0,1.0);
  col+=vec3(.08,.14,.20)*clamp(crest*.8,0.0,1.0);
  // World-anchored variation fades before its wavelength falls below a pixel.
  vec2 patchCoord=(N.xz+N.y*vec2(.31,.73))*R_EARTH;
  float noise=waterNoise(patchCoord*.45+vec2(t*.012,0.0))*(1.0-smoothstep(.35,1.4,foot))
   +.45*waterNoise(patchCoord*2.7-vec2(0.0,t*.025))*(1.0-smoothstep(.05,.25,foot));
  col*=1.0+.12*noise;
  col+=vec3(.012,.065,.07)*(1.0-smoothstep(15.,650.,depthMeters))*maskData.a;
  float alpha=clamp(uOpacity*(1.0+(1.0-uOpacity)*(fres*.7+spec*.6)),0.0,1.0)*smoothstep(.35,.7,water)*strength*uWaveFade;
  result=vec4(col*alpha,alpha);
 }`;
 const MASK_SIZE=512,MAX_LAYERS=30;
 let program=null,frame=0,lastTrigger=0;
 let maskKey='',maskSpec=null,maskReady=false;
 let pendingKey='',pendingSpec=null,pendingLoading=false,pendingUpload=null,pendingAbort=null,requestSerial=0,nextMaskCheck=0;
 const maskCache=new Map(),decoder=new TextDecoder();
 function compileWater(gpu){
  const p=gpu.createProgram();
  for(const [type,src] of [[gpu.VERTEX_SHADER,vertex],[gpu.FRAGMENT_SHADER,fragment]]){
   const sh=gpu.createShader(type);
   gpu.shaderSource(sh,src);gpu.compileShader(sh);
   if(!gpu.getShaderParameter(sh,gpu.COMPILE_STATUS))throw Error(gpu.getShaderInfoLog(sh));
   gpu.attachShader(p,sh);gpu.deleteShader(sh)
  }
  gpu.linkProgram(p);
  if(!gpu.getProgramParameter(p,gpu.LINK_STATUS))throw Error(gpu.getProgramInfoLog(p));
  const uniforms={};
  for(const name of ['F','R','U','eye','oceanMask','maskRect','maskN','uOpacity','uTime','uWaveFade','uMacroAlt'])uniforms[name]=gpu.getUniformLocation(p,name);
  const tex=gpu.createTexture();
  gpu.bindTexture(gpu.TEXTURE_2D_ARRAY,tex);
  gpu.texParameteri(gpu.TEXTURE_2D_ARRAY,gpu.TEXTURE_MIN_FILTER,gpu.LINEAR);
  gpu.texParameteri(gpu.TEXTURE_2D_ARRAY,gpu.TEXTURE_MAG_FILTER,gpu.LINEAR);
  gpu.texParameteri(gpu.TEXTURE_2D_ARRAY,gpu.TEXTURE_WRAP_S,gpu.CLAMP_TO_EDGE);
  gpu.texParameteri(gpu.TEXTURE_2D_ARRAY,gpu.TEXTURE_WRAP_T,gpu.CLAMP_TO_EDGE);
  gpu.texImage3D(gpu.TEXTURE_2D_ARRAY,0,gpu.RGBA8,MASK_SIZE,MASK_SIZE,MAX_LAYERS,0,gpu.RGBA,gpu.UNSIGNED_BYTE,null);
  return {program:p,uniforms,texture:tex}
 }
 function readVarint(buf,pos){
  let v=0,mul=1;
  while(true){
   const b=buf[pos++];
   v+=(b&127)*mul;
   if(!(b&128))return [v,pos];
   mul*=128
  }
 }
 function eachField(buf,cb){
  let pos=0;
  while(pos<buf.length){
   let v;[v,pos]=readVarint(buf,pos);
   const field=Math.floor(v/8),wire=v&7;
   if(wire===0){let val;[val,pos]=readVarint(buf,pos);cb(field,val)}
   else if(wire===1)pos+=8;
   else if(wire===2){let len;[len,pos]=readVarint(buf,pos);cb(field,buf.subarray(pos,pos+len));pos+=len}
   else if(wire===5)pos+=4;
   else break
  }
 }
 const unzig=v=>(v&1)?-(v+1)/2:v/2;
 function mvtOceanMask(tile){
  let extent=4096;const layers=[];
  eachField(tile,(f,v)=>{
   if(f!==3)return;
   let name='',ext=4096;const feats=[];
   eachField(v,(lf,lv)=>{
    if(lf===1)name=decoder.decode(lv);
    else if(lf===2)feats.push(lv);
    else if(lf===5)ext=lv
   });
   if(name==='ocean'){layers.push(...feats);extent=ext}
  });
  const canvas=new OffscreenCanvas(MASK_SIZE,MASK_SIZE),ctx=canvas.getContext('2d');
  ctx.fillStyle='#000';ctx.fillRect(0,0,MASK_SIZE,MASK_SIZE);
  const scale=MASK_SIZE/extent,path=new Path2D();
  for(const feat of layers){
   let type=0,geom=null;
   eachField(feat,(ff,fv)=>{
    if(ff===3)type=fv;
    else if(ff===4)geom=fv
   });
   if(type!==3||!geom)continue;
   let i=0,px=0,py=0;
   while(i<geom.length){
    let cmd;[cmd,i]=readVarint(geom,i);
    const id=cmd&7,count=Math.floor(cmd/8);
    if(id===1||id===2){
     for(let k=0;k<count;k++){
      let dx,dy;[dx,i]=readVarint(geom,i);[dy,i]=readVarint(geom,i);
      px+=unzig(dx);py+=unzig(dy);
      if(id===1&&k===0)path.moveTo(px*scale,py*scale);
      else path.lineTo(px*scale,py*scale)
     }
    }else if(id===7)path.closePath();
    else break
   }
  }
  ctx.fillStyle='#fff';ctx.fill(path,'evenodd');
  const d=ctx.getImageData(0,0,MASK_SIZE,MASK_SIZE).data;
  const out=new Uint8Array(MASK_SIZE*MASK_SIZE);
  for(let i=0,j=0;i<out.length;i++,j+=4)out[i]=d[j];
  return out
 }
 async function fetchOceanMask(z,x,y,signal){
  const res=await fetch(`https://vector.openstreetmap.org/shortbread_v1/${z}/${x}/${y}.mvt`,{signal});
  if(!res.ok)throw Error('OSM ocean HTTP '+res.status);
  let buf=new Uint8Array(await res.arrayBuffer());
  if(buf.length>2&&buf[0]===31&&buf[1]===139){
   const stream=new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
   buf=new Uint8Array(await new Response(stream).arrayBuffer())
  }
  return mvtOceanMask(buf)
 }
 const latTile=(lat,z)=>{const r=lat*Math.PI/180;return (1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*2**z};
 const lonTile=(lon,z)=>(lon+180)/360*2**z;
 function maskBounds(z){
  const b=map.getBounds?.();
  if(!b)return null;
  let west=b.getWest(),east=b.getEast(),south=b.getSouth(),north=b.getNorth();
  const c=map.getCenter().lng;
  const dW=((west-c+540)%360)-180,dE=((east-c+540)%360)-180;
  if(dE<=dW||dE-dW>=359)return null;
  const n=2**z;
  const x0=Math.floor(lonTile(c+dW,z)),x1=Math.floor(lonTile(c+dE,z));
  const y0=Math.max(0,Math.floor(latTile(Math.min(85.05,north),z)));
  const y1=Math.min(n-1,Math.floor(latTile(Math.max(-85.05,south),z)));
  return {x0,x1,y0,y1,cols:x1-x0+1,rows:y1-y0+1,n}
 }
 let retryAfter=Infinity,retryTimer=0,retryDelay=500;
 function cancelRetry(){
  clearTimeout(retryTimer);retryTimer=0
 }
 // A static view with no visible water has no animation clock. Wake it
 // once when a failed mask or incomplete depth can be retried.
 function retryMask(delay){
  cancelRetry();
  retryTimer=setTimeout(()=>{
   retryTimer=0;nextMaskCheck=0;retryAfter=0;
   if(!document.hidden&&oceanSurfaceEnabled())map.triggerRepaint()
  },delay)
 }
 function requestMask(){
  const zoom=map.getZoom();
  if(zoom<4)return;
  let spec=null;
  for(let z=Math.max(4,Math.min(14,Math.floor(zoom)));z>=4;z--){
   const b=maskBounds(z);
   if(!b)continue;
   if(b.cols*b.rows<=MAX_LAYERS){spec={z,...b};break}
  }
  if(!spec)return;
  const key=demIndex+':'+spec.z+':'+((spec.x0%spec.n)+spec.n)%spec.n+':'+spec.y0+':'+spec.cols+':'+spec.rows;
  if(key===maskKey&&maskReady&&performance.now()<retryAfter){
   if(Number.isFinite(retryAfter)&&!retryTimer)retryMask(retryAfter-performance.now());
   if(pendingLoading||pendingUpload){
    pendingAbort?.abort();pendingAbort=null;pendingLoading=false;pendingKey='';pendingSpec=null;pendingUpload=null;requestSerial++;
   }
   return
  }
  if((pendingLoading||pendingUpload)&&key===pendingKey)return;
  cancelRetry();pendingAbort?.abort();
  const ctrl=pendingAbort=new AbortController(),serial=++requestSerial;
  const tiles=[];
  pendingKey=key;pendingSpec=spec;pendingLoading=true;pendingUpload=null;
  let retry=false;
  const tasks=[];
  for(let row=0;row<spec.rows;row++){
   for(let col=0;col<spec.cols;col++){
    const x=((spec.x0+col)%spec.n+spec.n)%spec.n,y=spec.y0+row;
    const ckey=demIndex+':'+spec.z+'/'+x+'/'+y;
    let data=maskCache.get(ckey);
    const layer=row*spec.cols+col;
    if(data){
     maskCache.delete(ckey);maskCache.set(ckey,data);
     tiles.push({layer,data});continue
    }
    tasks.push((async()=>{
     const waterMask=await fetchOceanMask(spec.z,x,y,ctrl.signal);
     if(ctrl.signal.aborted)return;
     const depthZ=Math.min(spec.z,activeDem().maxzoom),scale=2**(spec.z-depthZ);
     const px=Math.floor(x/scale),py=Math.floor(y/scale),dx=x-px*scale,dy=y-py*scale;
     let dem=null;
      if(waterMask.some(Boolean))
     try{dem=await fetchDemTile(depthZ,px,py,ctrl.signal)}catch{if(ctrl.signal.aborted)throw Error('Aborted')}
     if(ctrl.signal.aborted)return;
     const packed=packOceanDepth(waterMask,dem,dx,dy,scale,MASK_SIZE);
     if((!dem&&waterMask.some(Boolean))||dem?.marineFallback){
      retry=true
     }else{
      maskCache.set(ckey,packed);
      if(maskCache.size>16)maskCache.delete(maskCache.keys().next().value)
     }
     tiles.push({layer,data:packed})
    })())
   }
  }
  Promise.all(tasks).then(()=>{
   if(ctrl.signal.aborted||serial!==requestSerial)return;
   retryDelay=500;
   retryAfter=retry?performance.now()+60000:Infinity;
   if(retry)retryMask(60000);
   pendingLoading=false;pendingUpload=tiles;pendingAbort=null;map.triggerRepaint()
  }).catch(()=>{
   if(ctrl.signal.aborted||serial!==requestSerial)return;
   pendingLoading=false;pendingKey='';pendingSpec=null;pendingUpload=null;pendingAbort=null;
   ctrl.abort();
   nextMaskCheck=performance.now()+retryDelay;
   retryMask(retryDelay);
   retryDelay=Math.min(30000,retryDelay*2)
  })
 }
 const WAVE_ALT_EDGE=1050000,WAVE_ALT_START=1000000,WAVE_ALT_FULL=150000,WAVE_ALT_MIN_FADE=.55;
 const WAVE_MACRO_MIN_ALT=70000,WAVE_MACRO_FULL_ALT=130000;
 function macroAltitude(alt){
  const t=Math.min(1,Math.max(0,(alt-WAVE_MACRO_MIN_ALT)/(WAVE_MACRO_FULL_ALT-WAVE_MACRO_MIN_ALT)));
  return t*t*(3-2*t)
 }
 function waveAltitudeFade(alt){
  if(!Number.isFinite(alt)||alt>=WAVE_ALT_EDGE)return 0;
  if(alt>=WAVE_ALT_START)return WAVE_ALT_MIN_FADE*(WAVE_ALT_EDGE-alt)/(WAVE_ALT_EDGE-WAVE_ALT_START);
  const t=Math.min(1,Math.max(0,(WAVE_ALT_START-alt)/(WAVE_ALT_START-WAVE_ALT_FULL))),s=t*t*(3-2*t);
  return WAVE_ALT_MIN_FADE+(1-WAVE_ALT_MIN_FADE)*s
 }
 let wet=false;
 // A tile can include coastline entirely outside the viewport. Test the actual
 // draw once per stationary view, without reading pixels or waiting for the GPU.
 let query=null,viewKey='',visible=null;
 function resetVisibility(gpu){
  if(query&&gpu)gpu.deleteQuery(query);
  query=null;viewKey='';visible=null
 }
 function checkVisibility(gpu,cam){
  if(map.isMoving()){
   if(viewKey)resetVisibility(gpu);
   return
  }
  const key=[gpu.drawingBufferWidth,gpu.drawingBufferHeight,...map.transform.cameraPosition,
   ...cam.F,...cam.R,...cam.U].join(',');
  if(key!==viewKey){resetVisibility(gpu);viewKey=key}
  if(query&&gpu.getQueryParameter(query,gpu.QUERY_RESULT_AVAILABLE)){
   const samples=gpu.getQueryParameter(query,gpu.QUERY_RESULT);
   visible=samples!==0&&samples!==false;
   gpu.deleteQuery(query);query=null
  }
 }
 function oceanSurfaceEnabled(){
  return typeof preferences!=='undefined'&&preferences.terrain&&preferences.oceanSurface!==false&&preferences.oceanOpacity!==0&&cameraAltitude()>0
 }
 const layer={
  id:'water-surface',type:'custom',renderingMode:'2d',
  onAdd(){program=null},
  onRemove(_,gpu){
   cancelRetry();resetVisibility(gpu);
   if(program){gpu.deleteTexture(program.texture);gpu.deleteProgram(program.program)}
   program=null
  },
  render(gpu){
   if(typeof lookSkyBasis==='function'&&lookSkyBasis())return;
   if(!oceanSurfaceEnabled())return;
   const alt=cameraAltitude();
   const fade=waveAltitudeFade(alt);
   if(fade<=0)return;
   if(pendingUpload){
    resetVisibility(gpu);
    if(!program)program=compileWater(gpu);
    gpu.activeTexture(gpu.TEXTURE0);gpu.bindTexture(gpu.TEXTURE_2D_ARRAY,program.texture);
    for(const {layer,data} of pendingUpload)
     gpu.texSubImage3D(gpu.TEXTURE_2D_ARRAY,0,0,0,layer,MASK_SIZE,MASK_SIZE,1,gpu.RGBA,gpu.UNSIGNED_BYTE,data);
    const wasWet=wet;
    wet=pendingUpload.some(({data})=>data.some((v,i)=>!(i&3)&&v));
    if(wasWet!==wet&&typeof logEvent==='function')logEvent('debug','water','Маска воды обновлена: '+(wet?'есть океан':'только суша'),{wet,layers:pendingUpload.length});
    maskSpec=pendingSpec;maskKey=pendingKey;maskReady=true;
    pendingUpload=null;pendingSpec=null;pendingKey=''
   }
   const now=performance.now();
   if(now>=nextMaskCheck){
    nextMaskCheck=now+250;
    if(!map.isMoving())requestMask()
   }
   if(!maskReady||!wet)return;
   const cam=skyCamera();
   if(!cam)return;
   checkVisibility(gpu,cam);
   if(visible===false)return;
   if(!program)program=compileWater(gpu);
   const u=program.uniforms;
   gpu.useProgram(program.program);
   gpu.activeTexture(gpu.TEXTURE0);gpu.bindTexture(gpu.TEXTURE_2D_ARRAY,program.texture);
   gpu.uniform1i(u.oceanMask,0);
   gpu.uniform4f(u.maskRect,((maskSpec.x0%maskSpec.n)+maskSpec.n)%maskSpec.n,maskSpec.y0,maskSpec.cols,maskSpec.rows);
   gpu.uniform1f(u.maskN,maskSpec.n);
   for(const axis of ['F','R','U'])gpu.uniform3fv(u[axis],cam[axis]);
   gpu.uniform3fv(u.eye,map.transform.cameraPosition);
   gpu.uniform1f(u.uTime,(performance.now()/1000)%1200);
   gpu.uniform1f(u.uWaveFade,fade);
   gpu.uniform1f(u.uOpacity,Number.isFinite(preferences.oceanOpacity)?Math.min(1,Math.max(0,preferences.oceanOpacity/100)):.55);
   gpu.uniform1f(u.uMacroAlt,macroAltitude(alt));
   gpu.disable(gpu.DEPTH_TEST);
   gpu.enable(gpu.BLEND);
   gpu.blendFunc(gpu.ONE,gpu.ONE_MINUS_SRC_ALPHA);
   const target=gpu.ANY_SAMPLES_PASSED;
   const probe=viewKey&&visible===null&&!query&&!gpu.getQuery(target,gpu.CURRENT_QUERY)&&gpu.createQuery();
   if(probe){query=probe;gpu.beginQuery(target,query)}
   gpu.drawArrays(gpu.TRIANGLES,0,3);
   if(probe)gpu.endQuery(target);
   schedule()
  }
 };
 function active(){
  if(document.hidden||!oceanSurfaceEnabled()||!maskReady||!wet||visible===false)return false;
  const fade=waveAltitudeFade(cameraAltitude());
  return fade>0&&!(typeof lookSkyBasis==='function'&&lookSkyBasis())
 }
 function tick(now){
  frame=0;
  if(!active())return;
  // When a dense 3D scene already exceeds the frame budget, repainting the
  // entire map for waves only worsens input latency; keep waves alive slower.
  const budget=typeof frameMs==='number'&&frameMs>45?220:33;
  if(!map.isMoving()&&now-lastTrigger>=budget){lastTrigger=now;map.triggerRepaint()}
  schedule()
 }
 function schedule(){if(!frame&&active())frame=requestAnimationFrame(tick)}
 window.addWaterLayer=()=>{
  if(!map.getLayer(layer.id))map.addLayer(layer,layerBefore(layer.id))
 };
 map.on('webglcontextlost',()=>{
  cancelRetry();resetVisibility();
  cancelAnimationFrame(frame);frame=0;program=null;
  pendingAbort?.abort();pendingAbort=null;pendingLoading=false;pendingUpload=null;
  pendingKey='';pendingSpec=null;requestSerial++;nextMaskCheck=0;
  maskKey='';maskSpec=null;maskReady=false;wet=false
 });
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&oceanSurfaceEnabled()){nextMaskCheck=0;map.triggerRepaint()}
 });
 mapReady.then(()=>{
  addWaterLayer();
  map.on('movestart',()=>{
   cancelRetry();retryDelay=500;
   if(pendingLoading||pendingUpload){
    pendingAbort?.abort();pendingAbort=null;pendingLoading=false;pendingUpload=null;pendingKey='';pendingSpec=null;requestSerial++
   }
  });
  map.on('moveend',()=>{nextMaskCheck=0;map.triggerRepaint()})
 });
 window.syncOceanSurface=()=>{
  if(!oceanSurfaceEnabled()){map.triggerRepaint();return}
  nextMaskCheck=0;map.triggerRepaint();schedule()
 };
})();
