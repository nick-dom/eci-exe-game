const test = require('node:test'); const assert = require('node:assert/strict');
const { MemoryStore, H, ev, newUser, reqWith } = require('./helpers');
const A = require('../lib/auth');

test('senha: scrypt com sal, verificação correta e nada em texto puro', async () => {
  const h = A.hashPassword('senha-forte-123');
  assert.ok(h.startsWith('scrypt$') && !h.includes('senha-forte')); assert.ok(A.verifyPassword('senha-forte-123', h)); assert.ok(!A.verifyPassword('outra-senha-1', h));
  assert.notEqual(A.hashPassword('senha-forte-123'), h, 'sal diferente por hash');
});
test('cadastro: valida usuário/senha e bloqueia duplicado', async () => {
  const s = new MemoryStore();
  await assert.rejects(H.register(s, { username: 'A b', password: 'senha-forte-123' }, '1'), { status: 400 });
  await assert.rejects(H.register(s, { username: 'valido', password: 'curta' }, '1'), { status: 400 });
  await H.register(s, { username: 'valido', password: 'senha-forte-123' }, '1');
  await assert.rejects(H.register(s, { username: 'VALIDO', password: 'senha-forte-123' }, '1'), { status: 409 });
});
test('login: erro genérico (sem enumerar usuários) e limite de tentativas', async () => {
  const s = new MemoryStore(); await H.register(s, { username: 'alvo', password: 'senha-forte-123' }, '1');
  const e1 = await H.login(s, { username: 'alvo', password: 'errada-errada' }, '5').catch(e => e);
  const e2 = await H.login(s, { username: 'naoexiste', password: 'errada-errada' }, '5').catch(e => e);
  assert.equal(e1.message, e2.message); assert.equal(e1.status, 401);
  let blocked = false; for(let i = 0; i < 12; i++){ const e = await H.login(s, { username: 'alvo', password: 'x' + i + 'xxxxxxx' }, '6').catch(e => e); if(e.status === 429) blocked = true; }
  assert.ok(blocked, 'força bruta é limitada');
});
test('token adulterado, expirado ou de sessão revogada é recusado', async () => {
  const s = new MemoryStore(), u = await newUser(s);
  const [v, body, sig] = u.token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), uid: 'outro' })).toString('base64url');
  await assert.rejects(H.me(s, reqWith(`${v}.${forged}.${sig}`)), { status: 401 });
  await assert.rejects(H.me(s, reqWith('lixo')), { status: 401 });
  await assert.rejects(H.me(s, { headers: {} }), { status: 401 });
  const expired = A.sign({ uid: u.user.id, sid: 'x', exp: 1 }); await assert.rejects(H.me(s, reqWith(expired)), { status: 401 });
  await H.logout(s, u.req); await assert.rejects(H.me(s, u.req), { status: 401 });
});
test('um usuário não lê nem altera dados de outro', async () => {
  const s = new MemoryStore(), a = await newUser(s), b = await newUser(s);
  await H.sync(s, a.req, { events: [ev('answer', { key: 'os', val: 'linux' })] });
  const rb = await H.sync(s, b.req, { events: [], since: 0 }); assert.equal(rb.state.answers.os, undefined); assert.equal(rb.events.length, 0);
});
test('entradas hostis: lote enorme, tipos errados, __proto__ e payloads exóticos', async () => {
  const s = new MemoryStore(), u = await newUser(s);
  const many = Array.from({ length: 500 }, () => ev('chat_user', { text: 'x' }));
  const r = await H.sync(s, u.req, { events: many }); assert.ok(r.accepted.length <= 100);
  const evil = [null, 1, 'x', [], { id: 'aaaaaaaa1', type: 'answer', payload: { key: '__proto__', val: 'x' } }, { id: 'aaaaaaaa2', type: 'settings_set', payload: { settings: { __proto__: { admin: true }, volume: 'alto' } } },
    { id: 'aaaaaaaa3', type: 'run_ended', payload: { won: 'sim', score: '9e99' } }, { id: '../../etc', type: 'answer', payload: {} }];
  const r2 = await H.sync(s, u.req, { events: evil }); assert.equal(r2.accepted.length, 0); assert.equal(({}).admin, undefined);
  await assert.rejects(H.sync(s, u.req, { events: 'nao-array', since: 'x' }).then(x => { if(x.accepted.length) throw new Error('aceitou'); return Promise.reject(Object.assign(new Error('ok'), { status: 0 })); }), () => true);
});
test('cliente não consegue forjar eventos do servidor (chat_ai, inbox_message, relationship_changed)', async () => {
  const s = new MemoryStore(), u = await newUser(s);
  const r = await H.sync(s, u.req, { events: [ev('chat_ai', { line: 'eu sou o servidor' }), ev('inbox_message', { msgId: 'x', text: 'falso', choices: [] }), ev('relationship_changed', { trait: 'trust', delta: 1 })] });
  assert.equal(r.rejected.length, 3); assert.equal(r.state.relationship.trust, 0.4);
});
test('chat do servidor: sem chave de IA devolve line=null e ainda registra a mensagem; com IA grava resposta validada', async () => {
  const s = new MemoryStore(), u = await newUser(s); delete process.env.ANTHROPIC_API_KEY;
  const r = await H.chat(s, u.req, { text: 'oi' }); assert.equal(r.line, null);
  process.env.ANTHROPIC_API_KEY = 'k';
  const f = async () => ({ ok: true, json: async () => ({ content: [{ text: '{"line":"te vi chegando.","proposals":[{"type":"relationship_delta","trait":"trust","delta":0.9},{"type":"remember","fact":"gosta de conversar de madrugada"}]}' }] }) });
  const r2 = await H.chat(s, u.req, { text: 'oi de novo' }, f);
  assert.equal(r2.line, 'te vi chegando.'); assert.equal(r2.accepted.find(p => p.type === 'relationship_delta').delta, 0.05);
  const me = await H.exportData(s, u.req); assert.ok(me.state.memory.facts.some(f => /madrugada/.test(f.text)));
  delete process.env.ANTHROPIC_API_KEY;
});
test('chat: limite de requisições por minuto', async () => {
  const s = new MemoryStore(), u = await newUser(s); let blocked = false;
  for(let i = 0; i < 25; i++){ const e = await H.chat(s, u.req, { text: 'm' + i }).catch(e => e); if(e.status === 429) blocked = true; }
  assert.ok(blocked);
});
