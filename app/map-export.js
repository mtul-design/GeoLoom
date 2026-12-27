'use strict';
// Paper map export: captures the live MapLibre canvas, composes a print layout in mm, renders preview and PNG.
(() => {
  const PAPER={A3:[297,420],A4:[210,297],A5:[148,210],Letter:[215.9,279.4]};
  const STORE_KEY='geo.mapExport';
  const MAX_TEXT=120;
  const DEFAULTS={format:'A4',orientation:'portrait',dpi:300,title:'',subtitle:'',author:'',paper:'#f5f0e3',margin:12,border:true,legend:true,scale:true,north:true,overflow:false,overflowOffset:10};
  const SANS="'IBM Plex Sans','Segoe UI',sans-serif";
  const MONO="'IBM Plex Mono',Consolas,monospace";
  const FALLBACK_COVER=[
    ['#006400','Деревья'],['#ffbb22','Кустарники'],['#ffff4c','Травы'],['#f096ff','Посевы'],
    ['#fa0000','Застройка'],['#b4b4b4','Открытый грунт'],['#f0f0f0','Снег и лёд'],['#0064c8','Вода'],
    ['#0096a0','Болота'],['#00cf75','Мангры'],['#fae6a0','Мхи и лишайники']
  ];
  const TEMPLATE=`
<dialog id="mapExportDialog" aria-labelledby="mapExportHeading">
  <div class="mx-head">
    <div class="mx-head-text">
      <h2 id="mapExportHeading">Экспорт карты</h2>
      <p id="mapExportNotice">Сохраняется композиция текущего вида для личного использования. Атрибуция обязательна. Исходные тайлы не выгружаются.</p>
    </div>
    <button type="button" class="mx-close" id="mapExportClose" aria-label="Закрыть" title="Закрыть">×</button>
  </div>
  <div class="mx-body">
    <div class="mx-settings" id="mapExportSettings">
      <section class="mx-section">
        <h3>Формат и печать</h3>
        <div class="mx-grid mx-grid-3">
          <label class="mx-field" for="mapExportFormat"><span>Формат</span>
            <select id="mapExportFormat" data-setting="format">
              <option value="A3">A3 · 297×420</option>
              <option value="A4">A4 · 210×297</option>
              <option value="A5">A5 · 148×210</option>
              <option value="Letter">Letter · 216×279</option>
            </select>
          </label>
          <label class="mx-field" for="mapExportOrientation"><span>Ориентация</span>
            <select id="mapExportOrientation" data-setting="orientation">
              <option value="portrait">Книжная</option>
              <option value="landscape">Альбомная</option>
            </select>
          </label>
          <label class="mx-field" for="mapExportDpi"><span>Разрешение</span>
            <select id="mapExportDpi" data-setting="dpi">
              <option value="150">150 dpi</option>
              <option value="300">300 dpi</option>
            </select>
          </label>
        </div>
      </section>
      <section class="mx-section">
        <h3>Оформление</h3>
        <div class="mx-grid">
          <label class="mx-field" for="mapExportPaper"><span>Цвет бумаги</span>
            <input type="color" id="mapExportPaper" data-setting="paper" value="#f5f0e3">
          </label>
          <div class="mx-field">
            <label class="mx-field-label" for="mapExportMargin">Поля, мм</label>
            <div class="mx-range-row">
              <input type="range" id="mapExportMargin" data-setting="margin" min="5" max="30" step="1" value="12">
              <output class="mx-out" id="mapExportMarginOut" for="mapExportMargin">12 мм</output>
            </div>
          </div>
        </div>
        <div class="mx-checks">
          <label class="mx-check"><input type="checkbox" id="mapExportBorder" data-setting="border" checked><span>Рамка карты</span></label>
          <label class="mx-check"><input type="checkbox" id="mapExportLegend" data-setting="legend" checked><span>Легенда</span></label>
          <label class="mx-check"><input type="checkbox" id="mapExportScale" data-setting="scale" checked><span>Масштаб в центре карты (приблизительно)</span></label>
          <label class="mx-check"><input type="checkbox" id="mapExportNorth" data-setting="north" checked><span>Стрелка севера</span></label>
          <label class="mx-check"><input type="checkbox" id="mapExportOverflow" data-setting="overflow"><span>Декоративный выход за рамку</span></label>
        </div>
        <div class="mx-field mx-offset" id="mapExportOffsetRow">
          <label class="mx-field-label" for="mapExportOverflowOffset">Выход за рамку, мм</label>
          <div class="mx-range-row">
            <input type="range" id="mapExportOverflowOffset" data-setting="overflowOffset" min="0" max="25" step="1" value="10">
            <output class="mx-out" id="mapExportOverflowOffsetOut" for="mapExportOverflowOffset">10 мм</output>
          </div>
          <p class="mx-hint">Заголовок, легенда и стрелка севера выходят за границу карты.</p>
        </div>
      </section>
      <section class="mx-section">
        <h3>Подписи</h3>
        <label class="mx-field" for="mapExportTitle"><span>Заголовок</span>
          <input type="text" id="mapExportTitle" data-setting="title" maxlength="120" autocomplete="off" placeholder="Например: Окрестности озера">
        </label>
        <label class="mx-field" for="mapExportSubtitle"><span>Подзаголовок</span>
          <input type="text" id="mapExportSubtitle" data-setting="subtitle" maxlength="120" autocomplete="off" placeholder="Краткое описание или район">
        </label>
        <label class="mx-field" for="mapExportAuthor"><span>Автор и дата</span>
          <input type="text" id="mapExportAuthor" data-setting="author" maxlength="120" autocomplete="off" placeholder="Имя · дата">
        </label>
      </section>
    </div>
    <div class="mx-preview">
      <div class="mx-preview-head">
        <span>Предпросмотр</span>
        <span id="mapExportStatus" role="status">Готово</span>
      </div>
      <div class="mx-stage" id="mapExportStage">
        <canvas id="mapExportPreview" width="0" height="0" role="img" aria-label="Предпросмотр бумажной карты"></canvas>
        <div class="mx-loading" id="mapExportLoading" hidden>
          <span class="mx-loading-pill"><span class="mx-spinner" aria-hidden="true"></span><span id="mapExportLoadingText">Захват вида…</span></span>
        </div>
      </div>
      <div class="mx-preview-actions">
        <button type="button" id="mapExportRefresh">Обновить вид</button>
        <span class="mx-meta" id="mapExportMeta"></span>
      </div>
    </div>
  </div>
  <div class="mx-foot">
    <button type="button" class="mx-btn" id="mapExportCancel">Отмена</button>
    <button type="button" class="mx-btn mx-btn-primary" id="mapExportDownload">Скачать PNG</button>
  </div>
</dialog>`;

  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const roundNum=v=>Math.round(v*10)/10;
  const pick=(v,list,def)=>list.includes(v)?v:def;
  const bool=(v,def)=>typeof v==='boolean'?v:def;
  const num=(v,def,a,b,round=true)=>typeof v==='number'&&Number.isFinite(v)?(round?roundNum(clamp(v,a,b)):clamp(v,a,b)):def;
  function cleanText(v){
    if(typeof v!=='string')return '';
    return v.replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').replace(/\s+/g,' ').trim().slice(0,MAX_TEXT);
  }
  function sanitize(raw){
    const src=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
    const get=k=>Object.prototype.hasOwnProperty.call(src,k)?src[k]:undefined;
    const paperRaw=get('paper');
    return {
      format:pick(get('format'),Object.keys(PAPER),DEFAULTS.format),
      orientation:pick(get('orientation'),['portrait','landscape'],DEFAULTS.orientation),
      dpi:pick(get('dpi'),[150,300],DEFAULTS.dpi),
      title:cleanText(get('title')),
      subtitle:cleanText(get('subtitle')),
      author:cleanText(get('author')),
      paper:typeof paperRaw==='string'&&/^#[0-9a-f]{6}$/i.test(paperRaw)?paperRaw.toLowerCase():DEFAULTS.paper,
      margin:num(get('margin'),DEFAULTS.margin,5,30),
      border:bool(get('border'),DEFAULTS.border),
      legend:bool(get('legend'),DEFAULTS.legend),
      scale:bool(get('scale'),DEFAULTS.scale),
      north:bool(get('north'),DEFAULTS.north),
      overflow:bool(get('overflow'),DEFAULTS.overflow),
      overflowOffset:num(get('overflowOffset'),DEFAULTS.overflowOffset,0,25)
    };
  }
  function loadSettings(){
    try{
      const raw=localStorage.getItem(STORE_KEY);
      if(!raw)return {...DEFAULTS};
      return sanitize(JSON.parse(raw));
    }catch{return {...DEFAULTS}}
  }
  let settings=loadSettings();
  function saveSettings(){
    try{localStorage.setItem(STORE_KEY,JSON.stringify(settings))}catch{}
  }

  let snapshot=null;
  let dom=null;
  let viewSeq=0;
  let cancelCapture=null;
  let exportBusy=false;

  // ---------- DOM ----------
  function buildDom(){
    if(dom)return dom;
    const holder=document.createElement('div');
    holder.innerHTML=TEMPLATE;
    const dialog=holder.firstElementChild;
    document.body.append(dialog);
    const q=id=>dialog.querySelector('#'+id);
    dom={
      dialog,
      settings:q('mapExportSettings'),
      preview:q('mapExportPreview'),
      stage:q('mapExportStage'),
      loading:q('mapExportLoading'),
      loadingText:q('mapExportLoadingText'),
      status:q('mapExportStatus'),
      meta:q('mapExportMeta'),
      refresh:q('mapExportRefresh'),
      download:q('mapExportDownload'),
      cancel:q('mapExportCancel'),
      close:q('mapExportClose'),
      marginOut:q('mapExportMarginOut'),
      offsetRow:q('mapExportOffsetRow'),
      offsetOut:q('mapExportOverflowOffsetOut')
    };
    dialog.querySelectorAll('[data-setting]').forEach(el=>{
      const key=el.dataset.setting;
      const update=()=>{
        let value;
        if(el.type==='checkbox')value=el.checked;
        else if(key==='margin')value=num(Number(el.value),DEFAULTS.margin,5,30);
        else if(key==='overflowOffset')value=num(Number(el.value),DEFAULTS.overflowOffset,0,25);
        else if(key==='dpi')value=pick(Number(el.value),[150,300],DEFAULTS.dpi);
        else if(key==='format')value=pick(el.value,Object.keys(PAPER),DEFAULTS.format);
        else if(key==='orientation')value=pick(el.value,['portrait','landscape'],DEFAULTS.orientation);
        else if(key==='paper')value=/^#[0-9a-f]{6}$/i.test(el.value)?el.value.toLowerCase():DEFAULTS.paper;
        else if(key==='title'||key==='subtitle'||key==='author')value=cleanText(el.value);
        else value=settings[key];
        settings={...settings,[key]:value};
        syncOutputs();
        saveSettings();
        updateMeta();
        renderPreview();
      };
      el.addEventListener('input',update);
      el.addEventListener('change',update);
    });
    dom.close.addEventListener('click',()=>close());
    dom.cancel.addEventListener('click',()=>close());
    dom.refresh.addEventListener('click',()=>refreshView(true));
    dom.download.addEventListener('click',()=>downloadPng());
    dialog.addEventListener('close',onDialogClose);
    dialog.addEventListener('click',e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
    });
    return dom;
  }
  function syncOutputs(){
    if(!dom)return;
    const m=Math.round(settings.margin);
    dom.marginOut.textContent=m+' мм';
    dom.offsetOut.textContent=Math.round(settings.overflowOffset)+' мм';
    dom.offsetRow.classList.toggle('is-off',!settings.overflow);
  }
  function syncControls(){
    if(!dom)return;
    dom.dialog.querySelectorAll('[data-setting]').forEach(el=>{
      const key=el.dataset.setting;
      if(el.type==='checkbox')el.checked=!!settings[key];
      else el.value=String(settings[key]);
    });
    syncOutputs();
    updateMeta();
  }
  function setStatus(text,busy){
    if(!dom)return;
    dom.status.textContent=text;
    dom.status.classList.toggle('is-busy',!!busy);
  }
  function setLoading(on,text){
    if(!dom)return;
    dom.loading.hidden=!on;
    dom.stage.classList.toggle('is-loading',!!on);
    if(text&&dom.loadingText)dom.loadingText.textContent=text;
  }
  function pageDims(cfg){
    const [a,b]=PAPER[cfg.format]||PAPER.A4;
    return cfg.orientation==='landscape'?{w:b,h:a}:{w:a,h:b};
  }
  function exportDims(cfg){
    const {w,h}=pageDims(cfg);
    return {w,h,pxW:Math.max(1,Math.round(w/25.4*cfg.dpi)),pxH:Math.max(1,Math.round(h/25.4*cfg.dpi))};
  }
  function updateMeta(){
    if(!dom)return;
    const {pxW,pxH}=exportDims(settings);
    dom.meta.textContent=pxW+' × '+pxH+' px · '+settings.dpi+' dpi';
  }

  // ---------- Map capture ----------
  function waitMapIdle(ms){
    try{
      if(typeof map==='undefined'||!map||typeof map.loaded!=='function'||map.loaded())return Promise.resolve();
    }catch{return Promise.resolve()}
    return new Promise(resolve=>{
      let done=false;
      const finish=()=>{
        if(done)return;
        done=true;
        clearTimeout(timer);
        try{map.off('idle',finish)}catch{}
        resolve();
      };
      const timer=setTimeout(finish,ms);
      try{map.once('idle',finish)}catch{finish()}
    });
  }
  function blankRatio(canvas){
    const t=document.createElement('canvas');
    t.width=32;t.height=32;
    const g=t.getContext('2d',{willReadFrequently:true});
    g.drawImage(canvas,0,0,32,32);
    const d=g.getImageData(0,0,32,32).data;
    let blank=0;
    for(let i=3;i<d.length;i+=4)if(d[i]<8)blank++;
    return blank/1024
  }
  function captureMap(){
    return new Promise(resolve=>{
      if(cancelCapture)cancelCapture();
      let mc=null;
      try{
        if(typeof map==='undefined'||!map||typeof map.getCanvas!=='function')return resolve(null);
        mc=map.getCanvas();
      }catch{return resolve(null)}
      if(!mc||!mc.width||!mc.height)return resolve(null);
      let done=false;
      let timer=0;
      const finish=()=>{
        if(done)return;
        done=true;
        clearTimeout(timer);
        if(cancelCapture===cancel)cancelCapture=null;
        try{map.off('render',finish)}catch{}
        try{
          const c=document.createElement('canvas');
          c.width=mc.width;
          c.height=mc.height;
          c.getContext('2d').drawImage(mc,0,0);
          const empty=blankRatio(c);
          if(empty===1)return resolve(null);
          const center=map.getCenter(),cssW=mc.clientWidth||mc.width,cssH=mc.clientHeight||mc.height;
          const active=activeSources();
          const credits=attributionText(active);
          const legend=legendModel(active);
          const metersPerPixel=centerScale(cssW,cssH);
          resolve({
            canvas:c,empty,width:mc.width,height:mc.height,credits,legend,metersPerPixel,
            cssW:mc.clientWidth||mc.width,cssH:mc.clientHeight||mc.height,
            dpr:mc.width/(mc.clientWidth||mc.width),
            center:[center.lng,center.lat],zoom:map.getZoom(),bearing:map.getBearing()
          });
        }catch{resolve(null)}
      };
      const cancel=()=>{
        if(done)return;
        done=true;
        clearTimeout(timer);
        try{map.off('render',finish)}catch{}
        if(cancelCapture===cancel)cancelCapture=null;
        resolve(null);
      };
      cancelCapture=cancel;
      try{
        map.once('render',finish);
        timer=setTimeout(cancel,800);
        map.triggerRepaint();
      }catch{cancel()}
    });
  }
  async function refreshView(waitShort){
    buildDom();
    const token=++viewSeq;
    snapshot=null;
    dom.download.disabled=true;
    renderPreview();
    if(cancelCapture)cancelCapture();
    setLoading(true,'Захват вида…');
    setStatus('Захват вида…',true);
    dom.refresh.disabled=true;
    try{
      if(waitShort)await waitMapIdle(500);
      if(token!==viewSeq)return;
      const snap=await captureMap();
      if(token!==viewSeq)return;
      if(snap)snapshot={...snap,token};
    }finally{
      if(token===viewSeq){
        setLoading(false);
        setStatus(snapshot?'Готово':'Снимок недоступен',false);
        if(dom){dom.refresh.disabled=false;dom.download.disabled=exportBusy||!snapshot;renderPreview();updateMeta()}
      }
    }
  }
  function onDialogClose(){
    if(dom?.dialog.open)return;
    viewSeq++;snapshot=null;
    if(cancelCapture){cancelCapture();cancelCapture=null}
    if(!dom)return;
    setLoading(false);
    dom.refresh.disabled=false;
    dom.download.disabled=true;
    dom.preview.width=0;
    dom.preview.height=0;
    if(!exportBusy){
      setStatus('Готово',false);
    }
  }

  // ---------- Drawing helpers (mm coordinate system) ----------
  function font(weight,size,family=SANS){return weight+' '+size+'px '+family}
  function hexRgb(hex){
    const m=/^#?([0-9a-f]{6})$/i.exec(String(hex||''));
    const n=m?parseInt(m[1],16):0;
    return [(n>>16)&255,(n>>8)&255,n&255];
  }
  function rgba(hex,a){const [r,g,b]=hexRgb(hex);return 'rgba('+r+','+g+','+b+','+a+')'}
  function hexLum(hex){
    const [r,g,b]=hexRgb(hex).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});
    return 0.2126*r+0.7152*g+0.0722*b;
  }
  function normHex(v){
    const s=String(v||'').trim();
    const m=/^#?([0-9a-f]{6})$/i.exec(s);
    return m?'#'+m[1].toLowerCase():'#888888';
  }
  function rrect(ctx,x,y,w,h,r){
    const rr=Math.max(0,Math.min(r,w/2,h/2));
    ctx.beginPath();
    if(typeof ctx.roundRect==='function'){ctx.roundRect(x,y,w,h,rr);return}
    ctx.moveTo(x+rr,y);
    ctx.lineTo(x+w-rr,y);
    ctx.quadraticCurveTo(x+w,y,x+w,y+rr);
    ctx.lineTo(x+w,y+h-rr);
    ctx.quadraticCurveTo(x+w,y+h,x+w-rr,y+h);
    ctx.lineTo(x+rr,y+h);
    ctx.quadraticCurveTo(x,y+h,x,y+h-rr);
    ctx.lineTo(x,y+rr);
    ctx.quadraticCurveTo(x,y,x+rr,y);
    ctx.closePath();
  }
  function wrapLines(ctx,text,maxW,maxLines=0){
    const lines=[];
    const paras=String(text==null?'':text).replace(/\r/g,'').split('\n');
    const limit=Math.max(6,maxW);
    for(const para of paras){
      const words=para.trim().split(/\s+/).filter(Boolean);
      if(!words.length){if(lines.length&&lines[lines.length-1]!=='')lines.push('');continue}
      let line='';
      for(const word of words){
        const chunks=[];
        if(ctx.measureText(word).width>limit){
          let chunk='';
          for(const ch of word){
            if(chunk&&ctx.measureText(chunk+ch).width>limit){chunks.push(chunk);chunk=ch}
            else chunk+=ch;
          }
          if(chunk)chunks.push(chunk);
        }else chunks.push(word);
        for(const part of chunks){
          const test=line?line+' '+part:part;
          if(!line||ctx.measureText(test).width<=limit)line=test;
          else{lines.push(line);line=part}
        }
      }
      if(line)lines.push(line);
    }
    if(maxLines&&lines.length>maxLines){
      const kept=lines.slice(0,maxLines);
      let last=kept[maxLines-1];
      while(last.length>1&&ctx.measureText(last+'…').width>limit)last=last.slice(0,-1);
      kept[maxLines-1]=last.replace(/[\s,;·]+$/,'')+'…';
      return kept;
    }
    return lines;
  }
  function fitText(ctx,text,maxW){
    let s=String(text);
    if(ctx.measureText(s).width<=maxW)return s;
    while(s.length>1&&ctx.measureText(s+'…').width>maxW)s=s.slice(0,-1);
    return s.replace(/[\s,;·]+$/,'')+'…';
  }
  function drawCard(ctx,x,y,w,h,col,radius=2.5){
    ctx.save();
    ctx.fillStyle='rgba(0,0,0,0.16)';
    rrect(ctx,x+0.7,y+0.9,w,h,radius);
    ctx.fill();
    ctx.fillStyle=col.card;
    rrect(ctx,x,y,w,h,radius);
    ctx.fill();
    ctx.strokeStyle=col.line;
    ctx.lineWidth=0.26;
    rrect(ctx,x,y,w,h,radius);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- Legend / attribution models ----------
  // Freeze map metadata in the same render callback as the pixels.
  function activeSources(){
    const style=map.getStyle(),zoom=map.getZoom(),sources=new Map();
    const add=id=>{
      if(!id||sources.has(id))return;
      const src=style.sources[id];
      if(src)sources.set(id,src.attribution||map.getSource(id)?.attribution||'')
    };
    for(const layer of style.layers){
      if(!layer.source||layer.layout?.visibility==='none'||zoom<(layer.minzoom??0)||zoom>=(layer.maxzoom??Infinity))continue;
      const props=layer.type==='symbol'?['text-opacity','icon-opacity']:[layer.type+'-opacity'];
      const live=map.getLayer(layer.id);
      if(props.every(key=>{
        const opacity=layer.paint?.[key];
        if(typeof opacity==='number')return opacity===0;
        return Array.isArray(opacity)&&live?.paint?.get?.(key)===0
      }))continue;
      add(layer.source)
    }
    add(map.getTerrain?.()?.source);
    return sources
  }
  function centerScale(w,h){
    try{
      const dx=Math.min(8,w/10);
      const left=map.unproject([w/2-dx,h/2]),right=map.unproject([w/2+dx,h/2]);
      const value=left.distanceTo(right)/(2*dx);
      return Number.isFinite(value)&&value>0?value:null
    }catch{return null}
  }
  function visibleUserLayers(){
    if(typeof book==='undefined'||typeof rows==='undefined'||!$('mine').checked)return [];
    const colors=new Map();
    for(const r of rows){
      if(!isVisible(r)||!rowVisiblePaint(r))continue;
      const color=areaRow(r)&&rowFillAlpha(r)===0&&r.stroke?r.stroke:rowColor(r);
      if(!colors.has(r.layerId))colors.set(r.layerId,new Set());
      colors.get(r.layerId).add(normHex(color))
    }
    const result=[];
    for(const layer of book.layers){
      if(layer.analysis||layer.deleted||layer.hidden)continue;
      for(const color of colors.get(layer.id)||[]){
        result.push({color,label:cleanText(layer.name)||'Слой'});
        if(result.length===6)return result
      }
    }
    return result
  }
  function basemapTitle(active){
    for(const id of ['opentopo','cartoLight','cartoDark','esriTopo']){
      if(active.has(id))return layerCatalog[id][0]
    }
    if(active.has('hd')||active.has('hdBase'))return 'Esri World Imagery';
    if(active.has('satellite')||active.has('overview'))return 'Спутник · Sentinel-2';
    if(active.has('osm'))return 'OpenStreetMap';
    return 'Карта GeoLoom'
  }
  function legendModel(active){
    if(active.has('worldcover')){
      const classes=typeof coverClasses!=='undefined'?coverClasses:FALLBACK_COVER;
      return {title:'ESA WorldCover 2021',subtitle:'Классы покрытия',
        rows:classes.map(([color,label])=>({color:normHex(color),label:cleanText(label)}))}
    }
    const userLayers=visibleUserLayers();
    if(userLayers.length)return {title:'Легенда',subtitle:'Слои объектов',rows:userLayers};
    return {title:'Легенда',subtitle:'',rows:[{color:'#1857c4',label:basemapTitle(active)}]}
  }
  function attributionText(active){
    const parts=[];
    const seen=new Set();
    const add=html=>{
      let s=String(html==null?'':html);
      s=s.replace(/<[^>]*>/g,' ');
      s=s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|copy|reg|middot|mdash|ndash);/gi,(m,e)=>{
        const k=e.toLowerCase();
        if(k==='amp')return '&';
        if(k==='lt')return '<';
        if(k==='gt')return '>';
        if(k==='quot')return '"';
        if(k==='apos')return "'";
        if(k==='nbsp')return ' ';
        if(k==='copy')return '©';
        if(k==='reg')return '®';
        if(k==='middot')return '·';
        if(k==='mdash')return '—';
        if(k==='ndash')return '–';
        const code=k[1]==='x'?parseInt(k.slice(2),16):parseInt(k.slice(1),10);
        try{return String.fromCodePoint(code)}catch{return ''}
      });
      s=s.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim();
      if(!s)return;
      const key=s.toLowerCase();
      if(seen.has(key))return;
      seen.add(key);
      parts.push(s);
    };
    for(const [id,credit] of active){
      add(credit);
      if(id==='contours'&&typeof activeDem==='function')add(activeDem().attribution);
      if(id==='route'&&typeof Route!=='undefined')add(Route.attribution?.())
    }
    return parts.join(' · ')
  }

  // ---------- Map frame and decorations ----------
  function drawMapIntoFrame(ctx,F,snap,col){
    const crop={visibleWidthCss:1};
    ctx.save();
    ctx.beginPath();
    ctx.rect(F.x,F.y,F.w,F.h);
    ctx.clip();
    ctx.fillStyle=col.mapBg||'#122a38';
    ctx.fillRect(F.x,F.y,F.w,F.h);
    if(snap&&snap.canvas&&snap.canvas.width&&snap.canvas.height){
      const img=snap.canvas,sw=img.width,sh=img.height;
      const srcAspect=snap.cssW>0&&snap.cssH>0?snap.cssW/snap.cssH:sw/sh;
      const dstAspect=F.w/F.h;
      let cw,ch,cx,cy;
      if(srcAspect>dstAspect){ch=sh;cw=sh*dstAspect;cx=(sw-cw)/2;cy=0}
      else{cw=sw;ch=sw/dstAspect;cx=0;cy=(sh-ch)/2}
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,cx,cy,cw,ch,F.x,F.y,F.w,F.h);
      crop.visibleWidthCss=(snap.cssW>0?snap.cssW:sw)*(cw/sw);
    }else{
      ctx.fillStyle=rgba(col.ink,0.07);
      ctx.fillRect(F.x,F.y,F.w,F.h);
      ctx.strokeStyle=rgba(col.ink,0.07);
      ctx.lineWidth=0.45;
      for(let x=F.x-F.h;x<F.x+F.w;x+=8){
        ctx.beginPath();
        ctx.moveTo(x,F.y+F.h);
        ctx.lineTo(x+F.h,F.y);
        ctx.stroke();
      }
      ctx.fillStyle=rgba(col.ink,0.55);
      ctx.font=font(600,3.6);
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.fillText('Снимок карты ещё не готов',F.x+F.w/2,F.y+F.h/2);
      ctx.textAlign='left';
      ctx.textBaseline='top';
    }
    ctx.restore();
    return crop;
  }
  function drawBorder(ctx,F,col,on){
    if(!on)return;
    ctx.save();
    ctx.lineJoin='miter';
    // Paper-colored outer line separates the map from the ink border on any imagery.
    ctx.strokeStyle=col.paper;
    ctx.lineWidth=2.4;
    ctx.strokeRect(F.x,F.y,F.w,F.h);
    ctx.strokeStyle=col.ink;
    ctx.lineWidth=0.85;
    ctx.strokeRect(F.x,F.y,F.w,F.h);
    const inset=1.55;
    ctx.strokeStyle=rgba(col.ink,0.72);
    ctx.lineWidth=0.24;
    ctx.strokeRect(F.x+inset,F.y+inset,F.w-2*inset,F.h-2*inset);
    ctx.restore();
  }
  function layoutLegend(ctx,model,F,pageW){
    const padX=3.8,padTop=3.4,padBottom=3.4;
    const titleSize=3.4,subSize=2.25,labelSize=2.8;
    const sw=3.3,swH=2.3,gap=2.4,lineH=3.45;
    const maxW=Math.max(30,Math.min(58,pageW-12,F.w-8));
    const maxLabelW=Math.max(16,maxW-padX*2-sw-gap);
    ctx.font=font(600,titleSize);
    let contentW=Math.min(ctx.measureText(model.title).width,maxW-padX*2);
    let subLines=[];
    if(model.subtitle){
      ctx.font=font(500,subSize);
      subLines=wrapLines(ctx,model.subtitle,maxW-padX*2,1);
      for(const l of subLines)contentW=Math.max(contentW,ctx.measureText(l).width);
    }
    ctx.font=font(500,labelSize);
    const rows=[];
    for(const r of model.rows){
      const lines=wrapLines(ctx,r.label,maxLabelW,2);
      let w=0;
      for(const l of lines)w=Math.max(w,ctx.measureText(l).width);
      contentW=Math.max(contentW,w+sw+gap);
      rows.push({color:r.color,lines,h:Math.max(4.55,lines.length*lineH+1.0)});
    }
    const w=clamp(contentW+padX*2,Math.min(36,maxW),maxW);
    const labelW=Math.max(10,w-padX*2-sw-gap);
    if(labelW<maxLabelW){
      ctx.font=font(500,labelSize);
      for(let i=0;i<rows.length;i++){
        const lines=wrapLines(ctx,model.rows[i].label,labelW,2);
        rows[i].lines=lines;
        rows[i].h=Math.max(4.55,lines.length*lineH+1.0);
      }
    }
    const titleH=titleSize*1.25;
    const subH=subLines.length?0.4+subSize*1.3:0;
    const dividerGap=2.0;
    const h=padTop+titleH+subH+dividerGap+rows.reduce((s,r)=>s+r.h,0)+padBottom;
    return {model,w,h,padX,padTop,padBottom,titleSize,subSize,labelSize,sw,swH,gap,lineH,titleH,subLines,rows,dividerGap};
  }
  function drawLegend(ctx,L,F,cfg,col,pageW,pageH){
    const off=cfg.overflow?clamp(cfg.overflowOffset,0,25):0;
    let x,y;
    if(cfg.overflow){
      const right=Math.min(pageW-2.6,F.x+F.w+off*0.72);
      const bottom=Math.min(pageH-2.6,F.y+F.h+off*0.72);
      x=Math.max(2.6,right-L.w);
      y=Math.max(2.6,bottom-L.h);
    }else{
      x=F.x+F.w-6.5-L.w;
      y=F.y+F.h-6.5-L.h;
    }
    drawCard(ctx,x,y,L.w,L.h,col,2.6);
    let cy=y+L.padTop;
    ctx.textAlign='left';
    ctx.textBaseline='top';
    ctx.fillStyle=col.ink;
    ctx.font=font(700,L.titleSize);
    ctx.fillText(fitText(ctx,L.model.title,L.w-2*L.padX),x+L.padX,cy);
    cy+=L.titleH;
    if(L.subLines.length){
      cy+=0.4;
      ctx.fillStyle=col.inkSoft;
      ctx.font=font(500,L.subSize);
      ctx.fillText(fitText(ctx,L.subLines[0],L.w-2*L.padX),x+L.padX,cy);
      cy+=L.subSize*1.3;
    }
    cy+=L.dividerGap/2;
    ctx.strokeStyle=col.hair;
    ctx.lineWidth=0.22;
    ctx.beginPath();
    ctx.moveTo(x+L.padX,cy);
    ctx.lineTo(x+L.w-L.padX,cy);
    ctx.stroke();
    cy+=L.dividerGap/2;
    for(const r of L.rows){
      const rowMid=cy+r.h/2;
      const sx=x+L.padX,sy=rowMid-L.swH/2;
      ctx.fillStyle=r.color;
      rrect(ctx,sx,sy,L.sw,L.swH,0.55);
      ctx.fill();
      ctx.strokeStyle='rgba(20,30,25,0.28)';
      ctx.lineWidth=0.18;
      rrect(ctx,sx,sy,L.sw,L.swH,0.55);
      ctx.stroke();
      ctx.fillStyle=col.ink;
      ctx.font=font(500,L.labelSize);
      const textH=r.lines.length*L.lineH;
      let ty=rowMid-textH/2;
      for(const line of r.lines){
        ctx.fillText(line,x+L.padX+L.sw+L.gap,ty);
        ty+=L.lineH;
      }
      cy+=r.h;
    }
  }
  function layoutAttribution(ctx,F,text){
    if(!text)return null;
    // Dedicated full-width footer. Never clip credits behind a legend or title.
    const padX=2.6,padY=1.5,w=F.w;
    let size=2.3,lines,lineH,h;
    do{
      ctx.font=font(400,size,SANS);
      lines=wrapLines(ctx,text,w-padX*2);
      lineH=size*1.3;h=lines.length*lineH+padY*2;
      if(h<F.h*.3)break;
      size*=.9
    }while(size>0.1);
    return {lines,w,h,x:F.x,y:F.y+F.h-h,padX,padY,lineH,size};
  }
  function drawAttribution(ctx,A,col){
    drawCard(ctx,A.x,A.y,A.w,A.h,col,1.9);
    ctx.fillStyle=col.inkSoft;
    ctx.font=font(400,A.size,SANS);
    ctx.textAlign='left';
    ctx.textBaseline='top';
    let cy=A.y+A.padY;
    for(const line of A.lines){
      ctx.fillText(line,A.x+A.padX,cy);
      cy+=A.lineH;
    }
  }
  function niceDistance(target){
    if(!(target>0))return 1;
    const pow=Math.pow(10,Math.floor(Math.log10(target)));
    let best=pow,bestDiff=Infinity;
    for(const k of [1,2,5,10]){
      const c=k*pow;
      const diff=Math.abs(Math.log(c/target));
      if(diff<bestDiff){bestDiff=diff;best=c}
    }
    return best;
  }
  function fmtDist(m){
    if(m>=1000){
      const km=Math.round(m/100)/10;
      return String(km).replace('.',',')+' км';
    }
    return Math.round(m)+' м';
  }
  function drawScaleBar(ctx,F,crop,snap,col){
    const mPerCss=snap?.metersPerPixel;
    if(!(mPerCss>0))return;
    const visibleCss=crop&&crop.visibleWidthCss>0?crop.visibleWidthCss:1;
    const metersPerMm=mPerCss*visibleCss/F.w;
    const target=F.w*0.25*metersPerMm;
    const nice=niceDistance(target);
    let barMm=nice/metersPerMm;
    if(!Number.isFinite(barMm)||barMm<=0)barMm=F.w*0.25;
    if(barMm>F.w*.5)return;
    const labelStart='≈ центр';
    let labelEnd;
    try{labelEnd=typeof formatDistance==='function'?String(formatDistance(nice)):fmtDist(nice)}catch{labelEnd=fmtDist(nice)}
    const pad=2.6,labelSize=2.35,labelH=labelSize*1.25,barH=1.8,gapLB=1.0;
    ctx.font=font(500,labelSize,MONO);
    const contentW=Math.max(barMm,ctx.measureText(labelStart).width+ctx.measureText(labelEnd).width+5);
    const w=contentW+pad*2;
    const h=pad*2+labelH+gapLB+barH;
    const bottom=F.y+F.h-4;
    const y=Math.max(F.y+3,bottom-h);
    const x=F.x+4;
    drawCard(ctx,x,y,w,h,col,1.9);
    const bx=x+pad,by=y+h-pad-barH;
    ctx.fillStyle=col.ink;
    ctx.font=font(500,labelSize,MONO);
    ctx.textAlign='left';
    ctx.textBaseline='top';
    ctx.fillText(labelStart,bx,y+pad);
    ctx.textAlign='right';
    ctx.fillText(labelEnd,bx+contentW,y+pad);
    ctx.textAlign='left';
    ctx.fillStyle=rgba(col.paper,0.98);
    ctx.fillRect(bx,by,barMm,barH);
    const segs=4,segW=barMm/segs;
    ctx.fillStyle=col.ink;
    for(let i=0;i<segs;i+=2)ctx.fillRect(bx+i*segW,by,segW,barH);
    ctx.strokeStyle=col.ink;
    ctx.lineWidth=0.3;
    ctx.strokeRect(bx,by,barMm,barH);
  }
  function drawNorthArrow(ctx,F,snap,cfg,col,pageW,pageH){
    const R=8.2,off=cfg.overflow?clamp(cfg.overflowOffset,0,25):0;
    let cx,cy;
    if(cfg.overflow){
      cx=Math.min(pageW-R-2.6,F.x+F.w+off*0.55);
      cy=Math.max(R+2.6,F.y-off*0.55);
    }else{
      cx=F.x+F.w-6.5-R;
      cy=F.y+6.5+R;
    }
    const bearing=snap&&Number.isFinite(snap.bearing)?snap.bearing:0;
    ctx.save();
    ctx.fillStyle='rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(cx+0.7,cy+0.9,R,0,Math.PI*2);
    ctx.fill();
    ctx.fillStyle=col.card;
    ctx.beginPath();
    ctx.arc(cx,cy,R,0,Math.PI*2);
    ctx.fill();
    ctx.strokeStyle=col.ink;
    ctx.lineWidth=0.35;
    ctx.stroke();
    ctx.strokeStyle=col.hair;
    ctx.lineWidth=0.22;
    ctx.beginPath();
    ctx.arc(cx,cy,R-1.35,0,Math.PI*2);
    ctx.stroke();
    ctx.translate(cx,cy);
    ctx.rotate(-bearing*Math.PI/180);
    ctx.fillStyle=col.ink;
    ctx.font=font(700,2.5);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillText('С',0,-R*0.59);
    const tip=[0,-R*0.34],lw=[-R*0.23,R*0.42],rw=[R*0.23,R*0.42],notch=[0,R*0.2];
    ctx.beginPath();
    ctx.moveTo(tip[0],tip[1]);
    ctx.lineTo(lw[0],lw[1]);
    ctx.lineTo(notch[0],notch[1]);
    ctx.closePath();
    ctx.fillStyle=col.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(tip[0],tip[1]);
    ctx.lineTo(rw[0],rw[1]);
    ctx.lineTo(notch[0],notch[1]);
    ctx.closePath();
    ctx.fillStyle=rgba(col.ink,0.24);
    ctx.fill();
    ctx.strokeStyle=col.ink;
    ctx.lineWidth=0.26;
    ctx.stroke();
    ctx.restore();
  }
  function drawTitleBlock(ctx,F,pageW,pageH,cfg,col){
    const title=cfg.title,subtitle=cfg.subtitle,author=cfg.author;
    if(!title&&!subtitle&&!author)return;
    const off=cfg.overflow?clamp(cfg.overflowOffset,0,25):0;
    let x=cfg.overflow?Math.max(2.6,F.x-off*0.72):F.x+6.5;
    let y=cfg.overflow?Math.max(2.6,F.y-off*0.58):F.y+6.5;
    const maxCardW=Math.max(36,Math.min(pageW-2.6-x,Math.max(60,F.w*0.68)));
    const padL=4.6,padR=4.2,padY=3.4;
    const innerMax=Math.max(20,maxCardW-padL-padR);
    const blocks=[];
    const make=(text,f,lineH,color,maxLines,gapAfter)=>{
      ctx.font=f;
      return {lines:wrapLines(ctx,text,innerMax,maxLines),font:f,lineH,color,gapAfter};
    };
    if(title){
      const s=7.4;
      blocks.push(make(title,font(700,s),s*1.16,col.ink,2,(subtitle||author)?1.2:0));
    }
    if(subtitle){
      const s=title?3.5:4.5;
      blocks.push(make(subtitle,font(500,s),s*1.28,title?col.inkSoft:col.ink,2,author?1.1:0));
    }
    if(author){
      const s=2.7;
      blocks.push(make(author,font(500,s,MONO),s*1.38,col.inkSoft,2,0));
    }
    let contentW=0;
    for(const b of blocks){
      ctx.font=b.font;
      for(const line of b.lines)contentW=Math.max(contentW,ctx.measureText(line).width);
    }
    const cardW=clamp(contentW+padL+padR,Math.min(46,maxCardW),maxCardW);
    let blocksH=0;
    blocks.forEach((b,i)=>{blocksH+=b.lines.length*b.lineH;if(i<blocks.length-1)blocksH+=b.gapAfter});
    const cardH=padY*2+blocksH;
    x=clamp(x,2.6,Math.max(2.6,pageW-2.6-cardW));
    y=clamp(y,2.6,Math.max(2.6,pageH-2.6-cardH));
    drawCard(ctx,x,y,cardW,cardH,col,2.7);
    ctx.fillStyle=col.accent;
    rrect(ctx,x+1.7,y+padY-0.1,1.0,cardH-padY*2+0.2,0.5);
    ctx.fill();
    let cy=y+padY;
    ctx.textAlign='left';
    ctx.textBaseline='top';
    for(const b of blocks){
      ctx.font=b.font;
      ctx.fillStyle=b.color;
      for(const line of b.lines){
        ctx.fillText(line,x+padL,cy);
        cy+=b.lineH;
      }
      cy+=b.gapAfter;
    }
  }
  function drawComposition(ctx,pageW,pageH,cfg,snap){
    const dark=hexLum(cfg.paper)<0.42;
    const ink=dark?'#f4f0e6':'#16261f';
    const col={
      dark,paper:cfg.paper,ink,
      inkSoft:rgba(ink,dark?0.72:0.68),
      accent:dark?'#ff9a6b':'#a8390b',
      mapBg:dark?'#0a141c':'#122a38',
      card:rgba(cfg.paper,0.93),
      line:rgba(ink,0.16),
      hair:rgba(ink,0.28)
    };
    ctx.fillStyle=cfg.paper;
    ctx.fillRect(0,0,pageW,pageH);
    const grad=ctx.createRadialGradient(pageW*0.5,pageH*0.42,Math.min(pageW,pageH)*0.15,pageW*0.5,pageH*0.5,Math.max(pageW,pageH)*0.72);
    grad.addColorStop(0,dark?'rgba(255,255,255,0.05)':'rgba(255,255,255,0.16)');
    grad.addColorStop(1,dark?'rgba(0,0,0,0.22)':'rgba(70,52,20,0.07)');
    ctx.fillStyle=grad;
    ctx.fillRect(0,0,pageW,pageH);

    const m=clamp(cfg.margin,5,30);
    const F={x:m,y:m,w:pageW-2*m,h:pageH-2*m};
    const attrLay=layoutAttribution(ctx,F,snap?.credits);
    if(attrLay)F.h-=attrLay.h+2;
    const legendLay=cfg.legend&&snap?layoutLegend(ctx,snap.legend,F,pageW):null;
    const crop=drawMapIntoFrame(ctx,F,snap,col);
    drawBorder(ctx,F,col,cfg.border);
    if(cfg.scale)drawScaleBar(ctx,F,crop,snap,col);
    if(legendLay)drawLegend(ctx,legendLay,F,cfg,col,pageW,attrLay?attrLay.y+1:pageH);
    if(cfg.north)drawNorthArrow(ctx,F,snap,cfg,col,pageW,pageH);
    drawTitleBlock(ctx,F,pageW,pageH,cfg,col);
    if(attrLay)drawAttribution(ctx,attrLay,col);
  }
  function drawPage(ctx,pxW,pxH,pageW,pageH,cfg,snap){
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,pxW,pxH);
    ctx.save();
    ctx.setTransform(pxW/pageW,0,0,pxH/pageH,0,0);
    drawComposition(ctx,pageW,pageH,cfg,snap);
    ctx.restore();
  }

  // ---------- Preview / export ----------
  function renderPreview(){
    if(!dom)return;
    const cfg={...settings};
    const {w,h}=pageDims(cfg);
    const ratio=w/h;
    const long=960;
    let cw,ch;
    if(ratio>=1){cw=long;ch=Math.max(1,Math.round(long/ratio))}
    else{ch=long;cw=Math.max(1,Math.round(long*ratio))}
    const c=dom.preview;
    if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch}
    const ctx=c.getContext('2d');
    if(!ctx)return;
    drawPage(ctx,cw,ch,w,h,cfg,snapshot);
  }
  async function exportBlob(cfg={...settings}){
    const frame=snapshot;
    if(!frame||frame.token!==viewSeq)throw new Error('Дождитесь снимка карты или обновите вид');
    const {w,h,pxW,pxH}=exportDims(cfg);
    const canvas=document.createElement('canvas');
    canvas.width=pxW;
    canvas.height=pxH;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('Canvas 2D недоступен');
    drawPage(ctx,pxW,pxH,w,h,cfg,frame);
    return await new Promise((resolve,reject)=>{
      try{
        canvas.toBlob(blob=>{
          if(frame.token!==viewSeq)reject(new Error('Вид изменился'));
          else if(blob)resolve(blob);
          else reject(new Error('Не удалось сформировать PNG'));
        },'image/png');
      }catch(err){reject(err)}
    });
  }
  function fileName(cfg){
    const fmt=pick(cfg.format,Object.keys(PAPER),'A4').replace(/[^A-Za-z0-9_-]/g,'')||'A4';
    const orientation=cfg.orientation==='landscape'?'landscape':'portrait';
    return ('geoloom-map-'+fmt+'-'+orientation+'.png').replace(/[^A-Za-z0-9_.-]/g,'');
  }
  async function downloadPng(){
    if(exportBusy||!snapshot)return;
    const token=viewSeq,cfg={...settings};
    exportBusy=true;
    buildDom();
    dom.download.disabled=true;
    setStatus('Рендер PNG…',true);
    try{
      await new Promise(r=>setTimeout(r,40));
      if(token!==viewSeq)return;
      const blob=await exportBlob(cfg);
      if(token!==viewSeq)return;
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');
      a.href=url;
      a.download=fileName(cfg);
      a.style.display='none';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),4000);
      setStatus('PNG передан для сохранения',false);
    }catch(err){
      if(token!==viewSeq)return;
      setStatus('Ошибка экспорта',false);
      try{if(typeof notify==='function')notify('Не удалось сохранить PNG: '+(err&&err.message?err.message:'ошибка'))}catch{}
    }finally{
      exportBusy=false;
      if(dom){
        dom.download.disabled=!snapshot;
        if(!dom.dialog.open)setStatus('Готово',false);
      }
    }
  }
  function snapshotInfo(){
    if(!snapshot)return {width:0,height:0,ready:false,blankRatio:1};
    return {
      width:snapshot.canvas.width,height:snapshot.canvas.height,ready:true,blankRatio:snapshot.empty,credits:snapshot.credits,metersPerPixel:snapshot.metersPerPixel,
      cssWidth:snapshot.cssW,cssHeight:snapshot.cssH,dpr:snapshot.dpr,zoom:snapshot.zoom,bearing:snapshot.bearing
    };
  }
  function open(){
    const d=buildDom();
    if(!d.dialog.open){
      try{
        if(typeof d.dialog.showModal==='function')d.dialog.showModal();
        else d.dialog.setAttribute('open','');
      }catch{d.dialog.setAttribute('open','')}
    }
    syncControls();
    return refreshView(true);
  }
  function close(){
    if(!dom||!dom.dialog)return;
    if(dom.dialog.open){
      snapshot=null;viewSeq++;dom.download.disabled=true;
      try{dom.dialog.close()}catch{
        dom.dialog.removeAttribute('open');
        onDialogClose();
      }
    }
  }

  buildDom();
  window.MapExport={open,close,state:()=>({...settings}),renderPreview,exportBlob:()=>exportBlob(),snapshotInfo};
})();
