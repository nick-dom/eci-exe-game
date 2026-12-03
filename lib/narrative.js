/* Motor Narrativo: decide QUANDO DEADB1T.NULL manda mensagens, a partir de regras escritas (data/narrative.json).
   Determinístico e baseado em estado — a IA não escolhe o que dispara. Retorna eventos `inbox_message`. */
const data = require('../data/narrative.json');
const memory = require('./memory');

function humanAbsence(ms){
  const h = Math.floor(ms / 3600000);
  if(h < 48) return h + ' horas';
  return Math.floor(h / 24) + ' dias';
}
function render(tpl, state, ctx){
  return tpl
    .replace(/\{\{name\}\}/g, state.player.name || 'processo desconhecido')
    .replace(/\{\{absence\}\}/g, ctx.absence || 'algum tempo')
    .replace(/\{\{contradiction\}\}/g, ctx.contradiction || 'outra coisa');
}
function evaluate(prev, next, newEvents, now){
  const out = [];
  const sent = next.narrative.sent;
  const cooled = (m) => !m.cooldownHours || !sent[m.id] || (now - sent[m.id]) >= m.cooldownHours * 3600000;
  const already = (m) => m.once && sent[m.id];
  for(const m of data.messages){
    if(already(m) || !cooled(m)) continue;
    let fire = false; const ctx = {};
    const w = m.when;
    if(w.type === 'event'){
      if(w.event === 'boss_defeated') fire = newEvents.some(e => e.type === 'run_ended' && e.payload.won && e.payload.boss);
      else fire = newEvents.some(e => e.type === w.event);
    } else if(w.type === 'absence'){
      if(prev.lastActiveTs && newEvents.length && (now - prev.lastActiveTs) >= w.hours * 3600000){ fire = true; ctx.absence = humanAbsence(now - prev.lastActiveTs); }
    } else if(w.type === 'count'){
      if(w.stat === 'chat' && next.chat.count >= w.gte) fire = true;
    } else if(w.type === 'contradiction'){
      if(next.memory.contradictions.length > prev.memory.contradictions.length){
        const c = next.memory.contradictions[next.memory.contradictions.length - 1];
        fire = true; ctx.contradiction = (memory.PHRASES[c.key] ? memory.PHRASES[c.key](c.from) : c.key + '=' + c.from);
      }
    }
    if(fire && !out.some(o => o.payload.msgId === m.id)){
      out.push({ type: 'inbox_message', payload: { msgId: m.id, text: render(m.text, next, ctx), choices: m.choices.map(c => ({ id: c.id, label: c.label })) } });
    }
  }
  return out.slice(0, 2); // no máximo 2 mensagens por sincronização (sem spam)
}
module.exports = { evaluate, humanAbsence, sender: data.sender };
