// ECMWF Open Data (IFS / AIFS) weather layers for GeoLoom.
// GRIB2 CCSDS/AEC decoder adapted from GeoLibre grib2-aec.ts (MIT, © 2026 Qiusheng Wu).
const ECMWF_BASE='https://data.ecmwf.int/forecasts';
const ECMWF_ATTRIBUTION='<a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">ECMWF Open Data</a> · CC BY 4.0 · визуализация GeoLoom';
const WEATHER_TILE_SIZE=256;
const WEATHER_MODELS={
 ifs025:{name:'IFS 0.25°',dir:'ifs/0p25/oper',split:false,maxTileZoom:3},
 ifs01:{name:'IFS 0.1°',dir:'ifs/0p1/oper',split:true,maxTileZoom:4},
 aifs025:{name:'AIFS 0.25°',dir:'aifs-single/0p25/oper',split:false,maxTileZoom:3}
};
const WEATHER_LAYERS={
 temp2m:{kind:'temp',title:'Температура 2 м',unit:'°C',range:[-40,45],palette:'temp',fields:[{param:'2t',levtype:'sfc',celsius:true}]},
 temp850:{kind:'temp',title:'Температура 850 гПа',unit:'°C',range:[-50,35],palette:'temp',fields:[{param:'t',levtype:'pl',level:'850',celsius:true}]},
 temp500:{kind:'temp',title:'Температура 500 гПа',unit:'°C',range:[-55,10],palette:'temp',fields:[{param:'t',levtype:'pl',level:'500',celsius:true}]},
 temp250:{kind:'temp',title:'Температура 250 гПа',unit:'°C',range:[-75,-15],palette:'temp',fields:[{param:'t',levtype:'pl',level:'250',celsius:true}]},
 wind10m:{kind:'wind',title:'Ветер 10 м',unit:'м/с',range:[0,35],palette:'wind',fields:[{param:'10u',levtype:'sfc'},{param:'10v',levtype:'sfc'}]},
 wind850:{kind:'wind',title:'Ветер 850 гПа',unit:'м/с',range:[0,65],palette:'wind',fields:[{param:'u',levtype:'pl',level:'850'},{param:'v',levtype:'pl',level:'850'}]},
 wind250:{kind:'wind',title:'Ветер 250 гПа',unit:'м/с',range:[0,100],palette:'wind',fields:[{param:'u',levtype:'pl',level:'250'},{param:'v',levtype:'pl',level:'250'}]}
};
const WEATHER_PALETTES={
 temp:[[0,'#27156e'],[.14,'#2446c7'],[.28,'#2788e8'],[.40,'#57c8e8'],[.50,'#c8f0e4'],[.59,'#64c86a'],[.69,'#f4e35a'],[.79,'#ff9d2e'],[.89,'#e7482b'],[1,'#7a0d2d']],
 wind:[[0,'#23496b'],[.12,'#1f7a8c'],[.28,'#4fb8c9'],[.45,'#9fe0a0'],[.60,'#ffe066'],[.75,'#ff9f43'],[.88,'#ee4266'],[1,'#ffffff']]
};
function weatherPaletteStops(key){
 const id=key==='temp'?'weather-temp':key==='wind'?'weather-wind':key;
 if(typeof ColorLibrary!=='undefined'&&ColorLibrary.hasGradient(id))return ColorLibrary.stops(id);
 return (WEATHER_PALETTES[key]||[]).map(([pos,color])=>({pos,color}))
}
const WEATHER_BLANK=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0)).buffer;

// --- GRIB2 / CCSDS AEC decoder -------------------------------------------------
class AecBits{
 constructor(bytes){this.bytes=bytes;this.position=0}
 read(count){
  let value=0,remaining=count;
  while(remaining>0){
   const byte=this.bytes[this.position>>>3];
   if(byte===undefined)throw Error('AEC: поток оборван');
   const offset=this.position&7,take=Math.min(8-offset,remaining);
   value=value*(1<<take)+((byte>>>(8-offset-take))&((1<<take)-1));
   this.position+=take;remaining-=take
  }
  return value
 }
 fs(){
  let count=0;
  for(;;){
   const byte=this.bytes[this.position>>>3];
   if(byte===undefined)throw Error('AEC: поток оборван');
   const offset=this.position&7;
   if(offset===0&&byte===0){count+=8;this.position+=8;continue}
   if((byte>>>(7-offset))&1){this.position++;return count}
   count++;this.position++
  }
 }
 align(){this.position=(this.position+7)&~7}
}
const AEC_SECOND_EXTENSION=(()=>{
 const beta=[],start=[];
 for(let b=0;b<13;b++)for(let j=0;j<=b;j++){beta.push(b);start.push(beta.length-j-1)}
 return {beta,start}
})();
function aecIdBits(bits,flags){
 if(bits>16)return 5;
 if(bits>8)return 4;
 if(flags&16&&bits<=4)return bits<=2?1:2;
 return 3
}
function aecUnmap(residual,previous,min,max){
 const theta=Math.min(previous-min,max-previous);
 if(residual<=2*theta)return residual&1?previous-(residual+1)/2:previous+residual/2;
 return theta===previous-min?previous+(residual-theta):previous-(residual-theta)
}
function decodeAecScaled(bytes,count,scaling,flags,blockSize,rsi){
 const {bits,reference,binaryScale,decimalScale}=scaling;
 if(bits<1||bits>32)throw Error('AEC: неподдерживаемая разрядность '+bits);
 if(![8,16,32,64].includes(blockSize)||rsi<1)throw Error('AEC: неподдерживаемый блок');
 const reader=new AecBits(bytes),out=new Float32Array(count);
 const signed=!!(flags&1),preprocess=!!(flags&8),padRsi=!!(flags&32);
 const idBits=aecIdBits(bits,flags),uncompressedId=(1<<idBits)-1;
 const half=2**(bits-1),min=signed?-half:0,max=signed?half-1:2**bits-1;
 const mult=2**binaryScale,div=10**decimalScale;
 const toSigned=v=>signed&&v>=half?v-2*half:v;
 let written=0,previous=0;
 const emit=(value,isReference)=>{
  if(written>=count)return;
  let sample;
  if(!preprocess)sample=toSigned(value);
  else if(isReference){previous=toSigned(value);sample=previous}
  else{previous=aecUnmap(value,previous,min,max);sample=previous}
  out[written++]=(reference+sample*mult)/div
 };
 while(written<count){
  let block=0;
  while(block<rsi&&written<count){
   const referenceBlock=preprocess&&block===0;
   const id=reader.read(idBits);
   if(id===0){
    const second=reader.read(1)===1;
    if(referenceBlock)emit(reader.read(bits),true);
    if(second){
     let index=referenceBlock?1:0;
     while(index<blockSize){
      const m=reader.fs();
      const pair=AEC_SECOND_EXTENSION.beta[m];
      if(pair===undefined)throw Error('AEC: неверный второй код');
      const d1=m-AEC_SECOND_EXTENSION.start[m];
      if((index&1)===0){emit(pair-d1,false);index++}
      emit(d1,false);index++
     }
    }else{
     let zeroBlocks=reader.fs()+1;
     if(zeroBlocks===5)zeroBlocks=Math.min(rsi-block,64-(block%64));
     else if(zeroBlocks>5)zeroBlocks--;
     const zeros=zeroBlocks*blockSize-(referenceBlock?1:0);
     for(let i=0;i<zeros;i++)emit(0,false);
     block+=zeroBlocks-1
    }
   }else if(id===uncompressedId){
    if(referenceBlock)emit(reader.read(bits),true);
    for(let index=referenceBlock?1:0;index<blockSize;index++)emit(reader.read(bits),false)
   }else{
    const k=id-1;
    if(referenceBlock)emit(reader.read(bits),true);
    const length=blockSize-(referenceBlock?1:0),high=new Array(length);
    for(let index=0;index<length;index++)high[index]=reader.fs();
    for(let index=0;index<length;index++)emit(high[index]*2**k+(k?reader.read(k):0),false)
   }
   block++
  }
  if(padRsi)reader.align()
 }
 return out
}
function signMagnitude(view,offset,bytes){
 let value=0;
 for(let i=0;i<bytes;i++)value=value*256+view.getUint8(offset+i);
 const sign=2**(bytes*8-1);
 return value>=sign?-(value-sign):value
}
function decodeGrib2(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length<16||bytes[0]!==0x47||bytes[1]!==0x52||bytes[2]!==0x49||bytes[3]!==0x42)throw Error('GRIB: неверный заголовок');
 if(bytes[7]!==2)throw Error('GRIB: поддерживается только редакция 2');
 let offset=16,grid=null,start5=-1,encodedCount=0,packing=-1,bitmap=null;
 while(offset+5<=bytes.length){
  if(bytes[offset]===0x37&&bytes[offset+1]===0x37&&bytes[offset+2]===0x37&&bytes[offset+3]===0x37)break;
  const length=view.getUint32(offset),number=bytes[offset+4];
  if(length<5||offset+length>bytes.length)throw Error('GRIB: повреждённая секция');
  if(number===3){
   const template=view.getUint16(offset+12);
   if(template!==0)throw Error('GRIB: сетка 3.'+template+' не поддерживается');
   const basic=view.getUint32(offset+38),subdivisions=view.getUint32(offset+42);
   const unit=basic===0||basic===0xffffffff||subdivisions===0||subdivisions===0xffffffff?1e-6:basic/subdivisions;
   grid={
    ni:view.getUint32(offset+30),nj:view.getUint32(offset+34),
    lat1:signMagnitude(view,offset+46,4)*unit,lon1:signMagnitude(view,offset+50,4)*unit,
    lat2:signMagnitude(view,offset+55,4)*unit,lon2:signMagnitude(view,offset+59,4)*unit,
    di:view.getUint32(offset+63)*unit,dj:view.getUint32(offset+67)*unit,scan:bytes[offset+71]
   }
  }else if(number===5){
   start5=offset;encodedCount=view.getUint32(offset+5);packing=view.getUint16(offset+9)
  }else if(number===6){
   const indicator=bytes[offset+5];
   if(indicator===0)bitmap=bytes.subarray(offset+6,offset+length);
   else if(indicator!==255)throw Error('GRIB: неподдерживаемая битовая карта');
  }else if(number===7){
   if(!grid||start5<0)throw Error('GRIB: данные раньше сетки');
   const points=grid.ni*grid.nj;
   if(!(points>0&&points<=16000000)||encodedCount>points)throw Error('GRIB: неверный размер сетки');
   const data=bytes.subarray(offset+5,offset+length);
   const scaling={
    reference:view.getFloat32(start5+11),binaryScale:signMagnitude(view,start5+15,2),
    decimalScale:signMagnitude(view,start5+17,2),bits:bytes[start5+19]
   };
   let packed;
   if(packing===42)packed=decodeAecScaled(data,encodedCount,scaling,bytes[start5+21],bytes[start5+22],view.getUint16(start5+23));
   else if(packing===0){
    packed=new Float32Array(encodedCount);
    const cursor=new AecBits(data),bits=scaling.bits,more=2**scaling.binaryScale,div=10**scaling.decimalScale;
    for(let i=0;i<encodedCount;i++)packed[i]=(scaling.reference+(bits?cursor.read(bits):0)*more)/div
   }else throw Error('GRIB: упаковка 5.'+packing+' не поддерживается');
   if(bitmap){
    const out=new Float32Array(points);let next=0;
    for(let i=0;i<points;i++)out[i]=(bitmap[i>>>3]>>>(7-(i&7)))&1?packed[next++]??NaN:NaN;
    packed=out
   }
   if(packed.length!==points)throw Error('GRIB: число значений не совпадает с сеткой');
   return {grid,values:packed}
  }
  offset+=length
 }
 throw Error('GRIB: нет секции данных')
}

// --- Grid sampling, colouring and raster tiles ---------------------------------
function weatherGridInfo(grid){
 if(grid.scan&0x30)throw Error('GRIB: режим сканирования не поддерживается');
 return {...grid,
  rowStep:grid.lat2>grid.lat1?grid.dj:-grid.dj,
  lonStep:grid.scan&0x80?-grid.di:grid.di
 }
}
function prepareField(decoded){
 const grid=weatherGridInfo(decoded.grid);
 grid.lon1=((grid.lon1+540)%360)-180;
 return {grid,values:decoded.values}
}
function sampleGrid(field,lng,lat){
 const {grid,values:values}=field,{ni,nj,lat1,rowStep,lon1,lonStep}=grid;
 let fy=(lat-lat1)/rowStep;
 let y0,y1,ty;
 if(fy<=0){y0=y1=0;ty=0}
 else if(fy>=nj-1){y0=y1=nj-1;ty=0}
 else{y0=Math.floor(fy);y1=y0+1;ty=fy-y0}
 let fx=(((lng-lon1)%360)+360)%360/(lonStep||grid.di);
 fx=((fx%ni)+ni)%ni;
 const x0=Math.floor(fx),tx=fx-x0,xa=x0%ni,xb=(xa+1)%ni;
 const a=values[y0*ni+xa],b=values[y0*ni+xb],c=values[y1*ni+xa],d=values[y1*ni+xb];
 return (a*(1-tx)+b*tx)*(1-ty)+(c*(1-tx)+d*tx)*ty
}
function hexRgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
function weatherLut(cfg){
 const stops=weatherPaletteStops(cfg.palette).map(s=>[Number(s.pos),hexRgb(String(s.color).slice(0,7))]);
 const lut=new Uint8ClampedArray(256*4);
 for(let i=0;i<256;i++){
  const t=i/255;
  let k=0;while(k<stops.length-2&&t>stops[k+1][0])k++;
  const [t0,c0]=stops[k],[t1,c1]=stops[k+1],f=Math.max(0,Math.min(1,(t-t0)/(t1-t0||1)));
  lut[i*4]=Math.round(c0[0]+(c1[0]-c0[0])*f);
  lut[i*4+1]=Math.round(c0[1]+(c1[1]-c0[1])*f);
  lut[i*4+2]=Math.round(c0[2]+(c1[2]-c0[2])*f);
  lut[i*4+3]=cfg.kind==='wind'?Math.round(90+150*Math.min(1,t*4)):255
 }
 return lut
}
function makeCanvas(width,height){
 if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(width,height);
 const c=document.createElement('canvas');c.width=width;c.height=height;return c
}
function canvasBlob(canvas){
 if(canvas.convertToBlob)return canvas.convertToBlob({type:'image/png'});
 return new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
}
async function renderWeatherTile(id,z,x,y){
 const data=activeWeather.get(id),cfg=WEATHER_LAYERS[id];
 const canvas=makeCanvas(WEATHER_TILE_SIZE,WEATHER_TILE_SIZE),ctx=canvas.getContext('2d');
 if(!data||!cfg)return canvasBlob(canvas);
 const image=ctx.createImageData(WEATHER_TILE_SIZE,WEATHER_TILE_SIZE),px=image.data,lut=weatherLut(cfg);
 const n=2**z,min=cfg.range[0],max=cfg.range[1],span=max-min||1,kind=cfg.kind;
 const denom=WEATHER_TILE_SIZE*n;
 for(let py=0;py<WEATHER_TILE_SIZE;py++){
  const ny=(y+(py+.5)/WEATHER_TILE_SIZE)/n;
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*ny)))*180/Math.PI;
  for(let pxi=0;pxi<WEATHER_TILE_SIZE;pxi++){
   const lng=((x+(pxi+.5)/WEATHER_TILE_SIZE)/n)*360-180;
   let value;
   if(kind==='temp')value=sampleGrid(data, lng,lat);
   else{
    const u=sampleGrid(data.u,lng,lat),v=sampleGrid(data.v,lng,lat);
    value=Math.hypot(u,v)
   }
   if(!Number.isFinite(value))continue;
   const t=Math.max(0,Math.min(1,(value-min)/span)),idx=Math.round(t*255)*4,o=(py*WEATHER_TILE_SIZE+pxi)*4;
   px[o]=lut[idx];px[o+1]=lut[idx+1];px[o+2]=lut[idx+2];px[o+3]=lut[idx+3]
  }
 }
 ctx.putImageData(image,0,0);
 return canvasBlob(canvas)
}
const activeWeather=new Map();
