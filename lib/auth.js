/* Autenticação: senha com scrypt (salt por usuário), sessões revogáveis, tokens assinados HMAC-SHA256,
   limitação de tentativas. Sem dependências externas (só node:crypto). */
const crypto = require('crypto');

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const SESSION_TTL = 30 * 24 * 3600;        // 30 dias
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

let devSecret = null;
function secret(){
  const s = process.env.SESSION_SECRET;
  if(s && s.length >= 32) return s;
  if(process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production'){
    throw new Error('SESSION_SECRET ausente ou curto demais (mín. 32 caracteres).');
  }
  if(!devSecret){ devSecret = crypto.randomBytes(32).toString('hex'); console.warn('[auth] SESSION_SECRET não definido — usando segredo efêmero de desenvolvimento.'); }
  return devSecret;
}

const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => Buffer.from(s, 'base64url');

function validateUsername(u){ return typeof u === 'string' && USERNAME_RE.test(u); }
function validatePassword(p){
  if(typeof p !== 'string') return 'senha inválida';
  if(p.length < 8) return 'a senha precisa ter pelo menos 8 caracteres';
  if(p.length > 128) return 'senha longa demais';
  return null;
}

function hashPassword(password){
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(password, salt, SCRYPT.keylen, { N:SCRYPT.N, r:SCRYPT.r, p:SCRYPT.p });
  return 'scrypt$' + SCRYPT.N + '$' + b64u(salt) + '$' + b64u(h);
}
function verifyPassword(password, stored){
  try{
    const [alg, N, saltB, hashB] = String(stored).split('$');
    if(alg !== 'scrypt') return false;
    const expected = unb64u(hashB);
    const h = crypto.scryptSync(password, unb64u(saltB), expected.length, { N:Number(N), r:SCRYPT.r, p:SCRYPT.p });
    return crypto.timingSafeEqual(h, expected);
  }catch(e){ return false; }
}

function sign(payload){
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return 'v1.' + body + '.' + sig;
}
function verifyToken(token){
  if(typeof token !== 'string') return null;
  const parts = token.split('.');
  if(parts.length !== 3 || parts[0] !== 'v1') return null;
  const expect = crypto.createHmac('sha256', secret()).update(parts[1]).digest();
  let got; try{ got = unb64u(parts[2]); }catch(e){ return null; }
  if(got.length !== expect.length || !crypto.timingSafeEqual(got, expect)) return null;
  try{
    const p = JSON.parse(unb64u(parts[1]).toString('utf8'));
    if(!p.exp || p.exp < Math.floor(Date.now()/1000)) return null;
    return p;
  }catch(e){ return null; }
}

async function createSession(store, uid, meta){
  const sid = crypto.randomBytes(12).toString('hex');
  const now = Math.floor(Date.now()/1000);
  const rec = { sid, uid, created: now, exp: now + SESSION_TTL, device: String(meta && meta.device || '').slice(0, 60) };
  await store.set('sess:' + sid, rec, { ttl: SESSION_TTL });
  const idx = (await store.get('sessidx:' + uid)) || [];
  idx.push(sid);
  await store.set('sessidx:' + uid, idx.slice(-20));
  return { token: sign({ uid, sid, exp: rec.exp }), session: rec };
}
/** valida o token E confere se a sessão ainda existe (logout/revogação funcionam) */
async function authenticate(store, req){
  const h = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  const m = /^Bearer (.+)$/.exec(h);
  if(!m) return null;
  const p = verifyToken(m[1]);
  if(!p) return null;
  const rec = await store.get('sess:' + p.sid);
  if(!rec || rec.uid !== p.uid) return null;
  const user = await store.get('user:' + p.uid);
  if(!user) return null;
  return { user, session: rec };
}
async function revokeSession(store, sid, uid){
  await store.del('sess:' + sid);
  const idx = ((await store.get('sessidx:' + uid)) || []).filter(x => x !== sid);
  await store.set('sessidx:' + uid, idx);
}
async function revokeAll(store, uid){
  const idx = (await store.get('sessidx:' + uid)) || [];
  for(const sid of idx) await store.del('sess:' + sid);
  await store.del('sessidx:' + uid);
}

/** limita tentativas: `max` por `windowSec`, por chave (ip, usuário...) */
async function rateLimit(store, key, max, windowSec){
  const n = await store.incr('rl:' + key, windowSec);
  return n <= max;
}

function newId(){ return crypto.randomBytes(9).toString('hex'); }

module.exports = { validateUsername, validatePassword, hashPassword, verifyPassword, sign, verifyToken, createSession, authenticate, revokeSession, revokeAll, rateLimit, newId, SESSION_TTL };
