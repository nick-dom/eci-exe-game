const test = require('node:test'); const assert = require('node:assert/strict');
const E = require('../lib/events');
const { ev } = require('./helpers');
const fresh = () => E.initialState({ username: 'u', createdAt: 1 });
const apply = (s, e, ts = 1000) => { const v = E.validateClientEvent(e, s); assert.ok(v.ok, v.reason); E.reduce(s, { ...v.event, ts, seq: s.seq + 1 }); return s; };

test('run_ended normal atualiza contadores, recorde, ciclo e conquistas', () => {
  const s = fresh();
  apply(s, ev('run_ended', { won: true, score: 500, elapsed: 200, hits: 2, phase: 3, difficulty: 'normal' }));
  assert.equal(s.runs.total, 1); assert.equal(s.runs.wins, 1); assert.equal(s.runs.best, 500); assert.equal(s.runs.cycles, 1);
  assert.ok(s.achievements.includes('first_run') && s.achievements.includes('first_win'));
});
test('rejeita pontuação implausível (anti-manipulação)', () => {
  const r = E.validateClientEvent(ev('run_ended', { won: false, score: 90000, elapsed: 10, hits: 1, phase: 0, difficulty: 'normal' }), fresh());
  assert.equal(r.ok, false); assert.match(r.reason, /implaus/);
});
test('rejeita vitória normal sem chegar ao chefe', () => {
  assert.equal(E.validateClientEvent(ev('run_ended', { won: true, score: 50, elapsed: 100, hits: 0, phase: 1, difficulty: 'normal' }), fresh()).ok, false);
});
test('chefão secreto exige codeword descoberta E desbloqueada', () => {
  const s = fresh();
  assert.equal(E.validateClientEvent(ev('codeword_unlocked', { id: 'MORRIS' }), s).ok, false);
  apply(s, ev('codeword_discovered', { id: 'MORRIS' }));
  assert.equal(E.validateClientEvent(ev('run_ended', { won: true, score: 100, elapsed: 60, hits: 0, phase: 3, boss: 'MORRIS', difficulty: 'normal' }), s).ok, false);
  apply(s, ev('codeword_unlocked', { id: 'MORRIS' }));
  apply(s, ev('run_ended', { won: true, score: 100, elapsed: 60, hits: 0, phase: 3, boss: 'MORRIS', difficulty: 'normal' }));
  assert.deepEqual(s.bosses.defeated, ['MORRIS']); assert.equal(s.runs.cycles, 0, 'chefão secreto não conta como NG+');
});
test('tipos reservados ao servidor e desconhecidos são recusados', () => {
  assert.match(E.validateClientEvent(ev('chat_ai', { line: 'oi' }), fresh()).reason, /servidor/);
  assert.equal(E.validateClientEvent(ev('hack', {}), fresh()).ok, false);
  assert.equal(E.validateClientEvent({ id: 'curto', type: 'answer', payload: {} }, fresh()).ok, false);
});
test('respostas fora do catálogo são recusadas; contradição é registrada', () => {
  const s = fresh();
  assert.equal(E.validateClientEvent(ev('answer', { key: 'lang', val: 'cobol' }), s).ok, false);
  apply(s, ev('answer', { key: 'lang', val: 'python' })); apply(s, ev('answer', { key: 'lang', val: 'java' }));
  assert.equal(s.memory.contradictions.length, 1); assert.equal(s.answers.lang, 'java');
});
test('puzzle: só a resposta correta passa e a resposta não é guardada', () => {
  const s = fresh();
  assert.equal(E.validateClientEvent(ev('puzzle_solved', { id: 'residuo_morris', answer: 'errado' }), s).ok, false);
  const v = E.validateClientEvent(ev('puzzle_solved', { id: 'residuo_morris', answer: 'morris' }), s);
  assert.ok(v.ok); assert.deepEqual(v.event.payload, { id: 'residuo_morris' });
  E.reduce(s, { ...v.event, ts: 1, seq: 1 });
  assert.ok(s.codewords.discovered.includes('MORRIS'));
});
test('rebuild(log) == estado incremental (reconstrução a partir dos eventos)', () => {
  const s = fresh(), log = [];
  const run = (e, ts) => { const v = E.validateClientEvent(e, s); assert.ok(v.ok, v.reason); const f = { ...v.event, ts, seq: s.seq + 1 }; E.reduce(s, f); log.push(f); };
  run(ev('answer', { key: 'os', val: 'linux' }), 1000); run(ev('chat_user', { text: 'oi ECI' }), 2000);
  run(ev('run_ended', { won: false, score: 40, elapsed: 30, hits: 5, phase: 0, difficulty: 'caotico' }), 3000);
  run(ev('settings_set', { settings: { volume: 0.5, hacker: true } }), 4000);
  const rebuilt = E.rebuild(log, { username: 'u', createdAt: 1 });
  assert.deepEqual(rebuilt, s); assert.deepEqual(s.settings, { volume: 0.5 }, 'chaves fora do esquema são descartadas');
});
test('texto de chat é saneado e limitado', () => {
  const v = E.validateClientEvent(ev('chat_user', { text: '<script>alert(1)</script>' + 'a'.repeat(300) }), fresh());
  assert.ok(v.ok); assert.ok(v.event.payload.text.length <= 140); assert.ok(!/[<>]/.test(v.event.payload.text));
});
