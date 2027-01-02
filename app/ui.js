mountIcons(document);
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
$('close').onclick=()=>$('guide').close();
map.on('rotate',()=>{$('north').firstChild.style.transform='rotate('+(-map.getBearing())+'deg)'});
function syncTheme(){
 const colors=getComputedStyle(document.documentElement);
 if(typeof logEvent==='function'&&syncTheme.lastTheme!==document.documentElement.dataset.theme){syncTheme.lastTheme=document.documentElement.dataset.theme;logEvent('info','ui','Тема приложения: '+syncTheme.lastTheme,{theme:syncTheme.lastTheme})}
 for(const [id,key,token] of [['points','circle-color','accent'],['points','circle-stroke-color','surface']]){
  if(map.getLayer(id))map.setPaintProperty(id,key,colors.getPropertyValue('--'+token).trim());
 }
}
