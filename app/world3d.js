const worldLayers = [
 ['slope','Крутизна склона','Угол наклона поверхности по модели высот, от 0° до 90°.','Mapzen · Mapterhorn · Copernicus','https://mapterhorn.com/'],
 ['buildings3d','3D-здания','Приблизьте город до z14. Высоты могут быть расчётными.'],
 ['trees3d','3D-деревья','С z16 в лесах появляются условные деревья. Положение и высота иллюстративны.'],
 ['places3d','3D-достопримечательности','С z13 видны упрощённые модели Эйфелевой башни, Биг-Бена, Колизея, Бурдж-Халифы и пирамид Гизы.','GeoLoom','https://github.com/mtul-design/GeoLoom']
].map(([id,title,desc,source='OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors',url='https://openfreemap.org/'])=>({
 id,title,desc,details:desc+' Наклоните карту для объёмного вида.',source,url,group:'world3d',
 attribution:source.startsWith('OpenFreeMap')?'OSM ODbL':source
}));

const syncWorld3d=(()=>{
// Local metric footprints. Each tier is a closed horizontal cross section.
function solid(features, origin, base, top, color, points, holes=[]){
 const [lon,lat]=origin, scale=111320*Math.cos(lat*Math.PI/180);
 const coordinates=[points,...holes].map(ring=>[...ring,ring[0]].map(([x,y])=>[lon+x/scale,lat+y/111320]));
 features.push({type:'Feature',properties:{base,top,color},geometry:{type:'Polygon',coordinates}})
}
function oval(rx,ry,n=12,x=0,y=0){
 return Array.from({length:n},(_,i)=>[x+rx*Math.cos(i*2*Math.PI/n),y+ry*Math.sin(i*2*Math.PI/n)])
}
function square(r,x=0,y=0){
 return [[x-r,y-r],[x+r,y-r],[x+r,y+r],[x-r,y+r]]
}
// Suppress the generic footprints only while the matching local models are visible.
const sites=[[2.2945,48.85826,103],[ -.12463,51.50073,12],[12.49223,41.89021,105],
 [55.27438,25.1972,105],[31.1342,29.97923,125],[31.13084,29.97605,117],[31.12825,29.97251,58]];
const buildingFilter=['!=','hide_3d',true];
let hiddenIds=[];
function updateFootprints(){
 if(!map.getLayer('buildings3d')){hiddenIds=[];return}
 const near=map.getLayer('places3d')&&map.getZoom()>=14?sites.filter(site=>map.getBounds().contains(site.slice(0,2))):[];
 const ids=new Set();
 if(near.length)for(const feature of map.querySourceFeatures('worldTiles',{sourceLayer:'building'})){
  if(feature.id==null)continue;
  const geometry=feature.geometry;
  const ring=geometry.type==='Polygon'?geometry.coordinates[0]:geometry.coordinates[0][0];
  if(near.some(([lon,lat,r])=>ring.every(([x,y])=>Math.abs(x-lon)*111320*Math.cos(lat*Math.PI/180)<r&&Math.abs(y-lat)*111320<r)))
   ids.add(feature.id)
 }
 const next=[...ids].sort();
 if(next.join()===hiddenIds.join())return;
 hiddenIds=next;
 map.setFilter('buildings3d',next.length?['all',buildingFilter,['!in','$id',...next]]:buildingFilter)
}
map.on('idle',updateFootprints);
function monuments(){
 const out=[], paris=[2.2945,48.85826], london=[-.12463,51.50073], rome=[12.49223,41.89021], dubai=[55.27438,25.1972];
 for(let i=0;i<60;i++){
  const gap=72*(1-i/60)**3, width=3+11*(1-i/60);
  for(const [x,y] of [[gap,0],[-gap,0],[0,gap],[0,-gap]])
   if(gap>2||x===gap)solid(out,paris,i*5,i*5+5,'#987456',oval(width,width,4,x,y))
 }
 for(const [h,r] of [[57,51],[115,27],[276,12]])solid(out,paris,h,h+5,'#725844',oval(r,r,4));
 solid(out,paris,300,330,'#ddd4c6',square(1.7));
 solid(out,london,0,55,'#c7a671',square(6));
 solid(out,london,55,66,'#fff0cc',square(6.6));
 for(let i=0;i<15;i++)solid(out,london,66+i*2,68+i*2,'#49685f',square(7-i*.45));
 for(let i=0;i<3;i++)solid(out,rome,i*13,i*13+13,'#c69c76',oval(94-i,78-i,48),[oval(55,34,48).reverse()]);
 solid(out,rome,39,48,'#d7b18b',[...oval(91,75,48).slice(0,25),...oval(80,64,48).slice(0,25).reverse()]);
 for(let i=0;i<21;i++){
  const r=28-i*1.25;
  for(let a=0;a<3;a++){
   const angle=a*2*Math.PI/3+i*.08;
   solid(out,dubai,i*34,i*34+34,'#a4bfcd',oval(r,r,12,r*.85*Math.cos(angle),r*.85*Math.sin(angle)))
  }
 }
 solid(out,dubai,714,828,'#c8dce2',square(1.8));
 for(const [lon,lat,r,h] of [[31.1342,29.97923,115,139],[31.13084,29.97605,108,136],[31.12825,29.97251,51,62]])
  for(let i=0;i<48;i++)solid(out,[lon,lat],h*i/48,h*(i+1)/48,'#dfba80',square(r*(1-i/48)));
 return out
}

// Sample a stable grid inside the visible woodland polygons, respecting holes.
function woodland(features,bounds){
 const out=[], seen=new Set(), step=24/111320;
 let budget=60000;
 for(const {geometry} of features){
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;
  for(const rings of polygons){
   let south=90,north=-90;
   for(const [,y] of rings[0]){south=Math.min(south,y);north=Math.max(north,y)}
   for(let j=Math.ceil(Math.max(south,bounds.getSouth())/step);j*step<Math.min(north,bounds.getNorth());j++){
    const y=j*step, dx=step/Math.cos(y*Math.PI/180), cuts=[];
    for(const ring of rings)for(let k=1;k<ring.length;k++){
     if(--budget<0)return out;
     const [a,b]=ring[k-1],[c,d]=ring[k];
     if((b>y)!==(d>y))cuts.push(a+(c-a)*(y-b)/(d-b))
    }
    cuts.sort((a,b)=>a-b);
    for(let k=1;k<cuts.length;k+=2){
     const left=Math.max(cuts[k-1],bounds.getWest()),right=Math.min(cuts[k],bounds.getEast());
     for(let i=Math.ceil(left/dx);i*dx<right;i++){
      const key=i+','+j;
      if(seen.has(key))continue;
      seen.add(key);
      const n=Math.abs(Math.sin(i*37+j*71)), pos=[i*dx,y],h=8+8*n;
      solid(out,pos,0,4,'#74543a',square(.65));
      solid(out,pos,3,h*.75,n>.6?'#39704a':'#528654',oval(5,5,7));
      solid(out,pos,h*.75,h,'#60965b',oval(3,3,7));
      if(seen.size>=700)return out
     }
    }
   }
  }
 }
 return out
}
const collection=features=>({type:'FeatureCollection',features});
let forestDirty=false;
map.on('moveend',()=>{forestDirty=true});
map.on('sourcedata',e=>{if(e.sourceId==='worldTiles')forestDirty=true});
map.on('idle',()=>{
 const source=map.getSource('trees3d');
 if(!forestDirty||!source)return;
 forestDirty=false;
 const woods=map.getZoom()<16?[]:map.querySourceFeatures('worldTiles',{sourceLayer:'landcover',filter:['==','class','wood']});
 source.setData(collection(woodland(woods,map.getBounds())))
});
return function syncWorld3d(){
 const {trees3d,buildings3d,places3d}=preferences;
 if((trees3d||buildings3d)&&!map.getSource('worldTiles'))
  map.addSource('worldTiles',{type:'vector',url:'https://tiles.openfreemap.org/planet'});
 function layer(id,on,spec){
  if(!on){
   if(map.getLayer(id)){map.removeLayer(id);forgetLayerPriority(id)}
   if(map.getSource(id))map.removeSource(id);
   return
  }
  if(map.getLayer(id))return;
  if(spec.source===id)map.addSource(id,{type:'geojson',data:collection(id==='places3d'?monuments():[]),maxzoom:18,tolerance:0});
  setLayerPriority(id,13.5);
  map.addLayer({id,type:'fill-extrusion',paint:{
   'fill-extrusion-base':['get','base'],'fill-extrusion-height':['get','top'],'fill-extrusion-color':['get','color']
  },...spec},layerBefore(id))
 }
 layer('buildings3d',buildings3d,{source:'worldTiles','source-layer':'building',minzoom:14,
  filter:buildingFilter,paint:{
   'fill-extrusion-color':'#cec6b6',
   'fill-extrusion-base':['max',0,['min',1000,['to-number',['get','render_min_height'],0]]],
   'fill-extrusion-height':['max',1,['min',1000,['to-number',['get','render_height'],9]]]
  }});
 layer('places3d',places3d,{source:'places3d',minzoom:13});
 if(!places3d||!buildings3d)updateFootprints();
 if(trees3d&&!map.getLayer('trees3d'))forestDirty=true;
 layer('forestMask',trees3d,{type:'fill',source:'worldTiles','source-layer':'landcover',minzoom:16,
  filter:['==','class','wood'],paint:{'fill-opacity':0}});
 layer('trees3d',trees3d,{source:'trees3d',minzoom:16});
 if(!trees3d&&!buildings3d&&map.getSource('worldTiles'))map.removeSource('worldTiles')
}
})();
