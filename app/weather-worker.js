importScripts('weather-core.js?v=1');
onmessage=async({data:{seq,bytes,id,field,tile}})=>{
 try{
  if(bytes){
   const value=prepareField(decodeGrib2(bytes));
   postMessage({seq,value},[value.values.buffer]);return
  }
  if(!tile){activeWeather.delete(id);return}
  if(field)activeWeather.set(id,field);
  const value=await renderWeatherTile(id,...tile);
  postMessage({seq,value})
 }catch(e){postMessage({seq,error:e.message})}
};
