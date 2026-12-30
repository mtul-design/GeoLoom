// User-defined raster overlays. Store only declarative XYZ and TMS settings.
window.CustomLayers = (() => {
 const key='geo.customLayers.v1', records=new Map();
 function validate(r){
  if(!/^custom-[a-f0-9-]+$/.test(r.id)||!r.title||!r.source||!r.license||
     ![r.title,r.source,r.license,r.desc,r.legendText,r.urlTemplate].every(s=>typeof s==='string'&&!/[<>]/.test(s)))
    throw Error('Заполните название, источник и лицензию. Символы < и > недопустимы.');
  const template=r.urlTemplate;
  const invalid='Нужен HTTPS-шаблон с {z}, {x} и одним из {y} (XYZ) или {-y} (TMS).';
  let url;
  try{url=new URL(template)}catch{throw Error(invalid)}
  // MapLibre replaces each XYZ token once. Keep the destination fixed.
  const tail=template.match(/^https:\/\/[^/?#{}]+([/?].*)$/i)?.[1];
  const yToken=tail?.includes('{-y}')?'{-y}':'{y}';
  if(!tail||url.username||url.password||/[#\\\s]/.test(template)||
     !['{z}','{x}',yToken].every(t=>tail.split(t).length===2)||
     (yToken==='{-y}'&&tail.includes('{y}'))||
     /[{}]/.test(tail.replace(/\{(?:z|x|-?y)\}/g,'')))throw Error(invalid);
  const minzoom=r.minzoom??0,zoomOffset=r.zoomOffset??0,fade=r.fade??120,resampling=r.resampling??'linear';
  if(!Number.isInteger(minzoom)||minzoom<0||minzoom>r.maxzoom||
     !Number.isInteger(zoomOffset)||Math.abs(zoomOffset)>2||
     !Number.isInteger(fade)||fade<0||fade>500||!['linear','nearest'].includes(resampling))
   throw Error('Проверьте диапазон зумов и настройки отображения.');
  if(![256,512].includes(r.tileSize)||!Number.isInteger(r.maxzoom)||r.maxzoom<1||r.maxzoom>22||
    !(r.opacity>=10&&r.opacity<=100)||r.preview&&!/^data:image\/webp;base64,[a-z0-9+/=]+$/i.test(r.preview))throw Error('Проверьте параметры слоя.');
  const sheet=r.legendSheet;
  if(sheet&&(!/^data:image\/webp;base64,[a-z0-9+/=]+$/i.test(sheet.src)||sheet.src.length>1500000||
    ![sheet.w,sheet.h].every(n=>Number.isInteger(n)&&n>=1&&n<=1200)))throw Error('Некорректная страница легенды.');
  const legend=r.legendText.split(/\r?\n/).filter(s=>s.trim()).map(s=>{
   const m=s.trim().match(/^(#[\da-f]{6})\s+(.+)$/i);
   if(!m)throw Error('Каждая строка легенды должна начинаться с цвета, например #3399ff Вода');
   return {color:m[1],label:m[2]};
  });
  return {id:r.id,title:r.title,desc:r.desc,details:r.desc||(`Растровые тайлы ${yToken==='{-y}'?'TMS':'XYZ'}`),source:r.source,
   license:r.license,urlTemplate:r.urlTemplate,url:url.origin,opacity:r.opacity,maxzoom:r.maxzoom,tileSize:r.tileSize,minzoom,zoomOffset,fade,resampling,
   preview:r.preview,legendText:r.legendText,legend,legendSheet:sheet||null,custom:true,group:'basemaps',
   attribution:(r.source+' · '+r.license).replaceAll('&','&amp;')};
 }
 function register(r){
  const id=r.id;
  records.set(id,r);
  OPEN_RASTERS[id]=r;
  const tms=r.urlTemplate.includes('{-y}');
  providers[id]={minzoom:r.minzoom,maxzoom:r.maxzoom,url:r.urlTemplate.replace('{-y}','{y}'),
    scheme:tms?'tms':'xyz',tileSize:r.tileSize / 2**r.zoomOffset,fade:r.fade,resampling:r.resampling,
    attribution:r.attribution,exportAllowed:false,paper:true,opacity:r.opacity};
  if(!paperLayers.includes(id))paperLayers.push(id);
 }
 try{for(const r of JSON.parse(localStorage.getItem(key)||'[]')){
  try{register(validate(r))}catch(e){console.warn('Пропущен слой',e.message)}
 }}catch(e){console.warn(e.message)}
 function open(id,changed){
  const old=records.get(id), dlg=document.createElement('dialog');
  dlg.className='xyz-editor';
  dlg.innerHTML=`<form>
   <div class="xyz-heading">
    <h2>Свой слой · XYZ / TMS</h2>
    <button type="button" class="xyz-help-button" aria-label="Справка по тайлам" title="Справка по тайлам">?</button>
   </div>
   <section><strong>Источник и отображение</strong>
   <label>Название<input name="title" maxlength="80" required placeholder="Например, веломаршруты"></label>
   <label>Адрес тайлов<input name="urlTemplate" required placeholder="https://example.org/{z}/{x}/{y}.png"></label>
   <small>HTTPS с CORS. Для XYZ используйте {y}, для TMS — {-y}. Для API укажите публичный ключ в URL, например ?key=ABC. Адрес сохраняется целиком на устройстве. Не вводите секретные ключи.</small>
   <div><label>Размер тайла<select name="tileSize"><option>256</option><option>512</option></select></label>
    <label>Макс. зум<input name="maxzoom" type="number" min="1" max="22" required value="18"></label>
    <label>Непрозрачность, %<input name="opacity" type="number" min="10" max="100" required value="80"></label></div>
   <div><label>Мин. зум<input name="minzoom" type="number" min="0" max="22" required value="0"></label>
    <label>Смещение детализации<select name="zoomOffset"><option value="-2">−2</option><option value="-1">−1</option><option value="0" selected>0</option><option value="1">+1</option><option value="2">+2</option></select></label></div>
   <div><label>Переход между тайлами, мс<input name="fade" type="number" min="0" max="500" step="1" required value="120"></label>
    <label>Масштабирование<select name="resampling"><option value="linear">Плавное</option><option value="nearest">Чёткие пиксели</option></select></label></div>
   <template data-tile-help>
    <h2 id="xyzTileHelpTitle">Как настроить тайлы</h2>
    <p>GeoLoom запрашивает небольшие изображения карты по адресу сервера. Настройки управляют выбором тайла и его отображением при зуме.</p>
    <p><b>XYZ и TMS.</b> Подставьте {z} для уровня, {x} для столбца и {y} для строки. В TMS счёт строк идёт снизу, поэтому используется {-y}.</p>
    <p><b>Размер тайла.</b> Укажите размер, для которого поставщик настроил свою сетку. Не меняйте его ради увеличения резкости.</p>
    <p><b>Минимальный и максимальный зум.</b> Это уровни, которые сервер действительно отдаёт. При приближении выше максимума GeoLoom увеличивает последний доступный тайл.</p>
    <p><b>Смещение детализации.</b> +1 запрашивает на один уровень подробнее при том же масштабе карты, если сервер его отдаёт. −1 загружает менее детальные тайлы. Начните с 0.</p>
    <p><b>Переход между тайлами.</b> 0 мс убирает плавное смешивание после загрузки детального тайла. Режим «Чёткие пиксели» отключает сглаживание при увеличении, сохраняя исходные пиксели.</p>
    <p><b>Если слой размывается при подлёте.</b> Проверьте размер тайла и максимальный зум источника, затем попробуйте смещение +1. Если сервер уже на своём максимуме, более подробных тайлов нет.</p>
    <p><b>Если слой не загружается.</b> Проверьте адрес и доступность сервера. Некоторые источники недоступны из отдельных сетей или регионов. Если поставщик разрешает такой доступ, попробуйте VPN и повторите загрузку. VPN не исправит ошибку CORS, отсутствие тайлов или истёкший ключ.</p>
    <button type="button" data-help-done>Понятно</button>
   </template>
   <label>Описание<textarea name="desc" maxlength="1200"></textarea></label>
   <div><label>Автор или источник<input name="source" required maxlength="160"></label>
    <label>Лицензия<input name="license" required maxlength="160" placeholder="Из условий поставщика"></label></div>
   </section><section><strong>Карточка слоя</strong>
   <div class="xyz-cover"><img hidden alt="Обложка слоя" width="116"><label>Перетащите обложку или нажмите Ctrl+V<input name="photo" type="file" accept="image/png,image/jpeg,image/webp"></label></div>
   <label>Легенда · цвет и название в каждой строке<textarea name="legendText" rows="3" placeholder="#3388ff Вода&#10;#58ac68 Лес"></textarea></label>
   <label>Загрузить легенду из TXT<input name="legendFile" type="file" accept=".txt"></label>
   <label>Страница легенды из PDF<input name="legendPdf" type="file" accept=".pdf,application/pdf"></label>
   <div data-legend-sheet hidden><img alt="Страница легенды" width="160"><button type="button" data-clear-sheet>Убрать страницу</button></div>
   </section><output role="alert"></output>
   <div><button type="button" data-remove>Удалить</button><button type="button" data-close>Отмена</button><button type="submit">Сохранить</button></div>
  </form>`;
  (document.querySelector('#layerLibrary[open]')||document.body).append(dlg);
  dlg.addEventListener('click',e=>e.stopPropagation());
  const form=dlg.querySelector('form'), f=form.elements, img=dlg.querySelector('img'), err=dlg.querySelector('output');
  const helpButton=dlg.querySelector('.xyz-help-button');
  helpButton.onclick=()=>{
   const help=document.createElement('dialog');
   help.className='xyz-help-dialog';help.setAttribute('aria-labelledby','xyzTileHelpTitle');
   help.append(dlg.querySelector('[data-tile-help]').content.cloneNode(true));
   dlg.append(help);
   help.querySelector('[data-help-done]').onclick=()=>help.close();
   help.addEventListener('close',()=>{help.remove();helpButton.focus()});
   help.showModal();
  };
  if(old)for(const k of ['title','urlTemplate','tileSize','minzoom','maxzoom','zoomOffset','fade','resampling','desc','source','license','legendText','opacity'])
    f.namedItem(k).value=k==='opacity'?paperAlpha(id):old[k];
  let preview=old?.preview||'';
  if(preview){img.src=preview;img.hidden=false}
  const submit=dlg.querySelector('[type=submit]');
  const sheetBlock=dlg.querySelector('[data-legend-sheet]');
  let legendSheet=old?.legendSheet||null;
  function showSheet(){
   sheetBlock.hidden=!legendSheet;
   const picture=sheetBlock.querySelector('img');
   if(legendSheet)picture.src=legendSheet.src;else picture.removeAttribute('src');
  }
  showSheet();
  sheetBlock.querySelector('button').onclick=()=>{legendSheet=null;showSheet()};
  f.legendPdf.onchange=async()=>{
   const file=f.legendPdf.files[0];if(!file||submit.disabled)return;
   submit.disabled=true;
   try{
    const sheet=await LegendEditor.pdfPage(file,LegendEditor.choosePage);
    if(sheet){
     if(sheet.src.length>1500000)throw Error('Страница легенды слишком большая.');
     legendSheet=sheet;showSheet();err.textContent='';
    }
   }catch(error){err.textContent=error.message}
   finally{submit.disabled=false;f.legendPdf.value=''}
  };
  async function photo(file){
   if(!file||submit.disabled)return;
   submit.disabled=true;
   try{
    if(file.size>16000000||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Выберите PNG, JPEG или WebP до 16 МБ.');
    const bmp=await createImageBitmap(file), c=document.createElement('canvas');
    c.width=480;c.height=365;
    const k=Math.max(c.width/bmp.width,c.height/bmp.height);
    c.getContext('2d').drawImage(bmp,(480-bmp.width*k)/2,(365-bmp.height*k)/2,bmp.width*k,bmp.height*k);
    bmp.close();preview=c.toDataURL('image/webp',.84);img.src=preview;img.hidden=false;err.textContent='';
   }catch(e){err.textContent=e.message}finally{submit.disabled=false}
  }
  dlg.ondrop=e=>{
   e.preventDefault();e.stopPropagation();
   const file=e.dataTransfer.files[0];
   if(file)photo(file);
  };
  f.photo.onchange=()=>photo(f.photo.files[0]);
  dlg.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();photo(e.clipboardData.files[0])}};
  f.legendFile.onchange=async()=>{
   const file=f.legendFile.files[0];if(!file)return;
   if(file.size>64000){err.textContent='Легенда до 64 КБ';return}
   f.legendText.value=await file.text();
  };
  function save(r){
   const list=[...records.values()].filter(x=>x.id!==id);
   if(r)list.push(r);
   localStorage.setItem(key,JSON.stringify(list));
   if(old)raster(id,false);
   if(r){
    register(r);(preferences.paperOpacity??={})[r.id]=r.opacity;
    if(!old)preferences[r.id]=true;
   }else{
    records.delete(id);delete OPEN_RASTERS[id];delete providers[id];delete preferences[id];
    delete preferences.paperOpacity?.[id];preferences.pinned=preferences.pinned.filter(x=>x!==id);
    paperLayers.splice(paperLayers.indexOf(id),1);
   }
   dlg.close();changed(id,r);
  }
  form.onsubmit=e=>{
   e.preventDefault();
   try{
    const r={id:id||'custom-'+crypto.randomUUID(),preview,legendSheet};
    for(const k of ['title','urlTemplate','desc','source','license','legendText','resampling'])r[k]=f.namedItem(k).value.trim();
    for(const k of ['opacity','minzoom','maxzoom','tileSize','zoomOffset','fade'])r[k]=Number(f.namedItem(k).value);
    save(validate(r));
   }catch(e){err.textContent=e.message}
  };
  const remove=dlg.querySelector('[data-remove]');
  remove.hidden=!old;
  remove.onclick=()=>{if(confirm('Удалить слой из библиотеки?'))save(null)};
  dlg.querySelector('[data-close]').onclick=()=>dlg.close();
  dlg.onclose=()=>dlg.remove();dlg.showModal();
 }
 return {open};
})();
