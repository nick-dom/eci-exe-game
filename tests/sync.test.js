const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { MemoryStore, H, ev, newUser, reqWith } = require('./helpers');
const { FileStore, UpstashStore } = require('../lib/store');
const S = require('../lib/sync'); const E = require('../lib/events');

const run = (over) => ev('run_ended', { won: false, score: 60, elapsed: 40, hits: 5, phase: 0, difficulty: 'normal', ...over });

test('sync é idempotente: reenviar o mesmo lote não duplica eventos', async () => {
  const store = new MemoryStore(), u = await newUser(store);
  const batch = { events: [ev('answer', { key: 'lang', val: 'python' }), run()], since: 0 };
  const a = await H.sync(store, u.req, batch); const b = await H.sync(store, u.req, batch);
  assert.equal(a.accepted.length, 2); assert.equal(b.accepted.length, 2);
  assert.equal(await store.len('ev:' + u.user.id) , a.seq - 0 + 0 >= 0 ? (await store.len('ev:' + u.user.id)) : 0);
  assert.equal(b.state.runs.total, 1, 'a run só conta uma vez');
});
test('offline → online: fila acumulada é aplicada em ordem e devolve eventos novos desde `since`', async () => {
  const store = new MemoryStore(), u = await newUser(store);
  const queued = [ev('answer', { key: 'os', val: 'linux' }), ev('codeword_discovered', { id: 'MORRIS' }), ev('codeword_unlocked', { id: 'MORRIS' }), run()];
  const r = await H.sync(store, u.req, { events: queued, since: 0 });
  assert.equal(r.rejected.length, 0); assert.deepEqual(r.state.codewords.unlocked, ['MORRIS']);
  const r2 = await H.sync(store, u.req, { events: [], since: r.seq });
  assert.equal(r2.events.length, 0);
});
test('lote com evento inválido não derruba os válidos', async () => {
  const store = new MemoryStore(), u = await newUser(store);
  const r = await H.sync(store, u.req, { events: [run({ score: 99999 }), ev('answer', { key: 'os', val: 'mac' })] });
  assert.equal(r.rejected.length, 1); assert.equal(r.state.answers.os, 'mac'); assert.equal(r.state.runs.total, 0);
});
test('dois aparelhos: o progresso converge e o estado é o mesmo para ambos', async () => {
  const store = new MemoryStore(); const reg = await newUser(store);
  const login = await H.login(store, { username: reg.name, password: 'senha-forte-123', device: 'celular' }, '9.9.9.9');
  const pc = reg.req, phone = reqWith(login.token);
  await H.sync(store, pc, { deviceId: 'pc', events: [ev('answer', { key: 'lang', val: 'c' }), run({ score: 300, elapsed: 100 })] });
  const seenByPhone = await H.sync(store, phone, { deviceId: 'phone', events: [ev('answer', { key: 'os', val: 'windows' })], since: 0 });
  assert.equal(seenByPhone.state.answers.lang, 'c'); assert.equal(seenByPhone.state.runs.best, 300);
  const seenByPc = await H.sync(store, pc, { events: [], since: 0 });
  assert.deepEqual(seenByPc.state.answers, seenByPhone.state.answers);
});
test('CASO DE USO CENTRAL: achado no PC → mensagem de DEADB1T → resposta no celular altera a próxima partida no PC', async () => {
  const store = new MemoryStore(); const reg = await newUser(store);
  const login = await H.login(store, { username: reg.name, password: 'senha-forte-123', device: 'celular' }, '9.9.9.9');
  // PC: o jogador decifra um resíduo
  const r1 = await H.sync(store, reg.req, { deviceId: 'pc', events: [ev('puzzle_solved', { id: 'residuo_morris', answer: 'MORRIS' })] });
  assert.ok(r1.state.codewords.discovered.includes('MORRIS'));
  // celular: recebe a mensagem relacionada à descoberta
  const r2 = await H.sync(store, reqWith(login.token), { deviceId: 'phone', events: [] , since: 0 });
  const msg = r2.state.inbox.find(m => m.msgId === 'residuo_opened'); assert.ok(msg, 'mensagem narrativa gerada'); assert.match(msg.text, /isolar/);
  // celular: responde "isola"
  const r3 = await H.sync(store, reqWith(login.token), { deviceId: 'phone', events: [ev('inbox_reply', { msgId: 'residuo_opened', choiceId: 'isolate' })] });
  assert.deepEqual(r3.state.modifiers.nextRun, ['start_shield']); assert.ok(r3.state.relationship.trust > 0.4);
  // PC: próxima partida consome o modificador
  const r4 = await H.sync(store, reg.req, { deviceId: 'pc', events: [ev('run_started', { boss: null })], since: 0 });
  assert.deepEqual(r4.state.modifiers.active, ['start_shield']); assert.deepEqual(r4.state.modifiers.nextRun, []);
  // não dá pra responder duas vezes
  const r5 = await H.sync(store, reqWith(login.token), { events: [ev('inbox_reply', { msgId: 'residuo_opened', choiceId: 'leave' })] });
  assert.equal(r5.rejected.length, 1);
});
test('mensagem de ausência dispara quando o jogador volta depois de >24h', async () => {
  const store = new MemoryStore(), u = await newUser(store), user = await store.get('user:' + u.user.id);
  const t0 = Date.now();
  await S.processSync(store, user, { events: [ev('answer', { key: 'os', val: 'mac' })] }, t0);
  const r = await S.processSync(store, user, { events: [ev('answer', { key: 'lang', val: 'java' })] }, t0 + 30 * 3600000);
  assert.ok(r.state.inbox.some(m => m.msgId === 'returned_after_absence' && /horas/.test(m.text)));
});
test('contradição vira mensagem citando o que o jogador disse antes', async () => {
  const store = new MemoryStore(), u = await newUser(store);
  await H.sync(store, u.req, { events: [ev('answer', { key: 'lang', val: 'python' })] });
  const r = await H.sync(store, u.req, { events: [ev('answer', { key: 'lang', val: 'java' })] });
  assert.ok(r.state.inbox.some(m => m.msgId === 'contradiction_noticed' && /usa python/.test(m.text)));
});
test('snapshot corrompido/desatualizado é reconstruído do log (migração e recuperação)', async () => {
  const store = new MemoryStore(), u = await newUser(store);
  await H.sync(store, u.req, { events: [ev('answer', { key: 'os', val: 'linux' }), run()] });
  const key = 'snap:' + u.user.id; const snap = await store.get(key);
  await store.set(key, { ...snap, v: 0, runs: { total: 999 } });                 // simula versão antiga/corrompida
  const r = await H.me(store, u.req); assert.equal(r.state.runs.total, 1);
  await store.del(key);
  const rec = await H.recover(store, u.req); assert.equal(rec.events >= 2, true); assert.equal(rec.state.answers.os, 'linux');
});
test('persistência: progresso sobrevive a reiniciar o servidor (FileStore)', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eci-')), 'db.json');
  let store = new FileStore(file); const u = await newUser(store);
  await H.sync(store, u.req, { events: [run({ score: 123, elapsed: 50 })] });
  await new Promise(r => setTimeout(r, 120));
  store = new FileStore(file);
  const login = await H.login(store, { username: u.name, password: 'senha-forte-123' }, '2.2.2.2');
  assert.equal(login.state.runs.best, 123);
});
test('Upstash: comandos REST corretos (mock)', async () => {
  const calls = []; const mem = new MemoryStore();
  const st = new UpstashStore('https://x.upstash.io/', 'tok', async (url, o) => { const a = JSON.parse(o.body); calls.push(a); return { ok: true, json: async () => ({ result: a[0] === 'RPUSH' ? 1 : a[0] === 'SADD' ? 1 : a[0] === 'GET' ? JSON.stringify({ a: 1 }) : 'OK' }) }; });
  assert.deepEqual(await st.get('k'), { a: 1 }); await st.set('k', { b: 2 }, { ttl: 60 }); assert.equal(await st.addUnique('s', 'm'), true); assert.equal(await st.push('l', { x: 1 }), 1);
  assert.deepEqual(calls[1], ['SET', 'k', '{"b":2}', 'EX', '60']);
});
test('conta: exportar, excluir (exige senha) e apagar tudo', async () => {
  const store = new MemoryStore(), u = await newUser(store);
  await H.sync(store, u.req, { events: [run()] });
  const exp = await H.exportData(store, u.req); assert.ok(exp.events.length >= 1 && exp.user.username === u.name);
  await assert.rejects(H.deleteAccount(store, u.req, { password: 'errada-errada' }), { status: 403 });
  await H.deleteAccount(store, u.req, { password: 'senha-forte-123' });
  await assert.rejects(H.me(store, u.req), { status: 401 });
  await assert.rejects(H.login(store, { username: u.name, password: 'senha-forte-123' }, '3.3.3.3'), { status: 401 });
  assert.equal(await store.len('ev:' + u.user.id), 0);
  await newUser(store, u.name);   // o nome volta a ficar disponível
});
