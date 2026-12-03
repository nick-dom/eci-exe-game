/* =========================================================
   ECI.EXE — controles de toque (iOS / Android)
   - joystick flutuante (analógico) na metade esquerda
   - botões: EXPLOIT (segure p/ atirar), GLITCH (dash), Q/E/R, PANIC
   - Pointer Events com captura: multitoque real (mover + atirar ao mesmo tempo)
   - só é montado em dispositivos de toque; no desktop não faz nada
   ========================================================= */
(function(){
"use strict";
const G = window.ECI_GAME;
const deck = document.getElementById('deck');
if(!G || !deck || !G.TOUCH){ window.ECI_MOBILE = { relayout(){} }; return; }

const R = 58;            // raio do joystick (px)
const DEAD = 0.14;       // zona morta
const mk = (tag, cls, txt)=>{ const e = document.createElement(tag); if(cls) e.className = cls; if(txt!=null) e.textContent = txt; return e; };

/* ---------- joystick ---------- */
const zone = mk('div', 'joyZone');
const base = mk('div', 'joyBase');
const knob = mk('div', 'joyKnob');
base.appendChild(knob);
const hint = mk('div', 'joyHint', 'MOVER');
zone.appendChild(base); zone.appendChild(hint);
deck.appendChild(zone);

let joyId = null, ox = 0, oy = 0;
function idlePos(){
  const r = zone.getBoundingClientRect();
  placeBase(r.width/2, r.height/2 + 8);
  knob.style.transform = 'translate(0,0)';
  base.classList.remove('active');
  hint.style.display = '';
}
function placeBase(x, y){ base.style.left = x + 'px'; base.style.top = y + 'px'; }
zone.addEventListener('pointerdown', e=>{
  if(joyId !== null) return;
  e.preventDefault();
  joyId = e.pointerId;
  try{ zone.setPointerCapture(joyId); }catch(_){}
  const r = zone.getBoundingClientRect();
  ox = e.clientX - r.left; oy = e.clientY - r.top;
  placeBase(ox, oy);
  base.classList.add('active'); hint.style.display = 'none';
  G.audio.resume();
  move(e);
});
function move(e){
  const r = zone.getBoundingClientRect();
  let dx = (e.clientX - r.left) - ox, dy = (e.clientY - r.top) - oy;
  const d = Math.hypot(dx, dy);
  if(d > R){ dx = dx/d*R; dy = dy/d*R; }
  knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  let nx = dx/R, ny = dy/R;
  const m = Math.hypot(nx, ny);
  if(m < DEAD){ nx = 0; ny = 0; }
  else { const k = (m - DEAD)/(1 - DEAD); nx = nx/m*k; ny = ny/m*k; } // curva suave a partir da zona morta
  G.setMove(nx, ny, true);
}
zone.addEventListener('pointermove', e=>{ if(e.pointerId === joyId){ e.preventDefault(); move(e); } });
function endJoy(e){
  if(e.pointerId !== joyId) return;
  joyId = null;
  G.setMove(0, 0, false);
  idlePos();
}
zone.addEventListener('pointerup', endJoy);
zone.addEventListener('pointercancel', endJoy);
zone.addEventListener('lostpointercapture', endJoy);

/* ---------- botões ---------- */
const btns = {};
function makeBtn(id, label, cls, onDown, onUp){
  const b = mk('button', 'tbtn ' + (cls||''));
  b.type = 'button'; b.id = 'tb-' + id;
  b.setAttribute('aria-label', label);
  const fill = mk('span', 'cdFill'); const lbl = mk('span', 'lbl'); lbl.innerHTML = label.replace(' ', '<br>');
  b.appendChild(fill); b.appendChild(lbl);
  let pid = null;
  b.addEventListener('pointerdown', e=>{
    e.preventDefault();
    if(pid !== null) return;
    pid = e.pointerId;
    try{ b.setPointerCapture(pid); }catch(_){}
    b.classList.add('pressed');
    G.audio.resume();
    onDown && onDown();
  });
  const up = e=>{
    if(e.pointerId !== pid) return;
    pid = null; b.classList.remove('pressed');
    onUp && onUp();
  };
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('lostpointercapture', up);
  b.addEventListener('contextmenu', e=>e.preventDefault());
  deck.appendChild(b);
  btns[id] = { el:b, fill };
  return b;
}
makeBtn('exploit', 'EXPLOIT', 'big', ()=>{ G.setHoldFire(true); G.press('exploit'); }, ()=>G.setHoldFire(false));
makeBtn('dash',    'GLITCH',  '',    ()=>G.dash());
makeBtn('seg',     'Q SEG',   '',    ()=>G.press('seg'));
makeBtn('rec',     'E REC',   '',    ()=>G.press('rec'));
makeBtn('loop',    'R LOOP',  '',    ()=>G.press('loop'));
makeBtn('panic',   'PANIC',   'panic', ()=>G.press('panic'));

/* posições: ancoradas no canto inferior (direito, ou esquerdo p/ canhotos) */
function relayout(){
  const left = document.body.classList.contains('leftHand');
  const side = left ? 'left' : 'right';
  const other = left ? 'right' : 'left';
  const sa = 'max(14px, env(safe-area-inset-' + side + '))';
  const sb = 'max(14px, env(safe-area-inset-bottom))';
  const place = (id, x, y, size)=>{
    const s = btns[id].el.style;
    s[other] = 'auto'; s.top = 'auto';
    s[side] = 'calc(' + sa + ' + ' + x + 'px)';
    s.bottom = 'calc(' + sb + ' + ' + y + 'px)';
    if(size){ s.width = s.height = size + 'px'; } else { s.width = s.height = ''; }
  };
  place('exploit', 0, 0);
  place('dash', 96, 4);
  place('seg',   0,   96, 52);
  place('rec',   58,  96, 52);
  place('loop',  116, 96, 52);
  place('panic', 174, 96, 52);
  idlePos();
}
window.addEventListener('resize', ()=>setTimeout(relayout, 60));
window.addEventListener('orientationchange', ()=>setTimeout(relayout, 300));

/* estado visual dos botões, atualizado pelo HUD (~20 Hz) */
const CD_MAX = { dash:1.6, seg:6.5, rec:11, loop:15, exploit:0.42 };
G.onHud = function(p){
  if(!p) return;
  [['dash','dash'],['seg','seg'],['rec','rec'],['loop','loop'],['exploit','exploit']].forEach(([id,k])=>{
    const b = btns[id];
    const locked = (k==='dash'||k==='exploit') ? false : !p.unlocked[k];
    b.el.classList.toggle('locked', locked);
    const cd = p.cd[k] || 0;
    b.fill.style.transform = 'scaleY(' + Math.max(0, Math.min(1, cd / CD_MAX[k])) + ')';
  });
  const ready = p.ultCharge >= p.ultMax;
  btns.panic.el.classList.toggle('locked', !ready);
  btns.panic.el.classList.toggle('ready', ready);
  btns.panic.fill.style.transform = 'scaleY(' + (1 - p.ultCharge / p.ultMax) + ')';
};

/* impede gestos do navegador sobre os controles (zoom por duplo toque, rolagem, menu de contexto) */
['touchstart','touchmove'].forEach(t=>deck.addEventListener(t, e=>{ if(e.cancelable) e.preventDefault(); }, { passive:false }));
document.addEventListener('gesturestart', e=>e.preventDefault());           // pinça no iOS
document.addEventListener('contextmenu', e=>{ if(document.body.classList.contains('playing')) e.preventDefault(); });

window.ECI_MOBILE = { relayout };
relayout();
})();
