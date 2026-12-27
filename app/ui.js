const symbols={
 mountain:'M2 20L10 4L15 14L18 9L23 20Z M7 10L10 12L13 10',
 lock:'M7 11V8a5 5 0 0 1 10 0v3M5 11H19V21H5ZM12 15V18',
 menu:'M3 5H21M3 12H21M3 19H21',
 layers:'M2 7L12 2L22 7L12 12Z M2 12L12 17L22 12 M2 17L12 22L22 17',
 eye:'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 hidden:'M3 3L21 21M2 12Q5 7 7 7 M10 5Q17 4 22 12L19 16M2 12Q8 21 16 18',
 star:'M12 2L15 9L22 10L17 15L18 22L12 18L6 22L7 15L2 10L9 9Z',
 cross:'M5 5L19 19M19 5L5 19',
 upload:'M12 16V2M6 8l6-6 6 6M3 16v5h18v-5',
 edit:'M4 16L17 3L21 7L8 20L3 21Z M14 6L18 10',
 folder:'M2 6V4H9L12 7H22V20H2Z',
 restore:'M3 4V10H9M3 10a9 9 0 1 1 2 8',
 moon:'M20 14A9 9 0 0 1 10 3A9 9 0 1 0 20 14Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1V3M12 21V23M1 12H3M21 12H23M4 4L5.5 5.5M18.5 18.5L20 20M4 20L5.5 18.5M18.5 5.5L20 4',
 panel:'M3 4H21V20H3Z M9 4V20',
 hand:'M6 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7q0 7-6 7-4 0-6-3l-4-6q0-3 4 0Z',
 pin:'M19 10Q19 15 12 22Q5 15 5 10a7 7 0 1 1 14 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 ruler:'M2 16L16 2L22 8L8 22Z M6 12l3 3M10 8l2 2M14 4l3 3',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12H22M12 2C5 8 5 16 12 22C19 16 19 8 12 2',
 river:'M2 6q3 3 7 0t7 0q3 3 6 0M2 12q3 3 7 0t7 0q3 3 6 0M2 18q3 3 7 0t7 0q3 3 6 0',
 redo:'M15 5L21 11l-6 6M21 11H9q-6 0-6 7',
 undo:'M9 5L3 11l6 6M3 11h12q6 0 6 7',
 trash:'M3 6H21M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
 save:'M12 2V16M6 10l6 6 6-6M3 16v5h18v-5',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
 border:'M3 7V3h4m4 0h3m4 0h3v4m0 4v3m0 4v3h-4m-4 0h-3m-4 0H3v-4m0-4v-3',
 city:'M2 21H22M4 21V8h7v13m0-16V3h9v18M7 12v1m0 3v1M15 7h1m-1 4h1',
 focus:'M2 20C9 20 4 8 12 12S13 4 22 3',shapes:'M4 5H12V13H4Z M20 13a5 5 0 1 1-10 0a5 5 0 1 1 10 0',
 route:'M6 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4M18 9a2 2 0 1 0 0-4a2 2 0 1 0 0 4M6 15v-3a4 4 0 0 1 4-4h3M18 9v3a4 4 0 0 1-4 4h-3',
 car:'M4 16V12l2-5h12l2 5v4M4 12h16M6 16a2 2 0 1 0 4 0a2 2 0 1 0-4 0M14 16a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
 transit:'M5 18V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12M5 18h14M7 18v2M17 18v2M7 8h10v5H7zM8 15h.01M16 15h.01',
 foot:'M13 5.6a1.6 1.6 0 1 0 0-3.2a1.6 1.6 0 0 0 0 3.2M13 7l-1.5 5 3 2.2 1 4.3M12.8 8.2l2.4 2 1.5-1M12.4 8.2l-2.8 2.2M11.5 12l-2.5 3.2-1.6 3.3',
 bike:'M5.5 21a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7M18.5 21a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7M15 6a1 1 0 1 0 0-2a1 1 0 1 0 0 2M12 17.5V14l-3-3 4-3 2 3h2',
 up:'M6 14l6-6 6 6',down:'M6 10l6 6 6-6',
 export:'M12 16V4M7 9l5-5 5 5M4 20h16',
 profile:'M3 20V4M3 20h18M5 15l4-5 3 3 4-7 3 5',
 profileHeight:'M3 19h18M3 19V5M6 15l4-6 4 4 4-7',
 profileSlope:'M3 19h18M3 19V5M5 17l4-6 3 5 4-9 3 4M17 7h4v4',
 profileMono:'M3 19h18M3 19V5M5 15c3-1 4-6 7-6s4 4 7 1',
 palette:'M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 0-4H12a2 2 0 0 1 0-4h4a5 5 0 0 0 5-5c0-3-4-5-9-5ZM7.5 10.5h.01M10 7h.01M14 7h.01M16.5 10h.01',
 offroad:'M5 19L19 5M9 17a2 2 0 1 0-4 0a2 2 0 1 0 4 0M19 7a2 2 0 1 0-4 0a2 2 0 1 0 4 0',
 plus:'M4 12H20M12 4V20',minus:'M4 12H20',
 chevron:'m6 9 6 6 6-6',dots:'M12 5v.01M12 12v.01M12 19v.01',
 grip:'M8 6h.01M16 6h.01M8 12h.01M16 12h.01M8 18h.01M16 18h.01',
 unlock:'M7 11V8a5 5 0 0 1 9.6-2M5 11h14v10H5zM12 15v3',check:'m4 8 4 4 8-8',left:'M15 5l-7 7 7 7',
 magnet:'M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4Z M5 8h4M15 8h4',
 move:'M12 2v20M2 12h20M12 2 9 5m3-3 3 3M12 22l-3-3m3 3 3-3M2 12l3-3m-3 3 3 3M22 12l-3-3m3 3-3 3',
 legend:'M4 5h4v4H4ZM10 7h10M4 10h4v4H4ZM10 12h10M4 15h4v4H4ZM10 17h10',
 image:'M3 5h18v14H3Z M8 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3 M21 16l-5-5-7 8',
 mapExport:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2Z M9 3v16M15 5v16'
};
function icon(key){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 svg.innerHTML='<path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="'+symbols[key]+'"/>';
 return svg
}
for(const el of document.querySelectorAll('[data-icon]')){
 if(el.tagName==='BUTTON'&&!el.title)el.title=el.textContent;
 if(el.tagName==='BUTTON'&&!el.textContent)el.setAttribute('aria-label',el.title);
 el.prepend(icon(el.dataset.icon))
}
function toggleLibrary(open){
 const changed=document.body.classList.contains('fold')===!(!open);
 document.body.classList.toggle('fold',!open);
 $('panel').setAttribute('aria-expanded',String(open));
 $('hits').replaceChildren();
 if(open){
  layersOpen(false);
  if(typeof Route!=='undefined'&&Route.active())Route.close()
 }
 if(changed)window.dispatchEvent(new Event('librarychange'))
}
$('panel').onclick=()=>toggleLibrary(document.body.classList.contains('fold'));
$('hideLibrary').onclick=()=>toggleLibrary(false);
$('find').onclick=()=>{
 if(!$('search').value.trim()){$('search').focus();return}
 $('search').oninput();$('hits').querySelector('button')?.click()
};
$('search').onfocus=()=>{toggleLibrary(false);$('search').oninput()};
window.addEventListener('keydown',e=>{
 if(e.ctrlKey&&e.key.toLowerCase()==='f'&&!document.querySelector('dialog[open]')){
  e.preventDefault();$('search').focus();$('search').select()
 }
});
$('close').onclick=()=>$('guide').close();
map.on('rotate',()=>{$('north').firstChild.style.transform='rotate('+(-map.getBearing())+'deg)'});
function syncTheme(){
 const colors=getComputedStyle(document.documentElement);
 if(typeof logEvent==='function'&&syncTheme.lastTheme!==document.documentElement.dataset.theme){syncTheme.lastTheme=document.documentElement.dataset.theme;logEvent('info','ui','Тема приложения: '+syncTheme.lastTheme,{theme:syncTheme.lastTheme})}

}
