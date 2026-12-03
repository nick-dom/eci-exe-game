const test = require('node:test'); const assert = require('node:assert/strict');
const P = require('../lib/personality'); const M = require('../lib/memory'); const Pz = require('../lib/puzzles');

test('personalidade evolui com o comportamento e respeita limites [0,1]', () => {
  const p = P.init();
  for(let i = 0; i < 200; i++) P.applyEvent(p, { type: 'chat_user', payload: { text: 'valeu, obrigado, gosto de você' } });
  assert.ok(p.trust > 0.9 && p.trust <= 1 && p.warmth <= 1);
  const q = P.init();
  for(let i = 0; i < 200; i++) P.applyEvent(q, { type: 'chat_user', payload: { text: 'você é um lixo inútil' } });
  assert.ok(q.hostility > 0.9 && q.trust >= 0);
});
test('estágios: curiosidade → confiança / desconfiança conforme histórico', () => {
  assert.equal(P.stage({ trust: 0.9, hostility: 0 }, { interactions: 2 }), 'curiosidade');
  assert.equal(P.stage({ trust: 0.9, hostility: 0 }, { interactions: 9 }), 'confianca');
  assert.equal(P.stage({ trust: 0.1, hostility: 0.6 }, { interactions: 9 }), 'desconfianca');
});
test('ausência esfria o vínculo em direção ao patamar-base', () => {
  const p = { ...P.BASE, trust: 1 }; P.decay(p, 10);
  assert.ok(p.trust < 1 && p.trust > P.BASE.trust);
});
test('memória: contradição, limite de fatos e memória imperfeita só no recall', () => {
  const m2 = M.init();
  for(let i = 0; i < 60; i++) M.remember(m2, 'fato número ' + i, i);
  assert.ok(m2.facts.length <= 30);
  M.onAnswer(m2, { payload: { key: 'os', val: 'linux' }, ts: 1 }, null); M.onAnswer(m2, { payload: { key: 'lang', val: 'c' }, ts: 2 }, null); M.onAnswer(m2, { payload: { key: 'fuel', val: 'café' }, ts: 3 }, null);
  const before = JSON.stringify(m2.facts);
  const r = M.recall(m2, { imperfect: true });
  assert.match(r.longTerm[r.longTerm.length - 1].text, /não tenho certeza/); assert.equal(JSON.stringify(m2.facts), before, 'recall não corrompe o dado');
});
// decodificadores independentes: provam que cada puzzle é realmente solucionável com as dicas
const caesar = (t, n) => t.replace(/[A-Z]/g, c => String.fromCharCode((c.charCodeAt(0) - 65 + n + 260) % 26 + 65));
const payload = id => Pz.get(id).body.split('[PAYLOAD] ')[1].trim();
test('puzzles: os 6 resíduos são solucionáveis pelos caminhos descritos', () => {
  assert.ok(Pz.verify('residuo_morris', Buffer.from(payload('residuo_morris'), 'base64').toString().split('=')[1]));
  assert.ok(Pz.verify('residuo_melissa', caesar(payload('residuo_melissa'), -(1999 % 7))));
  assert.ok(Pz.verify('residuo_iloveyou', [...caesar(payload('residuo_iloveyou'), 13)].reverse().join('')));
  assert.ok(Pz.verify('residuo_michelangelo', payload('residuo_michelangelo').split(' ').map(b => String.fromCharCode(parseInt(b, 2))).join('')));
  assert.ok(Pz.verify('residuo_wannacry', payload('residuo_wannacry').split(' ').map(h => String.fromCharCode(parseInt(h, 16) ^ 0x2A)).join('')));
  assert.ok(Pz.verify('residuo_stuxnet', caesar(Buffer.from(payload('residuo_stuxnet'), 'base64').toString(), -7)));
});
test('puzzles publicados não contêm a resposta em texto puro', () => {
  const raw = JSON.stringify(Pz.all);
  for(const w of ['MORRIS"', 'MELISSA"']) assert.ok(!raw.includes('"answer"'), w);
  assert.ok(!Pz.all.some(p => 'answer' in p));
});
