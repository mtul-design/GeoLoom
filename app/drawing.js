'use strict';
// A single GeoJSON source, with one set of filtered style layers per user layer.
const drawStateIds=new Set(), drawingLayers=new Map();
let lastDrawing=null,layerOrder='';
function syncSelectionState(){
 if(!map.style)return;
 if(!map.getSource('draw'))return;
 const ids=new Set([...drawStateIds,selected,editId]);drawStateIds.clear();
 for(const id of ids)if(id){
  if(id===selected||id===editId)drawStateIds.add(id);
  map.setFeatureState({source:'draw',id},{selected:id===selected,editing:id===editId})
 }
}
function drawingAnchor(layer){
 const i=book.layers.indexOf(layer);
 for(let j=i-1;j>=0;j--){
  const ids=drawingLayers.get(book.layers[j].id);
  if(ids)return ids[0]
 }
 return 'editor-scene'
}
function syncDrawingLayers(){
 const list=book.layers.filter(l=>!l.deleted&&!l.analysis).reverse();
 const order=list.map(l=>l.id).join(',');
 if(layerOrder===order)return;
 layerOrder=order;
 for(const ids of drawingLayers.values())for(const id of ids){LayerStack.custom.delete(id);map.removeLayer(id)}
 drawingLayers.clear();
 const selectedExpr=['boolean',['feature-state','selected'],false];
 for(const l of list){
  const ids=[];drawingLayers.set(l.id,ids);
  function add(id,type,role,paint,layout={}){
   if(l.id!=='home')id+='-'+l.id;
   LayerStack.custom.set(id,'user:'+l.id);
   const filter=['all',['==',['get','layerId'],l.id],['==',['get','role'],role]];
   map.addLayer({id,type,source:'draw',filter,paint,layout},'editor-scene');ids.push(id)
  }
  const color=['get','color'],alpha=['get','alpha'];
  add('shape-fill','fill','area',{'fill-color':color,'fill-opacity':alpha});
  add('shape-outline-halo','line','area',{'line-color':'#ffffff','line-opacity':['*',['get','edge'],.8],'line-width':['case',selectedExpr,6,4.4]},{'line-join':'round','line-cap':'round'});
  add('shape-outline','line','area',{'line-color':['get','stroke'],'line-opacity':['get','edge'],'line-width':['case',selectedExpr,3.4,2.2]},{'line-join':'round','line-cap':'round'});
  add('path','line','path',{'line-color':color,'line-opacity':alpha,'line-width':['case',selectedExpr,4.5,2.8]},
   {'line-join':'round','line-cap':'round'});
  for(const [id,role,radius] of [['points','pin',['case',selectedExpr,8,5]],['vertices','vertex',['case',selectedExpr,5.5,4]],['path-dividers','divider',3]]){
   add(id,'circle',role,{'circle-radius':radius,'circle-color':color,'circle-opacity':alpha,
    'circle-stroke-width':1.6,'circle-stroke-color':'#ffffff','circle-stroke-opacity':alpha})
  }
  add('path-labels','symbol','label',{'text-color':'#ffffff','text-halo-color':'#18212b','text-halo-width':1.5,'text-opacity':alpha},
   {'text-field':['get','label'],'text-font':['Arial Regular'],'text-size':12,'text-padding':2,'text-allow-overlap':true,'text-offset':[0,-1.1]})
 }
}
function drawingFeatures(r,out){
 const {id,kind,pts,layerId}=r,alpha=(r.opacity??100)/100;
 const props={id,kind,layerId,color:rowColor(r),alpha};
 const put=(role,type,coordinates,extra)=>out.push({type:'Feature',properties:{...props,role,...extra},geometry:{type,coordinates}});
 if(kind==='pin'){
  if(!alpha)return;
  put('pin','Point',pts[0]);
  if(folderOf(r.folderId)?.labels){
   const lines=rowMeasurements(r).map(m=>{const t=typeOf(m.typeId);return t?m.value+' · '+t.name:''}).filter(Boolean);
   if(lines.length)put('label','Point',pts[0],{label:lines.join('\n')});
  }
  return
 }
 if(areaRow(r)&&!(kind==='polygon'&&pts.length<3)){
  if(r.threeD||r.baseMode==='sea'||r.base)return;
  const edge=(r.strokeOpacity??r.opacity??100)/100,fill=rowFillAlpha(r);
  if(fill||edge)put('area','Polygon',[Geo.ring(r)],{stroke:r.stroke||props.color,edge,alpha:r.imageId?0:fill});
  return
 }
 if(!alpha)return;
 if(pts.length>1)put('path','LineString',pts);
 if(r.showPoints!==false)pts.forEach((p,index)=>put('vertex','Point',p,{index}));
 if((kind==='path'||kind==='line')&&r.divisions!==false&&pts.length>1){
  const {total,divisions}=rowDistance(r,map.getZoom()),closed=meters(pts[0],pts[pts.length-1])<1e-6;
  put('label','Point',pts[0],{label:closed?fmtMeters(total):'0 м'});
  for(const d of divisions){put('divider','Point',d.pos);put('label','Point',d.pos,{label:d.label})}
  if(!closed)put('label','Point',pts[pts.length-1],{label:fmtMeters(total)})
 }
}
// Apply the layer multiplier at render time. Keep object values and undo snapshots intact.
function withLayerOpacity(r){
 const opacity=layerOf(r.layerId)?.opacity;
 if(!Number.isFinite(opacity)||opacity>=1||opacity<0)return r;
 return {...r,opacity:(r.opacity??100)*opacity,fillOpacity:rowFillAlpha(r)*100*opacity,
  strokeOpacity:(r.strokeOpacity??r.opacity??100)*opacity}
}
function draw(){
 if(!map.style)return;
 const source=map.getSource('draw');if(!source)return;
 syncDrawingLayers();
 const show=$('mine').checked, draft=currentDraft();
 const active=show?(preview||draft||rows.find(r=>r.id===editId&&editable(r))):null;
 const zoom=map.getZoom();
 const key=[source,book,rows,mode&&route,mode,draftShape,mode&&draftStyle,mode&&draftColor,preview,show,zoom];
 if(!lastDrawing||key.some((v,i)=>v!==lastDrawing.key[i])){
  const visible=show?rows.filter(isVisible).map(r=>preview?.id===r.id?preview:r):[];
  if(show&&draft?.pts.length)visible.push(preview?.id===draft.id?preview:draft);
  if(show&&preview?.pts?.length&&!visible.some(r=>r.id===preview.id))visible.push(preview);
  if(book.layers.some(l=>l.opacity<1)){
   for(let i=0;i<visible.length;i++)visible[i]=withLayerOpacity(visible[i])
  }
  window.ImageOverlay?.syncObjects?.(visible);
  const features=[];
  for(const r of visible)drawingFeatures(r,features);
  // Keep symbols and the 3D scene independent of draped geometry.
  const areas=new Set(),paths=new Set();
  for(const {properties:{role,layerId}} of features){
   if(role==='area')areas.add(layerId);
   if(role==='path')paths.add(layerId)
  }
  for(const [layerId,ids] of drawingLayers){
   for(const id of ids){
    const type=map.getLayer(id)?.type;
    if(type!=='line'&&type!=='fill')continue;
    const visible=(id==='path'||id.startsWith('path-')?paths:areas).has(layerId);
    if((map.getLayoutProperty(id,'visibility')!=='none')!==visible)
     map.setLayoutProperty(id,'visibility',visible?'visible':'none')
   }
  }
  source.setData({type:'FeatureCollection',features});
  const order=new Map(book.layers.map((l,i)=>[l.id,i]));
  const raised=visible.filter(r=>areaRow(r)&&(r.threeD||r.baseMode==='sea'||r.base)).sort((a,b)=>order.get(b.layerId)-order.get(a.layerId));
  lastDrawing={key,raised:raised.map(r=>layerOf(r.layerId)?.locked?{...r,locked:true}:r)};
  Analysis.update()
 }
 syncSelectionState();
 GeoScene.update(lastDrawing.raised,active?.pts.length?active:null,editTool);
 paintNodes()
}
function setupDrawing(){
 map.addSource('draw',{type:'geojson',data:collection([]),promoteId:'id',tolerance:0});
 GeoScene.setup();syncDrawingLayers();
 map.on('zoomend',draw);
 map.on('render',paintNodes)
}
