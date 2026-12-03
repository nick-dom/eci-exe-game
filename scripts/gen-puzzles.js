/* Gera data/puzzles.json (e public/data/puzzles.json) a partir das definições abaixo.
   As RESPOSTAS em texto puro existem só neste script; os JSONs publicados guardam apenas hash com sal. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const SALT = 'eci.exe/null-root/v1';
const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const hash = (id, ans) => crypto.createHash('sha256').update(SALT + ':' + id + ':' + norm(ans)).digest('hex');
const caesar = (t, n) => t.replace(/[A-Z]/gi, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + n + 26 * 10) % 26 + b); });
const rot13 = t => caesar(t, 13);
const hex = t => Buffer.from(t, 'latin1').toString('hex').toUpperCase().replace(/(..)/g, '$1 ').trim();
const bin = t => [...Buffer.from(t, 'latin1')].map(b => b.toString(2).padStart(8, '0')).join(' ');
const xorHex = (t, k) => [...Buffer.from(t, 'latin1')].map(b => (b ^ k).toString(16).padStart(2, '0')).join(' ').toUpperCase();

const DEFS = [
  { id:'residuo_morris', virus:'MORRIS', year:1988, level:1, cipher:'base64',
    answer:'MORRIS',
    payload: Buffer.from('CODEWORD=MORRIS').toString('base64'),
    header:'worm.replicate=true  copies=2^n  net=1988',
    hint1:'o bloco PAYLOAD parece base64 (letras, números, "=" no fim).',
    hint2:'use: b64d <texto>   — a resposta é o valor depois do "=".' },
  { id:'residuo_melissa', virus:'MELISSA', year:1999, level:2, cipher:'caesar',
    answer:'MELISSA',
    payload: caesar('MELISSA', 4),
    header:'macro.vector=outlook  shift = (ano do vírus) mod 7',
    hint1:'cifra de César: cada letra foi deslocada. o header diz o cálculo do deslocamento (1999 mod 7).',
    hint2:'use: caesar -4 <texto>  (valor negativo desfaz o deslocamento).' },
  { id:'residuo_iloveyou', virus:'ILOVEYOU', year:2000, level:3, cipher:'rot13+reverse',
    answer:'ILOVEYOU',
    payload: rot13([...'ILOVEYOU'].reverse().join('')),
    header:'subject="..."  o amor chega de trás pra frente; treze voltas',
    hint1:'duas camadas: ROT13 e texto invertido.',
    hint2:'use: rot13 <texto>   e depois: rev <texto>' },
  { id:'residuo_michelangelo', virus:'MICHELANGELO', year:1991, level:3, cipher:'binary',
    answer:'MICHELANGELO',
    payload: bin('MICHELANGELO'),
    header:'trigger=06/03  boot.sector=infected',
    hint1:'grupos de 8 bits = 1 caractere ASCII.',
    hint2:'use: bin2txt <bits separados por espaço>' },
  { id:'residuo_wannacry', virus:'WANNACRY', year:2017, level:4, cipher:'hex+xor',
    answer:'WANNACRY',
    payload: xorHex('WANNACRY', 0x2A),
    header:'ransom.lock=true  xor_key=0x2A',
    hint1:'bytes em hexadecimal, cifrados com XOR usando a chave do header.',
    hint2:'use: xor 2A <bytes hex>' },
  { id:'residuo_stuxnet', virus:'STUXNET', year:2010, level:5, cipher:'caesar+base64',
    answer:'STUXNET',
    payload: Buffer.from(caesar('STUXNET', 7)).toString('base64'),
    header:'target=centrifuge  layers=2  shift=7',
    hint1:'duas camadas: base64 por fora, César (deslocamento 7) por dentro.',
    hint2:'use: b64d <texto>  e depois: caesar -7 <texto>' },
];

const out = {
  version: 1, salt: SALT,
  puzzles: DEFS.map(d => ({
    id: d.id, file: d.id + '.dat', title: d.virus + ' — resíduo', level: d.level, cipher: d.cipher,
    body: '// ' + d.id + '.dat — fragmento recuperado após crash\n[HEADER] ' + d.header + '\n[PAYLOAD] ' + d.payload,
    hints: [d.hint1, d.hint2],
    hash: hash(d.id, d.answer),
    reward: { discover: d.virus },
  })),
};
const json = JSON.stringify(out, null, 2) + '\n';
const root = path.join(__dirname, '..');
fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.mkdirSync(path.join(root, 'public', 'data'), { recursive: true });
fs.writeFileSync(path.join(root, 'data', 'puzzles.json'), json);
fs.writeFileSync(path.join(root, 'public', 'data', 'puzzles.json'), json);
console.log('puzzles.json gerado:', out.puzzles.length, 'puzzles');
