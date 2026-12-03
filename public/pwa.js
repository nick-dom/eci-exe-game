/* ECI.EXE — registro do service worker + instalação (Android: prompt nativo; iOS: instrução manual) */
(function(){
"use strict";
if('serviceWorker' in navigator && (location.protocol==='https:' || location.hostname==='localhost' || location.hostname==='127.0.0.1')){
  window.addEventListener('load', ()=>{ navigator.serviceWorker.register('sw.js').catch(()=>{}); });
}
const btn = document.getElementById('btnInstall');
const hint = document.getElementById('installHint');
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let deferred = null;
window.addEventListener('beforeinstallprompt', e=>{
  e.preventDefault(); deferred = e;
  if(btn && !standalone) btn.classList.remove('hidden');
});
if(btn) btn.addEventListener('click', async ()=>{
  if(!deferred) return;
  deferred.prompt();
  try{ await deferred.userChoice; }catch(_){}
  deferred = null; btn.classList.add('hidden');
});
window.addEventListener('appinstalled', ()=>{ if(btn) btn.classList.add('hidden'); });
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
if(isIOS && !standalone && hint){
  hint.textContent = 'no iPhone/iPad: toque em Compartilhar e depois em "Adicionar à Tela de Início" para instalar e jogar em tela cheia, até offline.';
  hint.classList.remove('hidden');
}
})();
