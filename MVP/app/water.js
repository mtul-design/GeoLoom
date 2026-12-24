// Animated 0 m ocean surface drawn above the terrain and masked by DEM water tiles.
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
 uniform float uTime;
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
 void main(){
  vec3 ray=normalize(F+p.x*R+p.y*U);
  float r2=dot(eye,eye);
  if(r2<=1.0)return;
  float mid=-dot(eye,ray);
  float disc=mid*mid-(r2-1.0);
  if(disc<=0.0||mid<=0.0)return;
  float tOcean=mid-sqrt(disc);
  if(tOcean<=0.0)return;
  vec3 ocean=eye+ray*tOcean;
  vec3 N=normalize(ocean);
  float lat=asin(clamp(N.y,-1.0,1.0));
  float lon=atan(N.x,N.z);
  vec2 merc=vec2((lon+PI)/(2.0*PI),0.5-log(tan(PI*.25+lat*.5))/(2.0*PI));
  vec2 tc=merc*maskN;
  float tx=floor(tc.x),ty=floor(tc.y);
  float dx=mod(tx-maskRect.x+maskN,maskN),dy=ty-maskRect.y;
  if(dx<0.0||dx>=maskRect.z||dy<0.0||dy>=maskRect.w)return;
  vec2 tileUv=fract(tc);
  int layer=int(dy*maskRect.z+dx+0.5);
  float water=texture(oceanMask,vec3(tileUv,float(layer))).r;
  if(water<0.35)return;
  vec3 east=vec3(N.z,0.0,-N.x);
  east=length(east)>1e-5?normalize(east):vec3(1.0,0.0,0.0);
  vec3 north=normalize(cross(N,east));
  vec2 q=vec2(lon*cos(lat),lat)*R_EARTH;
  q=vec2(cos(WIND)*q.x+sin(WIND)*q.y,-sin(WIND)*q.x+cos(WIND)*q.y);
  float t=uTime;
  float foot=max(length(dFdx(q)),length(dFdy(q)));
  vec2 grad=vec2(0.0);
  float crest=0.0;
  for(int i=0;i<NW;i++){
   vec2 k=WAVES[i].xy;
   float mag=length(k);
   vec2 kd=k/mag,kp=vec2(-kd.y,kd.x);
   float fi=float(i);
   float fade=1.0-smoothstep(.26,.68,foot*mag);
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
  grad*=.58;
  vec3 Nw=normalize(N-(east*grad.x+north*grad.y));
  vec3 V=-ray;
  float NdV=max(dot(Nw,V),0.0);
  float fres=0.025+0.975*pow(1.0-NdV,5.0);
  vec3 sun=normalize(east*.45+north*.38+N*.80);
  vec3 Rd=reflect(ray,Nw);
  float sunDot=max(dot(Rd,sun),0.0);
  float spec=pow(sunDot,180.0);
  float sheen=pow(sunDot,16.0)*.20;
  vec3 sky=mix(vec3(.16,.32,.50),vec3(.62,.80,.95),clamp(dot(Rd,N)*.5+.5,0.0,1.0));
  float diff=clamp(dot(Nw,sun),0.0,1.0);
  vec3 deep=mix(vec3(.008,.050,.115),vec3(.035,.150,.255),smoothstep(.25,.95,diff));
  vec3 col=deep+sky*fres*.85+vec3(1.0,.96,.86)*(spec*.85+sheen);
  col+=vec3(.10,.18,.23)*clamp(crest*.6,0.0,1.0);
  float alpha=clamp(.42+fres*.32+spec*.28,0.0,.82)*smoothstep(.35,.7,water);
  result=vec4(col*alpha,alpha);
 }`;
 const MASK_SIZE=256,MAX_LAYERS=64;
 let program=null,frame=0,lastTrigger=0;
 let maskKey='',maskSpec=null,maskReady=false,maskLoading=false,maskPending=[],maskAbort=null,requestSerial=0,nextMaskCheck=0;
 const maskCache=new Map();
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
  for(const name of ['F','R','U','eye','oceanMask','maskRect','maskN','uTime'])uniforms[name]=gpu.getUniformLocation(p,name);
  const tex=gpu.createTexture();
  gpu.bindTexture(gpu.TEXTURE_2D_ARRAY,tex);
  gpu.texParameteri(gpu.TEXTURE_2D_ARRAY,gpu.TEXTURE_MIN_FILTER,gpu.LINEAR);
  gpu.texParameteri(gpu.TEXTURE_2D_ARRAY,gpu.TEXTURE_MAG_FILTER,gpu.LINEAR);
  gpu.texParameteri(gpu.TEXTURE_2D_ARRAY,gpu.TEXTURE_WRAP_S,gpu.CLAMP_TO_EDGE);
  gpu.texParameteri(gpu.TEXTURE_2D_ARRAY,gpu.TEXTURE_WRAP_T,gpu.CLAMP_TO_EDGE);
  gpu.texImage3D(gpu.TEXTURE_2D_ARRAY,0,gpu.R8,MASK_SIZE,MASK_SIZE,MAX_LAYERS,0,gpu.RED,gpu.UNSIGNED_BYTE,null);
  return {program:p,uniforms,texture:tex}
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
 function requestMask(){
  const zoom=map.getZoom();
  if(zoom<4)return;
  let spec=null;
  for(let z=Math.max(4,Math.min(12,Math.floor(zoom)-1));z>=4;z--){
   const b=maskBounds(z);
   if(!b)continue;
   if(b.cols*b.rows<=MAX_LAYERS){spec={z,...b};break}
  }
  if(!spec)return;
  const key=demIndex+':'+spec.z+':'+((spec.x0%spec.n)+spec.n)%spec.n+':'+spec.y0+':'+spec.cols+':'+spec.rows;
  if(key===maskKey&&(maskReady||maskLoading))return;
  maskKey=key;maskSpec=spec;maskReady=false;maskLoading=true;maskPending=[];
  maskAbort?.abort();const ctrl=maskAbort=new AbortController();const serial=++requestSerial;
  const tasks=[];
  for(let row=0;row<spec.rows;row++){
   for(let col=0;col<spec.cols;col++){
    const x=((spec.x0+col)%spec.n+spec.n)%spec.n,y=spec.y0+row;
    const ckey=demIndex+':'+spec.z+'/'+x+'/'+y;
    let data=maskCache.get(ckey);
    const layer=row*spec.cols+col;
    if(data){
     maskCache.delete(ckey);maskCache.set(ckey,data);
     maskPending.push({layer,data});continue
    }
    tasks.push((async()=>{
     const img=await fetchDemTile(spec.z,x,y,ctrl.signal);
     if(ctrl.signal.aborted)return;
     const out=new Uint8Array(MASK_SIZE*MASK_SIZE),d=img.data,w=img.width,h=img.height;
     for(let py=0;py<MASK_SIZE;py++){
      const sy=Math.min(h-1,Math.floor((py+.5)*h/MASK_SIZE));
      for(let px=0;px<MASK_SIZE;px++){
       const sx=Math.min(w-1,Math.floor((px+.5)*w/MASK_SIZE)),i=4*(sy*w+sx);
       const elev=d[i]*256+d[i+1]+d[i+2]/256-32768;
       out[py*MASK_SIZE+px]=elev<=0?255:0
      }
     }
     maskCache.set(ckey,out);
     if(maskCache.size>128)maskCache.delete(maskCache.keys().next().value);
     maskPending.push({layer,data:out})
    })())
   }
  }
  Promise.all(tasks).then(()=>{
   if(ctrl.signal.aborted||serial!==requestSerial)return;
   maskLoading=false;maskReady=true;map.triggerRepaint();schedule();
  }).catch(error=>{
   if(ctrl.signal.aborted||serial!==requestSerial)return;
   maskLoading=false;maskKey='';maskPending=[];maskReady=false;maskAbort=null
  })
 }
 const layer={
  id:'water-surface',type:'custom',renderingMode:'2d',
  onAdd(){program=null},
  onRemove(_,gpu){if(program)gpu.deleteProgram(program.program);program=null},
  render(gpu){
   if(typeof lookSkyBasis==='function'&&lookSkyBasis())return;
   if(typeof terrainActive==='undefined'||!terrainActive||!map.terrain||cameraAltitude()>=76000)return;
   if(!maskReady){requestMask();return}
   const now=performance.now();
   if(now>=nextMaskCheck){
    nextMaskCheck=now+250;requestMask();
    if(!maskReady)return
   }
   const cam=skyCamera();
   if(!cam)return;
   if(!program)program=compileWater(gpu);
   const u=program.uniforms;
   gpu.useProgram(program.program);
   if(maskPending.length){
    gpu.activeTexture(gpu.TEXTURE0);gpu.bindTexture(gpu.TEXTURE_2D_ARRAY,program.texture);
    for(const {layer,data} of maskPending)
     gpu.texSubImage3D(gpu.TEXTURE_2D_ARRAY,0,0,0,layer,MASK_SIZE,MASK_SIZE,1,gpu.RED,gpu.UNSIGNED_BYTE,data);
    maskPending=[]
   }
   gpu.activeTexture(gpu.TEXTURE0);gpu.bindTexture(gpu.TEXTURE_2D_ARRAY,program.texture);
   gpu.uniform1i(u.oceanMask,0);
   gpu.uniform4f(u.maskRect,((maskSpec.x0%maskSpec.n)+maskSpec.n)%maskSpec.n,maskSpec.y0,maskSpec.cols,maskSpec.rows);
   gpu.uniform1f(u.maskN,maskSpec.n);
   for(const axis of ['F','R','U'])gpu.uniform3fv(u[axis],cam[axis]);
   gpu.uniform3fv(u.eye,map.transform.cameraPosition);
   gpu.uniform1f(u.uTime,(performance.now()/1000)%1200);
   gpu.disable(gpu.DEPTH_TEST);
   gpu.enable(gpu.BLEND);
   gpu.blendFunc(gpu.ONE,gpu.ONE_MINUS_SRC_ALPHA);
   gpu.drawArrays(gpu.TRIANGLES,0,3);
   schedule()
  }
 };
 function active(){
  return !document.hidden&&typeof terrainActive!=='undefined'&&terrainActive&&map.terrain&&
   cameraAltitude()<76000&&maskReady&&!(typeof lookSkyBasis==='function'&&lookSkyBasis())
 }
 function tick(now){
  frame=0;
  if(!active())return;
  if(!map.isMoving()&&now-lastTrigger>=33){lastTrigger=now;map.triggerRepaint()}
  schedule()
 }
 function schedule(){if(!frame&&active())frame=requestAnimationFrame(tick)}
 mapReady.then(()=>map.addLayer(layer));
})();