'use strict';
// Table and archive readers for the import wizard. No DOM state and no third-party code.
window.ImportTables=(()=>{
 const MAX_BYTES=32*1024*1024, MAX_ROWS=50000, MAX_VERTICES=1000000, MAX_COLS=256;
 const MISSING=new Set(['','-','—','–','н/д','нд','n/a','na','null','none','nan','нет','нет данных','...','…','?']);
 const enc=new TextEncoder();
 const decodeUtf8=new TextDecoder('utf-8',{fatal:true});
 const dec = (bytes,label='utf-8')=>new TextDecoder(label).decode(bytes);
 function decodeText(bytes){
  const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  if(b[0]===0xEF&&b[1]===0xBB&&b[2]===0xBF)return dec(b.subarray(3));
  if(b[0]===0xFF&&b[1]===0xFE)return dec(b.subarray(2),'utf-16le');
  if(b[0]===0xFE&&b[1]===0xFF)return dec(b.subarray(2),'utf-16be');
  try{return decodeUtf8.decode(b)}catch{return dec(b,'windows-1251')}
 }
 const isMissing=v=>MISSING.has(String(v??'').trim().toLowerCase());
 function readNumber(value,decimal){
  const raw=String(value??'').trim();
  if(isMissing(raw))return null;
  let s=raw.replace(/[\s\u00A0\u202F]/g,'').replace(/−/g,'-');
  if(decimal===','){if(s.includes(','))s=s.replace(/\./g,'').replace(',','.')}
  else if(decimal==='.'){if(s.includes('.'))s=s.replace(/,/g,'');else if(s.includes(','))s=s.replace(',','.')}
  else{
   if(s.includes(',')&&s.includes('.')){
    const at=Math.max(s.lastIndexOf(','),s.lastIndexOf('.'));const d=s[at];
    s=s.replace(/[.,]/g,c=>c===d?'.':'')
   }else if(s.includes(','))s=s.replace(',','.')
  }
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s))return null;
  const n=Number(s);return Number.isFinite(n)?n:null
 }
 function detectDelimiter(text){
  const lines=text.split(/\r?\n/).filter(l=>l.trim()).slice(0,8);
  let best=';',score=0;
  for(const d of [';','\t',',','|']){
   let n=0;
   for(const line of lines.slice(0,5)){
    let q=false;
    for(let i=0;i<line.length;i++){const c=line[i];if(c==='"')q=!q;else if(!q&&c===d)n++}
   }
   if(n>score){score=n;best=d}
  }
  return best
 }
 function parseDelimited(text,sep){
  const rows=[];let row=[],cell='',quoted=false,afterQuote=false,line=1,rowLine=1;
  const fail=msg=>{throw Error('CSV · строка '+rowLine+': '+msg)};
  const pushRow=()=>{
   const clean=row.map(v=>v.trim());
   if(clean.some(Boolean))rows.push(clean);
   if(rows.length>MAX_ROWS+10)throw Error('В таблице более '+MAX_ROWS.toLocaleString('ru-RU')+' строк.');
   row=[]
  };
  for(let i=0;i<=text.length;i++){
   const ch=text[i];
   if(quoted){
    if(ch==='"'){
     if(text[i+1]==='"'){cell+='"';i++}else{quoted=false;afterQuote=true}
    }else{
     if(ch==='\n')line++;
     cell+=ch
    }
    continue
   }
   if(afterQuote){
    if(ch===sep){row.push(cell);cell='';afterQuote=false}
    else if(ch==='\n'||ch==='\r'||ch===undefined){
     row.push(cell);cell='';afterQuote=false;pushRow();
     if(ch==='\r'&&text[i+1]==='\n')i++;
     line++;rowLine=line
    }else if(ch===' '||ch==='\t'){ /* allow spaces after a closing quote */ }
    else fail('лишние символы после закрывающей кавычки')
    continue
   }
   if(ch==='"'){
    if(cell.length===0)quoted=true;else fail('кавычка внутри незакавыченного текста')
   }else if(ch===sep){row.push(cell);cell=''}
   else if(ch==='\n'||ch==='\r'||ch===undefined){
    row.push(cell);cell='';pushRow();
    if(ch==='\r'&&text[i+1]==='\n')i++;
    line++;rowLine=line
   }else cell+=ch;
   if(row.length>MAX_COLS)throw Error('В таблице более '+MAX_COLS+' столбцов.');
  }
  if(quoted)fail('не закрыта кавычка');
  return rows
 }
 function parseCSV(bytes){
  const text=decodeText(bytes);
  if(!text.trim())throw Error('Файл пуст.');
  const delimiter=detectDelimiter(text);
  const rows=parseDelimited(text,delimiter);
  if(!rows.length)throw Error('В файле нет данных.');
  return {sheets:[{name:'Таблица',rows}],delimiter}
 }

 // ---------- ZIP (stored/deflated) without dependencies ----------
 const crcTable=(()=>{
  const t=new Uint32Array(256);
  for(let n=0;n<256;n++){
   let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0
  }
  return t
 })();
 function crc32(data){
  let c=0xFFFFFFFF;
  for(let i=0;i<data.length;i++)c=crcTable[(c^data[i])&255]^(c>>>8);
  return (c^0xFFFFFFFF)>>>0
 }
 const u16=(d,o)=>d[o]|d[o+1]<<8;
 const u32=(d,o)=>(d[o]|d[o+1]<<8|d[o+2]<<16|d[o+3]<<24)>>>0;
 function findEOCD(d){
  for(let i=d.length-22;i>=Math.max(0,d.length-22-65535);i--)if(u32(d,i)===0x06054b50)return i;
  throw Error('Повреждён ZIP-архив.')
 }
 async function unzipEntries(bytes){
  const d=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  if(d.length<22)throw Error('Повреждён ZIP-архив.');
  const eocd=findEOCD(d);
  const count=u16(d,eocd+10),cdSize=u32(d,eocd+12),cdOff=u32(d,eocd+16);
  if(count===0xFFFF||cdOff===0xFFFFFFFF||cdSize===0xFFFFFFFF)throw Error('ZIP64 не поддерживается.');
  if(count>512)throw Error('В архиве слишком много файлов.');
  if(cdOff+cdSize>d.length)throw Error('Повреждён ZIP-архив.');
  const entries=[];let p=cdOff,total=0;
  for(let i=0;i<count;i++){
   if(u32(d,p)!==0x02014b50)throw Error('Повреждён ZIP-архив.');
   const flags=u16(d,p+8),method=u16(d,p+10),crc=u32(d,p+16),csize=u32(d,p+20),usize=u32(d,p+24);
   const nlen=u16(d,p+28),elen=u16(d,p+30),clen=u16(d,p+32),lho=u32(d,p+42);
   if(csize===0xFFFFFFFF||usize===0xFFFFFFFF||lho===0xFFFFFFFF)throw Error('ZIP64 не поддерживается.');
   const name=new TextDecoder('utf-8').decode(d.subarray(p+46,p+46+nlen));
   if(/^([a-z]:|[\\/])/i.test(name)||name.split(/[\\/]/).includes('..'))throw Error('Недопустимый путь в архиве.');
   total+=usize;
   if(usize>MAX_BYTES||total>2*MAX_BYTES)throw Error('Распакованный архив слишком велик.');
   entries.push({name,method,crc,csize,usize,lho});
   p+=46+nlen+elen+clen
  }
  return {bytes:d,entries}
 }
 async function readZipEntry(zip,entry,limit=MAX_BYTES){
  if(entry.usize>limit)throw Error('Файл внутри архива превышает лимит 32 МБ.');
  const d=zip.bytes,p=entry.lho;
  if(u32(d,p)!==0x04034b50)throw Error('Повреждён ZIP-архив.');
  const start=p+30+u16(d,p+26)+u16(d,p+28),end=start+entry.csize;
  if(end>d.length)throw Error('Повреждён ZIP-архив.');
  const comp=d.subarray(start,end);
  let out;
  if(entry.method===0)out=comp.slice();
  else if(entry.method===8){
   if(typeof DecompressionStream==='undefined')throw Error('Чтение сжатых ZIP/XLSX не поддерживается этой версией WebView2. Обновите WebView2 или сохраните таблицу в CSV.');
   const reader=new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
   const chunks=[];let size=0;
   try{
    for(;;){
     const {done,value}=await reader.read();if(done)break;
     size+=value.length;
     if(size>limit){await reader.cancel();throw Error('Распакованный файл превышает лимит 32 МБ.')}
     chunks.push(value)
    }
   }catch(error){
    if(error?.message?.includes('превышает лимит'))throw error;
    throw Error('Не удалось распаковать данные архива.')
   }
   out=new Uint8Array(size);let off=0;
   for(const c of chunks){out.set(c,off);off+=c.length}
  }else throw Error('Сжатие ZIP этого типа не поддерживается.');
  if(out.length!==entry.usize||crc32(out)!==entry.crc)throw Error('Повреждён ZIP-архив (контрольная сумма).');
  return out
 }
 function writeZipStored(files){
  const locals=[],centrals=[];let offset=0;
  for(const {name,data} of files){
   const n=enc.encode(name),crc=crc32(data),size=data.length;
   const local=new Uint8Array(30+n.length),lv=new DataView(local.buffer);
   lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);
   lv.setUint16(10,0,true);lv.setUint16(12,0x21,true);
   lv.setUint32(14,crc,true);lv.setUint32(18,size,true);lv.setUint32(22,size,true);
   lv.setUint16(26,n.length,true);local.set(n,30);
   const central=new Uint8Array(46+n.length),cv=new DataView(central.buffer);
   cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);
   cv.setUint16(8,0x800,true);cv.setUint16(10,0,true);cv.setUint16(12,0,true);cv.setUint16(14,0x21,true);
   cv.setUint32(16,crc,true);cv.setUint32(20,size,true);cv.setUint32(24,size,true);
   cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);central.set(n,46);
   locals.push(local,data);centrals.push(central);offset+=local.length+size
  }
  const cdSize=centrals.reduce((s,c)=>s+c.length,0);
  const eocd=new Uint8Array(22),ev=new DataView(eocd.buffer);
  ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);
  ev.setUint32(12,cdSize,true);ev.setUint32(16,offset,true);
  const out=new Uint8Array(offset+cdSize+22);let at=0;
  for(const part of [...locals,...centrals,eocd]){out.set(part,at);at+=part.length}
  return out
 }
 async function normalizeShapeZip(bytes){
  const zip=await unzipEntries(bytes);
  const ignored=name=>name.endsWith('/')||/(^|\/)(__MACOSX|\.DS_Store)(\/|$)/i.test(name);
  const shpEntries=zip.entries.filter(e=>!ignored(e.name)&&/\.shp$/i.test(e.name));
  if(!shpEntries.length)throw Error('В ZIP не найден файл Shapefile (.shp).');
  if(shpEntries.length>1)throw Error('В ZIP допускается один Shapefile (.shp).');
  const shp=shpEntries[0];
  const dir=shp.name.replace(/[^/\\]+$/,'').toLowerCase();
  const stem=shp.name.replace(/^.*[\\/]/,'').replace(/\.shp$/i,'').toLowerCase();
  const wanted={shp};
  for(const e of zip.entries){
   if(ignored(e.name))continue;
   const m=e.name.match(/\.(shx|dbf|prj|cpg)$/i);if(!m)continue;
   const d=e.name.replace(/[^/\\]+$/,'').toLowerCase();
   const s=e.name.replace(/^.*[\\/]/,'').replace(/\.[^.]+$/,'').toLowerCase();
   if(d===dir&&s===stem){
    const ext=m[1].toLowerCase();
    if(wanted[ext])throw Error('В ZIP дублируется файл .'+ext);
    wanted[ext]=e
   }
  }
  const missing=['shx','dbf','prj'].filter(k=>!wanted[k]);
  if(missing.length)throw Error('В ZIP не хватает файлов Shapefile: '+missing.map(x=>'.'+x).join(', ')+'.');
  const files=[];let total=0;
  for(const ext of ['shp','shx','dbf','prj','cpg']){
   if(!wanted[ext])continue;
   const data=await readZipEntry(zip,wanted[ext],MAX_BYTES);
   total+=data.length;
   if(total>MAX_BYTES)throw Error('Распакованный Shapefile превышает 32 МБ.');
   files.push({name:'geoloom.'+ext,data})
  }
  return writeZipStored(files)
 }

 // ---------- XLSX ----------
 function parseXml(bytes){
  const text=decodeUtf8.decode(bytes);
  if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('В XLSX запрещены DTD и сущности.');
  const doc=new DOMParser().parseFromString(text,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw Error('Повреждён XML внутри XLSX.');
  return doc
 }
 function resolveTarget(target){
  let s=String(target||'').replace(/\\/g,'/');
  if(s.startsWith('/'))s=s.slice(1);else s='xl/'+s;
  const parts=[];
  for(const p of s.split('/')){if(!p||p==='.')continue;if(p==='..')parts.pop();else parts.push(p)}
  return parts.join('/').toLowerCase()
 }
 async function readXLSX(bytes){
  const zip=await unzipEntries(bytes);
  const byName=new Map();
  for(const e of zip.entries)byName.set(e.name.replace(/\\/g,'/').toLowerCase(),e);
  const required=async name=>{
   const e=byName.get(name.toLowerCase());if(!e)throw Error('В XLSX не найден '+name+'.');
   return readZipEntry(zip,e,MAX_BYTES)
  };
  let shared=[];
  try{
   const e=byName.get('xl/sharedstrings.xml');
   if(e){
    const xml=parseXml(await readZipEntry(zip,e,MAX_BYTES));
    for(const si of xml.getElementsByTagName('si'))shared.push([...si.getElementsByTagName('t')].map(t=>t.textContent).join(''))
   }
  }catch(error){if(error?.message?.startsWith('В XLSX')||error?.message?.startsWith('Повреждён'))throw error;throw Error('Не удалось прочитать строки XLSX.')}
  const wb=parseXml(await required('xl/workbook.xml'));
  const rels=parseXml(await required('xl/_rels/workbook.xml.rels'));
  const targets=new Map();
  for(const rel of rels.getElementsByTagName('Relationship'))targets.set(rel.getAttribute('Id'),rel.getAttribute('Target'));
  const sheetEls=[...wb.getElementsByTagName('sheet')];
  if(!sheetEls.length)throw Error('В XLSX нет листов.');
  if(sheetEls.length>30)throw Error('В XLSX более 30 листов.');
  const sheets=[];
  for(const [idx,sheetEl] of sheetEls.entries()){
   const name=sheetEl.getAttribute('name')||('Лист '+(idx+1));
   let rid=sheetEl.getAttribute('r:id');
   if(!rid)for(const a of sheetEl.attributes)if(a.localName==='id')rid=a.value;
   const target=targets.get(rid);
   if(!target)throw Error('В XLSX не найдена таблица листа «'+name+'».');
   const path=resolveTarget(target);
   const e=byName.get(path);
   if(!e)throw Error('В XLSX не найден лист «'+name+'».');
   const doc=parseXml(await readZipEntry(zip,e,MAX_BYTES));
   const rows=[];
   for(const rowEl of doc.getElementsByTagName('row')){
    const cells=[];
    for(const c of rowEl.getElementsByTagName('c')){
     const ref=c.getAttribute('r')||'',letters=(ref.match(/^[A-Z]+/i)||[''])[0].toUpperCase();
     let col=0;for(const ch of letters)col=col*26+ch.charCodeAt(0)-64;
     col=col?col-1:cells.length;
     if(col>=MAX_COLS)throw Error('В листе XLSX более '+MAX_COLS+' столбцов.');
     const type=c.getAttribute('t')||'';
     let value='';
     if(type==='inlineStr')value=[...c.getElementsByTagName('t')].map(t=>t.textContent).join('');
     else{
      const v=c.getElementsByTagName('v')[0]?.textContent??'';
      if(type==='s')value=shared[Number(v)]??'';
      else if(type==='b')value=v==='1'?'TRUE':'FALSE';
      else value=v
     }
     while(cells.length<col)cells.push('');
     cells[col]=String(value)
    }
    while(cells.length&&cells[cells.length-1]==='')cells.pop();
    if(cells.some(v=>String(v).trim()!==''))rows.push(cells);
    if(rows.length>MAX_ROWS+10)throw Error('В листе «'+name+'» более '+MAX_ROWS.toLocaleString('ru-RU')+' строк.');
   }
   sheets.push({name,rows})
  }
  return {sheets}
 }

 // ---------- table role detection ----------
 const ROLE_ORDER=['kind','id','order','lon','lat','unit','type','value','name','folder','note','level','color'];
 const ROLE_LABELS={auto:'Авто',ignore:'Не импортировать',lon:'Долгота',lat:'Широта',name:'Название',folder:'Папка',note:'Заметка',unit:'Единица',type:'Тип измерения',value:'Значение',measurement:'Измерение',kind:'Геометрия',id:'ID объекта',order:'Порядок',level:'Уровень',color:'Цвет'};
 const UNIT_HINT=/(°|%|‰|\b(?:м|км|см|мм|мкм|кг|г|мг|мкг|т|с|мин|ч|сут|гц|кгц|мгц|па|гпа|кпа|мпа|бар|вт|квт|дж|кдж|л|мл|л\/с|м3|м³|м\/с|км\/ч|ppm|ppb|ppt|ph|балл|чел|шт|hpa|kpa|pa|m\/s|km\/h|mg\/l|mg\/m3|deg|us\/cm|мксм\/см)\b|\/)/i;
 const norm=s=>String(s??'').toLowerCase().replace(/ё/g,'е').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim();
 const wordsOf=s=>norm(s).replace(/[°()\[\],;:.]/g,' ').split(/\s+/).filter(Boolean);
 function roleForTitle(title){
  const words=wordsOf(title),key=words.join(' '),has=(...xs)=>xs.some(x=>words.includes(x));
  if(has('геометрия','geometry')||key==='kind'||key==='тип геометрии')return 'kind';
  if(key==='id'||key==='ид'||key==='objectid'||key==='object id'||key==='код'||key.startsWith('id ')||key.startsWith('ид ')||key==='номер объекта')return 'id';
  if(has('order','порядок')||key==='seq')return 'order';
  if(has('lon','lng','long','longitude','долгота','долг')||key==='x'||(words.length<=2&&words[0]==='x'))return 'lon';
  if(has('lat','latitude','широта','шир')||key==='y'||(words.length<=2&&words[0]==='y'))return 'lat';
  if(has('unit','units','единица','единицы')||key==='ед'||key==='ед изм'||key==='единица измерения')return 'unit';
  if(has('type','тип','показатель','parameter','indicator')||key==='величина')return 'type';
  if(has('value','значение','знач','измерение','measurement')||key==='значения')return 'value';
  if(has('name','название','имя','точка','точки','станция','объект','site','station','point','проба','sample'))return 'name';
  if(has('folder','папка','группа','group','категория','category'))return 'folder';
  if(has('note','заметка','примечание','описание','комментарий','comment','description','desc'))return 'note';
  if(has('level','уровень'))return 'level';
  if(has('color','цвет'))return 'color';
  return ''
 }
 function splitUnit(title){
  const s=String(title??'').trim();
  const m=s.match(/^(.*?)\s*[\(\[]\s*([^()\[\]]{1,24})\s*[\)\]]\s*$/);
  if(m&&m[1].trim())return {name:m[1].trim(),unit:m[2].trim()};
  const at=s.lastIndexOf(',');
  if(at>0){
   const unit=s.slice(at+1).trim();
   if(unit&&unit.length<=24)return {name:s.slice(0,at).trim(),unit}
  }
  return {name:s,unit:''}
 }
 const typeName=(base,unit,headerUnit)=>{
  const b=String(base??'').trim(),u=String(headerUnit||unit||'').trim();
  if(!u)return b;
  if(!b)return u;
  return b.includes(',')?b:b+', '+u
 }
 function looksUnitRow(row,headerLen){
  if(!Array.isArray(row)||!row.length)return false;
  const non=row.map((v,i)=>({v:String(v??'').trim(),i})).filter(x=>x.v);
  if(!non.length||non.length>headerLen)return false;
  if(non.some(x=>readNumber(x.v)!=null))return false;
  if(non.some(x=>x.v.length>24))return false;
  return non.some(x=>UNIT_HINT.test(x.v))
 }
 function planTable(rows,opts={}){
  if(!Array.isArray(rows)||!rows.length)throw Error('Таблица пуста.');
  let h=0;
  while(h<Math.min(rows.length-1,8)&&(rows[h]||[]).filter(v=>String(v??'').trim()!=='').length<2)h++;
  if((rows[h]||[]).filter(v=>String(v??'').trim()!=='').length<2)throw Error('Нужна таблица минимум из двух столбцов с заголовками.');
  const rawHeader=rows[h]||[];
  const colCount=rawHeader.length;
  if(colCount>MAX_COLS)throw Error('В таблице более '+MAX_COLS+' столбцов.');
  const header=[];const used=new Map();
  for(let i=0;i<colCount;i++){
   let title=String(rawHeader[i]??'').trim()||('Столбец '+(i+1));
   const k=title.toLowerCase();
   if(used.has(k)){let n=used.get(k)+1;while(used.has((title+' '+n).toLowerCase()))n++;title=title+' '+n;used.set(k,n)}
   used.set(title.toLowerCase(),1);header.push(title)
  }
  let dataStart=h+1;
  const hasUnitsRow=h+1<rows.length&&looksUnitRow(rows[h+1],colCount);
  if(hasUnitsRow)dataStart=h+2;
  const dataRows=rows.slice(dataStart);
  let decimal=opts.decimal==='.'||opts.decimal===','?opts.decimal:'';
  if(!decimal){
   let comma=0,dot=0;
   for(const row of dataRows.slice(0,200))for(const cell of row||[]){
    const s=String(cell??'').trim();
    if(/^[+-]?\d+,\d+$/.test(s))comma++;else if(/^[+-]?\d+\.\d+$/.test(s))dot++
   }
   decimal=comma>dot?',':'.'
  }
  const unitsRow=hasUnitsRow?rows[h+1].map(v=>String(v??'').trim()):[];
  const overrides=opts.roles||{};
  const autoRoles=[];
  for(let i=0;i<colCount;i++){
   let role=roleForTitle(header[i]);
   if(!role){
    let ok=0,total=0;
    for(const row of dataRows){
     const v=String((row||[])[i]??'').trim();if(!v)continue;total++;
     if(readNumber(v,decimal)!=null)ok++
    }
    role=total&&ok/total>=0.8?'measurement':'ignore'
   }
   autoRoles.push(role)
  }
  // Only one column per singleton role; first automatic match wins.
  const singleton=new Set(['lon','lat','name','folder','note','unit','type','value','kind','id','order','level','color']);
  const taken=new Set();
  const roles=header.map((_,i)=>{
   const override=overrides[i];
   let role=override&&override!=='auto'?override:autoRoles[i];
   if(singleton.has(role)&&taken.has(role))role=autoRoles[i]===role?'ignore':autoRoles[i];
   if(singleton.has(role))taken.add(role);
   return role
  });
  // Ensure no two explicit roles collide in a way that breaks parsing.
  for(const role of singleton){
   const idx=roles.map((r,i)=>r===role?i:-1).filter(i=>i>=0);
   if(idx.length>1)throw Error('Роль «'+ROLE_LABELS[role]+'» назначена нескольким столбцам.')
  }
  const unitIdx=roles.indexOf('unit');
  const legacy=roles.includes('type')&&roles.includes('value');
  const cols=header.map((title,i)=>{
   const split=splitUnit(title);
   const unit=split.unit||unitsRow[i]||''
   return {index:i,title,role:roles[i],autoRole:autoRoles[i],base:split.name,unit,hint:ROLE_LABELS[roles[i]]||roles[i]}
  });
  const idxOf=role=>roles.indexOf(role);
  const lonIdx=idxOf('lon'),latIdx=idxOf('lat'),nameIdx=idxOf('name'),folderIdx=idxOf('folder'),noteIdx=idxOf('note'),
   typeIdx=idxOf('type'),valueIdx=idxOf('value'),kindIdx=idxOf('kind'),idIdx=idxOf('id'),orderIdx=idxOf('order'),
   levelIdx=idxOf('level'),colorIdx=idxOf('color');
  const measCols=cols.filter(c=>c.role==='measurement');
  const cell=(row,i)=>i>=0?String((row||[])[i]??'').trim():'';
  // Detect whether this is a vertex table for lines/paths.
  const kindValues=dataRows.map(row=>cell(row,kindIdx).toLowerCase()).filter(Boolean);
  const hasKinds=kindIdx>=0&&kindValues.some(v=>v==='line'||v==='path'||v==='линия'||v==='путь');
  const errors=[];
  const fail=(msg)=>{if(errors.length<8)errors.push(msg)};
  const features=[];
  const paths=new Map();
  let pointIndex=0,vertexCount=0;
  const colorValue=raw=>/^#[0-9a-f]{6}$/i.test(raw)?raw.toLowerCase():undefined;
  const buildMeasurements=(row,rowNo,coords)=>{
   const list=[];
   const pushMeas=(type,value)=>{
    if(!type)return;
    const name=type.slice(0,100);
    const key=name.toLowerCase().replace(/ё/g,'е');
    const same=list.find(m=>m.type.toLowerCase().replace(/ё/g,'е')===key);
    if(same){if(same.value!==value)fail('Строка '+rowNo+': тип измерения «'+name+'» указан дважды с разными значениями.');return}
    list.push({type:name,value})
   };
   if(legacy){
    const rawVal=cell(row,valueIdx);
    if(!isMissing(rawVal)){
     const val=readNumber(rawVal,decimal);
     if(val==null)fail('Строка '+rowNo+', столбец «'+header[valueIdx]+'»: не число.');
     else{
      const rawType=cell(row,typeIdx);
      if(!rawType)fail('Строка '+rowNo+': для значения не указан тип измерения.');
      else{
       const unit=cell(row,unitIdx)||unitsRow[valueIdx]||'';
       pushMeas(typeName(rawType,unit),val)
      }
     }
    }
   }
   for(const c of measCols){
    const raw=cell(row,c.index);
    if(isMissing(raw))continue;
    const val=readNumber(raw,decimal);
    if(val==null){fail('Строка '+rowNo+', столбец «'+c.title+'»: не число.');continue}
    const rowUnit=cell(row,unitIdx)||c.unit;
    pushMeas(typeName(c.base,rowUnit,c.unit||''),val)
   }
   return list
  };
  for(let ri=0;ri<dataRows.length;ri++){
   const row=dataRows[ri];
   const lineNo=dataStart+ri+1;
   if(!row||!row.some(v=>String(v??'').trim()!==''))continue;
   if(features.length+paths.size>=MAX_ROWS&&!paths.has(cell(row,idIdx))){fail('Строка '+lineNo+': превышен лимит '+MAX_ROWS.toLocaleString('ru-RU')+' объектов.');break}
   if(hasKinds||kindIdx>=0&&kindValues.length&&!kindValues.every(v=>!v)){
    const kindRaw=cell(row,kindIdx).toLowerCase();
    const isPoint=!kindRaw||kindRaw==='pin'||kindRaw==='point'||kindRaw==='точка'||kindRaw==='метка';
    const isPath=kindRaw==='line'||kindRaw==='path'||kindRaw==='линия'||kindRaw==='путь';
    if(!isPoint&&!isPath){
     fail('Строка '+lineNo+': поддерживаются точки, линии и пути (указано «'+cell(row,kindIdx)+'»).');continue
    }
    const rawLon=cell(row,lonIdx),rawLat=cell(row,latIdx);
    const lon=readNumber(rawLon,decimal),lat=readNumber(rawLat,decimal);
    if(lonIdx<0||latIdx<0||lon==null||lat==null||Math.abs(lon)>180||Math.abs(lat)>90){
     fail('Строка '+lineNo+': проверьте координаты WGS 84 (долгота и широта).');continue
    }
    if(isPath){
     const id=cell(row,idIdx),orderRaw=cell(row,orderIdx);
     if(idIdx<0||orderIdx<0||!id||!orderRaw){fail('Строка '+lineNo+': для линий и путей нужны столбцы ID объекта и Порядок.');continue}
     const order=readNumber(orderRaw,decimal);
     let path=paths.get(id);
     if(!path){
      const props={kind:kindRaw==='line'||kindRaw==='линия'?'line':'path'};
      if(nameIdx>=0)props.name=cell(row,nameIdx).slice(0,100);
      if(folderIdx>=0)props.folder=cell(row,folderIdx).slice(0,100);
      if(noteIdx>=0)props.note=cell(row,noteIdx).slice(0,1500);
      if(colorIdx>=0){const c=colorValue(cell(row,colorIdx));if(c)props.color=c}
      path={type:'Feature',geometry:{type:'LineString',coordinates:[]},properties:props};
      paths.set(id,path);features.push(path);vertexCount++
     }
     if(!Number.isInteger(order)||order!==path.geometry.coordinates.length+1){fail('Строка '+lineNo+': нарушен порядок вершин (ожидается '+(path.geometry.coordinates.length+1)+').');continue}
     if(vertexCount>MAX_VERTICES){fail('В таблице более миллиона вершин.');break}
     path.geometry.coordinates.push([lon,lat]);vertexCount++;continue
    }
    pointIndex++;
    const props={kind:'pin',name:(nameIdx>=0&&cell(row,nameIdx))?cell(row,nameIdx).slice(0,100):('Точка '+pointIndex)};
    if(folderIdx>=0)props.folder=cell(row,folderIdx).slice(0,100);
    if(noteIdx>=0)props.note=cell(row,noteIdx).slice(0,1500);
    if(colorIdx>=0){const c=colorValue(cell(row,colorIdx));if(c)props.color=c}
    const ms=buildMeasurements(row,lineNo);
    if(ms.length)props.measurements=ms;
    if(levelIdx>=0){const lv=readNumber(cell(row,levelIdx),decimal);if(lv!=null)props.level=lv}
    features.push({type:'Feature',geometry:{type:'Point',coordinates:[lon,lat]},properties:props});
    if(features.length>MAX_ROWS){fail('В таблице более '+MAX_ROWS.toLocaleString('ru-RU')+' объектов.');break}
    continue
   }
   if(lonIdx<0||latIdx<0){fail('Не найдены столбцы долготы и широты. Укажите их в блоке «Столбцы».');break}
   const rawLon=cell(row,lonIdx),rawLat=cell(row,latIdx);
   if(isMissing(rawLon)&&isMissing(rawLat)&&isMissing(cell(row,nameIdx))&&isMissing(cell(row,noteIdx))){continue}
   const lon=readNumber(rawLon,decimal),lat=readNumber(rawLat,decimal);
   if(lon==null||lat==null||Math.abs(lon)>180||Math.abs(lat)>90){
    fail('Строка '+lineNo+': проверьте координаты WGS 84 (долгота и широта).');continue
   }
   pointIndex++;
   const props={kind:'pin',name:(nameIdx>=0&&cell(row,nameIdx))?cell(row,nameIdx).slice(0,100):('Точка '+pointIndex)};
   if(folderIdx>=0)props.folder=cell(row,folderIdx).slice(0,100);
   if(noteIdx>=0)props.note=cell(row,noteIdx).slice(0,1500);
   if(colorIdx>=0){const c=colorValue(cell(row,colorIdx));if(c)props.color=c}
   const ms=buildMeasurements(row,lineNo);
   if(ms.length)props.measurements=ms;
   if(levelIdx>=0){const lv=readNumber(cell(row,levelIdx),decimal);if(lv!=null)props.level=lv}
   features.push({type:'Feature',geometry:{type:'Point',coordinates:[lon,lat]},properties:props});
   if(features.length>MAX_ROWS){fail('В таблице более '+MAX_ROWS.toLocaleString('ru-RU')+' объектов.');break}
  }
  const counts={points:0,lines:0,paths:0,polygons:0};
  const folders=new Set(),measCount=new Map();
  for(const f of features){
   const p=f.properties||{};
   if(p.folder)folders.add(p.folder);
   if(f.geometry.type==='Point')counts.points++;
   else if(p.kind==='line')counts.lines++;else counts.paths++;
   if(Array.isArray(p.measurements))for(const m of p.measurements)measCount.set(m.type,(measCount.get(m.type)||0)+1)
  }
  const ignored=cols.filter(c=>c.role==='ignore').map(c=>c.title);
  // Re-map measurement counts through normalized names generated with units row.
  return {
   ok:errors.length===0,
   errors,
   header,
   dataStart,
   decimal,
   unitsRow:hasUnitsRow,
   columns:cols,
   roles,
   features:{type:'FeatureCollection',features},
   summary:{
    objects:features.length,
    points:counts.points,lines:counts.lines,paths:counts.paths,polygons:counts.polygons,
    folders:[...folders],
    measurements:[...measCount.entries()].map(([name,count])=>({name,count})),
    ignored
   }
  }
 }
 return {MAX_BYTES,MAX_ROWS,MAX_VERTICES,ROLE_LABELS,ROLE_ORDER,decodeText,parseCSV,parseDelimited,detectDelimiter,readXLSX,unzipEntries,readZipEntry,writeZipStored,normalizeShapeZip,planTable,readNumber,splitUnit,roleForTitle,crc32}
})();
