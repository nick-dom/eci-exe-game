/* Motor de Cânone: a IA PROPÕE, este módulo VALIDA. Nada vindo da IA toca o estado sem passar aqui. */
const canon = require('../data/canon.json');

const forbidden = canon.forbiddenClaims.map(c => ({ ...c, re: new RegExp(c.pattern, 'i') }));
const TRAITS = ['curiosity', 'trust', 'hostility', 'warmth'];
const EVENT_WHITELIST = new Set(require('../data/narrative.json').messages.map(m => m.id));

function clean(s){ return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>`]/g, ' ').replace(/\s+/g, ' ').trim(); }

/** valida (e saneia) uma fala. Retorna {ok, line, reasons[]} */
function validateLine(text){
  const reasons = [];
  let line = clean(text);
  if(!line) return { ok:false, line:'', reasons:['vazia'] };
  line = line.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  if(line.length > canon.limits.lineMaxChars) line = line.slice(0, canon.limits.lineMaxChars - 1).replace(/\s+\S*$/, '') + '…';
  for(const f of forbidden){ if(f.re.test(line)) reasons.push(f.id); }
  return { ok: reasons.length === 0, line, reasons };
}

/** valida uma proposta da IA contra o cânone e o estado. Retorna {ok, proposal?, reason?} */
function validateProposal(p, state){
  if(!p || typeof p !== 'object') return { ok:false, reason:'formato' };
  if(canon.neverByAI.includes(p.type)) return { ok:false, reason:'proibido para IA: ' + p.type };
  if(!canon.allowedProposalTypes.includes(p.type)) return { ok:false, reason:'tipo desconhecido' };
  if(p.type === 'relationship_delta'){
    if(!TRAITS.includes(p.trait)) return { ok:false, reason:'traço inválido' };
    const d = Number(p.delta);
    if(!Number.isFinite(d)) return { ok:false, reason:'delta inválido' };
    const max = canon.limits.relationshipDeltaMax;
    return { ok:true, proposal:{ type:p.type, trait:p.trait, delta: Math.max(-max, Math.min(max, d)) } };
  }
  if(p.type === 'remember'){
    const v = validateLine(p.fact);
    if(!v.ok) return { ok:false, reason:'fato rejeitado: ' + v.reasons.join(',') };
    return { ok:true, proposal:{ type:p.type, fact: v.line.slice(0, canon.limits.rememberMaxChars) } };
  }
  if(p.type === 'suggest_event'){
    // a IA só pode SUGERIR um evento já cadastrado; quem decide se dispara é o motor narrativo (pré-condições)
    if(!EVENT_WHITELIST.has(p.event)) return { ok:false, reason:'evento fora do catálogo' };
    return { ok:true, proposal:{ type:p.type, event:p.event } };
  }
  return { ok:false, reason:'não tratado' };
}

function canonPrompt(){
  const lines = canon.facts.filter(f => f.status === 'confirmed' || f.status === 'probable').map(f => '- ' + f.text + (f.status === 'probable' ? ' (provável)' : ''));
  const unknown = canon.facts.filter(f => f.status === 'unknown').map(f => '- ' + f.text);
  return 'CÂNONE (só afirme isto):\n' + lines.join('\n') + '\nAINDA DESCONHECIDO (não invente; pode ser misterioso/evasivo):\n' + unknown.join('\n');
}

module.exports = { canon, validateLine, validateProposal, canonPrompt, clean, TRAITS };
