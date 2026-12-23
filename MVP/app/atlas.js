const $=id=>document.getElementById(id);
let fail=false;
window.onerror=m=>{fail=true;$('status').hidden=false;$('status').classList.add('error');$('status').textContent='[×] '+m};
const attribution='Made with Natural Earth', exportAllowed=true;
maplibregl.addProtocol('localearth',async({url})=>{
 const bytes=atob(earth[url.slice('localearth://'.length)]);
 return {data:Uint8Array.from(bytes,ch=>ch.charCodeAt(0)).buffer}
});
const sources={relief:{type:'raster',tiles:['localearth://{z}/{x}/{y}'],tileSize:512,maxzoom:4,attribution}};
for(const [id,data] of Object.entries({land:landData,lakes:lakesData,borders:bordersData,rivers:riversData,cities:citiesData})){
 sources[id]={type:'geojson',data,maxzoom:8,tolerance:.55,attribution};
}
const layers=[
 {id:'sea',type:'background',paint:{'background-color':'#28556f'}},
 {id:'land',type:'fill',source:'land',paint:{'fill-color':'#dce4cb'}},
 {id:'earth',type:'raster',source:'relief',paint:{'raster-fade-duration':0,'raster-opacity':['interpolate',['linear'],['zoom'],5.35,1,6.8,0]}},
 {id:'lakes',type:'fill',source:'lakes',minzoom:2,paint:{'fill-color':'#4486ab'}},
 {id:'rivers',type:'line',source:'rivers',minzoom:2,paint:{'line-color':'#2876ab','line-width':['interpolate',['linear'],['zoom'],2,.3,7,1.6]}},
 {id:'borders',type:'line',source:'borders',paint:{'line-color':'#493b45','line-opacity':.6,'line-width':.85,'line-dasharray':[4,2]}},
 ...[['halo','#113851',5],['don','#61efff',2.6]].map(([id,color,width])=>({id,type:'line',source:'rivers',filter:['==',['get','don'],true],paint:{'line-color':color,'line-width':['interpolate',['linear'],['zoom'],0,width*.22,5,width]}})),
 {id:'cities',type:'symbol',source:'cities',minzoom:1.5,filter:['step',['zoom'],['<=',['get','rank'],1],3,['<=',['get','rank'],4],5,true],layout:{'symbol-sort-key':['get','rank'],'text-field':['get','title'],'text-font':['Arial Regular'],'text-size':12,'text-padding':10},paint:{'text-color':'#152b36','text-halo-color':'#f1f3e7','text-halo-width':1.5}}
];
const home={center:[36,37],zoom:Math.max(-1,Math.log2(Math.min(innerHeight-106,innerWidth-285)/195)),bearing:0,pitch:0};
const map=new maplibregl.Map({container:'map',style:{version:8,projection:{type:'globe'},sources,layers},...home,minZoom:-1.6,maxZoom:9,localFontFamily:'IBM Plex Sans',attributionControl:false,renderWorldCopies:false});
map.addControl(new maplibregl.AttributionControl({compact:false})).addControl(new maplibregl.ScaleControl(),'bottom-left');
map.on('error',e=>window.onerror(e.error.message));
function show(ids,b){for(const id of ids)map.setLayoutProperty(id,'visibility',b?'visible':'none')}
function base(physical){
 show(['earth'],physical);show(['land'],true);
 $('physical').classList.toggle('on',physical);$('vector').classList.toggle('on',!physical);level()
}
$('world').onclick=()=>map.flyTo({...home,duration:1300});
$('don').onclick=()=>map.flyTo({center:[40.2,50.7],zoom:5.35,duration:1450,pitch:0,bearing:0});
$('plus').onclick=()=>map.zoomIn();$('minus').onclick=()=>map.zoomOut();$('north').onclick=()=>map.resetNorthPitch();
function format(p){return p[1].toFixed(4)+'°, '+p[0].toFixed(4)+'°'}
map.on('mousemove',e=>{$('coords').textContent=map.project(e.lngLat).dist(e.point)<2?format(e.lngLat.wrap().toArray()):'—'});
function level(){
 $('level').textContent='z '+map.getZoom().toFixed(1);
 if(!fail){
 $('status').hidden=map.getZoom()<6 || !$('physical').classList.contains('on');
 $('status').textContent='[!] Показаны контуры Natural Earth. Детальные снимки пока не подключены.'
 }}
map.on('idle',level);map.on('moveend',level);
$('search').oninput=()=>{
 const q=$('search').value.toLowerCase().trim(),box=$('hits');box.replaceChildren();if(q.length<2)return;
 const add=(name,center)=>{const b=document.createElement('button');b.textContent=name;b.onclick=()=>{map.flyTo({center,zoom:7});box.replaceChildren();$('search').value=name};box.append(b)};
 const pair=q.split(/[,; ]+/).map(Number);
 if(pair.length===2&&Math.abs(pair[0])<=90&&Math.abs(pair[1])<=180)add(format([...pair].reverse()),pair.reverse());
 if('дон'.startsWith(q)){add('Дон · река',[40.2,50.7]);box.lastChild.onclick=()=>{$('don').click();box.replaceChildren();$('search').value='Дон'}}
 for(const f of citiesData.features.filter(f=>f.properties.title.toLowerCase().includes(q)).slice(0,5))add(f.properties.title,f.geometry.coordinates);
 if(!box.children.length)box.textContent='Нет совпадений в обзорном атласе'
};
$('search').onkeydown=e=>{if(e.key==='Enter')$('hits').querySelector('button')?.click()};
