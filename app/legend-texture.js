/* Pick a texture from the same frozen map frame used by PNG export. */
function pickLegendTexture(parent,image,item,save){
 if(!image?.width||!image.height)return;
 const dialog=document.createElement('dialog');
 dialog.className='legend-texture';
 dialog.innerHTML=`<div class="texture-map"><canvas></canvas><div class="texture-box" tabindex="0" role="group" aria-label="Область заливки"></div></div>
  <div class="texture-actions"><button data-reject>Отмена</button><button data-accept>Сохранить</button></div>`;
 parent.append(dialog);
 const map=dialog.querySelector('.texture-map');
 const canvas=map.querySelector('canvas'),box=map.querySelector('.texture-box');
 canvas.width=image.width;
 canvas.height=image.height;
 canvas.getContext('2d').drawImage(image,0,0);
 let x=.5,y=.5,drag=null;
 function place(){
  const ratio=item.w/item.h;
  const w=Math.min(map.clientWidth*.9,map.clientHeight*.9*ratio,Math.max(1,item.w));
  const h=w/ratio;
  x=Math.max(w/2,Math.min(map.clientWidth-w/2,x*map.clientWidth))/map.clientWidth;
  y=Math.max(h/2,Math.min(map.clientHeight-h/2,y*map.clientHeight))/map.clientHeight;
  Object.assign(box.style,{left:x*100+'%',top:y*100+'%',width:w+'px',height:h+'px'})
 }
 function move(e){
  const r=map.getBoundingClientRect();
  x=(e.clientX-r.left-drag.x)/r.width;
  y=(e.clientY-r.top-drag.y)/r.height;
  place()
 }
 map.onpointerdown=e=>{
  if(e.button!==0)return;
  const r=box.getBoundingClientRect();
  drag=e.target===box?{x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2}:{x:0,y:0};
  map.setPointerCapture(e.pointerId);
  move(e)
 };
 map.onpointermove=e=>{if(drag)move(e)};
 map.onlostpointercapture=()=>drag=null;
 box.onkeydown=e=>{
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(!delta)return;
  e.preventDefault();
  x+=delta[0]/map.clientWidth;
  y+=delta[1]/map.clientHeight;
  place()
 };
 dialog.querySelector('[data-reject]').onclick=()=>dialog.close();
 dialog.querySelector('[data-accept]').onclick=()=>{
  const area=box.getBoundingClientRect(),r=canvas.getBoundingClientRect();
  const sx=image.width/r.width,sy=image.height/r.height;
  const w=area.width*sx,h=area.height*sy;
  const part=document.createElement('canvas'),k=Math.min(1,1200/Math.max(w,h));
  part.width=Math.max(1,Math.round(w*k));
  part.height=Math.max(1,Math.round(h*k));
  part.getContext('2d').drawImage(image,(area.left-r.left)*sx,(area.top-r.top)*sy,w,h,0,0,part.width,part.height);
  save(part.toDataURL('image/png'));
  dialog.close();parent.focus()
 };
 const observer=new ResizeObserver(place);
 dialog.onclose=()=>{observer.disconnect();dialog.remove();parent.focus()};
 dialog.showModal();
 observer.observe(map);
 place();
 box.focus()
}
