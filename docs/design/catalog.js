const get = id => document.getElementById(id);
const source = document.createElement('template');
source.innerHTML = markup;
mountIcons(document);
function theme(value) {
  document.documentElement.dataset.theme = value;
  get('theme').textContent = value === 'dark' ? '☀ Светлая тема' : '◐ Тёмная тема';
}
theme('dark');
get('theme').onclick = () => theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

let grid;
function group(id, title) {
  get('links').insertAdjacentHTML('beforeend', '<a href="#'+id+'">'+title+'</a>');
  get('book').insertAdjacentHTML('beforeend', '<section id="'+id+'"><h2>'+title+'</h2><div class="grid"></div></section>');
  grid = get(id).lastChild;
}

// Shadow roots isolate repeated application IDs without running map or storage code.
function card(title, html, note = '') {
  const article = document.createElement('article');
  grid.append(article);
  article.innerHTML = '<h3></h3><div class="sample"></div><p></p><details><summary>HTML и токены</summary><pre></pre></details>';
  article.firstChild.textContent = title;
  const host = article.querySelector('.sample');
  const root = host.attachShadow({mode:'open'});
  root.innerHTML = `<link rel="stylesheet" href="../../app/ui.css">
    <style>
    :host{display:block}
    .demo{display:flex;flex-wrap:wrap;gap:12px;align-items:center;isolation:isolate}
    .demo>*,.demo .zoom button,.demo #shapeMenu,.demo #viewScene{
      position:relative!important;inset:auto!important;transform:none!important;max-width:100%!important;
      margin:0!important;opacity:1!important;pointer-events:auto!important}
    .demo>dialog,.demo>aside{width:100%;height:auto;max-height:380px;overflow:auto}
    .demo .object{content-visibility:visible}
    .demo>.object,.demo>.search,.demo>.visibility-switch{width:100%}
    .demo>#form{display:grid;width:100%;gap:12px}
    .glyph{display:grid;justify-items:center;gap:8px;width:78px;font:11px var(--mono)}
    .glyph svg{width:24px;height:24px}
    .chip{display:grid;gap:6px;min-width:84px;font:11px var(--mono)}
    .chip i{height:42px;border-radius:6px;border:1px solid var(--rule)}
    </style><div class="demo">${html}</div>`;
  const demo = root.querySelector('.demo');
  mountIcons(demo);
  demo.addEventListener('submit', event => event.preventDefault());
  demo.querySelectorAll('a').forEach(a => a.removeAttribute('href'));
  demo.querySelectorAll('[aria-pressed]').forEach(button => button.onclick = () => {
    if(button.matches('.layer-option')){
      for(const item of demo.querySelectorAll('.layer-option')){
        item.classList.toggle('on', item === button);
        item.setAttribute('aria-pressed',String(item === button));
      }
      return;
    }
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    button.classList.toggle('on', on);
  });
  demo.querySelector('.layer-option')?.click();
  for(const item of demo.querySelectorAll('[role=menuitemradio]')){
    item.onclick = () => demo.querySelectorAll('[role=menuitemradio]').forEach(other =>
      other.setAttribute('aria-checked', String(other === item)));
  }
  const measure = () => {
    const el = demo.firstElementChild;
    const rect = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    article.querySelector('p').textContent = [note, Math.round(rect.width)+' × '+Math.round(rect.height)+' px',css.fontSize].filter(Boolean).join(' · ');
    const keys = new Set((note+' '+html+' --text --surface').match(/--[a-z0-9-]+/gi));
    const vars = Array.from(keys,k => k+': '+css.getPropertyValue(k).trim());
    article.querySelector('pre').textContent = [note,...vars,html].join('\n');
  };
  get('theme').addEventListener('click',measure);
  new ResizeObserver(measure).observe(demo.firstElementChild);
  return demo;
}
function example(selector) {
  const node = source.content.querySelector(selector).cloneNode(true);
  node.hidden = false;
  node.removeAttribute('inert');
  node.removeAttribute('aria-hidden');
  node.classList.remove('off');
  if (node.tagName === 'DIALOG') node.open = true;
  return node.outerHTML;
}
group('base','Основы');
card('Палитра',Object.keys(tokens.color.light).map(k => `<span class="chip"><i style="background:var(--${k})"></i>--${k}</span>`).join(''));
card('Типографика',tokens.font.size.map(n => `<div style="width:100%;font-size:var(--size${n})">Атлас · ${n} px</div>`).join('')+'<span style="font-family:var(--mono)">55.7522° N · 37.6156° E</span>','--ui / --mono');
card('Отступы',tokens.space.map(n=>`<span class="chip"><i style="width:var(--space${n});background:var(--water)"></i>${n} px</span>`).join(''));
card('Скругления и тени','<button style="box-shadow:var(--shadow)">Контрол · 6</button><div style="padding:16px;border-radius:var(--r-panel);box-shadow:var(--panel-shadow)">Панель · 10</div>','--r-control / --r-panel');
group('icons','Иконки');
card('SVG · '+Object.keys(symbols).length,Object.keys(symbols).map(k=>`<span class="glyph" data-icon="${k}">${k}</span>`).join(''),'currentColor');
group('buttons','Кнопки');
card('Размеры','<button class="size32">Compact</button><button class="regular size44">Regular</button>','--compact / --regular');
card('Состояния кнопки','<button>Обычная</button><button class="preview-hover">Наведение</button><button class="preview-pressed">Нажатие</button><button class="preview-focus">Фокус</button><button class="on">Выбрано</button><button disabled>Недоступно</button>','--bg / --water / --primary / --disabled');
card('Кнопка действия','<button>Открыть</button><button class="on" aria-pressed="true">Выбрано</button><button disabled>Недоступно</button>','--primary / --on / --disabled');
card('Кнопка с иконкой',example('#pin')+example('#lock')+'<button data-icon="save">Сохранить</button>','--hit');
group('fields','Поля ввода');
for (const [label,id] of [['Название','name'],['Число','base'],['Заметка','note'],['Выпадающий список','baseMode'],['Папка с подсказками','folder']]) {
  const el = example('#'+id);
  card(label,'<div id="form">'+el+el.replace('id="'+id+'"','disabled')+el.replace('id="'+id+'"','aria-invalid="true"')+'</div>','--water / --danger');
}
card('Поиск',example('#query').replace('<input','<input class="search"'));
card('Загрузка файла',example('#file'));
group('controls','Управление');
card('Чекбокс',example('.check-row')+example('.fav')+'<input type="checkbox" disabled checked aria-label="Недоступно">','--water');
card('Переключатель видимости',example('.visibility-switch'));
card('Ползунок',example('#sizeRow'));
card('Выбор цвета',example('#colorRow'));
card('Выбор слоя · радио',example('#satellite')+example('#osm'),'--water / --rule');
group('navigation','Навигация');
card('Главное меню',example('#menubar'));
card('Инструменты',example('nav'));
card('Меню фигур',example('#shapeMenu'));
card('Меню спутника и разделитель',example('#satelliteMenu'),'--rule');
group('feedback','Обратная связь');
card('Уведомление','<div id="toast" role="status">Объект сохранён</div>','--panel-shadow');
card('Статус',example('#status'));
card('Подсказка погоды','<div id="weatherTip"><div class="tip-row">Температура <b>+18 °C</b></div></div>');
card('Пустой список','<div class="empty">Нет сохранённых объектов</div>');
card('Счётчик','<span id="amount">12</span>');
group('containers','Панели и диалоги');
for (const [id,label] of Object.entries({library:'Библиотека',edit:'Свойства объекта',options:'Настройки',guide:'Справка',logsDialog:'Журнал событий',sourcesDialog:'Источники',layerDetails:'Свойства слоя',updatePanel:'Обновление'})) {
  const demo = card(label,example('#'+id),'--surface / --panel-shadow');
  for(const [key,value] of Object.entries({detailTitle:'Реки и озёра',editTitle:'Метка',updateTitle:'Доступна новая версия',logsText:'[info] Атлас загружен'})){
    const el = demo.querySelector('#'+key);
    if(el) el.textContent = value;
  }
}
card('Карточка объекта','<div class="object selected"><button class="main" data-icon="pin"><span><strong>Эльбрус</strong><small>43.35° N · 42.44° E</small></span></button><button data-icon="eye" title="Видимость"></button></div>');
group('geo','Карта');
for(const [id,title] of [['.zoom','Компас и масштаб'],['#layers','Карта и слои'],['#viewScene','3D-сцена'],['#drawing','Рисование'],['#shapeEditBar','Редактор геометрии'],['footer','Координаты и высота'],['#timeline','Шкала прогноза']]){
  card(title,example(id),'--surface / --text');
}
card('Группа слоёв','<details class="layer-group" open><summary>Подложка</summary><div class="layer-group-body">'+example('#satellite')+example('#osm')+'</div></details>');
card('Легенда','<div id="legend"><span style="--swatch:var(--water)">Вода</span></div>');
group('patterns','Комбинации');
card('Поиск и результаты','<div class="search" data-icon="search">'+example('#query')+'</div><div class="object"><button class="main" data-icon="pin">Казань</button></div>');
card('Фильтры и сортировка',example('#objectType')+example('.filters'));
card('Параметры слоя',example('#osmOptions'));
function filterBook(){
  const q = get('filter').value.trim().toLowerCase();
  let total = 0;
  for(const section of get('book').children){
    for(const entry of section.querySelectorAll('article')){
      entry.hidden = ![section.firstChild.textContent,entry.firstChild.textContent,entry.querySelector('.sample').shadowRoot.querySelector('.demo').textContent].join(' ').toLowerCase().includes(q);
      if(!entry.hidden) total++;
    }
    section.hidden = !section.querySelector('article:not([hidden])');
    document.querySelector('#links a[href="#'+section.id+'"]').hidden = section.hidden;
  }
  get('count').textContent = total ? 'GEOLOOM  /  '+total+' ОБРАЗЦОВ' : 'Нет совпадений';
}
get('filter').oninput = filterBook;
filterBook();
