/* =========================================================
   ECI.EXE — terminal de investigação (sistema de arquivos FICTÍCIO, só dentro do jogo)
   Nunca lê arquivos reais do aparelho. Os resíduos (residuo_*.dat) são puzzles de criptografia:
   decifre o payload com as ferramentas do terminal e envie a resposta com `submit`.
   ========================================================= */
(function(){
"use strict";
const $ = id => document.getElementById(id);
let puzzles = null, solvedLocal = [];

const row = document.querySelector('#menu .menuRow');
const btn = document.createElement('button'); btn.id = 'btnTerm'; btn.className = 'secondary'; btn.textContent = 'TERMINAL';
row.appendChild(btn);
const modal = document.createElement('div');
modal.id = 'termModal'; modal.className = 'screen hidden'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'termTitle');
modal.innerHTML = '<div class="dialogBox"><div class="dialogTitleBar"><span id="termTitle">TERMINAL — eci.exe</span><span class="blink">●</span></div>' +
  '<div id="termLog" role="log" aria-live="polite"></div>' +
  '<div class="termQuick" id="termQuick"></div>' +
  '<form class="termRow" id="termForm"><span aria-hidden="true">&gt;</span><input type="text" id="termInput" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" aria-label="comando"><button class="small" type="submit">OK</button></form>' +
  '<button id="termClose" class="secondary small">FECHAR</button></div>';
$('wrap').appendChild(modal);
const log = $('termLog'), input = $('termInput');

function out(text, cls){ const d = document.createElement('div'); if(cls) d.className = cls; d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; }
const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
async function sha256(s){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join(''); }

async function load(){
  if(puzzles) return puzzles;
  try{ puzzles = await (await fetch('data/puzzles.json')).json(); }catch(e){ puzzles = null; }
  return puzzles;
}
const caesar = (t, n) => t.replace(/[A-Za-z]/g, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + n) % 26 + 26) % 26 + b); });
const TOOLS = {
  b64d: a => decodeURIComponent(escape(atob(a.join('')))),
  b64e: a => btoa(a.join(' ')),
  rot13: a => caesar(a.join(' '), 13),
  rev: a => [...a.join(' ')].reverse().join(''),
  caesar: a => { const n = parseInt(a[0], 10); if(!Number.isInteger(n)) throw new Error('uso: caesar <n> <texto>'); return caesar(a.slice(1).join(' '), n); },
  bin2txt: a => a.join(' ').trim().split(/\s+/).map(b => String.fromCharCode(parseInt(b, 2))).join(''),
  txt2bin: a => [...a.join(' ')].map(c => c.charCodeAt(0).toString(2).padStart(8, '0')).join(' '),
  hex2txt: a => a.join(' ').trim().split(/\s+/).map(h => String.fromCharCode(parseInt(h, 16))).join(''),
  xor: a => { const k = parseInt(a[0], 16); if(!Number.isInteger(k)) throw new Error('uso: xor <chave hex> <bytes hex>'); return a.slice(1).join(' ').trim().split(/\s+/).map(h => String.fromCharCode(parseInt(h, 16) ^ k)).join(''); },
};
const HELP = [
  'comandos:',
  '  ls                       lista os arquivos',
  '  cat <arquivo>            mostra o conteúdo',
  '  hint <arquivo> [1|2]     pista (1 = leve, 2 = ferramenta)',
  '  submit <arquivo> <resp>  envia sua resposta',
  '  status                   progresso dos resíduos',
  '  whoami | logs | clear | exit',
  'ferramentas: b64d b64e rot13 rev caesar bin2txt txt2bin hex2txt xor',
  'dica: cada resíduo guarda uma codeword. a codeword vai em CONVERSAR para liberar o chefão.',
];

async function run(line){
  out('> ' + line, 'tin');
  const [cmd, ...args] = line.trim().split(/\s+/); if(!cmd) return;
  const P = await load();
  const find = n => P && P.puzzles.find(p => p.file === n || p.id === n || p.id === 'residuo_' + String(n).toLowerCase().replace('.dat', ''));
  const solved = () => (ECI.sync.state ? ECI.sync.state.puzzles.solved : []).concat(solvedLocal);
  try{
    if(cmd === 'help') HELP.forEach(l => out(l, 'tsys'));
    else if(cmd === 'clear') log.textContent = '';
    else if(cmd === 'exit') modal.classList.add('hidden');
    else if(cmd === 'ls'){
      if(!P) return out('sistema de arquivos indisponível (offline sem cache).', 'terr');
      out('/sistema/residuos/', 'tsys');
      P.puzzles.forEach(p => out('  ' + p.file + '   nv.' + p.level + (solved().includes(p.id) ? '   [decifrado]' : '')));
      out('  LEIA-ME.txt');
    }
    else if(cmd === 'cat'){
      if(args[0] === 'LEIA-ME.txt' || args[0] === 'leia-me.txt') return out('Os arquivos aqui são resíduos de crashes do ECI.EXE. Nada neste terminal acessa arquivos reais do seu aparelho.', 'tsys');
      const p = find(args[0]); if(!p) return out('arquivo não encontrado: ' + (args[0] || ''), 'terr');
      out(p.body);
    }
    else if(cmd === 'hint'){
      const p = find(args[0]); if(!p) return out('uso: hint <arquivo> [1|2]', 'terr');
      const n = args[1] === '2' ? 1 : 0; out(p.hints[n], 'tsys');
    }
    else if(cmd === 'submit'){
      const p = find(args[0]); if(!p || !args[1]) return out('uso: submit <arquivo> <resposta>', 'terr');
      const answer = args.slice(1).join(' ');
      const h = await sha256(P.salt + ':' + p.id + ':' + norm(answer));
      if(h !== p.hash) return out('✗ resposta incorreta.', 'terr');
      if(solved().includes(p.id)) return out('✓ já decifrado.', 'tsys');
      solvedLocal.push(p.id);
      ECI.revealCodeword(p.reward.discover);
      if(ECI.onCodeword) ECI.onCodeword('discovered', p.reward.discover);
      ECI.sync.puzzleSolved(p.id, answer);            // o servidor revalida a resposta de forma independente
      out('✓ decifrado. codeword recuperada: ' + p.reward.discover, 'tsys');
      out('  digite-a em CONVERSAR para liberar o chefão.', 'tsys');
      if(window.ECI_GAME) ECI_GAME.announce('Resíduo decifrado. Codeword ' + p.reward.discover);
      document.dispatchEvent(new CustomEvent('eci:codeword'));
    }
    else if(cmd === 'status'){
      const n = P ? P.puzzles.length : 6; out('resíduos decifrados: ' + solved().length + '/' + n, 'tsys');
      out('codewords descobertas: ' + (ECI.memory.discovered || []).length + '/6 · chefões liberados: ' + (ECI.memory.unlocked || []).length + '/6', 'tsys');
    }
    else if(cmd === 'whoami'){
      const v = ['processo: jogador', 'processo: jogador (?)', 'usuário: ' + (ECI.sync.isLoggedIn() ? 'conta ativa' : 'visitante'), 'processo: observado'];
      out(v[Math.floor(Math.random() * v.length)]);            // inconsistência proposital (ambientação)
    }
    else if(cmd === 'logs'){
      const m = ECI.memory; out('[log] execuções: ' + (m.runs || 0) + ' · recorde: ' + (m.bestScore || 0) + ' · ciclos: ' + (m.cycles || 0), 'tsys');
      out('[log] sync: ' + (ECI.sync.isLoggedIn() ? 'conta conectada' : 'somente local'), 'tsys');
    }
    else if(TOOLS[cmd]){ if(!args.length) return out('uso: ' + cmd + ' <texto>', 'terr'); out(TOOLS[cmd](args)); }
    else out('comando desconhecido: ' + cmd + ' (digite help)', 'terr');
  }catch(e){ out('erro: ' + (e && e.message ? e.message : 'entrada inválida'), 'terr'); }
}

const hist = []; let hi = 0;
$('termForm').addEventListener('submit', e => { e.preventDefault(); const v = input.value; input.value = ''; if(v.trim()){ hist.push(v); hi = hist.length; } run(v); });
input.addEventListener('keydown', e => {
  if(e.key === 'ArrowUp' && hist.length){ hi = Math.max(0, hi - 1); input.value = hist[hi]; e.preventDefault(); }
  if(e.key === 'ArrowDown'){ hi = Math.min(hist.length, hi + 1); input.value = hist[hi] || ''; e.preventDefault(); }
});
['ls', 'help', 'cat residuo_morris.dat', 'status'].forEach(c => {
  const b = document.createElement('button'); b.className = 'secondary small'; b.type = 'button'; b.textContent = c.split(' ')[0] === 'cat' ? 'cat 1º' : c;
  b.addEventListener('click', () => run(c)); $('termQuick').appendChild(b);
});
btn.addEventListener('click', () => {
  modal.classList.remove('hidden');
  if(!log.childElementCount){ out('ECI.EXE // terminal de investigação — digite help', 'tsys'); out('sistema de arquivos fictício. nada aqui toca o seu aparelho.', 'tsys'); run('ls'); }
  input.focus({ preventScroll: true });
});
$('termClose').addEventListener('click', () => modal.classList.add('hidden'));
document.addEventListener('eci:codeword', () => { if(window.updateSecretBossPanelExternal) window.updateSecretBossPanelExternal(); });
})();
