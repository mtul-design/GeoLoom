// Runs in MapLibre's vector decoder, before style filters, on both worker and main thread.
// Shortbread sometimes encodes stretches of a river as generic water. Tile features
// have no stable IDs, so match the channel locally instead of filtering by global area.
function geoRiverBanks(layers) {
 const banks=layers.water_polygons, lines=layers.water_lines;
 if(!banks||!lines||banks.extent!==lines.extent)return;
 const segments=[];
 for(let i=0;i<lines.length;i++){
  const line=lines.feature(i);
  if(line.properties.kind!=='river'||line.properties.tunnel||line.properties.bridge)continue;
  for(const path of line.loadGeometry())for(let j=1;j<path.length;j++){
   if(segments.length>=4096)return;
   segments.push([path[j-1],path[j]]);
  }
 }
 if(!segments.length)return;
 const labels=layers.water_polygons_labels;
 const riverNames=new Set(),names=new Map();
 const text=layers.water_lines_labels;
 if(text)for(let i=0;i<text.length;i++){
  const p=text.feature(i).properties;
  if(p.kind==='river'&&p.name)riverNames.add(p.name);
 }
 if(labels)for(let i=0;i<labels.length;i++){
  const p=labels.feature(i).properties;
  if(p.name&&p.way_area)names.set(p.way_area,p.name);
 }
 // Limit work on unusually complex or malformed tiles.
 let budget=2000000;
 const matches=new Set(), labelAreas=new Set();
 for(let i=0;i<banks.length;i++){
  const f=banks.feature(i),p=f.properties;
  if(p.kind!=='water')continue;
  const name=names.get(p.way_area);
  if(name&&!riverNames.has(name))continue;
  const rings=f.loadGeometry();
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,perimeter=0,area2=0,edges=0;
  for(const ring of rings)for(let j=1;j<ring.length;j++){
   const a=ring[j-1],b=ring[j];
   left=Math.min(left,a.x);right=Math.max(right,a.x);
   top=Math.min(top,a.y);bottom=Math.max(bottom,a.y);
   perimeter+=Math.hypot(b.x-a.x,b.y-a.y);
   area2+=a.x*b.y-b.x*a.y;
   edges++;
  }
  if(!perimeter)continue;
  // A centreline crossing an ordinary lake is insufficient. Require an elongated
  // bank, a matching river name or a channel clipped by the tile boundary.
  const clipped=left<=0||top<=0||right>=banks.extent||bottom>=banks.extent;
  if(!name&&!clipped&&Math.abs(area2)>.05*perimeter*perimeter)continue;
  let length=0;
  for(const [a,b] of segments){
   if(--budget<0)return;
   if(Math.max(a.x,b.x)<left||Math.min(a.x,b.x)>right||
      Math.max(a.y,b.y)<top||Math.min(a.y,b.y)>bottom)continue;
   const dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy);
   const steps=Math.min(64,Math.ceil(dist/24));
   for(let k=0;k<steps;k++){
    budget-=edges;
    if(budget<0)return;
    const t=(k+.5)/steps,x=a.x+dx*t,y=a.y+dy*t;
    let inside=false;
    for(const ring of rings)for(let j=1;j<ring.length;j++){
     const u=ring[j-1],v=ring[j];
     if((u.y>y)!==(v.y>y)&&x<u.x+(v.x-u.x)*(y-u.y)/(v.y-u.y))inside=!inside;
    }
    if(inside)length+=dist/steps;
   }
   if(length>=perimeter*.30){
    matches.add(i);
    if(name)labelAreas.add(p.way_area);
    break;
   }
  }
 }
 if(matches.size)banks.geoRiverIndices=matches;
 if(labelAreas.size)labels.geoRiverAreas=labelAreas;
}
