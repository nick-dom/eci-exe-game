/* Event sourcing: TODA ação importante vira um evento imutável; o estado do jogador é uma projeção
   (reduce) do log e pode ser reconstruído a qualquer momento (rebuild). */
const personality = require('./personality');
const memory = require('./memory');
const puzzles = require('./puzzles');
const narrative = require('../data/narrative.json');
const { clean } = require('./canon');

const STATE_VERSION = 1;
const VIRUS_IDS = ['MORRIS', 'MELISSA', 'ILOVEYOU', 'MICHELANGELO', 'WANNACRY', 'STUXNET'];
const ANSWERS = {
  lang: ['python', 'c', 'javascript', 'java'], fuel: ['café', 'energético', 'insônia'], indent: ['tabs', 'espaços', 'indiferente'],
  deadline: ['hoje', 'atrasado', 'tranquilo'], debugStyle: ['yolo', 'cauteloso'], sleep: ['sim', 'talvez', 'nunca'],
  os: ['linux', 'windows', 'mac'], paradigm: ['oo', 'funcional', 'leigo'], bug_feel: ['grita', 'dorme', 'invoca'],
  why_here: ['paixão', 'carreira', 'crise'],
};
const DIFFS = ['calmo', 'normal', 'caotico'];
const CLIENT_TYPES = new Set(['run_started', 'run_ended', 'answer', 'codeword_discovered', 'codeword_unlocked', 'chat_user', 'renamed', 'settings_set', 'puzzle_solved', 'inbox_reply']);
const SERVER_TYPES = new Set(['chat_ai', 'inbox_message', 'relationship_changed', 'memory_remembered']);
const SETTINGS_SCHEMA = {
  difficulty: v => DIFFS.includes(v), volume: v => typeof v === 'number' && v >= 0 && v <= 1, music: v => typeof v === 'boolean',
  sfx: v => typeof v === 'boolean', captions: v => typeof v === 'boolean', reduceMotion: v => typeof v === 'boolean',
  autoAim: v => typeof v === 'boolean', softCrash: v => typeof v === 'boolean', haptics: v => typeof v === 'boolean',
  leftHand: v => typeof v === 'boolean', hudScale: v => typeof v === 'number' && v >= 0.8 && v <= 1.5, notifications: v => typeof v === 'boolean',
};
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const isInt = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

function initialState(user){
  return {
    v: STATE_VERSION, seq: 0,
    player: { name: user ? user.username : null, mascotName: 'ECI.EXE', createdAt: user ? user.createdAt : null },
    runs: { total: 0, wins: 0, best: 0, totalHits: 0, cycles: 0, lastRunTs: null },
    answers: {}, codewords: { discovered: [], unlocked: [] }, bosses: { defeated: [] }, puzzles: { solved: [] },
    chat: { count: 0 }, settings: {}, achievements: [],
    relationship: personality.init(), memory: memory.init(),
    inbox: [], narrative: { sent: {} }, modifiers: { nextRun: [], active: [] },
    lastActiveTs: null, firstSeenTs: null,
  };
}

/** Valida e normaliza um evento vindo do CLIENTE. Retorna {ok, event} ou {ok:false, reason}. `state` é o estado corrente (mutado em sequência no lote). */
function validateClientEvent(raw, state){
  try{ return validateClientEventUnsafe(raw, state); }catch(e){ return { ok: false, reason: 'evento malformado' }; }
}
function validateClientEventUnsafe(raw, state){
  if(!raw || typeof raw !== 'object') return { ok: false, reason: 'formato' };
  if(typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return { ok: false, reason: 'id inválido' };
  if(!CLIENT_TYPES.has(raw.type)) return { ok: false, reason: SERVER_TYPES.has(raw.type) ? 'tipo reservado ao servidor' : 'tipo desconhecido' };
  const d = raw.payload && typeof raw.payload === 'object' ? raw.payload : {};
  const ev = { id: raw.id, type: raw.type, clientTs: Number.isFinite(raw.clientTs) ? raw.clientTs : null, device: clean(raw.device || '').slice(0, 40), payload: {} };
  switch(raw.type){
    case 'run_started':
      if(d.boss != null && !VIRUS_IDS.includes(String(d.boss).toUpperCase())) return { ok: false, reason: 'chefão inválido' };
      ev.payload = { boss: d.boss ? String(d.boss).toUpperCase() : null };
      break;
    case 'run_ended': {
      if(typeof d.won !== 'boolean') return { ok: false, reason: 'won' };
      if(!isInt(d.score, 0, 100000)) return { ok: false, reason: 'score' };
      if(!isInt(d.elapsed, 0, 7200)) return { ok: false, reason: 'elapsed' };
      if(!isInt(d.hits, 0, 10)) return { ok: false, reason: 'hits' };
      if(!isInt(d.phase, 0, 3)) return { ok: false, reason: 'phase' };
      if(!DIFFS.includes(d.difficulty || 'normal')) return { ok: false, reason: 'difficulty' };
      const boss = d.boss ? String(d.boss).toUpperCase() : null;
      if(boss && !VIRUS_IDS.includes(boss)) return { ok: false, reason: 'chefão inválido' };
      // anti-manipulação: teto de pontos por tempo jogado (combo x5 * ~2 coletas/s ≈ 100/s, com folga)
      if(d.score > 120 * d.elapsed + 400) return { ok: false, reason: 'pontuação implausível' };
      if(d.won && !boss && d.phase !== 3) return { ok: false, reason: 'vitória sem chegar ao chefe' };
      if(boss && !state.codewords.unlocked.includes(boss)) return { ok: false, reason: 'chefão não desbloqueado' };
      ev.payload = { won: d.won, score: d.score, elapsed: d.elapsed, hits: d.hits, phase: d.phase, boss, difficulty: d.difficulty || 'normal' };
      break;
    }
    case 'answer': {
      const key = String(d.key), val = String(d.val);
      if(!Object.hasOwn(ANSWERS, key) || !ANSWERS[key].includes(val)) return { ok: false, reason: 'resposta fora do catálogo' };
      ev.payload = { key, val };
      break;
    }
    case 'codeword_discovered': {
      const id = String(d.id || '').toUpperCase();
      if(!VIRUS_IDS.includes(id)) return { ok: false, reason: 'codeword inválida' };
      ev.payload = { id }; break;
    }
    case 'codeword_unlocked': {
      const id = String(d.id || '').toUpperCase();
      if(!VIRUS_IDS.includes(id)) return { ok: false, reason: 'codeword inválida' };
      if(!state.codewords.discovered.includes(id)) return { ok: false, reason: 'codeword nunca descoberta' };
      ev.payload = { id }; break;
    }
    case 'chat_user': {
      const text = clean(d.text).slice(0, 140);
      if(!text) return { ok: false, reason: 'mensagem vazia' };
      ev.payload = { text }; break;
    }
    case 'renamed': {
      const name = clean(d.name).slice(0, 18);
      if(!name) return { ok: false, reason: 'nome vazio' };
      ev.payload = { name }; break;
    }
    case 'settings_set': {
      const out = {};
      for(const [k, v] of Object.entries(d.settings || {})){ if(Object.hasOwn(SETTINGS_SCHEMA, k) && SETTINGS_SCHEMA[k](v)) out[k] = v; }
      if(!Object.keys(out).length) return { ok: false, reason: 'nenhuma configuração válida' };
      ev.payload = { settings: out }; break;
    }
    case 'puzzle_solved': {
      const id = String(d.id || '');
      if(!puzzles.get(id)) return { ok: false, reason: 'puzzle inexistente' };
      if(!puzzles.verify(id, d.answer)) return { ok: false, reason: 'resposta incorreta' };
      ev.payload = { id };           // a resposta NÃO é guardada
      break;
    }
    case 'inbox_reply': {
      const m = state.inbox.find(x => x.msgId === String(d.msgId));
      if(!m) return { ok: false, reason: 'mensagem inexistente' };
      if(m.replied) return { ok: false, reason: 'já respondida' };
      if(!m.choices.some(c => c.id === d.choiceId)) return { ok: false, reason: 'escolha inválida' };
      ev.payload = { msgId: m.msgId, choiceId: String(d.choiceId) }; break;
    }
  }
  return { ok: true, event: ev };
}

const addUnique = (arr, v) => { if(!arr.includes(v)) arr.push(v); };
function unlockAchievement(s, id){ addUnique(s.achievements, id); }

/** Projeção pura: aplica UM evento (já validado, com seq e ts do servidor) ao estado. Muta e retorna `s`. */
function reduce(s, ev){
  const d = ev.payload || {};
  s.seq = ev.seq != null ? ev.seq : s.seq + 1;
  if(!s.firstSeenTs) s.firstSeenTs = ev.ts;
  // ausência: o vínculo esfria proporcionalmente ao tempo sem eventos
  if(s.lastActiveTs && ev.ts > s.lastActiveTs){
    const days = (ev.ts - s.lastActiveTs) / 86400000;
    if(days >= 1) personality.decay(s.relationship, days);
  }
  let replyEffects = null;
  switch(ev.type){
    case 'run_started':
      s.modifiers.active = s.modifiers.nextRun.slice();      // modificadores narrativos são consumidos ao iniciar a partida
      s.modifiers.nextRun = [];
      break;
    case 'run_ended': {
      s.runs.total++; s.runs.totalHits += d.hits; s.runs.best = Math.max(s.runs.best, d.score); s.runs.lastRunTs = ev.ts;
      if(d.won){ s.runs.wins++; if(!d.boss) s.runs.cycles++; }
      if(d.won && d.boss){ addUnique(s.bosses.defeated, d.boss); }
      if(d.boss && d.won){ /* chefão derrotado */ }
      // padrões (e o evento 'boss_defeated' para o motor narrativo vem de d.boss && d.won)
      memory.onRun(s.memory, ev);
      unlockAchievement(s, 'first_run');
      if(d.won && !d.boss) unlockAchievement(s, 'first_win');
      if(s.bosses.defeated.length >= 1) unlockAchievement(s, 'boss_slayer');
      if(s.bosses.defeated.length >= VIRUS_IDS.length) unlockAchievement(s, 'all_quarantined');
      s.modifiers.active = [];
      break;
    }
    case 'answer': {
      const prev = s.answers[d.key];
      s.answers[d.key] = d.val;
      memory.onAnswer(s.memory, ev, prev);
      break;
    }
    case 'codeword_discovered': addUnique(s.codewords.discovered, d.id); unlockAchievement(s, 'first_codeword'); break;
    case 'codeword_unlocked': addUnique(s.codewords.unlocked, d.id); if(s.codewords.unlocked.length >= VIRUS_IDS.length) unlockAchievement(s, 'all_codewords'); break;
    case 'chat_user': s.chat.count++; memory.pushRecent(s.memory, 'u', d.text, ev.ts); if(s.chat.count >= 25) unlockAchievement(s, 'talkative'); break;
    case 'chat_ai': memory.pushRecent(s.memory, 'e', d.line, ev.ts); break;
    case 'renamed': s.player.mascotName = d.name; break;
    case 'settings_set': Object.assign(s.settings, d.settings); break;
    case 'puzzle_solved': {
      addUnique(s.puzzles.solved, d.id);
      const p = puzzles.get(d.id);
      if(p && p.reward && p.reward.discover) addUnique(s.codewords.discovered, p.reward.discover);
      unlockAchievement(s, 'first_residue');
      if(s.puzzles.solved.length >= puzzles.all.length) unlockAchievement(s, 'all_residues');
      break;
    }
    case 'inbox_message':
      s.inbox.push({ msgId: d.msgId, text: d.text, choices: d.choices, ts: ev.ts, read: false, replied: null });
      s.inbox = s.inbox.slice(-50);
      s.narrative.sent[d.msgId] = ev.ts;
      break;
    case 'inbox_reply': {
      const m = s.inbox.find(x => x.msgId === d.msgId);
      const def = narrative.messages.find(x => x.id === d.msgId);
      const ch = def && def.choices.find(c => c.id === d.choiceId);
      if(m){ m.replied = d.choiceId; m.read = true; }
      if(ch){ replyEffects = ch.effects || null; if(ch.modifier) addUnique(s.modifiers.nextRun, ch.modifier); }
      break;
    }
    case 'relationship_changed': break;
    case 'memory_remembered': memory.remember(s.memory, d.fact, ev.ts); break;
  }
  personality.applyEvent(s.relationship, ev, { effects: replyEffects });
  s.lastActiveTs = ev.ts;
  return s;
}

function rebuild(events, user){
  const s = initialState(user);
  for(const ev of events) reduce(s, ev);
  return s;
}

/** visão enviada ao cliente (sem campos internos pesados) */
function publicView(s){
  const stats = { interactions: s.chat.count + s.runs.total };
  return {
    v: s.v, seq: s.seq, player: s.player, runs: s.runs, answers: s.answers, codewords: s.codewords, bosses: s.bosses,
    puzzles: s.puzzles, settings: s.settings, achievements: s.achievements, modifiers: s.modifiers,
    relationship: { ...s.relationship, stage: personality.stage(s.relationship, stats) },
    inbox: s.inbox.slice(-20), unread: s.inbox.filter(m => !m.read).length,
  };
}

module.exports = { STATE_VERSION, VIRUS_IDS, ANSWERS, initialState, validateClientEvent, reduce, rebuild, publicView };
