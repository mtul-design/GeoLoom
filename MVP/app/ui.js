const symbols={
 settings:'M9 2h6l.6 3 2 1.2 3-.8 2.4 4.3-2.3 2v1.5l2.3 2-2.4 4.2-3-.8-2 1.1-.6 2.3H9l-.6-2.3-2-1.1-3 .8L1 15.2l2.3-2v-1.5L1 9.7l2.4-4.3 3 .8L8.4 5ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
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
 undo:'M9 5L3 11l6 6M3 11h12q6 0 6 7',
 trash:'M3 6H21M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
 save:'M12 2V16M6 10l6 6 6-6M3 16v5h18v-5',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2M12 17v.3',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
 border:'M3 7V3h4m4 0h3m4 0h3v4m0 4v3m0 4v3h-4m-4 0h-3m-4 0H3v-4m0-4v-3',
 city:'M2 21H22M4 21V8h7v13m0-16V3h9v18M7 12v1m0 3v1M15 7h1m-1 4h1',
 focus:'M2 20C9 20 4 8 12 12S13 4 22 3',
 plus:'M4 12H20M12 4V20',minus:'M4 12H20'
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
$('physical').firstChild.style.backgroundImage='url(data:image/jpeg;base64,'+earth['3/4/2']+')';
$('vector').firstChild.style.backgroundImage='url(contour.svg)';
$('hand').onclick=()=>choose('');
function toggleLibrary(open){
 document.body.classList.toggle('fold',!open);
 $('panel').setAttribute('aria-expanded',String(open));
 $('hits').replaceChildren();
 if(open)layersOpen(false);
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
$('help').onclick=()=>$('guide').showModal();
$('close').onclick=()=>$('guide').close();
map.on('rotate',()=>{$('north').firstChild.style.transform='rotate('+(-map.getBearing())+'deg)'});
function syncTheme(){
 const dark=document.documentElement.dataset.theme==='dark';
 const b=$('theme');b.replaceChildren(icon(dark?'sun':'moon'));
 b.title=dark?'Включить светлую тему':'Включить тёмную тему';
 b.setAttribute('aria-label',b.title);
 const colors=getComputedStyle(document.documentElement);
 for(const [id,key,token] of [['don','line-color','water'],['halo','line-color','surface'],['path','line-color','accent'],['points','circle-color','accent'],['points','circle-stroke-color','surface']]){
  if(map.getLayer(id))map.setPaintProperty(id,key,colors.getPropertyValue('--'+token).trim());
 }
}
$('theme').onclick=()=>{
 const root=document.documentElement;
 root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';
 try{localStorage.geoTheme=root.dataset.theme}catch{}
 syncTheme()
};
syncTheme();map.on('load',syncTheme);

renderLibrary();
