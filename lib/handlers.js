/* Lógica dos endpoints, separada dos arquivos api/*.js para ser testável sem servidor HTTP. */
const auth = require('./auth');
const events = require('./events');
const syncLib = require('./sync');
const aiAdapter = require('./ai-adapter');
const { validateClientEvent } = events;

class HttpError extends Error { constructor(status, msg){ super(msg); this.status = status; } }

async function limit(store, key, max, sec){ if(!(await auth.rateLimit(store, key, max, sec))) throw new HttpError(429, 'muitas tentativas, aguarde um pouco'); }
async function requireUser(store, req){
  const a = await auth.authenticate(store, req);
  if(!a) throw new HttpError(401, 'sessão inválida ou expirada');
  return a;
}
const userView = u => ({ id: u.id, username: u.username, createdAt: u.createdAt });

async function register(store, { username, password, device }, ip){
  await limit(store, 'reg:' + ip, 10, 3600);
  username = String(username || '').trim().toLowerCase();
  if(!auth.validateUsername(username)) throw new HttpError(400, 'usuário: 3 a 20 caracteres (a-z, 0-9, _)');
  const pe = auth.validatePassword(password); if(pe) throw new HttpError(400, pe);
  if((await store.incr('uname:' + username)) !== 1) throw new HttpError(409, 'usuário já existe');   // reserva atômica
  try{
    const user = { id: auth.newId(), username, pass: auth.hashPassword(password), createdAt: Date.now() };
    await store.set('user:' + user.id, user);
    await store.set('uid:' + username, user.id);
    const { token } = await auth.createSession(store, user.id, { device });
    const state = await syncLib.loadState(store, user);
    return { token, user: userView(user), state: events.publicView(state) };
  }catch(e){ await store.del('uname:' + username); throw e; }
}
async function login(store, { username, password, device }, ip){
  username = String(username || '').trim().toLowerCase();
  await limit(store, 'login:' + ip, 30, 900);
  await limit(store, 'loginu:' + username, 10, 900);
  const uid = await store.get('uid:' + username);
  const user = uid ? await store.get('user:' + uid) : null;
  // custo constante: sempre faz um verify, mesmo sem usuário (evita enumeração por tempo)
  const ok = auth.verifyPassword(String(password || ''), user ? user.pass : 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  if(!user || !ok) throw new HttpError(401, 'usuário ou senha incorretos');
  const { token } = await auth.createSession(store, user.id, { device });
  const state = await syncLib.loadState(store, user);
  return { token, user: userView(user), state: events.publicView(state) };
}
async function logout(store, req){ const a = await requireUser(store, req); await auth.revokeSession(store, a.session.sid, a.user.id); return { ok: true }; }
async function me(store, req){ const a = await requireUser(store, req); const s = await syncLib.loadState(store, a.user); return { user: userView(a.user), state: events.publicView(s) }; }

async function sync(store, req, body){
  const a = await requireUser(store, req);
  await limit(store, 'sync:' + a.user.id, 120, 60);
  if(body.markRead) await syncLib.markInboxRead(store, a.user);
  return syncLib.processSync(store, a.user, body);
}

async function chat(store, req, body, fetchImpl){
  const a = await requireUser(store, req);
  await limit(store, 'chat:' + a.user.id, 20, 60);
  await limit(store, 'chatday:' + a.user.id, 400, 86400);
  const state = await syncLib.loadState(store, a.user);
  const v = validateClientEvent({ id: body.id || ('c' + auth.newId()), type: 'chat_user', payload: { text: body.text } }, state);
  if(!v.ok) throw new HttpError(400, v.reason);
  if(!(await store.addUnique(syncLib.K.ids(a.user.id), v.event.id))) throw new HttpError(409, 'mensagem repetida');
  await syncLib.appendServerEvents(store, a.user, [v.event]);
  const fresh = await syncLib.loadState(store, a.user);
  const r = await aiAdapter.generate({ state: fresh, persona: body.persona === 'deadbit' ? 'deadbit' : 'eci', prompt: v.event.payload.text, maxTokens: 110, fetchImpl });
  if(!r.line) return { line: null, reason: r.reason || 'indisponível' };
  const extra = [{ type: 'chat_ai', payload: { line: r.line } }];
  for(const p of r.accepted){
    if(p.type === 'relationship_delta') extra.push({ type: 'relationship_changed', payload: { trait: p.trait, delta: p.delta } });
    if(p.type === 'remember') extra.push({ type: 'memory_remembered', payload: { fact: p.fact } });
  }
  const s2 = await syncLib.appendServerEvents(store, a.user, extra);
  return { line: r.line, accepted: r.accepted, rejected: r.rejected.map(x => x.reason), relationship: events.publicView(s2).relationship };
}

async function aiLine(store, req, body, fetchImpl){
  const a = await requireUser(store, req);
  await limit(store, 'ai:' + a.user.id, 30, 60);
  await limit(store, 'aiday:' + a.user.id, 600, 86400);
  const state = await syncLib.loadState(store, a.user);
  const r = await aiAdapter.generate({ state, persona: 'eci', prompt: body.prompt, maxTokens: body.maxTokens, extra: body.extra, fetchImpl });
  return { line: r.line };
}

async function exportData(store, req){
  const a = await requireUser(store, req);
  const log = await store.range(syncLib.K.log(a.user.id), 0);
  const s = await syncLib.loadState(store, a.user);
  return { exportedAt: new Date().toISOString(), user: userView(a.user), events: log, state: s,
    aiDataNote: 'A IA recebe apenas: respostas às perguntas do jogo, nome do mascote, contadores de partidas, fatos derivados e as últimas mensagens da conversa.' };
}
async function deleteAccount(store, req, body){
  const a = await requireUser(store, req);
  if(!auth.verifyPassword(String(body.password || ''), a.user.pass)) throw new HttpError(403, 'senha incorreta');
  await auth.revokeAll(store, a.user.id);
  await syncLib.deleteAll(store, a.user);
  await store.del('uid:' + a.user.username);
  return { ok: true };
}
async function recover(store, req){
  const a = await requireUser(store, req);
  const log = await store.range(syncLib.K.log(a.user.id), 0);
  const s = events.rebuild(log, a.user);
  await store.set(syncLib.K.snap(a.user.id), s);
  return { ok: true, events: log.length, state: events.publicView(s) };
}
async function sessions(store, req){
  const a = await requireUser(store, req);
  const ids = (await store.get('sessidx:' + a.user.id)) || [];
  const out = [];
  for(const sid of ids){ const r = await store.get('sess:' + sid); if(r) out.push({ sid: r.sid, device: r.device, created: r.created, current: r.sid === a.session.sid }); }
  return { sessions: out };
}
async function revokeSessionById(store, req, body){
  const a = await requireUser(store, req);
  const ids = (await store.get('sessidx:' + a.user.id)) || [];
  if(!ids.includes(String(body.sid))) throw new HttpError(404, 'sessão não encontrada');
  await auth.revokeSession(store, String(body.sid), a.user.id);
  return { ok: true };
}

module.exports = { HttpError, register, login, logout, me, sync, chat, aiLine, exportData, deleteAccount, recover, sessions, revokeSessionById };
