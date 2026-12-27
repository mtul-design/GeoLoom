'use strict';
// Paper map export: captures the live MapLibre canvas, composes a print layout in mm, renders preview and PNG.
(() => {
  const PAPER={A3:[297,420],A4:[210,297],A5:[148,210],Letter:[215.9,279.4]};
  const STORE_KEY='geo.mapExport';
  const MAX_TEXT=120;
  const DEFAULTS={style:'modern',camera:'top',format:'A4',orientation:'portrait',dpi:300,title:'',subtitle:'',author:'',paper:'#f5f0e3',margin:12,border:true,legend:true,scale:true,north:true,overflow:false,overflowOffset:10,mapShiftX:0,mapShiftY:0,mapScale:1};
  const SANS="'IBM Plex Sans','Segoe UI',sans-serif";
  const MONO="'IBM Plex Mono',Consolas,monospace";
  const SERIF="Georgia,'Times New Roman',serif";
  const CONDENSED="'Arial Narrow','Roboto Condensed',Impact,sans-serif";
  const SCRIPT="'Segoe Script','Comic Sans MS',cursive";
  const STYLES={
    modern:{
      label:'Современный минимал',paper:'#f5f0e3',ink:'#16261f',accent:'#a8390b',mapBg:'#122a38',decor:'modern',
      frame:{kind:'double',outer:2.4,width:.85,inner:.24,inset:1.55,radius:0},
      card:{alpha:.93,radius:2.6,shadow:true,border:true,borderWidth:.26},
      title:{layout:'card',family:SANS,weight:700,size:7.4,upper:false,italic:false,accentBar:true},
      subtitle:{family:SANS,weight:500,italic:false},
      legend:{radius:2.6,titleFamily:SANS,titleWeight:700,titleUpper:false,bodyFamily:SANS,swatchRadius:.55,upper:false},
      grid:{color:'#16261f',alpha:.36,width:.22,dash:[],density:6}
    },
    vintage:{
      label:'Винтажный атлас',paper:'#f1e7d0',ink:'#4a3321',accent:'#8b3a1e',mapBg:'#2a2319',decor:'vintage',
      frame:{kind:'vintage',outer:1.1,width:.6,inner:.24,inset:1.6,radius:0},
      card:{alpha:.92,radius:.9,shadow:false,border:true,borderWidth:.24},
      title:{layout:'card',family:SERIF,weight:700,size:7.1,upper:false,italic:false,accentBar:true},
      subtitle:{family:SERIF,weight:400,italic:true},
      legend:{radius:.9,titleFamily:SERIF,titleWeight:700,titleUpper:false,bodyFamily:SERIF,swatchRadius:0,upper:false},
      grid:{color:'#5a3f28',alpha:.46,width:.2,dash:[2.2,1.2],density:7}
    },
    relief:{
      label:'Рельефная карта',paper:'#f3f7f4',ink:'#1f3b45',accent:'#1f7a8c',mapBg:'#dce9ee',decor:'relief',
      frame:{kind:'contour',outer:1.7,width:.46,inner:.22,inset:1.5,radius:0},
      card:{alpha:.93,radius:2.4,shadow:true,border:true,borderWidth:.22},
      title:{layout:'card',family:SANS,weight:600,size:7.2,upper:false,italic:false,accentBar:true},
      subtitle:{family:SANS,weight:500,italic:false},
      legend:{radius:2.4,titleFamily:SANS,titleWeight:600,titleUpper:false,bodyFamily:SANS,swatchRadius:.8,upper:false},
      grid:{color:'#2c6b7a',alpha:.42,width:.18,dash:[1.1,1.3],density:6}
    },
    classic:{
      label:'Классический атлас',paper:'#fbf8ef',ink:'#14233f',accent:'#8a1f1b',mapBg:'#1b2c44',decor:'classic',
      frame:{kind:'classic',outer:1.8,width:.85,inner:.32,inset:1.9,radius:0},
      card:{alpha:.95,radius:.35,shadow:false,border:true,borderWidth:.24},
      title:{layout:'classic',family:SERIF,weight:700,size:7.2,upper:false,italic:false,align:'center'},
      subtitle:{family:SERIF,weight:400,italic:true},
      legend:{radius:.35,titleFamily:SERIF,titleWeight:700,titleUpper:false,bodyFamily:SERIF,swatchRadius:0,upper:false},
      grid:{color:'#14233f',alpha:.36,width:.2,dash:[],density:8}
    },
    block3d:{
      label:'3D-блок',paper:'#202428',ink:'#eef1f4',accent:'#ff8a3d',mapBg:'#0d1013',decor:'block3d',
      frame:{kind:'slab',outer:.8,width:2.2,inner:.28,inset:2.2,radius:0},
      card:{alpha:.96,radius:1.1,shadow:true,border:true,borderWidth:.22},
      title:{layout:'card',family:SANS,weight:800,size:7.4,upper:true,italic:false,accentBar:true,accentBarWide:true},
      subtitle:{family:SANS,weight:500,italic:false},
      legend:{radius:1.1,titleFamily:SANS,titleWeight:800,titleUpper:true,bodyFamily:SANS,swatchRadius:.25,upper:true},
      grid:{color:'#eef1f4',alpha:.3,width:.2,dash:[],density:6}
    },
    decorative:{
      label:'Декоративная карта',paper:'#f6eee0',ink:'#1f4e52',accent:'#e07a5f',mapBg:'#cfe4e0',decor:'decorative',
      frame:{kind:'soft',outer:2.0,width:.7,inner:.26,inset:1.7,radius:6.5},
      card:{alpha:.94,radius:5.2,shadow:true,border:true,borderWidth:.22},
      title:{layout:'plaque',family:SANS,weight:700,size:7.0,upper:false,italic:false,align:'center'},
      subtitle:{family:SCRIPT,weight:400,italic:false},
      legend:{radius:5.0,titleFamily:SANS,titleWeight:700,titleUpper:false,bodyFamily:SANS,swatchRadius:1.2,upper:false},
      grid:{color:'#2a7f83',alpha:.34,width:.19,dash:[.5,1.35],density:5}
    },
    soviet:{
      label:'Топокарта',paper:'#efe4c8',ink:'#4a2a1d',accent:'#9e2b25',mapBg:'#d9ccb0',decor:'soviet',
      frame:{kind:'topo',outer:1.2,width:.75,inner:.28,inset:1.5,radius:0},
      card:{alpha:.95,radius:0,shadow:false,border:true,borderWidth:.26},
      title:{layout:'banner',family:CONDENSED,weight:800,size:7.6,upper:true,italic:false,align:'center'},
      subtitle:{family:CONDENSED,weight:600,italic:false,upper:true},
      legend:{radius:0,titleFamily:CONDENSED,titleWeight:800,titleUpper:true,bodyFamily:CONDENSED,swatchRadius:0,upper:true},
      grid:{color:'#4a2a1d',alpha:.58,width:.24,dash:[],density:10}
    }
  };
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
        <h3>Стиль карты</h3>
        <label class="mx-field" for="mapExportStyle"><span>Стиль оформления</span>
          <select id="mapExportStyle" data-setting="style">
            <option value="modern">Современный минимал</option>
            <option value="vintage">Винтажный атлас</option>
            <option value="relief">Рельефная карта</option>
            <option value="classic">Классический атлас</option>
            <option value="block3d">3D-блок</option>
            <option value="decorative">Декоративная карта</option>
            <option value="soviet">Топокарта</option>
          </select>
        </label>
        <p class="mx-hint">Пресет задаёт бумагу, шрифты, рамку, сетку и легенду; цвет бумаги можно переопределить ниже.</p>
      </section>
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
        <h3>Вид и композиция</h3>
        <label class="mx-field" for="mapExportCamera"><span>Вид камеры</span>
          <select id="mapExportCamera" data-setting="camera">
            <option value="top">Строго сверху вниз</option>
            <option value="tilt">Обычный вид камеры</option>
          </select>
        </label>
        <p class="mx-hint" id="mapExportCameraHint">Север сверху — обязательное правило экспорта. В режиме «Строго сверху вниз» без рельефа добавляются координатная сетка и шкала высот.</p>
        <div class="mx-field">
          <label class="mx-field-label" for="mapExportShiftX">Сдвиг карты по горизонтали</label>
          <div class="mx-range-row">
            <input type="range" id="mapExportShiftX" data-setting="mapShiftX" min="-100" max="100" step="1" value="0">
            <output class="mx-out" id="mapExportShiftXOut" for="mapExportShiftX">0%</output>
          </div>
        </div>
        <div class="mx-field">
          <label class="mx-field-label" for="mapExportShiftY">Сдвиг карты по вертикали</label>
          <div class="mx-range-row">
            <input type="range" id="mapExportShiftY" data-setting="mapShiftY" min="-100" max="100" step="1" value="0">
            <output class="mx-out" id="mapExportShiftYOut" for="mapExportShiftY">0%</output>
          </div>
        </div>
        <div class="mx-field">
          <label class="mx-field-label" for="mapExportMapScale">Масштаб карты в рамке</label>
          <div class="mx-range-row">
            <input type="range" id="mapExportMapScale" data-setting="mapScale" min="1" max="3" step="0.05" value="1">
            <output class="mx-out" id="mapExportMapScaleOut" for="mapExportMapScale">100%</output>
          </div>
        </div>
        <p class="mx-hint">Сдвиг двигает карту в пределах запаса кадра; увеличение масштаба открывает ход по обеим осям.</p>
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
          <label class="mx-check"><input type="checkbox" id="mapExportNorth" data-setting="north" checked><span>Стрелка севера (всегда на север)</span></label>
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
        <span class="mx-preview-label">Предпросмотр <span class="mx-north-note" id="mapExportNorthNote">Север сверху · обязательное правило</span></span>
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
  const num2=(v,def,a,b)=>typeof v==='number'&&Number.isFinite(v)?Math.round(clamp(v,a,b)*100)/100:def;
  function cleanText(v){
    if(typeof v!=='string')return '';
    return v.replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').replace(/\s+/g,' ').trim().slice(0,MAX_TEXT);
  }
  function sanitize(raw){
    const src=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
    const get=k=>Object.prototype.hasOwnProperty.call(src,k)?src[k]:undefined;
    const paperRaw=get('paper');
    const style=pick(get('style'),Object.keys(STYLES),DEFAULTS.style);
    return {
      style,
      camera:pick(get('camera'),['top','tilt'],DEFAULTS.camera),
      format:pick(get('format'),Object.keys(PAPER),DEFAULTS.format),
      orientation:pick(get('orientation'),['portrait','landscape'],DEFAULTS.orientation),
      dpi:pick(get('dpi'),[150,300],DEFAULTS.dpi),
      title:cleanText(get('title')),
      subtitle:cleanText(get('subtitle')),
      author:cleanText(get('author')),
      paper:typeof paperRaw==='string'&&/^#[0-9a-f]{6}$/i.test(paperRaw)?paperRaw.toLowerCase():STYLES[style].paper, // preset fallback when paper omitted
      margin:num(get('margin'),DEFAULTS.margin,5,30),
      border:bool(get('border'),DEFAULTS.border),
      legend:bool(get('legend'),DEFAULTS.legend),
      scale:bool(get('scale'),DEFAULTS.scale),
      north:bool(get('north'),DEFAULTS.north),
      overflow:bool(get('overflow'),DEFAULTS.overflow),
      overflowOffset:num(get('overflowOffset'),DEFAULTS.overflowOffset,0,25),
      mapShiftX:num(get('mapShiftX'),DEFAULTS.mapShiftX,-100,100),
      mapShiftY:num(get('mapShiftY'),DEFAULTS.mapShiftY,-100,100),
      mapScale:num2(get('mapScale'),DEFAULTS.mapScale,1,3)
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
  let lastComposition={labels:[],topo:null,legend:null,grid:false,gridLabel:'Координатная сетка',elevation:null};
  let dom=null;
  let viewSeq=0;
  let captureTail=Promise.resolve();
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
      offsetOut:q('mapExportOverflowOffsetOut'),
      paper:q('mapExportPaper'),
      shiftXOut:q('mapExportShiftXOut'),
      shiftYOut:q('mapExportShiftYOut'),
      scaleOut:q('mapExportMapScaleOut')
    };
    dialog.querySelectorAll('[data-setting]').forEach(el=>{
      const key=el.dataset.setting;
      const update=()=>{
        const prev=settings[key];
        let value;
        if(el.type==='checkbox')value=el.checked;
        else if(key==='margin')value=num(Number(el.value),DEFAULTS.margin,5,30);
        else if(key==='overflowOffset')value=num(Number(el.value),DEFAULTS.overflowOffset,0,25);
        else if(key==='mapShiftX')value=num(Number(el.value),DEFAULTS.mapShiftX,-100,100);
        else if(key==='mapShiftY')value=num(Number(el.value),DEFAULTS.mapShiftY,-100,100);
        else if(key==='mapScale')value=num2(Number(el.value),DEFAULTS.mapScale,1,3);
        else if(key==='dpi')value=pick(Number(el.value),[150,300],DEFAULTS.dpi);
        else if(key==='format')value=pick(el.value,Object.keys(PAPER),DEFAULTS.format);
        else if(key==='orientation')value=pick(el.value,['portrait','landscape'],DEFAULTS.orientation);
        else if(key==='style')value=pick(el.value,Object.keys(STYLES),DEFAULTS.style);
        else if(key==='camera')value=pick(el.value,['top','tilt'],DEFAULTS.camera);
        else if(key==='paper')value=/^#[0-9a-f]{6}$/i.test(el.value)?el.value.toLowerCase():DEFAULTS.paper;
        else if(key==='title'||key==='subtitle'||key==='author')value=cleanText(el.value);
        else value=settings[key];
        if(key==='style'&&value!==prev){
          settings={...settings,style:value,paper:STYLES[value].paper};
          if(dom)dom.paper.value=settings.paper;
        }else{
          settings={...settings,[key]:value};
        }
        syncOutputs();
        saveSettings();
        updateMeta();
        if(key==='camera'){
          if(value!==prev)refreshView(true);
          return;
        }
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
    dom.shiftXOut.textContent=Math.round(settings.mapShiftX)+'%';
    dom.shiftYOut.textContent=Math.round(settings.mapShiftY)+'%';
    dom.scaleOut.textContent=Math.round(settings.mapScale*100)+'%';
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
  function mapCamera(){
    const center=map.getCenter();
    return {
      center:[center.lng,center.lat],zoom:map.getZoom(),
      pitch:typeof map.getPitch==='function'&&Number.isFinite(map.getPitch())?map.getPitch():0,
      bearing:typeof map.getBearing==='function'&&Number.isFinite(map.getBearing())?map.getBearing():0
    };
  }
  function terrainIsActive(){
    try{
      if(typeof map!=='undefined'&&map&&map.terrain)return true;
      if(typeof preferences!=='undefined'&&preferences&&preferences.terrain)return true;
    }catch{}
    return false;
  }
  function captureMap(meta={}){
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
          const legend=baseLegendModel(active);
          const metersPerPixel=centerScale(cssW,cssH);
          const rawPitch=typeof map.getPitch==='function'?map.getPitch():0;
          const camera=meta.camera==='tilt'?'tilt':'top';
          resolve({
            canvas:c,empty,width:mc.width,height:mc.height,credits,legend,metersPerPixel,
            cssW:mc.clientWidth||mc.width,cssH:mc.clientHeight||mc.height,
            dpr:mc.width/(mc.clientWidth||mc.width),
            center:[center.lng,center.lat],zoom:map.getZoom(),
            pitch:camera==='top'?0:(Number.isFinite(rawPitch)?rawPitch:0),
            bearing:0,camera,reliefActive:!!meta.reliefActive,northUp:true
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
    const camera=settings.camera==='tilt'?'tilt':'top';
    const reliefActive=terrainIsActive();
    const prevCapture=captureTail;
    let releaseCapture=()=>{};
    captureTail=new Promise(resolve=>{releaseCapture=resolve});
    let original=null;
    let moved=false;
    try{
      await prevCapture;
      if(token!==viewSeq)return;
      if(typeof map!=='undefined'&&map&&typeof map.jumpTo==='function'){
        try{
          original=mapCamera();
          const targetPitch=camera==='top'?0:original.pitch;
          if(Math.abs(original.bearing)>1e-6||Math.abs(original.pitch-targetPitch)>1e-6){
            map.jumpTo({center:original.center,zoom:original.zoom,pitch:targetPitch,bearing:0});
            moved=true;
          }
        }catch{original=null;moved=false}
      }
      if(moved)await waitMapIdle(900);
      if(token!==viewSeq)return;
      if(waitShort)await waitMapIdle(500);
      if(token!==viewSeq)return;
      const snap=await captureMap({camera,reliefActive});
      if(token!==viewSeq)return;
      if(snap)snapshot={...snap,token};
    }finally{
      if(moved&&original&&typeof map!=='undefined'&&map){
        try{map.jumpTo({center:original.center,zoom:original.zoom,pitch:original.pitch,bearing:original.bearing})}catch{}
      }
      releaseCapture();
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
    lastComposition={labels:[],topo:null,legend:null,grid:false,gridLabel:'Координатная сетка',elevation:null};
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
  function fontStyle(weight,size,family=SANS,italic=false){return (italic?'italic ':'')+weight+' '+size+'px '+family}
  function styleOf(cfg){return STYLES[cfg&&cfg.style]||STYLES.modern}
  function styleCols(cfg){
    const st=styleOf(cfg);
    const lPaper=hexLum(cfg.paper);
    const dark=lPaper<0.42;
    let ink=st.ink;
    const lInk=hexLum(ink);
    const hi=Math.max(lPaper,lInk),lo=Math.min(lPaper,lInk);
    if((hi+0.05)/(lo+0.05)<3.2)ink=dark?'#f2efe6':'#18221d';
    return {
      st,dark,paper:cfg.paper,ink,
      inkSoft:rgba(ink,dark?0.74:0.68),
      accent:st.accent,mapBg:st.mapBg,
      card:rgba(cfg.paper,st.card.alpha),
      line:rgba(ink,st.card.borderAlpha??(dark?0.28:0.18)),
      hair:rgba(ink,dark?0.3:0.28)
    };
  }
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
  function framePath(ctx,x,y,w,h,r){
    if(r>0)rrect(ctx,x,y,w,h,r);
    else{ctx.beginPath();ctx.rect(x,y,w,h)}
  }
  function drawCard(ctx,x,y,w,h,col,radius=2.5){
    const st=col.st||STYLES.modern;
    ctx.save();
    if(st.card.shadow!==false){
      ctx.fillStyle=col.dark?'rgba(0,0,0,0.36)':'rgba(0,0,0,0.16)';
      rrect(ctx,x+0.7,y+0.9,w,h,radius);
      ctx.fill();
    }
    ctx.fillStyle=col.card;
    rrect(ctx,x,y,w,h,radius);
    ctx.fill();
    if(st.card.border!==false){
      ctx.strokeStyle=col.line;
      ctx.lineWidth=st.card.borderWidth||0.26;
      rrect(ctx,x,y,w,h,radius);
      ctx.stroke();
    }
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
    for(const id of ['opentopo','esriTopo']){
      if(active.has(id))return layerCatalog[id][0]
    }
    if(active.has('hd')||active.has('hdBase'))return 'Esri World Imagery';
    if(active.has('satellite')||active.has('overview'))return 'Спутник · Sentinel-2';
    if(active.has('osm'))return 'OpenStreetMap';
    return 'Карта GeoLoom'
  }
  function baseLegendModel(active){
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
  function drawPageDecor(ctx,W,H,cfg,col){
    const st=col.st,kind=st.decor||'modern',ink=col.ink;
    ctx.save();
    if(kind==='vintage'){
      const g=ctx.createRadialGradient(W*.5,H*.44,Math.min(W,H)*.16,W*.5,H*.5,Math.max(W,H)*.72);
      g.addColorStop(0,'rgba(255,250,236,0.12)');g.addColorStop(.72,'rgba(110,78,38,0.04)');g.addColorStop(1,'rgba(66,42,18,0.2)');
      ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
      ctx.strokeStyle=rgba(ink,0.045);ctx.lineWidth=.18;
      for(let i=0;i<24;i++){
        const y=(i+.5)/24*H+Math.sin(i*7.31)*1.6;
        ctx.beginPath();ctx.moveTo(4+((i*13)%9),y);ctx.lineTo(W-4-((i*7)%11),y);ctx.stroke();
      }
      ctx.strokeStyle=rgba(ink,0.34);ctx.lineWidth=.22;
      for(const [cx,cy,sx,sy] of [[3.6,3.6,1,1],[W-3.6,3.6,-1,1],[3.6,H-3.6,1,-1],[W-3.6,H-3.6,-1,-1]]){
        for(let j=0;j<5;j++){
          const o=2.2+j*1.35;
          ctx.beginPath();ctx.moveTo(cx+sx*o,cy+sy*1.0);ctx.lineTo(cx+sx*o,cy+sy*(o+1.0));ctx.stroke();
          ctx.beginPath();ctx.moveTo(cx+sx*1.0,cy+sy*o);ctx.lineTo(cx+sx*(o+1.0),cy+sy*o);ctx.stroke();
        }
      }
    }else if(kind==='relief'){
      const g=ctx.createLinearGradient(0,0,W,H);
      g.addColorStop(0,'rgba(31,122,140,0.10)');g.addColorStop(.55,'rgba(255,255,255,0.18)');g.addColorStop(1,'rgba(98,150,96,0.12)');
      ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
      ctx.strokeStyle=rgba(col.accent,0.16);ctx.lineWidth=.2;
      for(let i=0;i<4;i++){
        const d=3.2+i*1.7;
        ctx.beginPath();
        ctx.moveTo(d,H-d-3);
        for(let x=d;x<W-d;x+=8)ctx.quadraticCurveTo(x+4,Math.sin(x*0.035+i*1.7)*2.1+(H-d),x+8,H-d);
        ctx.stroke();
      }
      ctx.strokeStyle=rgba('#4c8a5b',0.16);
      for(let i=0;i<3;i++){
        const d=3.4+i*1.7;
        ctx.beginPath();ctx.moveTo(d,d+3);
        for(let x=d;x<W-d;x+=8)ctx.quadraticCurveTo(x+4,Math.sin(x*0.04+i*2.1)*1.8+d,x+8,d);
        ctx.stroke();
      }
    }else if(kind==='classic'){
      const g=ctx.createRadialGradient(W*.5,H*.45,Math.min(W,H)*.2,W*.5,H*.5,Math.max(W,H)*.72);
      g.addColorStop(0,'rgba(255,255,255,0.14)');g.addColorStop(1,'rgba(72,58,28,0.08)');
      ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
      ctx.strokeStyle=rgba(ink,0.055);ctx.lineWidth=.15;
      for(let x=4;x<W;x+=5){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
      for(let y=4;y<H;y+=5){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
      ctx.strokeStyle=rgba(ink,0.5);ctx.lineWidth=.32;ctx.strokeRect(4.4,4.4,W-8.8,H-8.8);
      ctx.lineWidth=.16;ctx.strokeRect(5.3,5.3,W-10.6,H-10.6);
    }else if(kind==='block3d'){
      const g=ctx.createRadialGradient(W*.5,H*.4,Math.min(W,H)*.12,W*.5,H*.5,Math.max(W,H)*.72);
      g.addColorStop(0,'rgba(255,255,255,0.07)');g.addColorStop(.68,'rgba(0,0,0,0.06)');g.addColorStop(1,'rgba(0,0,0,0.38)');
      ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
      ctx.strokeStyle='rgba(255,255,255,0.035)';ctx.lineWidth=.18;
      for(let x=-H;x<W+H;x+=7){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+H*1.2,H);ctx.stroke();}
    }else if(kind==='decorative'){
      ctx.fillStyle='rgba(42,127,131,0.10)';
      ctx.beginPath();ctx.arc(W*0.04,H*0.06,Math.min(W,H)*0.26,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='rgba(224,122,95,0.13)';
      ctx.beginPath();ctx.arc(W*0.97,H*0.94,Math.min(W,H)*0.3,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='rgba(246,238,224,0.8)';
      ctx.beginPath();ctx.arc(W*0.95,H*0.06,Math.min(W,H)*0.16,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=rgba('#2a7f83',0.22);ctx.lineWidth=.35;
      for(let i=0;i<3;i++){
        ctx.beginPath();ctx.arc(-W*0.02,H*0.98,18+i*6,-Math.PI*0.5,0);ctx.stroke();
        ctx.beginPath();ctx.arc(W*1.02,-H*0.02,22+i*6,Math.PI*0.5,Math.PI);ctx.stroke();
      }
      ctx.fillStyle=rgba('#e07a5f',0.4);
      for(const [fx,fy] of [[.93,.035],[.965,.045],[.92,.05],[.04,.95],[.07,.965],[.055,.92]]){
        ctx.beginPath();ctx.arc(W*fx,H*fy,.65,0,Math.PI*2);ctx.fill();
      }
    }else if(kind==='soviet'){
      const g=ctx.createRadialGradient(W*.5,H*.46,Math.min(W,H)*.18,W*.5,H*.5,Math.max(W,H)*.74);
      g.addColorStop(0,'rgba(255,248,228,0.10)');g.addColorStop(.7,'rgba(92,64,32,0.04)');g.addColorStop(1,'rgba(70,45,22,0.22)');
      ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
      ctx.strokeStyle=rgba(ink,0.08);ctx.lineWidth=.14;
      for(let x=4.5;x<W;x+=4){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
      for(let y=4.5;y<H;y+=4){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
      ctx.strokeStyle=rgba(ink,0.5);ctx.lineWidth=.34;ctx.strokeRect(4.2,4.2,W-8.4,H-8.4);
      ctx.strokeStyle=rgba(ink,0.35);ctx.lineWidth=.16;ctx.strokeRect(5.1,5.1,W-10.2,H-10.2);
    }else{
      const grad=ctx.createRadialGradient(W*0.5,H*0.42,Math.min(W,H)*0.15,W*0.5,H*0.5,Math.max(W,H)*0.72);
      grad.addColorStop(0,col.dark?'rgba(255,255,255,0.05)':'rgba(255,255,255,0.16)');
      grad.addColorStop(1,col.dark?'rgba(0,0,0,0.22)':'rgba(70,52,20,0.07)');
      ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
    }
    ctx.restore();
  }
  function drawFrameBackdrop(ctx,F,col,cfg){
    if(!cfg.border||col.st.frame.kind!=='slab')return;
    ctx.save();
    ctx.fillStyle='rgba(0,0,0,0.42)';
    rrect(ctx,F.x+3.6,F.y+3.6,F.w,F.h,0);
    ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.10)';
    ctx.beginPath();ctx.moveTo(F.x+F.w,F.y);ctx.lineTo(F.x+F.w+3.6,F.y+3.6);ctx.lineTo(F.x+F.w+3.6,F.y+F.h+3.6);ctx.lineTo(F.x+F.w,F.y+F.h);ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.moveTo(F.x,F.y+F.h);ctx.lineTo(F.x+F.w,F.y+F.h);ctx.lineTo(F.x+F.w+3.6,F.y+F.h+3.6);ctx.lineTo(F.x+3.6,F.y+F.h+3.6);ctx.closePath();ctx.fill();
    ctx.restore();
  }
  function drawMapIntoFrame(ctx,F,snap,col,cfg){
    const crop={visibleWidthCss:1,mapX0:0,mapY0:0,mapX1:0,mapY1:0};
    const radius=col.st.frame.radius||0;
    ctx.save();
    framePath(ctx,F.x,F.y,F.w,F.h,radius);
    ctx.clip();
    ctx.fillStyle=col.mapBg||'#122a38';
    ctx.fillRect(F.x,F.y,F.w,F.h);
    if(snap&&snap.canvas&&snap.canvas.width&&snap.canvas.height){
      const img=snap.canvas,sw=img.width,sh=img.height;
      const mapScale=clamp(Number.isFinite(cfg.mapScale)?cfg.mapScale:1,1,3);
      const scale=Math.max(F.w/sw,F.h/sh)*mapScale;
      const dw=sw*scale,dh=sh*scale;
      const slackX=Math.max(0,dw-F.w),slackY=Math.max(0,dh-F.h);
      const sx=clamp(Number.isFinite(cfg.mapShiftX)?cfg.mapShiftX:0,-100,100)/100;
      const sy=clamp(Number.isFinite(cfg.mapShiftY)?cfg.mapShiftY:0,-100,100)/100;
      const dx=F.x+(F.w-dw)/2+sx*(slackX/2);
      const dy=F.y+(F.h-dh)/2+sy*(slackY/2);
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,dx,dy,dw,dh);
      const cssW=snap.cssW>0?snap.cssW:sw,cssH=snap.cssH>0?snap.cssH:sh;
      crop.mapX0=(F.x-dx)/dw*cssW;
      crop.mapX1=(F.x+F.w-dx)/dw*cssW;
      crop.mapY0=(F.y-dy)/dh*cssH;
      crop.mapY1=(F.y+F.h-dy)/dh*cssH;
      crop.visibleWidthCss=Math.max(1,crop.mapX1-crop.mapX0);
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
  function drawBorder(ctx,F,col,cfg){
    if(!cfg.border)return;
    const f=col.st.frame,kind=f.kind||'double',ink=col.ink,R=f.radius||0;
    ctx.save();
    ctx.lineJoin='miter';
    const strokeFrame=(inset,color,width,dash)=>{
      if(!(width>0))return;
      ctx.beginPath();
      framePath(ctx,F.x+inset,F.y+inset,Math.max(0,F.w-2*inset),Math.max(0,F.h-2*inset),Math.max(0,R-inset));
      ctx.strokeStyle=color;ctx.lineWidth=width;
      ctx.setLineDash(dash||[]);
      ctx.lineCap=(kind==='soft'||kind==='contour')?'round':'butt';
      ctx.stroke();ctx.setLineDash([]);ctx.lineCap='butt';
    };
    if(f.outer>0)strokeFrame(0,col.paper,f.outer);
    strokeFrame(0,ink,f.width);
    if(kind==='vintage'){
      strokeFrame(f.inset,rgba(ink,0.75),f.inner);
      strokeFrame(f.inset+1.15,rgba(ink,0.3),.16);
      ctx.strokeStyle=rgba(ink,0.55);ctx.lineWidth=.18;
      for(const [cx,cy,sx,sy] of [[F.x,F.y,1,1],[F.x+F.w,F.y,-1,1],[F.x,F.y+F.h,1,-1],[F.x+F.w,F.y+F.h,-1,-1]]){
        for(const a of [2.6,3.9,5.2,6.5]){
          ctx.beginPath();ctx.moveTo(cx+sx*a,cy);ctx.lineTo(cx,cy+sy*a);ctx.stroke();
        }
      }
    }else if(kind==='contour'){
      strokeFrame(f.inset,rgba(ink,0.62),f.inner);
      strokeFrame(f.inset+1.15,rgba(col.accent,0.48),.18);
      ctx.lineWidth=.2;
      for(const [cx,cy,sx,sy] of [[F.x,F.y,1,1],[F.x+F.w,F.y,-1,1],[F.x,F.y+F.h,1,-1],[F.x+F.w,F.y+F.h,-1,-1]]){
        for(let i=1;i<=3;i++){
          const r=3.1+i*1.15;
          ctx.strokeStyle=rgba(i%2?col.accent:'#4c8a5b',0.48);
          ctx.beginPath();ctx.moveTo(cx+sx*r,cy);ctx.quadraticCurveTo(cx+sx*r*.55,cy+sy*r*.55,cx,cy+sy*r);ctx.stroke();
        }
      }
    }else if(kind==='classic'){
      strokeFrame(f.inset,rgba(ink,0.82),f.inner);
      strokeFrame(f.inset+1.15,rgba(ink,0.42),.16);
      ctx.strokeStyle=rgba(ink,0.55);ctx.lineWidth=.18;
      for(let x=F.x+5;x<F.x+F.w-4;x+=5){
        ctx.beginPath();ctx.moveTo(x,F.y+1);ctx.lineTo(x,F.y+2.5);ctx.stroke();
        ctx.beginPath();ctx.moveTo(x,F.y+F.h-1);ctx.lineTo(x,F.y+F.h-2.5);ctx.stroke();
      }
      for(let y=F.y+5;y<F.y+F.h-4;y+=5){
        ctx.beginPath();ctx.moveTo(F.x+1,y);ctx.lineTo(F.x+2.5,y);ctx.stroke();
        ctx.beginPath();ctx.moveTo(F.x+F.w-1,y);ctx.lineTo(F.x+F.w-2.5,y);ctx.stroke();
      }
    }else if(kind==='slab'){
      strokeFrame(f.inset,rgba(ink,0.55),f.inner);
      ctx.strokeStyle=col.accent;ctx.lineWidth=1.0;
      ctx.beginPath();ctx.moveTo(F.x+4,F.y+F.h+2.7);ctx.lineTo(F.x+F.w+2.7,F.y+F.h+2.7);ctx.stroke();
    }else if(kind==='soft'){
      strokeFrame(f.inset,rgba(col.accent,0.55),f.inner,[.6,1.8]);
      ctx.fillStyle=col.accent;
      for(const [cx,cy] of [[F.x+1.4,F.y+1.4],[F.x+F.w-1.4,F.y+1.4],[F.x+1.4,F.y+F.h-1.4],[F.x+F.w-1.4,F.y+F.h-1.4]]){
        ctx.beginPath();ctx.arc(cx,cy,.85,0,Math.PI*2);ctx.fill();
      }
    }else if(kind==='topo'){
      strokeFrame(f.inset,rgba(ink,0.8),f.inner);
      strokeFrame(f.inset+1.15,rgba(ink,0.35),.16);
      ctx.strokeStyle=rgba(ink,0.68);ctx.lineWidth=.18;
      let i=0;
      for(let x=F.x+2;x<F.x+F.w-1.5;x+=2,i++){
        const l=i%4===0?1.6:.9;
        ctx.beginPath();ctx.moveTo(x,F.y+.2);ctx.lineTo(x,F.y+.2+l);ctx.stroke();
        ctx.beginPath();ctx.moveTo(x,F.y+F.h-.2);ctx.lineTo(x,F.y+F.h-.2-l);ctx.stroke();
      }
      i=0;
      for(let y=F.y+2;y<F.y+F.h-1.5;y+=2,i++){
        const l=i%4===0?1.6:.9;
        ctx.beginPath();ctx.moveTo(F.x+.2,y);ctx.lineTo(F.x+.2+l,y);ctx.stroke();
        ctx.beginPath();ctx.moveTo(F.x+F.w-.2,y);ctx.lineTo(F.x+F.w-.2-l,y);ctx.stroke();
      }
    }else{
      strokeFrame(f.inset,rgba(ink,0.72),f.inner);
    }
    ctx.restore();
  }
  function layoutLegend(ctx,model,F,pageW,col){
    const lg=col.st.legend,sub=col.st.subtitle;
    const padX=3.8,padTop=3.4,padBottom=3.4;
    const titleSize=3.4,subSize=2.25,labelSize=2.8;
    const sw=3.3,swH=2.3,gap=2.4,lineH=3.45;
    const maxW=Math.max(30,Math.min(58,pageW-12,F.w-8));
    const maxLabelW=Math.max(16,maxW-padX*2-sw-gap);
    const titleText=lg.titleUpper?String(model.title||'').toUpperCase():String(model.title||'');
    ctx.font=font(lg.titleWeight,titleSize,lg.titleFamily);
    let contentW=Math.min(ctx.measureText(titleText).width,maxW-padX*2);
    let subLines=[];
    if(model.subtitle){
      ctx.font=fontStyle(500,subSize,sub.family,sub.italic);
      subLines=wrapLines(ctx,model.subtitle,maxW-padX*2,1);
      for(const l of subLines)contentW=Math.max(contentW,ctx.measureText(l).width);
    }
    ctx.font=font(500,labelSize,lg.bodyFamily);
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
      ctx.font=font(500,labelSize,lg.bodyFamily);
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
    return {model,titleText,w,h,padX,padTop,padBottom,titleSize,subSize,labelSize,sw,swH,gap,lineH,titleH,subLines,rows,dividerGap};
  }
  function drawLegend(ctx,L,F,cfg,col,pageW,pageH){
    const lg=col.st.legend,sub=col.st.subtitle;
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
    drawCard(ctx,x,y,L.w,L.h,col,lg.radius);
    let cy=y+L.padTop;
    ctx.textAlign='left';
    ctx.textBaseline='top';
    ctx.fillStyle=col.ink;
    ctx.font=font(lg.titleWeight,L.titleSize,lg.titleFamily);
    ctx.fillText(fitText(ctx,L.titleText,L.w-2*L.padX),x+L.padX,cy);
    cy+=L.titleH;
    if(L.subLines.length){
      cy+=0.4;
      ctx.fillStyle=col.inkSoft;
      ctx.font=fontStyle(500,L.subSize,sub.family,sub.italic);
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
      rrect(ctx,sx,sy,L.sw,L.swH,lg.swatchRadius);
      ctx.fill();
      ctx.strokeStyle=rgba(col.ink,0.28);
      ctx.lineWidth=0.18;
      rrect(ctx,sx,sy,L.sw,L.swH,lg.swatchRadius);
      ctx.stroke();
      ctx.fillStyle=col.ink;
      ctx.font=font(500,L.labelSize,lg.bodyFamily);
      const textH=r.lines.length*L.lineH;
      let ty=rowMid-textH/2;
      for(const line of r.lines){
        ctx.fillText(line,x+L.padX+L.sw+L.gap,ty);
        ty+=L.lineH;
      }
      cy+=r.h;
    }
  }
  function layoutAttribution(ctx,F,text,col){
    if(!text)return null;
    // Dedicated full-width footer. Never clip credits behind a legend or title.
    const family=col?.st?.legend?.bodyFamily||SANS;
    const padX=2.6,padY=1.5,w=F.w;
    let size=2.3,lines,lineH,h;
    do{
      ctx.font=font(400,size,family);
      lines=wrapLines(ctx,text,w-padX*2);
      lineH=size*1.3;h=lines.length*lineH+padY*2;
      if(h<F.h*.3)break;
      size*=.9
    }while(size>0.1);
    return {lines,w,h,x:F.x,y:F.y+F.h-h,padX,padY,lineH,size,family};
  }
  function drawAttribution(ctx,A,col){
    drawCard(ctx,A.x,A.y,A.w,A.h,col,Math.min(1.9,col.st.card.radius));
    ctx.fillStyle=col.inkSoft;
    ctx.font=font(400,A.size,A.family||SANS);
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
    drawCard(ctx,x,y,w,h,col,Math.min(1.9,col.st.card.radius));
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
    // North-up invariant: the export is always bearing 0, so the arrow never rotates.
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
  function mercNorm(lat){
    const s=Math.sin(clamp(lat,-85.051129,85.051129)*Math.PI/180);
    return 0.5-Math.log((1+s)/(1-s))/(4*Math.PI);
  }
  function mercLat(ny){
    const y=Math.PI*(1-2*clamp(ny,0,1));
    return Math.atan(Math.sinh(y))*180/Math.PI;
  }
  function niceDegreeStep(target){
    if(!(target>0)||!Number.isFinite(target))return 1;
    const pow=Math.pow(10,Math.floor(Math.log10(target)));
    let best=pow,bestDiff=Infinity;
    for(const k of [1,2,5,10]){
      const c=k*pow,d=Math.abs(Math.log(c/target));
      if(d<bestDiff){bestDiff=d;best=c}
    }
    return best;
  }
  function fmtCoord(value,step){
    const neg=value<0,a=Math.abs(value);
    let out;
    if(step>=1-1e-9)out=Math.round(a)+'°';
    else if(step>=1/60-1e-9){
      const total=Math.round(a*60),d=Math.floor(total/60),m=total%60;
      out=d+'°'+(m?String(m).padStart(2,'0')+'′':'');
    }else{
      const dec=step<0.01?3:step<0.1?2:1;
      out=a.toFixed(dec).replace(/\.?0+$/,'')+'°';
    }
    return (neg&&a>1e-9?'−':'')+out;
  }
  function computeGraticule(snap,F,crop,col){
    const result={lat:[],lon:[],labels:[]};
    if(!snap||!snap.canvas||!crop||!snap.center||!Number.isFinite(snap.zoom))return result;
    if(!(crop.mapX1>crop.mapX0)||!(crop.mapY1>crop.mapY0))return result;
    const world=512*Math.pow(2,snap.zoom);
    if(!(world>0)||!Number.isFinite(world))return result;
    const cssW=snap.cssW>0?snap.cssW:1,cssH=snap.cssH>0?snap.cssH:1;
    const lng0=snap.center[0],lat0=clamp(snap.center[1],-85.051129,85.051129);
    if(!Number.isFinite(lng0)||!Number.isFinite(lat0))return result;
    const m0=mercNorm(lat0);
    const latAt=y=>mercLat(m0+(y-cssH/2)/world);
    const lngAt=x=>lng0+(x-cssW/2)/world*360;
    const grid=col.st.grid,density=clamp(grid.density||6,3,12);
    const latTop=latAt(crop.mapY0),latBottom=latAt(crop.mapY1),latSpan=Math.max(0,latTop-latBottom);
    const latStep=niceDegreeStep(Math.max(latSpan,1e-5)/density);
    if(latSpan>0&&latStep>0){
      const first=Math.ceil((latBottom-1e-9)/latStep)*latStep;
      for(let lat=first,n=0;lat<=latTop+1e-7&&n<24;lat+=latStep,n++){
        const cssY=(mercNorm(lat)-m0)*world+cssH/2;
        const t=(cssY-crop.mapY0)/(crop.mapY1-crop.mapY0);
        if(t<-1e-6||t>1+1e-6)continue;
        result.lat.push({value:lat,y:F.y+clamp(t,0,1)*F.h,label:fmtCoord(lat,latStep)});
      }
    }
    const lngLeft=lngAt(crop.mapX0),lngRight=lngAt(crop.mapX1),lngSpan=lngRight-lngLeft;
    const lonStep=niceDegreeStep(Math.max(lngSpan,1e-5)/density);
    if(lngSpan>0&&lonStep>0){
      const first=Math.ceil((lngLeft-1e-9)/lonStep)*lonStep;
      for(let raw=first,n=0;raw<=lngRight+1e-7&&n<24;raw+=lonStep,n++){
        const cssX=(raw-lng0)/360*world+cssW/2;
        const t=(cssX-crop.mapX0)/(crop.mapX1-crop.mapX0);
        if(t<-1e-6||t>1+1e-6)continue;
        const norm=((raw+180)%360+360)%360-180;
        result.lon.push({raw,x:F.x+clamp(t,0,1)*F.w,label:fmtCoord(norm,lonStep)});
      }
    }
    result.labels=[...result.lon.map(l=>l.label),...result.lat.map(l=>l.label)];
    return result;
  }
  function drawGraticule(ctx,F,snap,crop,col){
    const G=computeGraticule(snap,F,crop,col);
    if(!G.lat.length&&!G.lon.length)return G;
    const grid=col.st.grid,gInk=grid.color||col.ink,alpha=grid.alpha??0.36;
    ctx.save();
    ctx.beginPath();ctx.rect(F.x,F.y,F.w,F.h);ctx.clip();
    ctx.strokeStyle=rgba(gInk,alpha);ctx.lineWidth=grid.width||0.2;
    ctx.setLineDash(grid.dash&&grid.dash.length?grid.dash:[]);
    for(const l of G.lat){ctx.beginPath();ctx.moveTo(F.x,l.y);ctx.lineTo(F.x+F.w,l.y);ctx.stroke();}
    for(const l of G.lon){ctx.beginPath();ctx.moveTo(l.x,F.y);ctx.lineTo(l.x,F.y+F.h);ctx.stroke();}
    ctx.setLineDash([]);
    ctx.restore();
    const labelSize=2.05,labelH=labelSize+1.1;
    const pill=(text,cx,cy,side)=>{
      ctx.font=font(600,labelSize,MONO);
      const w=ctx.measureText(text).width+1.7;
      let x=side==='left'?cx:side==='right'?cx-w:cx-w/2;
      x=clamp(x,F.x+1.1,Math.max(F.x+1.1,F.x+F.w-w-1.1));
      const y=clamp(cy-labelH/2,F.y+1.1,Math.max(F.y+1.1,F.y+F.h-labelH-1.1));
      ctx.fillStyle=rgba(col.paper,0.86);
      ctx.strokeStyle=rgba(col.ink,0.24);
      ctx.lineWidth=0.16;
      rrect(ctx,x,y,w,labelH,Math.min(0.95,Math.max(0.3,col.st.card.radius)));
      ctx.fill();ctx.stroke();
      ctx.fillStyle=col.ink;
      ctx.textAlign='left';ctx.textBaseline='middle';
      ctx.fillText(text,x+0.85,y+labelH/2+0.05);
    };
    ctx.save();
    for(const l of G.lat){
      pill(l.label,F.x+1.3,l.y,'left');
      pill(l.label,F.x+F.w-1.3,l.y,'right');
    }
    for(const l of G.lon){
      pill(l.label,l.x,F.y+1.3+labelH/2,'center');
      pill(l.label,l.x,F.y+F.h-1.3-labelH/2,'center');
    }
    ctx.restore();
    return G;
  }
  function sampleElevations(snap,crop,F){
    try{
      if(typeof GeoScene==='undefined'||!GeoScene||typeof GeoScene.elevation!=='function')return [];
      if(!snap||!crop||!snap.center||!Number.isFinite(snap.zoom))return [];
      const world=512*Math.pow(2,snap.zoom);
      if(!(world>0)||!Number.isFinite(world))return [];
      const m0=mercNorm(clamp(snap.center[1],-85.051129,85.051129));
      const values=[];
      for(const fy of [0.12,0.38,0.64,0.9]){
        for(const fx of [0.12,0.5,0.88]){
          if(values.length>=12)break;
          try{
            const cssX=crop.mapX0+(crop.mapX1-crop.mapX0)*fx;
            const cssY=crop.mapY0+(crop.mapY1-crop.mapY0)*fy;
            const lng=snap.center[0]+(cssX-snap.cssW/2)/world*360;
            const lat=mercLat(m0+(cssY-snap.cssH/2)/world);
            if(!Number.isFinite(lng)||!Number.isFinite(lat))continue;
            const lngN=((lng+180)%360+360)%360-180;
            const h=GeoScene.elevation([lngN,clamp(lat,-85,85)]);
            if(typeof h==='number'&&Number.isFinite(h)&&h>-500&&h<9000)values.push(h);
          }catch{}
        }
      }
      return values;
    }catch{return []}
  }
  const ELEV_RAMP=['#2f7d3b','#8fc05a','#efd36b','#c88b4a','#7b4a2a','#f4f1e8'];
  function buildElevationModel(samples){
    let min=0,max=3000,staticScale=true,ticks=[0,1000,2000,3000];
    if(Array.isArray(samples)&&samples.length>=3){
      const lo=Math.min(...samples),hi=Math.max(...samples);
      if(hi-lo>=50){
        const step=(hi-lo)>4000?500:(hi-lo)>1000?200:100;
        min=Math.max(0,Math.floor(lo/step)*step);
        max=Math.ceil(hi/step)*step;
        if(max<=min)max=min+step;
        staticScale=false;
        const n=4;
        ticks=Array.from({length:n},(_,i)=>min+Math.round((max-min)*i/(n-1)/10)*10);
        ticks[0]=min;ticks[n-1]=max;
        ticks=ticks.filter((v,i,a)=>i===0||v>a[i-1]);
      }
    }
    return {title:'Высоты',unit:'м',ramp:ELEV_RAMP.slice(),min,max,ticks,static:staticScale,gridLabel:'Координатная сетка'};
  }
  function topoModel(snap,crop,F){
    if(!snap||snap.camera!=='top'||snap.reliefActive)return null;
    const samples=crop?sampleElevations(snap,crop,F):[];
    const elevation=buildElevationModel(samples);
    return {grid:true,title:elevation.title,gridLabel:elevation.gridLabel,elevation};
  }
  function fmtElev(v){
    const r=Math.round(v);
    return (r<0?'−':'')+String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g,' ');
  }
  function layoutTopo(ctx,model,F,pageW,col){
    const maxW=Math.max(34,Math.min(58,pageW-12,F.w-8));
    const w=clamp(Math.min(52,Math.max(42,F.w*0.44)),Math.min(38,maxW),maxW);
    const padX=3.2,padTop=3.0,padBottom=3.0;
    const titleSize=3.1,labelSize=1.95,noteSize=2.15;
    const barH=3.2,labelH=labelSize*1.25,dividerGap=1.8,noteH=3.3,titleH=titleSize*1.25;
    const h=padTop+titleH+1.1+barH+1.2+labelH+dividerGap+noteH+padBottom;
    return {model,w,h,padX,padTop,padBottom,titleSize,labelSize,noteSize,innerW:w-padX*2,barH,labelH,dividerGap,noteH,titleH};
  }
  function drawTopo(ctx,L,F,cfg,col,pageW,pageH){
    const lg=col.st.legend,model=L.model,el=model.elevation;
    const off=cfg.overflow?clamp(cfg.overflowOffset,0,25):0;
    let x,y;
    if(cfg.overflow){
      const right=Math.min(pageW-2.6,F.x+F.w+off*0.72);
      x=Math.max(2.6,right-L.w);
      y=Math.max(2.6,F.y+7.5);
    }else{
      x=F.x+F.w-6.5-L.w;
      y=F.y+(cfg.north?26.5:7.0);
    }
    y=clamp(y,2.6,Math.max(2.6,pageH-2.6-L.h));
    drawCard(ctx,x,y,L.w,L.h,col,lg.radius);
    const tx=x+L.padX;
    let cy=y+L.padTop;
    ctx.textAlign='left';ctx.textBaseline='top';
    ctx.fillStyle=col.ink;
    ctx.font=font(lg.titleWeight,L.titleSize,lg.titleFamily);
    const title=lg.titleUpper?String(model.title).toUpperCase():model.title;
    ctx.fillText(fitText(ctx,title,L.innerW),tx,cy);
    cy+=L.titleH+1.1;
    const bx=tx,by=cy,bw=L.innerW,bh=L.barH;
    const grad=ctx.createLinearGradient(bx,0,bx+bw,0);
    const stops=el.ramp.length;
    el.ramp.forEach((c,i)=>grad.addColorStop(i/(stops-1),c));
    ctx.fillStyle=grad;
    rrect(ctx,bx,by,bw,bh,Math.min(0.55,lg.radius));
    ctx.fill();
    ctx.strokeStyle=rgba(col.ink,0.3);ctx.lineWidth=0.2;
    rrect(ctx,bx,by,bw,bh,Math.min(0.55,lg.radius));
    ctx.stroke();
    cy+=bh+1.2;
    ctx.strokeStyle=col.hair;ctx.lineWidth=0.2;
    const n=el.ticks.length;
    for(let i=0;i<n;i++){
      const t=n>1?i/(n-1):0;
      const px=bx+bw*t;
      ctx.beginPath();ctx.moveTo(px,cy);ctx.lineTo(px,cy+0.85);ctx.stroke();
      ctx.fillStyle=col.inkSoft;
      ctx.font=font(500,L.labelSize,lg.bodyFamily);
      const label=fmtElev(el.ticks[i])+(i===n-1?' '+el.unit:'');
      ctx.textAlign=i===0?'left':i===n-1?'right':'center';
      ctx.fillText(label,px,cy+1.05);
    }
    ctx.textAlign='left';
    cy+=1.05+L.labelH+1.2;
    ctx.strokeStyle=col.hair;ctx.lineWidth=0.2;
    ctx.beginPath();ctx.moveTo(tx,cy);ctx.lineTo(tx+L.innerW,cy);ctx.stroke();
    cy+=L.dividerGap-0.5;
    const swW=3.4,swH=2.3;
    ctx.fillStyle=rgba(col.paper,0.7);
    ctx.fillRect(tx,cy,swW,swH);
    ctx.strokeStyle=rgba(col.ink,0.55);ctx.lineWidth=0.18;
    ctx.strokeRect(tx,cy,swW,swH);
    ctx.beginPath();
    ctx.moveTo(tx+swW/2,cy);ctx.lineTo(tx+swW/2,cy+swH);
    ctx.moveTo(tx,cy+swH/2);ctx.lineTo(tx+swW,cy+swH/2);
    ctx.stroke();
    ctx.fillStyle=col.ink;
    ctx.font=font(500,L.noteSize,lg.bodyFamily);
    ctx.textBaseline='middle';
    const label=model.gridLabel;
    const labelX=tx+swW+2.0;
    const fitted=fitText(ctx,label,x+L.w-L.padX-labelX);
    ctx.fillText(fitted,labelX,cy+swH/2+0.05);
    ctx.textBaseline='top';
  }
  function drawTitleBlock(ctx,F,pageW,pageH,cfg,col){
    const title=cfg.title,subtitle=cfg.subtitle,author=cfg.author;
    if(!title&&!subtitle&&!author)return;
    const st=col.st,ts=st.title,ss=st.subtitle,layout=ts.layout||'card';
    const off=cfg.overflow?clamp(cfg.overflowOffset,0,25):0;
    const titleText=ts.upper&&title?title.toUpperCase():title;
    const subText=ss.upper&&subtitle?subtitle.toUpperCase():subtitle;
    const centered=layout==='classic'||layout==='banner'||layout==='plaque'||ts.align==='center';
    const padL=layout==='classic'?5.2:layout==='banner'?6.0:layout==='plaque'?5.2:4.6;
    const padR=layout==='classic'?5.2:layout==='banner'?6.0:layout==='plaque'?5.2:4.2;
    const padY=layout==='banner'?3.2:layout==='plaque'?3.8:3.4;
    const extraRule=layout==='classic'||layout==='plaque';
    let x=off?Math.max(2.6,F.x-off*0.72):F.x+6.5;
    let y=off?Math.max(2.6,F.y-off*0.58):F.y+6.5;
    if(layout==='classic')y=off?Math.max(2.6,F.y-off*0.5):F.y+4.8;
    if(layout==='banner')y=off?Math.max(2.6,F.y-off*0.5):F.y+4.4;
    if(layout==='plaque')y=off?Math.max(2.6,F.y-off*0.55):F.y+5.5;
    const maxCardW=centered
      ?Math.max(36,Math.min(pageW-5.2,Math.max(60,F.w*(layout==='banner'?0.78:layout==='classic'?0.8:0.66))))
      :Math.max(36,Math.min(pageW-2.6-x,Math.max(60,F.w*0.68)));
    const innerMax=Math.max(20,maxCardW-padL-padR);
    const blocks=[];
    const make=(text,f,lineH,color,maxLines,gapAfter,role)=>{
      ctx.font=f;
      return {lines:wrapLines(ctx,text,innerMax,maxLines),font:f,lineH,color,gapAfter,role};
    };
    if(titleText){
      const s=ts.size;
      blocks.push(make(titleText,fontStyle(ts.weight,s,ts.family,ts.italic),s*1.16,col.ink,2,(subtitle||author)?(extraRule?2.2:1.2):0,'title'));
    }
    if(subText){
      const s=titleText?3.5:4.5;
      blocks.push(make(subText,fontStyle(ss.weight,s,ss.family,ss.italic),s*1.28,titleText?col.inkSoft:col.ink,2,author?1.1:0,'subtitle'));
    }
    if(author){
      const s=2.7;
      blocks.push(make(author,font(500,s,MONO),s*1.38,col.inkSoft,2,0,'author'));
    }
    let contentW=0;
    for(const b of blocks){
      ctx.font=b.font;
      for(const line of b.lines)contentW=Math.max(contentW,ctx.measureText(line).width);
    }
    const minW=layout==='banner'?Math.min(maxCardW,Math.max(50,F.w*0.56)):layout==='classic'?Math.min(maxCardW,64):layout==='plaque'?Math.min(maxCardW,52):Math.min(46,maxCardW);
    const cardW=clamp(contentW+padL+padR,minW,maxCardW);
    let blocksH=0;
    blocks.forEach((b,i)=>{blocksH+=b.lines.length*b.lineH;if(i<blocks.length-1)blocksH+=b.gapAfter});
    const cardH=padY*2+blocksH;
    if(centered)x=(pageW-cardW)/2;
    x=clamp(x,2.6,Math.max(2.6,pageW-2.6-cardW));
    y=clamp(y,2.6,Math.max(2.6,pageH-2.6-cardH));
    drawCard(ctx,x,y,cardW,cardH,col,st.card.radius);
    if(layout==='card'&&ts.accentBar){
      const barW=ts.accentBarWide?2.0:1.0;
      ctx.fillStyle=col.accent;
      rrect(ctx,x+1.7,y+padY-0.1,barW,cardH-padY*2+0.2,Math.min(0.5,st.card.radius));
      ctx.fill();
    }
    if(layout==='banner'){
      ctx.strokeStyle=col.accent;ctx.lineWidth=0.42;
      ctx.strokeRect(x+1.15,y+1.15,cardW-2.3,cardH-2.3);
      ctx.strokeStyle=rgba(col.ink,0.55);ctx.lineWidth=0.16;
      ctx.strokeRect(x+1.75,y+1.75,cardW-3.5,cardH-3.5);
    }
    let cy=y+padY;
    ctx.textAlign=centered?'center':'left';
    ctx.textBaseline='top';
    const tx=centered?x+cardW/2:x+padL;
    for(const b of blocks){
      ctx.font=b.font;
      ctx.fillStyle=b.color;
      for(const line of b.lines){
        ctx.fillText(line,tx,cy);
        cy+=b.lineH;
      }
      if(b.role==='title'&&extraRule){
        const ry=cy+0.85;
        if(layout==='plaque'){
          ctx.strokeStyle=col.accent;ctx.lineWidth=0.7;ctx.lineCap='round';
          ctx.beginPath();ctx.moveTo(tx-8,ry);ctx.lineTo(tx+8,ry);ctx.stroke();
          ctx.lineCap='butt';
        }else{
          const rw=Math.min(cardW-padL-padR,58),rx=tx-rw/2;
          ctx.strokeStyle=rgba(col.ink,0.75);ctx.lineWidth=0.34;
          ctx.beginPath();ctx.moveTo(rx,ry);ctx.lineTo(rx+rw,ry);ctx.stroke();
          ctx.strokeStyle=rgba(col.ink,0.4);ctx.lineWidth=0.16;
          ctx.beginPath();ctx.moveTo(rx,ry+0.7);ctx.lineTo(rx+rw,ry+0.7);ctx.stroke();
        }
      }
      cy+=b.gapAfter;
    }
    ctx.textAlign='left';
  }
  function drawComposition(ctx,pageW,pageH,cfg,snap){
    const col=styleCols(cfg);
    ctx.fillStyle=cfg.paper;
    ctx.fillRect(0,0,pageW,pageH);
    drawPageDecor(ctx,pageW,pageH,cfg,col);
    const m=clamp(cfg.margin,5,30);
    const F={x:m,y:m,w:pageW-2*m,h:pageH-2*m};
    const attrLay=layoutAttribution(ctx,F,snap?.credits,col);
    if(attrLay)F.h-=attrLay.h+2;
    drawFrameBackdrop(ctx,F,col,cfg);
    const legendLay=cfg.legend&&snap?layoutLegend(ctx,snap.legend,F,pageW,col):null;
    const crop=drawMapIntoFrame(ctx,F,snap,col,cfg);
    const topo=snap?topoModel(snap,crop,F):null;
    const grat=topo?drawGraticule(ctx,F,snap,crop,col):null;
    drawBorder(ctx,F,col,cfg);
    if(cfg.scale)drawScaleBar(ctx,F,crop,snap,col);
    const topoLay=topo&&cfg.legend?layoutTopo(ctx,topo,F,pageW,col):null;
    if(topoLay)drawTopo(ctx,topoLay,F,cfg,col,pageW,pageH);
    if(legendLay)drawLegend(ctx,legendLay,F,cfg,col,pageW,attrLay?attrLay.y+1:pageH);
    if(cfg.north)drawNorthArrow(ctx,F,snap,cfg,col,pageW,pageH);
    drawTitleBlock(ctx,F,pageW,pageH,cfg,col);
    if(attrLay)drawAttribution(ctx,attrLay,col);
    const labels=grat?grat.labels.slice():[];
    lastComposition={
      labels,
      topo:topo?{...topo,labels,active:true}:null,
      legend:snap&&snap.legend?snap.legend:null,
      grid:!!topo,
      gridLabel:topo?topo.gridLabel:'Координатная сетка',
      elevation:topo?topo.elevation:null
    };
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
    if(!snapshot)return {width:0,height:0,ready:false,blankRatio:1,bearing:0,northUp:true,camera:null,pitch:null,reliefActive:false,center:null};
    return {
      width:snapshot.canvas.width,height:snapshot.canvas.height,ready:true,blankRatio:snapshot.empty,credits:snapshot.credits,metersPerPixel:snapshot.metersPerPixel,
      cssWidth:snapshot.cssW,cssHeight:snapshot.cssH,dpr:snapshot.dpr,zoom:snapshot.zoom,
      center:snapshot.center?[...snapshot.center]:null,
      bearing:0,pitch:snapshot.pitch||0,camera:snapshot.camera||'top',
      reliefActive:!!snapshot.reliefActive,northUp:true
    };
  }
  function currentLegendModel(){
    const base=lastComposition.legend||snapshot?.legend||null;
    const rows=base&&Array.isArray(base.rows)?base.rows.map(r=>({...r})):[];
    const entries=rows.map(r=>({kind:'swatch',color:r.color,label:r.label}));
    if(lastComposition.topo){
      entries.push({kind:'grid',label:lastComposition.gridLabel||'Координатная сетка'});
      if(lastComposition.elevation)entries.push({kind:'elevation',label:lastComposition.elevation.title||'Высоты',elevation:{...lastComposition.elevation,ticks:[...lastComposition.elevation.ticks]}});
    }
    return {
      title:base?base.title:'',subtitle:base?base.subtitle:'',
      rows,entries,
      topoActive:!!lastComposition.topo,grid:!!lastComposition.grid,
      gridLabel:lastComposition.gridLabel||'Координатная сетка',
      elevation:lastComposition.elevation?{...lastComposition.elevation,ramp:[...lastComposition.elevation.ramp],ticks:[...lastComposition.elevation.ticks]}:null,
      labels:lastComposition.labels.slice()
    };
  }
  function labels(){return lastComposition.labels.slice()}
  function info(){return {settings:{...settings},snapshot:snapshotInfo(),legend:currentLegendModel(),labels:labels()}}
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
  window.MapExport={open,close,state:()=>({...settings}),renderPreview,exportBlob:()=>exportBlob(),snapshotInfo,legendModel:currentLegendModel,labels,info};
})();
