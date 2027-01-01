// WCS returns signed mean depth in metres. Its grid is geographic, north
// first, and the server snaps requested corners to its native pixel grid.
function marineLat(y){return Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI}
function parseMarineGrid(text){
 const parts=text.split(/Band 0:\s*/);
 const bounds=parts[0].match(/GeneralBounds\[\(([-.\deE+]+),\s*([-.\deE+]+)\),\s*\(([-.\deE+]+),\s*([-.\deE+]+)\)\]/);
 if(!bounds||parts.length!==2)throw Error('EMODnet WCS');
 const [w,b,e,t]=bounds.slice(1).map(Number);
 const rows=parts[1].trim().split(/\r?\n/),h=rows.length;
 const width=rows[0].trim().split(/\s+/).length;
 if(h<2||width<2||h>260||width>260||!(w<e&&b<t&&w>=-71&&e<=44&&b>=10&&t<=90))throw Error('EMODnet bounds');
 const data=new Float32Array(h*width);
 for(let j=0;j<h;j++){
  const row=rows[j].trim().split(/\s+/);
  if(row.length!==width)throw Error('EMODnet row');
  for(let i=0;i<width;i++){
   const k=j*width+i;
   data[k]=Number(row[i]);
   if(!Number.isFinite(data[k])&&!/^nan$/i.test(row[i]))throw Error('EMODnet value')
  }
 }
 return {w,b,e,t,width,h,data}
}
function mergeMarine(img,z,x,y,grid){
 const {w,b,e,t,width,h,data}=grid,n=2**z,d=img.data;
 let changed=0;
 for(let j=0;j<img.height;j++){
  const lat=marineLat((y+(j+.5)/img.height)/n);
  if(lat<b-.00053||lat>t+.00053)continue;
  const v=Math.max(0,Math.min(h-1,(t-lat)*h/(t-b)-.5)),r=Math.floor(v),fy=v-r;
  for(let i=0;i<img.width;i++){
   const k=4*(j*img.width+i);
   if(d[k]>128||d[k]===128&&(d[k+1]||d[k+2]))continue;
   const lon=(x+(i+.5)/img.width)/n*360-180;
   if(lon<w-.00053||lon>e+.00053)continue;
   const u=Math.max(0,Math.min(width-1,(lon-w)*width/(e-w)-.5)),c=Math.floor(u),fx=u-c;
   const a=r*width+c,l=Math.min(r+1,h-1)*width+c,dx=Number(c+1<width);
   const north=data[a]*(1-fx)+data[a+dx]*fx,south=data[l]*(1-fx)+data[l+dx]*fx;
   let depth=north*(1-fy)+south*fy;
   if(!Number.isFinite(depth))depth=data[Math.round(v)*width+Math.round(u)];
   if(!(depth<0&&depth>=-11500))continue;
   const code=Math.round((32768+depth)*256);
   d[k]=code>>16;d[k+1]=(code>>8)&255;d[k+2]=code&255;changed++
  }
 }
 return changed
}
// This local script is also loaded by the page for coordinate conversion
// and as a fallback when a dedicated worker cannot start.
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 self.onmessage=({data:{id,text,img,z,x,y}})=>{
  try{
   const samples=mergeMarine(img,z,x,y,parseMarineGrid(text));
   self.postMessage({id,samples,pixels:img.data},[img.data.buffer])
  }catch{self.postMessage({id,invalid:true})}
 }
}
