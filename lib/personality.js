/* Motor de Personalidade: traços em [0,1] que EVOLUEM por regras determinísticas a partir dos eventos.
   A IA nunca escreve aqui diretamente: ela só propõe deltas pequenos, validados pelo motor de cânone. */
const BASE = { curiosity: 0.6, trust: 0.4, hostility: 0.15, warmth: 0.3 };
const clamp = v => Math.max(0, Math.min(1, v));
const round = v => Math.round(v * 1000) / 1000;

const KIND = /(obrigad|valeu|legal|gosto|amig|desculp|prazer|bom dia|boa noite|boa tarde|saudade|confio)/i;
const RUDE = /(idiot|burr[oa]|cala (a )?boca|odeio|lixo|merda|porra|inutil|inútil|desgra[cç]|babaca|imbecil)/i;

function init(){ return { ...BASE }; }
function adjust(p, trait, delta){
  if(!(trait in p) || !Number.isFinite(delta)) return p;
  p[trait] = round(clamp(p[trait] + delta));
  return p;
}
function applyEvent(p, ev, ctx){
  const t = ev.type, d = ev.payload || {};
  if(t === 'chat_user'){
    adjust(p, 'curiosity', 0.008);
    if(RUDE.test(d.text || '')){ adjust(p, 'hostility', 0.03); adjust(p, 'trust', -0.02); adjust(p, 'warmth', -0.02); }
    else if(KIND.test(d.text || '')){ adjust(p, 'trust', 0.02); adjust(p, 'warmth', 0.025); adjust(p, 'hostility', -0.01); }
  } else if(t === 'answer'){ adjust(p, 'trust', 0.012); adjust(p, 'curiosity', 0.004); }
  else if(t === 'run_ended'){
    if(d.won){ adjust(p, 'curiosity', 0.01); adjust(p, 'hostility', 0.01); }
    else adjust(p, 'warmth', 0.004);
  }
  else if(t === 'codeword_unlocked'){ adjust(p, 'curiosity', 0.03); }
  else if(t === 'puzzle_solved'){ adjust(p, 'curiosity', 0.02); adjust(p, 'trust', 0.01); }
  else if(t === 'inbox_reply' && ctx && ctx.effects){ for(const [k, v] of Object.entries(ctx.effects)) adjust(p, k, v); }
  else if(t === 'relationship_changed'){ adjust(p, d.trait, d.delta); }
  return p;
}
/** ausência esfria o vínculo e acalma a hostilidade (volta ao patamar-base devagar) */
function decay(p, days){
  const k = Math.min(0.5, days * 0.02);
  for(const t of Object.keys(BASE)) p[t] = round(p[t] + (BASE[t] - p[t]) * k);
  return p;
}
function stage(p, stats){
  const n = (stats && stats.interactions) || 0;
  if(n >= 5 && p.trust >= 0.65) return 'confianca';
  if(n >= 5 && (p.trust <= 0.3 || p.hostility >= 0.5)) return 'desconfianca';
  return 'curiosidade';
}
const STAGE_TXT = {
  curiosidade: 'Está em fase de CURIOSIDADE: observa, faz perguntas curtas, ainda não decidiu se confia.',
  confianca: 'Está em fase de CONFIANÇA: mais direto, admite que lembra do jogador, tom quase caloroso (sem exagero).',
  desconfianca: 'Está em fase de DESCONFIANÇA: seco, cético, lembra contradições do jogador e cobra coerência.',
};
function directives(p, stats){
  const s = stage(p, stats);
  const bits = [STAGE_TXT[s]];
  if(p.warmth > 0.6) bits.push('Mostra afeto contido.');
  if(p.hostility > 0.5) bits.push('Responde com frieza e ironia afiada.');
  if(p.curiosity > 0.75) bits.push('Faz uma pergunta de volta com frequência.');
  return { stage: s, text: bits.join(' ') };
}
module.exports = { BASE, init, adjust, applyEvent, decay, stage, directives };
