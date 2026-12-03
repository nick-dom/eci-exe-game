/* Motor de Memória: curto prazo (últimas trocas) + longo prazo (fatos com saliência), contradições e padrões.
   Tudo é derivado dos EVENTOS (reconstruível). A memória "imperfeita" do DEADB1T é um recurso de estilo
   aplicado na hora de falar (ver recall({imperfect})), nunca corrompe o dado guardado. */
const PHRASES = {
  lang: v => 'usa ' + v, fuel: v => 'roda à base de ' + v,
  indent: v => v === 'tabs' ? 'prefere tabs' : v === 'espaços' ? 'prefere espaços' : 'não liga pra tabs/espaços',
  deadline: v => v === 'hoje' ? 'tem entrega hoje' : v === 'atrasado' ? 'está com prazo estourado' : 'diz que tem tempo',
  debugStyle: v => v === 'yolo' ? 'ignora o stack overflow e segue' : 'debuga com calma',
  sleep: v => v === 'nunca' ? 'diz que nunca dorme' : v === 'talvez' ? 'dorme mais ou menos' : 'dormiu bem',
  os: v => 'usa ' + v, paradigm: v => 'prefere ' + v,
  bug_feel: v => v === 'grita' ? 'grita com bugs' : v === 'dorme' ? 'dorme em cima de bugs' : 'chama o ECI.EXE quando trava',
  why_here: v => v === 'crise' ? 'está em crise com o curso' : v === 'paixão' ? 'ama programar' : 'pensa em carreira',
};
const MAX_FACTS = 30, MAX_RECENT = 12;
const trim = (s, n) => String(s).slice(0, n);

function init(){ return { facts: [], recent: [], contradictions: [], patterns: { runs: 0, earlyDeaths: 0, bossWins: 0 } }; }

function addFact(mem, fact){
  const i = mem.facts.findIndex(f => f.key === fact.key);
  if(i >= 0) mem.facts.splice(i, 1);          // fato da mesma chave é substituído (mais recente vence)
  mem.facts.push(fact);
  if(mem.facts.length > MAX_FACTS){
    mem.facts.sort((a, b) => (b.salience - a.salience) || (b.ts - a.ts));
    mem.facts.length = MAX_FACTS;
  }
}
function onAnswer(mem, ev, prevValue){
  const { key, val } = ev.payload;
  const phrase = PHRASES[key] ? PHRASES[key](val) : key + ': ' + val;
  if(prevValue != null && prevValue !== val){
    mem.contradictions.push({ key, from: prevValue, to: val, ts: ev.ts });
    mem.contradictions = mem.contradictions.slice(-10);
  }
  addFact(mem, { key: 'answer:' + key, text: phrase, salience: 0.6, ts: ev.ts, src: 'player' });
}
function pushRecent(mem, role, text, ts){ mem.recent.push({ role, text: trim(text, 140), ts }); if(mem.recent.length > MAX_RECENT) mem.recent.shift(); }
function onRun(mem, ev){
  const d = ev.payload; const p = mem.patterns;
  p.runs++;
  if(!d.won && d.phase === 0 && d.elapsed < 60) p.earlyDeaths++;
  if(d.won && d.boss) p.bossWins++;
}
function remember(mem, text, ts){ addFact(mem, { key: 'ai:' + trim(text, 40).toLowerCase(), text: trim(text, 140), salience: 0.4, ts, src: 'deadbit' }); }

/** visão para o prompt/fala. `imperfect` troca (de propósito) um detalhe com baixa saliência por "não tenho certeza". */
function recall(mem, opts){
  opts = opts || {};
  const facts = [...mem.facts].sort((a, b) => (b.salience - a.salience) || (b.ts - a.ts)).slice(0, 8);
  const out = { shortTerm: mem.recent.slice(-6), longTerm: facts.map(f => ({ text: f.text, src: f.src })), contradictions: mem.contradictions.slice(-2), patterns: [] };
  const p = mem.patterns;
  if(p.runs >= 3 && p.earlyDeaths / p.runs >= 0.5) out.patterns.push('costuma cair cedo, ainda na primeira fase');
  if(p.bossWins >= 1) out.patterns.push('já derrotou ' + p.bossWins + ' chefão(ões) secreto(s)');
  if(opts.imperfect && out.longTerm.length > 2){ out.longTerm[out.longTerm.length - 1] = { text: '(não tenho certeza do que era isso)', src: 'deadbit' }; }
  return out;
}
module.exports = { init, onAnswer, onRun, pushRecent, remember, recall, PHRASES };
