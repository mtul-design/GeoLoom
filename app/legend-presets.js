/* Layer sections stay editable across maps. Only the vertical origin is rebased. */
const LegendPresets=(()=>{
 function source(section){
  if(!section?.id)return '';
  if(section.id.startsWith('layer:'))return section.id.slice(6);
  if(section.layerId)return section.layerId;
  const i=section.id.lastIndexOf(':');
  if(i<0||section.id.startsWith('topo:')||section.id.startsWith('basemap:'))return '';
  return section.id.slice(0,i)
 }
 function names(sections){
  const result=new Map();
  for(const section of sections){
   const id=source(section);
   if(id&&(!result.has(id)||section.kind==='heading'))result.set(id,section.kind==='heading'?section.label:id)
  }
  return result
 }
 function signature(sections,title){
  return JSON.stringify([title,...sections.map(s=>s.id)])
 }
 function compose(sections,title,presets){
  const items=LegendBlocks.split(LegendBlocks.fromMap(sections,title));
  const done=new Set(),result=[];
  let shift=0;
  for(const item of items){
   const id=item.layer;
   const preset=presets.get(id);
   if(!preset?.length){
    result.push({...item,y:item.y+shift});
    continue
   }
   if(done.has(id))continue;
   done.add(id);
   const original=items.filter(a=>a.layer===id);
   const top=Math.min(...preset.map(a=>a.y));
   const offset=item.y+shift-top;
   const end=Math.max(...original.map(a=>a.y+a.h));
   const bottom=Math.max(...preset.map(a=>a.y+a.h));
   for(const a of preset)result.push({...a,y:a.y+offset});
   shift+=bottom-top-(end-item.y)
  }
  return result
 }
 return {source,names,signature,compose}
})();
