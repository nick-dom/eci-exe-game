/* Sincronização: recebe um lote de eventos do cliente (idempotente), valida, grava no log,
   atualiza o snapshot, dispara o motor narrativo e devolve o estado + eventos novos desde `since`. */
const events = require('./events');
const narrative = require('./narrative');
const { newId } = require('./auth');

const MAX_BATCH = 100;
const K = {
  log: uid => 'ev:' + uid, ids: uid => 'evid:' + uid, snap: uid => 'snap:' + uid, user: uid => 'user:' + uid,
};

async function loadState(store, user){
  const snap = await store.get(K.snap(user.id));
  const total = await store.len(K.log(user.id));
  if(snap && snap.v === events.STATE_VERSION && snap.seq === total) return snap;       // snapshot válido
  // snapshot ausente/desatualizado/versão antiga => reconstrói do log (migração automática)
  const log = await store.range(K.log(user.id), 0);
  const s = events.rebuild(log, user);
  await store.set(K.snap(user.id), s);
  return s;
}

async function appendEvent(store, user, state, ev, now){
  const full = { ...ev, ts: now };
  full.seq = await store.push(K.log(user.id), full);
  events.reduce(state, full);
  return full;
}

/** processa o lote. `now` injetável para testes. */
async function processSync(store, user, body, now){
  now = now || Date.now();
  const incoming = Array.isArray(body.events) ? body.events.slice(0, MAX_BATCH) : [];
  const since = Number.isInteger(body.since) && body.since >= 0 ? body.since : 0;
  const state = await loadState(store, user);
  const prev = JSON.parse(JSON.stringify(state));
  const accepted = [], rejected = [], applied = [];
  for(const raw of incoming){
    const v = events.validateClientEvent(raw, state);
    if(!v.ok){ rejected.push({ id: raw && raw.id, reason: v.reason }); continue; }
    const fresh = await store.addUnique(K.ids(user.id), v.event.id);
    if(!fresh){ accepted.push(v.event.id); continue; }                 // reenvio: já processado (idempotência)
    v.event.device = (body.deviceId ? String(body.deviceId).slice(0, 40) : v.event.device);
    applied.push(await appendEvent(store, user, state, v.event, now));
    accepted.push(v.event.id);
  }
  // motor narrativo: mensagens do DEADB1T geradas por regras (nunca pela IA)
  if(applied.length){
    for(const m of narrative.evaluate(prev, state, applied, now)){
      applied.push(await appendEvent(store, user, state, { id: 'srv_' + newId(), type: m.type, payload: m.payload, device: 'server' }, now));
    }
    await store.set(K.snap(user.id), state);
  }
  const newer = await store.range(K.log(user.id), since);
  return { accepted, rejected, seq: state.seq, events: newer.slice(0, 200), state: events.publicView(state) };
}

/** grava eventos gerados pelo servidor (chat_ai, memória, relação) vindos do endpoint de chat */
async function appendServerEvents(store, user, list, now){
  now = now || Date.now();
  const state = await loadState(store, user);
  for(const e of list) await appendEvent(store, user, state, { id: 'srv_' + newId(), device: 'server', ...e }, now);
  await store.set(K.snap(user.id), state);
  return state;
}

async function markInboxRead(store, user){
  const state = await loadState(store, user);
  let changed = false;
  state.inbox.forEach(m => { if(!m.read){ m.read = true; changed = true; } });
  if(changed) await store.set(K.snap(user.id), { ...state });   // leitura é estado de UI, não evento narrativo
  return state;
}

async function deleteAll(store, user){
  for(const k of [K.log(user.id), K.ids(user.id), K.snap(user.id), K.user(user.id), 'uname:' + user.username, 'sessidx:' + user.id, 'bk:' + user.id]) await store.del(k);
}

module.exports = { loadState, processSync, appendServerEvents, markInboxRead, deleteAll, K, MAX_BATCH };
