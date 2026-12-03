/* =========================================================
   ECI.EXE — conta, sincronização offline-first e mensagens de DEADB1T.NULL
   - Fila de eventos persistida (localStorage): o jogo funciona offline e sincroniza depois.
   - Tudo que o servidor devolve é MESCLADO de forma segura (união de conjuntos, máximo de contadores).
   - Nenhum dado do aparelho é lido: só eventos do próprio jogo.
   ========================================================= */
(function(){
"use strict";
const LS = { auth:'eci_auth', queue:'eci_queue', since:'eci_since', dev:'eci_device', mods:'eci_pending_mods' };
const $ = id => document.getElementById(id);
const get = (k, d) => { try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } };
const put = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} };
const rid = () => 'c' + Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2,'0')).join('');

let auth = get(LS.auth, null);              // { token, username }
let queue = get(LS.queue, []);
let since = get(LS.since, 0);
let serverState = null, flushing = false, flushTimer = 0, lastUnread = 0;
const deviceId = get(LS.dev, null) || (function(){ const d = (/android/i.test(navigator.userAgent) ? 'android-' : /iphone|ipad/i.test(navigator.userAgent) ? 'ios-' : 'web-') + rid().slice(1,7); put(LS.dev, d); return d; })();

function setStatus(txt){ const el = $('syncStatus'); if(el) el.textContent = '(' + txt + ')'; }
function msg(txt){ const el = $('accMsg'); if(el) el.textContent = txt || ''; }

async function api(path, method, body){
  const res = await fetch((window.ECI_API_BASE || '') + path, { method, headers: Object.assign({ 'Content-Type':'application/json' }, auth ? { Authorization:'Bearer ' + auth.token } : {}), body: body ? JSON.stringify(body) : undefined });
  let data = null; try{ data = await res.json(); }catch(e){}
  if(!res.ok){ const err = new Error((data && data.error) || ('erro ' + res.status)); err.status = res.status; throw err; }
  return data;
}

/* ---------- fila de eventos ---------- */
function push(type, payload){
  if(!auth) return;                                   // sem conta: nada sai do aparelho
  queue.push({ id: rid(), type, payload, clientTs: Date.now(), device: deviceId });
  if(queue.length > 500) queue = queue.slice(-500);
  put(LS.queue, queue);
  scheduleFlush(1500);
}
function scheduleFlush(ms){ clearTimeout(flushTimer); flushTimer = setTimeout(flush, ms); }

async function flush(){
  if(!auth || flushing) return;
  if(!navigator.onLine){ setStatus(queue.length ? 'OFFLINE · ' + queue.length + ' pendentes' : 'OFFLINE'); return; }
  flushing = true; setStatus('SINCRONIZANDO');
  try{
    const batch = queue.slice(0, 100);
    const r = await api('/api/sync', 'POST', { deviceId, since, events: batch });
    const done = new Set(r.accepted.concat((r.rejected || []).map(x => x.id)));
    queue = queue.filter(e => !done.has(e.id)); put(LS.queue, queue);
    if(r.rejected && r.rejected.length) console.warn('[sync] eventos recusados pelo servidor:', r.rejected);
    since = r.seq; put(LS.since, since);
    mergeState(r.state);
    setStatus(queue.length ? 'ONLINE · ' + queue.length + ' pendentes' : 'ONLINE');
    if(queue.length) scheduleFlush(300);
  }catch(e){
    if(e.status === 401){ auth = null; put(LS.auth, null); renderAccount(); setStatus('SESSÃO EXPIROU'); }
    else setStatus('OFFLINE · ' + queue.length + ' pendentes');
  }finally{ flushing = false; }
}

/* ---------- mesclagem do estado do servidor no estado local ---------- */
function mergeState(st){
  if(!st) return;
  serverState = st;
  const m = ECI.memory, pending = type => queue.some(e => e.type === type);
  const union = (a, b) => Array.from(new Set((a||[]).concat(b||[])));
  m.discovered = union(m.discovered, st.codewords.discovered);
  m.unlocked = union(m.unlocked, st.codewords.unlocked);
  m.bestScore = Math.max(m.bestScore || 0, st.runs.best || 0);
  m.runs = Math.max(m.runs || 0, st.runs.total || 0);
  m.cycles = Math.max(m.cycles || 0, st.runs.cycles || 0);
  m.history = pending('answer') ? Object.assign({}, st.answers, m.history) : Object.assign({}, m.history || {}, st.answers);
  if(!pending('renamed') && st.player.mascotName) m.ecName = st.player.mascotName;
  if(!pending('settings_set') && st.settings && Object.keys(st.settings).length){ m.settings = Object.assign({}, m.settings, st.settings); }
  if(!pending('run_started')) put(LS.mods, st.modifiers.nextRun || []);
  ECI.saveMemory();
  if(window.ECI_SETTINGS){ ECI_SETTINGS.reflect(); ECI_SETTINGS.apply(); }
  document.dispatchEvent(new CustomEvent('eci:state', { detail: st }));
  updateInboxBadge(st);
  notifyIfNeeded(st);
}

/* ---------- ganchos do jogo ---------- */
ECI.onRunStart = ({ boss }) => push('run_started', { boss: boss ? String(boss).toUpperCase() : null });
ECI.onRunEnd = r => push('run_ended', { won: !!r.won, score: Math.max(0, Math.min(100000, Math.round(r.score))), elapsed: Math.max(0, Math.min(7200, r.elapsed|0)), hits: Math.max(0, Math.min(10, r.hits|0)), phase: Math.max(0, Math.min(3, r.phase|0)), boss: r.boss ? String(r.boss).toUpperCase() : null, difficulty: r.difficulty || 'normal' });
ECI.onAnswer = (key, val) => push('answer', { key, val });
ECI.onCodeword = (kind, id) => push(kind === 'unlocked' ? 'codeword_unlocked' : 'codeword_discovered', { id: String(id).toUpperCase() });
ECI.onRename = name => push('renamed', { name });
let settingsTimer = 0;
ECI.onSettings = s => { clearTimeout(settingsTimer); settingsTimer = setTimeout(() => push('settings_set', { settings: Object.assign({}, s) }), 1500); };
ECI.consumeModifiers = () => { const mods = get(LS.mods, []); put(LS.mods, []); return mods; };

/* ---------- API pública ---------- */
ECI.sync = {
  isLoggedIn: () => !!auth, token: () => auth && auth.token, flush, push,
  async chat(text){
    try{
      const r = await api('/api/chat', 'POST', { text });
      scheduleFlush(800);
      return r;
    }catch(e){ return null; }
  },
  puzzleSolved(id, answer){ push('puzzle_solved', { id, answer }); },
  get state(){ return serverState; },
};

/* ---------- conta ---------- */
async function authFlow(kind){
  const username = $('accUser').value.trim().toLowerCase(), password = $('accPass').value;
  msg('...');
  try{
    const r = await api('/api/auth/' + kind, 'POST', { username, password, device: deviceId });
    auth = { token: r.token, username: r.user.username }; put(LS.auth, auth);
    $('accPass').value = '';
    importLocalProgress();                                  // 1º login: sobe o que já existia neste aparelho
    mergeState(r.state); since = r.state.seq; put(LS.since, since);
    renderAccount(); msg(kind === 'register' ? 'conta criada.' : 'bem-vindo de volta.');
    ECI.resetApiDown(); scheduleFlush(300);
  }catch(e){ msg(e.message); }
}
/** envia como eventos o que existia só local (respostas, codewords, nome) — sem inventar partidas */
function importLocalProgress(){
  const m = ECI.memory;
  Object.entries(m.history || {}).forEach(([k, v]) => push('answer', { key:k, val:v }));
  (m.discovered || []).forEach(id => push('codeword_discovered', { id }));
  (m.unlocked || []).forEach(id => push('codeword_unlocked', { id }));
  if(m.ecName && m.ecName !== 'ECI.EXE') push('renamed', { name: m.ecName });
}
function renderAccount(){
  $('accountLoggedOut').classList.toggle('hidden', !!auth);
  $('accountLoggedIn').classList.toggle('hidden', !auth);
  if(auth) $('accWho').textContent = 'conectado como ' + auth.username + ' · aparelho ' + deviceId;
  setStatus(auth ? (navigator.onLine ? 'ONLINE' : 'OFFLINE') : 'OFFLINE');
  const inbox = $('btnInbox'); if(inbox) inbox.classList.toggle('hidden', !auth);
}
$('btnLogin').addEventListener('click', () => authFlow('login'));
$('btnRegister').addEventListener('click', () => authFlow('register'));
$('btnSyncNow').addEventListener('click', () => { msg('sincronizando...'); flush().then(() => msg('')); });
$('btnLogout').addEventListener('click', async () => {
  try{ await api('/api/auth/logout', 'POST', {}); }catch(e){}
  auth = null; put(LS.auth, null); queue = []; put(LS.queue, []); put(LS.since, 0); since = 0; serverState = null;
  renderAccount(); msg('você saiu. o progresso local continua neste aparelho.');
});
$('btnExport').addEventListener('click', async () => {
  try{
    const data = await api('/api/account/export', 'GET');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type:'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'eci-exe-meus-dados.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    msg('exportado.');
  }catch(e){ msg(e.message); }
});
$('btnDelete').addEventListener('click', async () => {
  const pw = window.prompt('Isso apaga sua conta e todo o histórico no servidor. Digite sua senha para confirmar:');
  if(!pw) return;
  try{
    await api('/api/account/delete', 'POST', { password: pw });
    auth = null; put(LS.auth, null); queue = []; put(LS.queue, []); put(LS.since, 0); since = 0; renderAccount(); msg('conta excluída no servidor.');
  }catch(e){ msg(e.message); }
});
window.addEventListener('online', () => { renderAccount(); scheduleFlush(500); });
window.addEventListener('offline', renderAccount);
document.addEventListener('visibilitychange', () => { if(!document.hidden) scheduleFlush(300); });
setInterval(() => { if(auth && !document.hidden) flush(); }, 60000);

/* ---------- caixa de mensagens (DEADB1T.NULL) ---------- */
const row = document.querySelector('#menu .menuRow');
const btnInbox = document.createElement('button');
btnInbox.id = 'btnInbox'; btnInbox.className = 'secondary hidden'; btnInbox.textContent = 'MENSAGENS';
row.appendChild(btnInbox);
const modal = document.createElement('div');
modal.id = 'inboxModal'; modal.className = 'screen hidden'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'inboxTitle');
modal.innerHTML = '<div class="dialogBox chatBox"><div class="dialogTitleBar"><span id="inboxTitle">MENSAGENS — DEADB1T.NULL</span><span class="blink">●</span></div><div id="inboxList" class="inboxList" aria-live="polite"></div><button id="btnInboxClose" class="secondary small">FECHAR</button></div>';
$('wrap').appendChild(modal);
function updateInboxBadge(st){ const n = st ? st.unread : 0; btnInbox.textContent = n ? 'MENSAGENS (' + n + ')' : 'MENSAGENS'; }
function renderInbox(){
  const list = $('inboxList'); list.innerHTML = '';
  const msgs = (serverState && serverState.inbox || []).slice().reverse();
  if(!msgs.length){ const p = document.createElement('p'); p.className = 'hintText'; p.textContent = 'nenhuma mensagem ainda. continue explorando.'; list.appendChild(p); return; }
  msgs.forEach(m => {
    const box = document.createElement('div'); box.className = 'inboxMsg' + (m.replied ? ' replied' : '');
    const who = document.createElement('div'); who.className = 'inboxWho'; who.textContent = 'DEADB1T.NULL · ' + new Date(m.ts).toLocaleString('pt-BR');
    const txt = document.createElement('div'); txt.className = 'inboxText'; txt.textContent = m.text;
    box.appendChild(who); box.appendChild(txt);
    const opts = document.createElement('div'); opts.className = 'inboxChoices';
    if(m.replied){ const c = m.choices.find(x => x.id === m.replied); const r = document.createElement('div'); r.className = 'inboxReply'; r.textContent = 'você: ' + (c ? c.label : m.replied); opts.appendChild(r); }
    else m.choices.forEach(c => {
      const b = document.createElement('button'); b.className = 'secondary small'; b.textContent = '> ' + c.label;
      b.addEventListener('click', () => { push('inbox_reply', { msgId: m.msgId, choiceId: c.id }); m.replied = c.id; m.read = true; renderInbox(); flush(); });
      opts.appendChild(b);
    });
    box.appendChild(opts); list.appendChild(box);
  });
}
btnInbox.addEventListener('click', async () => {
  modal.classList.remove('hidden'); renderInbox();
  try{ await api('/api/sync', 'POST', { deviceId, since, events: [], markRead: true }); }catch(e){}
  if(serverState){ serverState.unread = 0; updateInboxBadge(serverState); }
});
$('btnInboxClose').addEventListener('click', () => modal.classList.add('hidden'));
document.addEventListener('eci:state', () => { if(!modal.classList.contains('hidden')) renderInbox(); });

/* ---------- aviso opcional de nova mensagem (só com permissão explícita; texto sempre dentro do jogo) ---------- */
const notifBox = document.createElement('label');
notifBox.className = 'cbLabel'; notifBox.innerHTML = '<input type="checkbox" id="accNotif"> avisar quando DEADB1T.NULL mandar mensagem (só com o app aberto)';
$('accountLoggedIn').appendChild(notifBox);
$('accNotif').checked = !!(ECI.memory.settings && ECI.memory.settings.notifications) && 'Notification' in window && Notification.permission === 'granted';
$('accNotif').addEventListener('change', async e => {
  if(e.target.checked){
    if(!('Notification' in window)){ e.target.checked = false; msg('este navegador não suporta notificações.'); return; }
    const p = await Notification.requestPermission();
    if(p !== 'granted'){ e.target.checked = false; msg('permissão negada — nada será enviado.'); return; }
  }
  ECI.memory.settings.notifications = e.target.checked; ECI.saveMemory(); ECI.onSettings(ECI.memory.settings);
});
function notifyIfNeeded(st){
  const n = st.unread || 0;
  if(n > lastUnread && document.hidden && ECI.memory.settings.notifications && 'Notification' in window && Notification.permission === 'granted'){
    try{ new Notification('ECI.EXE (jogo)', { body: 'Nova mensagem de DEADB1T.NULL dentro do jogo.', tag: 'eci-inbox', silent: true }); }catch(e){}
  }
  lastUnread = n;
}

ECI.loadMemory().then(() => { renderAccount(); if(auth) flush(); });
})();
