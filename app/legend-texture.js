/* Keep the real MapLibre viewport interactive while the legend is suspended. */
function pickLegendTexture(parent, map, item, save) {
 const container = map.getContainer();
 const canvas = map.getCanvas();
 const camera = {center:map.getCenter(), zoom:map.getZoom(), bearing:map.getBearing(), pitch:map.getPitch()};
 const marker = document.createComment('GeoLoom map position');
 const dialog = document.createElement('dialog');
 dialog.className = 'legend-texture';
 dialog.innerHTML = `<div class="texture-box" aria-label="Область заливки"></div>
  <div class="texture-actions">
   <output role="status"></output><button data-reject>Отмена</button>
   <button data-accept>Сохранить</button>
  </div>`;
 const box = dialog.querySelector('.texture-box');
 const accept = dialog.querySelector('[data-accept]');
 const status = dialog.querySelector('output');
 let timeout;
 function fit() {
  const scale = Math.min(1, dialog.clientWidth*.9/item.w, dialog.clientHeight*.8/item.h);
  box.style.width = item.w*scale+'px';
  box.style.height = item.h*scale+'px';
 }
 function restore() {
  clearTimeout(timeout);
  map.off('render', capture);
  window.removeEventListener('resize', fit);
  map.stop();
  marker.replaceWith(container);
  dialog.close();
  dialog.remove();
  map.resize();
  map.jumpTo(camera);
  parent.focus()
 }
 function capture() {
  // Read the displayed WebGL frame during render, before its buffer is cleared.
  // Unrelated pending tiles must not prevent copying the visible selection.
  if(!dialog.open)return;
  try {
   const area = box.getBoundingClientRect(), view = canvas.getBoundingClientRect();
   const sx = canvas.width/view.width, sy = canvas.height/view.height;
   const w = area.width*sx, h = area.height*sy;
   const part = document.createElement('canvas'), scale = Math.min(1,1200/Math.max(w,h));
   part.width = Math.max(1, Math.round(w*scale));
   part.height = Math.max(1, Math.round(h*scale));
   part.getContext('2d').drawImage(canvas,(area.left-view.left)*sx,(area.top-view.top)*sy,w,h,0,0,part.width,part.height);
   const texture = part.toDataURL('image/png');
   restore();
   save(texture);
  } catch {
   map.off('render',capture);
   clearTimeout(timeout);
   status.textContent='Не удалось захватить карту';
   accept.disabled=false
  }
 }
 dialog.oncancel=e=>{e.preventDefault();restore()};
 dialog.querySelector('[data-reject]').onclick=restore;
 accept.onclick=()=>{
  accept.disabled=true;
  map.stop();
  status.textContent='Сохранение фрагмента…';
  timeout=setTimeout(()=>{
   map.off('render',capture);
   status.textContent='Карта не обновилась. Повторите захват';
   accept.disabled=false
  },15000);
  map.on('render',capture);
  map.triggerRepaint()
 };
 parent.append(dialog);
 container.before(marker);
 dialog.prepend(container);
 dialog.showModal();
 map.resize();
 fit();
 window.addEventListener('resize',fit);
 canvas.focus()
}
