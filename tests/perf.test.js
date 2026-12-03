const test = require('node:test'); const assert = require('node:assert/strict');
const { MemoryStore, H, ev, newUser } = require('./helpers'); const E = require('../lib/events');
test('desempenho: reconstruir 20.000 eventos em < 1,5 s', () => {
  const s = E.initialState(); const t = Date.now(); const log = [];
  for(let i = 0; i < 20000; i++) log.push({ id: 'e' + i, type: i % 3 ? 'chat_user' : 'answer', payload: i % 3 ? { text: 'oi' } : { key: 'os', val: i % 2 ? 'linux' : 'mac' }, ts: 1000 + i * 1000, seq: i + 1 });
  E.rebuild(log); assert.ok(Date.now() - t < 1500, 'demorou ' + (Date.now() - t) + 'ms');
});
test('desempenho: lote de 100 eventos sincroniza em < 500 ms (store em memória)', async () => {
  const s = new MemoryStore(), u = await newUser(s);
  const batch = Array.from({ length: 100 }, (_, i) => ev('chat_user', { text: 'mensagem ' + i }));
  const t = Date.now(); const r = await H.sync(s, u.req, { events: batch }); assert.equal(r.accepted.length, 100); assert.ok(Date.now() - t < 500, (Date.now() - t) + 'ms');
});
