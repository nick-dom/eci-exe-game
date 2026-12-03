const { MemoryStore } = require('../lib/store');
const H = require('../lib/handlers');
process.env.SESSION_SECRET = 'x'.repeat(40);
let n = 0;
const eid = () => 'ev' + String(++n).padStart(6, '0') + 'abcdef';
const ev = (type, payload) => ({ id: eid(), type, payload, clientTs: Date.now() });
const reqWith = token => ({ headers: { authorization: 'Bearer ' + token } });
async function newUser(store, name){
  const r = await H.register(store, { username: name || 'jogador' + (++n), password: 'senha-forte-123', device: 'teste' }, '1.1.1.' + n);
  return { ...r, req: reqWith(r.token), name: r.user.username };
}
module.exports = { MemoryStore, H, ev, eid, reqWith, newUser };
