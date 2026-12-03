/* Motor de Puzzles: registro + verificação por hash com sal (a resposta nunca é guardada em texto). */
const crypto = require('crypto');
const data = require('../data/puzzles.json');
const norm = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const byId = new Map(data.puzzles.map(p => [p.id, p]));
function hashAnswer(id, answer){ return crypto.createHash('sha256').update(data.salt + ':' + id + ':' + norm(answer)).digest('hex'); }
function get(id){ return byId.get(id) || null; }
function verify(id, answer){
  const p = byId.get(id);
  if(!p) return false;
  const a = Buffer.from(hashAnswer(id, answer)), b = Buffer.from(p.hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function list(){ return data.puzzles.map(p => ({ id:p.id, file:p.file, title:p.title, level:p.level, cipher:p.cipher })); }
module.exports = { get, verify, list, all: data.puzzles, norm };
