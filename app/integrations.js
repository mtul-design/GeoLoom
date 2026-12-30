// Desktop only. No settings, credentials or audit records enter the project.
(()=>{
 const web=window.chrome?.webview;
 if(!web)return;
 const byId=id=>document.getElementById(id);
 const dialog=byId('options');
 const scopes={map:'Читать состояние карты',camera:'Управлять камерой',layers:'Управлять слоями',
  read:'Читать объекты',write:'Создавать и изменять объекты',delete:'Удалять объекты',export:'Экспортировать'};
 const toggle=(id,text,checked=false)=>`<label>${text}<span class="prefsSwitch">
  <input type="checkbox" id="${id}" ${checked?'checked':''}><span class="lui-slider" aria-hidden="true"></span></span></label>`;
 byId('prefsNav').querySelector('[data-section="aboutApp"]').insertAdjacentHTML('beforebegin',
  '<button class="lui-cat" type="button" data-section="integrationPrefs" aria-controls="page-integrationPrefs">'+
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0zM12 18v4"/></svg>Интеграции</button>');
 const page=document.createElement('div');
 page.id='page-integrationPrefs';
 page.className='prefsPage';
 page.hidden=true;
 page.innerHTML=`
 <section id="integrationPrefs">
  <h3 tabindex="-1">Локальный сервер</h3>
  <div class="about-row"><strong id="integrationStatus"></strong><button type="button" id="integrationRefresh">Обновить</button></div>
  ${toggle('integrationApi','REST API')}${toggle('integrationMcp','MCP через stdio')}
  <label>Порт 127.0.0.1<input id="integrationPort" inputmode="numeric" maxlength="5" size="6" style="width:7em;background:var(--bg);color:var(--text);border:1px solid var(--rule);border-radius:var(--r-control);padding:6px 10px"></label>
  <small>Порт от 1024 до 65535. Кнопка «Применить» перезапускает сервер. Изменения интеграций сохраняются отдельно от настроек карты.</small>
  <div class="about-row"><button type="button" id="integrationApply">Применить</button>
   <button type="button" id="integrationTest">Проверить подключение</button></div>
  <div class="about-row"><button type="button" id="integrationAddress">Скопировать адрес</button>
   <button type="button" id="integrationConfig">Скопировать шаблон MCP</button></div>
  <small id="integrationNote" role="status"></small>
 </section>
 <section>
  <h3>Доступ приложений</h3>
  <div id="integrationTokens"></div>
  <label>Новый токен<select id="integrationKind"><option value="api">REST API</option><option value="mcp">MCP</option></select></label>
  ${Object.entries(scopes).map(([key,title])=>toggle('scope-'+key,title,key==='map')).join('')}
  <small>Для изменения прав отзовите токен и создайте новый. Для экспорта и изменения объектов нужно разрешить их чтение.</small>
  <div class="about-row"><button type="button" id="integrationIssue">Создать токен</button></div>
  <div id="integrationOnce" hidden>
   <small>Токен виден только сейчас. Сохраните его в безопасном месте. Для MCP укажите его в GEOLOOM_TOKEN.</small>
   <div class="about-row"><input id="integrationSecret" aria-label="Токен" type="password" autocomplete="off" readonly>
    <button type="button" id="integrationCopy">Скопировать токен</button></div>
  </div>
 </section>
 <section><h3>Активные запросы и подписки</h3><div id="integrationActive"></div>
  <h3>Последние обращения</h3><div id="integrationLog"></div></section>`;
 byId('prefsScroll').append(page);
 // If the map became ready before this script loaded, setupSettings has already bound the navigation.
 if(byId('prefsCategory')){
  byId('prefsCategory').add(new Option('Интеграции','integrationPrefs'));
  byId('prefsNav').querySelector('[data-section="integrationPrefs"]').onclick=()=>jumpToPreference(byId('integrationPrefs'))
 }
 const send=(action,params={})=>web.postMessage({type:'integrations',action,...params});
 const note=text=>{byId('integrationNote').textContent=text};
 const clear=()=>{
  byId('integrationSecret').value='';
  byId('integrationOnce').hidden=true
 };
 const copy=async value=>{
  try{await navigator.clipboard.writeText(value);note('Скопировано.')}
  catch{note('Буфер обмена недоступен.')}
 };
 const rows=(id,lines)=>{
  const box=byId(id);
  box.replaceChildren();
  for(const text of lines.length?lines:['Нет записей']){
   const row=document.createElement('small');
   row.style.display='block';
   row.textContent=text;
   box.append(row)
  }
 };
 dialog.addEventListener('close',clear);
 new MutationObserver(()=>{
  clear();
  if(!page.hidden&&dialog.open)send('state')
 }).observe(page,{attributes:true,attributeFilter:['hidden']});
 byId('integrationRefresh').onclick=()=>send('state');
 byId('integrationTest').onclick=()=>send('test');
 byId('integrationApply').onclick=()=>{
  const port=Number(byId('integrationPort').value);
  if(!Number.isInteger(port)||port<1024||port>65535)return note('Укажите порт от 1024 до 65535.');
  send('configure',{port,api:byId('integrationApi').checked,mcp:byId('integrationMcp').checked})
 };
 byId('integrationIssue').onclick=()=>{
  const selected=Object.keys(scopes).filter(k=>byId('scope-'+k).checked);
  if(!selected.length)return note('Выберите разрешения для токена.');
  send('issue',{mcp:byId('integrationKind').value==='mcp',scopes:selected})
 };
 byId('integrationCopy').onclick=async()=>{
  await copy(byId('integrationSecret').value);
  byId('integrationCopy').textContent=byId('integrationNote').textContent
 };
 web.addEventListener('message',({data})=>{
  if(data?.type!=='integration-state'||!dialog.open||page.hidden)return;
  clear();
  byId('integrationStatus').textContent=data.running?'Работает · 127.0.0.1:'+data.port:'Сервер остановлен';
  byId('integrationApi').checked=data.api;
  byId('integrationMcp').checked=data.mcp;
  byId('integrationPort').value=data.port;
  note(data.note||'');
  const address='http://127.0.0.1:'+data.port+'/api/v1/';
  const config=JSON.stringify({mcpServers:{geoloom:{command:'python',args:[data.script],
   env:{GEOLOOM_PORT:String(data.port),GEOLOOM_TOKEN:'<MCP_TOKEN>'}}}},null,2);
  byId('integrationAddress').onclick=()=>copy(address);
  byId('integrationConfig').onclick=()=>copy(config);
  rows('integrationActive',data.active);
  rows('integrationLog',data.log);
  const tokens=byId('integrationTokens');
  tokens.replaceChildren();
  for(const token of data.tokens){
   const row=document.createElement('div'), label=document.createElement('small'), revoke=document.createElement('button');
   row.className='about-row';
   label.textContent=(token.mcp?'MCP ':'API ')+token.id+' · '+token.scopes.map(k=>scopes[k]).join(', ');
   revoke.type='button';
   revoke.textContent='Отозвать';
   revoke.onclick=()=>send('revoke',{id:token.id});
   row.append(label,revoke);
   tokens.append(row)
  }
  if(data.secret){
   byId('integrationSecret').value=data.secret;
   byId('integrationOnce').hidden=false;
   byId('integrationCopy').textContent='Скопировать токен';
   byId('integrationCopy').focus()
  }
 })
})();
