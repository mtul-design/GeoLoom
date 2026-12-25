'use strict';
const $=id=>document.getElementById(id), c=$('view'),g=c.getContext('webgl2',{antialias:false,alpha:false});
window.onerror=m=>$('info').textContent=m;
if(!g)throw Error('WebGL 2 недоступен. Проверьте аппаратное ускорение Edge.');
const {sin,cos,max,min,hypot,abs,floor}=Math, clamp=(x,a,b)=>max(a,min(b,x));
let seed=9;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const tab=Float32Array.from({length:65536},rand),at=(x,z)=>tab[(x&255)+256*(z&255)];
function noise(x,z){let a=floor(x),b=floor(z),u=x-a,v=z-b;u*=u*(3-2*u);v*=v*(3-2*v);
return (1-v)*((1-u)*at(a,b)+u*at(a+1,b))+v*((1-u)*at(a,b+1)+u*at(a+1,b+1))}
const river=z=>115*sin(z*.006)+48*sin(z*.012+1);
function height(x,z){
let d=abs(x-river(z)),n=noise(x/280,z/280),f=noise(x/85,z/85),s=noise(x/27,z/27);
return min(0,(d-43)*.45)+max(0,d-38)*(0.09+0.52*n*n+.10*f)+min(1,max(0,(d-35)/50))*(f*24+s*6+noise(x/9,z/9)*2)+max(0,-z-540)*(.2+n*.53)}
const program=g.createProgram();
function shader(type,src){let s=g.createShader(type);g.shaderSource(s,'#version 300 es\nprecision highp float;precision highp int;\n'+src);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));g.attachShader(program,s)}
shader(g.VERTEX_SHADER,`
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec3 col;
uniform vec3 eye,light;uniform mat3 cam; uniform float aspect;uniform int mode;
out vec3 color,world;out vec2 uv;
void main(){
if(mode==0){gl_Position=vec4(p.xy,.99999,1.);world=transpose(cam)*vec3(p.x*aspect,p.y,1.65);color=vec3(0);return;}
world=p;
if(mode>=3){
 vec3 delta=eye-p;
 if(mode==4&&dot(delta,delta)>90000.){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec2 st=vec2(gl_VertexID%2,gl_VertexID/2);
 float a=atan(delta.x,delta.z)+(mode==4?1.32:0.);
 float w=n.y<5.? .72:1.04;
 vec3 side=vec3(cos(a),0.,-sin(a));
 float tilt=clamp(delta.y/max(1.,length(delta.xz)),0.,1.)*.16;
 world+=n.x*(side*(st.x-.5)*w+vec3(tilt*sin(a),1.,tilt*cos(a))*st.y);
 uv=(vec2(mod(n.y,4.),floor(n.y/4.))+vec2(st.x,1.-st.y)*.996+.002)/vec2(4.,2.);
 color=vec3(n.z)*(.42+.37*light.y+.37*st.y)*(mode==4?.88:1.);
}
vec3 q=cam*(world-eye);gl_Position=vec4(q.x*1.65/aspect,q.y*1.65,q.z*1.0002-0.8,q.z);
if(mode<3)color=col*(vec3(.39,.46,.54)+vec3(.92,.81,.61)*max(0.,dot(n,light)));
}`);
shader(g.FRAGMENT_SHADER,`
in vec3 color,world;in vec2 uv;uniform sampler2D atlas,shadeMap;out vec4 frag;uniform vec3 eye,light;uniform int mode;uniform bool fog,cloud;
float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float noise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.),u.x),u.y);}
void main(){
vec3 d=normalize(mode==0?world:world-eye);float glow=pow(max(0.,dot(d,light)),8.);
vec3 air=mix(vec3(.76,.85,.87),vec3(1.,.84,.62),glow);
if(mode==0){vec3 sky=mix(air,vec3(.17,.48,.74),smoothstep(.0,.68,d.y));
if(cloud && d.y>.01){vec2 p=d.xz/(d.y+.04)*1.6;float f=noise(p)*.6+noise(p*3.)*.28+noise(p*9.)*.12;sky=mix(sky,vec3(1.,.975,.91),smoothstep(.47,.73,f)*smoothstep(.01,.18,d.y));}
frag=vec4(sky+vec3(1.,.86,.55)*pow(max(0.,dot(d,light)),1500.),1);return;}
vec3 rgb=color;
if(mode>=3){
 vec4 tex=texture(atlas,uv);
 if(tex.a<.32)discard;
 rgb*=tex.rgb*vec3(1.,.98,.93);
}
if(mode==2){float w=noise(world.xz*vec2(.13,1.8));rgb=mix(vec3(.055,.32,.34),air,.12+.53*pow(1.-abs(d.y),4.)+.11*w);rgb+=pow(w,14.)*.25;}
if(mode==1){
 float shade=texture(shadeMap,world.xz/2400.+.5).r;
 rgb*=(.79+.24*noise(world.xz*.25)+.16*noise(world.xz*1.8))*mix(vec3(1.),vec3(.29,.38,.35),shade);
}
float dist=length(world-eye);frag=vec4(mix(rgb,air,fog?1.-exp(-dist*.00079):0.),1.);}
`);
g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
g.useProgram(program);const U=name=>g.getUniformLocation(program,name);
function mesh(data,idx){
let vao=g.createVertexArray(),buf=g.createBuffer(),ib=g.createBuffer();g.bindVertexArray(vao);g.bindBuffer(g.ARRAY_BUFFER,buf);g.bufferData(g.ARRAY_BUFFER,new Float32Array(data),g.STATIC_DRAW);
for(let i=0;i<3;i++){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,3,g.FLOAT,false,36,i*12)}
g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,ib);g.bufferData(g.ELEMENT_ARRAY_BUFFER,new Uint32Array(idx),g.STATIC_DRAW);
return {draw(mode,count=idx.length){g.uniform1i(U('mode'),mode);g.bindVertexArray(vao);g.drawElements(g.TRIANGLES,count,g.UNSIGNED_INT,0)},free(){g.deleteBuffer(buf);g.deleteBuffer(ib);g.deleteVertexArray(vao)}}}
const quad=(pts)=>mesh(pts.flatMap(p=>[...p,0,1,0,1,1,1]),[0,1,2,2,3,0]);
const sky=quad([[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]]),water=quad([[-1200,0,-1200],[1200,0,-1200],[1200,0,1200],[-1200,0,1200]]);
// Eight independent silhouettes. Branch and foliage patterns are generated once.
function canopyAtlas(){
 const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
 const ctx=canvas.getContext('2d');seed=873;
 function line(x,y,a,b,w,color){
  ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke()
 }
 for(let k=0;k<8;k++){
  ctx.save();ctx.translate(k%4*512+256,floor(k/4)*512);
  const pine=k<5,green=pine?[[42,71,49],[54,83,56],[39,72,61],[60,86,52],[46,77,65]][k]:[[67,91,47],[80,99,51],[53,88,49]][k-5];
  function leaf(x,y,f,r){
   const shade=clamp(f*(1.12-x*.0015)*(1.23-y*.0009),.29,1.65);
   ctx.fillStyle='rgb('+green.map(c=>floor(c*shade)).join(',')+')';
   ctx.fillRect(x,y,r,r*.79)
  }
  ctx.lineCap='round';
  line(0,503,0,180,10,'#4c392a');line(0,490,0,pine?18:178,5,'#66513b');
  if(pine){
   for(let b=0;b<158;b++){
    let t=rand(),y=16+t*(350+17*k),len=(20+185*Math.pow(t,.77))*(.45+.57*rand()),angle=rand()*6.283;
    let dx=cos(angle)*len,dy=(.05+rand()*.28)*len,shade=.8+.36*sin(angle)+.25*rand();
    line(0,y,dx,y+dy,2,'#303929');
    for(let i=0;i<34;i++){
     let u=i/34,X=dx*u,Y=y+dy*u+sin(u*3.14)*len*.06;
     let rx=(rand()-.5)*len*.29,ry=-(7+rand()*len*.16)*(1.2-u*.6);
     line(X,Y,X+rx,Y+ry,1.6,'#253d2b');
     for(let j=0;j<20;j++){
      let v=rand();leaf(X+rx*v+rand()*13-7,Y+ry*v+rand()*12-6,shade*(.53+.65*v+.59*rand()),2+rand()*5)
     }
    }
   }
  }else{
   let clusters=[];
   for(let b=0;b<56;b++){
    let a=rand()*6.28,r=Math.sqrt(rand()),x=cos(a)*r*166,y=216+sin(a)*r*145;
    line(0,410,x*.55,310,5,'#453828');line(x*.55,310,x,y,3,'#55432a');
    clusters.push([x,y,.72+rand()*.53,32+rand()*33])
   }
   for(let [x,y,f,R] of clusters)for(let i=0;i<650;i++){
    let a=rand()*6.28,r=Math.sqrt(rand())*R;
    leaf(x+cos(a)*r,y+sin(a)*r,f*(.88+.52*rand()-.4*sin(a)*r/R),3+rand()*6)
   }
  }
  ctx.restore()
 }
 g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,g.createTexture());
 g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,canvas);g.generateMipmap(g.TEXTURE_2D);
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);
 g.uniform1i(U('atlas'),0);g.uniform1i(U('shadeMap'),1)
}
canopyAtlas();
const shadeTex=g.createTexture();
function grove(ground){
 // Random order allows density changes without moving existing trees.
 const points=[],occupied=new Set();seed=718;
 for(let j=0;j<460000&&points.length<120000*6;j++){
  const x=rand()*2040-1020,z=rand()*1950-1000,y=ground(x,z);
  if(y<3||y>220||noise(x/140+6,z/120)+.15*noise(x/37,z/33)<.28+rand()*.22)continue;
  const cell=floor(x/3.6)*1000+floor(z/3.6);if(occupied.has(cell))continue;occupied.add(cell);
  const wide=noise(x/94,z/87)>.65+rand()*.18||rand()<.09;
  const id=wide?5+floor(rand()*3):floor(rand()*5);
  const size=(wide?15:19)*(.56+.69*rand()+.32*noise(x/45,z/54));
  points.push(x,y-.8,z,size,id,.72+rand()*.56)
 }
 num=points.length/6;
 const vao=g.createVertexArray(),buf=g.createBuffer();
 g.bindVertexArray(vao);g.bindBuffer(g.ARRAY_BUFFER,buf);
 g.bufferData(g.ARRAY_BUFFER,new Float32Array(points),g.STATIC_DRAW);
 for(let i=0;i<2;i++){
  g.enableVertexAttribArray(i);g.vertexAttribPointer(i,3,g.FLOAT,false,24,i*12);g.vertexAttribDivisor(i,1)
 }
 let previous=-1;
 function shadows(count){
  if(previous===count)return;previous=count;
  const size=1024,data=new Uint8Array(size*size);
  for(let j=0;j<count*6;j+=6){
   let a=floor((points[j]+1200)*size/2400),b=floor((points[j+2]+1200)*size/2400);
   let r=points[j+3]*(points[j+4]>=5?.23:.17);
   for(let v=-4;v<=4;v++)for(let u=-4;u<=4;u++){
    let h=(b+v)*size+a+u;
    data[h]=min(255,data[h]+max(0,185*(1-(u*u+v*v)/(r*r))))
   }
  }
  g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,shadeTex);
  g.texImage2D(g.TEXTURE_2D,0,g.R8,size,size,0,g.RED,g.UNSIGNED_BYTE,data);g.generateMipmap(g.TEXTURE_2D)
 }
 return {shadows,draw(count){
  g.uniform1i(U('mode'),3);g.bindVertexArray(vao);
  g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,count);
  if($('detail').checked){g.uniform1i(U('mode'),4);g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,count)}
 },free(){g.deleteBuffer(buf);g.deleteVertexArray(vao)}}
}

let land,forest,num,builtGrid;
function build(){
let N=+$('grid').value,v=[],i=[],step=2400/N;seed=712;
if(builtGrid===N)return; builtGrid=N;
land?.free();forest?.free();
for(let j=0;j<=N;j++)for(let k=0;k<=N;k++){
let x=k*step-1200,z=j*step-1200,y=height(x,z),a=height(x-4,z)-height(x+4,z),b=height(x,z-4)-height(x,z+4),l=hypot(a,8,b),t=noise(x/66,z/66);
let col=y<3?[.76,.68,.49]:y>310?[.9,.92,.94]:l>10||y>210?[.5,.48,.43]:[.25+.29*t,.42+.19*t,.19+.06*t];
v.push(x,y,z,a/l,8/l,b/l,...col);
let h=j*(N+1)+k;if(j*k)i.push(h,h-1,h-N-2,h,h-N-2,h-N-1)}
land=mesh(v,i);
let ground=(x,z)=>{let a=(x+1200)/step,b=(z+1200)/step,k=floor(a),j=floor(b),u=a-k,w=b-j,h=(j*(N+1)+k)*9+1,r=(N+1)*9;return v[h]*(1-max(u,w))+v[h+9]*max(0,u-w)+v[h+r]*max(0,w-u)+v[h+r+9]*min(u,w)};
forest=grove(ground)}
const ids=['res','grid','trees','detail','fog','cloud','sun'],presets=[['.6','128',200,false,true,false,28],['.8','256',500,true,true,true,28],['1','384',800,true,true,true,28]],buttons=[...document.querySelectorAll('section:first-of-type button')];
function settings(){return ids.map(id=>$(id).type==='checkbox'?$(id).checked:$(id).value)}
function update(rebuild=true){
let s=settings();$('pct').textContent=s[2]+'%';buttons.forEach((b,j)=>b.classList.toggle('active',String(s)===String(presets[j])));
try{localStorage.groveV2=JSON.stringify(s)}catch{}
if(rebuild)build();resize()}
function apply(s){ids.forEach((id,j)=>$(id)[$(id).type==='checkbox'?'checked':'value']=s[j]);update()}
function resize(){let r=$('res').value;c.width=r==='hd'?1920:Math.round(innerWidth*devicePixelRatio*r);c.height=r==='hd'?1080:Math.round(innerHeight*devicePixelRatio*r);g.viewport(0,0,c.width,c.height)}
window.onresize=()=>{if(start&&!auto){start=0;lock(false);$('result').textContent='Размер окна изменился. Запустите тест заново.'}resize()};buttons.forEach((b,j)=>b.onclick=()=>apply(presets[j]));
ids.forEach(id=>$(id).onchange=()=>update(['grid'].includes(id)));
$('trees').oninput=()=>$('pct').textContent=$('trees').value+'%';
let x,y,z,yaw,pitch,flight=false,phase=0,start=0,last=0,stamp=0,frames=0,times=[],keys={},auto=location.search==='?test',run=0;
function reset(){x=15;y=153;z=545;yaw=-.08;pitch=-.29;phase=0;flight=false}
reset();let saved;try{saved=JSON.parse(localStorage.groveV2)}catch{}
apply(auto?presets[0]:saved||presets[1]);
$('reset').onclick=reset;$('fly').onclick=()=>flight=!flight;
c.onpointerdown=e=>{document.activeElement.blur();c.setPointerCapture(e.pointerId)};
c.onpointermove=e=>{if(e.buttons&&!start){flight=false;yaw+=e.movementX*.004;pitch=clamp(pitch-e.movementY*.004,-1.5,1.3)}};
c.onwheel=e=>{if(!start){flight=false;y=clamp(y+e.deltaY*.16,6,800)}};
window.onkeydown=e=>{if(start)return;if(e.code==='Space'&&!e.repeat&&e.target===document.body){e.preventDefault();flight=!flight;}keys[e.code]=1};window.onkeyup=e=>keys[e.code]=0;window.onblur=()=>keys={};
function lock(v){document.querySelectorAll('input,select,button:not(#bench)').forEach(el=>el.disabled=v);$('bench').textContent=v?'Остановить тест':'Тест производительности · 60 с'}
function test(){reset();keys={};times=[];start=performance.now()+1200;lock(true)}
$('bench').onclick=()=>{if(start){start=0;lock(false);$('result').textContent='Тест остановлен'}else test()};
const ext=g.getExtension('WEBGL_debug_renderer_info'),gpu=ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER);
function frame(t){
let dt=Math.max(.01,t-last);last=t;
let elapsed=(t-start)/1000,duration=auto&&run<3?10:60;
if(start||flight){phase=start?max(0,elapsed)*60/duration:phase+dt*.001;
z=550-15*(phase%60);x=river(z)*.59+30*sin(phase*.21);y=145+42*sin(phase*.15);yaw=Math.atan2(river(z-265)-x,335);pitch=-.29+.065*sin(phase*.18)}
else{let a=(keys.KeyW||0)-(keys.KeyS||0),b=(keys.KeyD||0)-(keys.KeyA||0),s=min(dt,60)*.12;x=clamp(x+s*(a*sin(yaw)+b*cos(yaw)),-940,940);z=clamp(z+s*(b*sin(yaw)-a*cos(yaw)),-890,900)}
y=max(y,height(x,z)+12);
let A=sin(yaw),B=cos(yaw),D=sin(pitch),E=cos(pitch),sun=$('sun').value*.0174533;
g.uniformMatrix3fv(U('cam'),false,[B,-A*D,A*E,0,E,D,A,B*D,-B*E]);g.uniform3f(U('eye'),x,y,z);g.uniform3f(U('light'),-.52*cos(sun),sin(sun),-.854*cos(sun));
g.uniform1f(U('aspect'),innerWidth/innerHeight);g.uniform1i(U('fog'),+$('fog').checked);g.uniform1i(U('cloud'),+$('cloud').checked);
let count=Math.round(num*$('trees').value/800);forest.shadows(count);
g.clear(g.DEPTH_BUFFER_BIT);g.disable(g.DEPTH_TEST);sky.draw(0);g.enable(g.DEPTH_TEST);land.draw(1);water.draw(2);
forest.draw(count);
if(auto&&run===2&&elapsed>0.45&&!window.shot){window.shot=true;c.toBlob(b=>fetch('/shot',{method:'POST',body:b}),'image/jpeg',.84)}
frames++;if(t-stamp>500){$('info').innerHTML='<b>'+Math.round(frames*1000/(t-stamp))+' FPS</b>　'+c.width+' × '+c.height+'<br>'+count+' деревьев · '+Math.round(y)+' м над водой';frames=0;stamp=t;$('fly').textContent=flight?'Ⅱ Пауза':'▶ Полёт'}
if(start&&elapsed>=0){
times.push(dt);$('result').textContent='Осталось '+Math.ceil(max(0,duration-elapsed))+' с';
if(elapsed>=duration){
times.sort((a,b)=>a-b);let fps=(times.length*1000/times.reduce((a,b)=>a+b,0)).toFixed(1),p95=times[floor(times.length*.95)].toFixed(1);
$('result').textContent=c.width+' × '+c.height+' · '+count+' деревьев\nСреднее '+fps+' FPS · P95 '+p95+' мс';
start=0;lock(false);
if(auto){fetch('/log',{method:'POST',body:JSON.stringify({run,gpu,fps,p95,duration,count,width:c.width,height:c.height,settings:settings(),error:g.getError(),visible:document.visibilityState})});
run++;if(run<4){apply(run===3?['hd',...presets[1].slice(1)]:presets[run]);test()}else{setTimeout(()=>window.close(),500);return}}}}
requestAnimationFrame(frame)}
if(auto)test();requestAnimationFrame(frame);

