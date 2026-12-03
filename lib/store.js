/* Camada de persistência. Três backends com a MESMA interface:
   - UpstashStore (produção Vercel: Upstash Redis via REST, integração do Marketplace)
   - FileStore    (desenvolvimento local, arquivo JSON)
   - MemoryStore  (testes)
   Interface: get/set/del, incr, addUnique (conjunto), push/range/len (lista append-only). */
const fs = require('fs');
const path = require('path');

class MemoryStore {
  constructor(){ this.kv = new Map(); this.lists = new Map(); this.sets = new Map(); this.exp = new Map(); }
  _alive(k){ const e = this.exp.get(k); if(e && e < Date.now()){ this.kv.delete(k); this.exp.delete(k); return false; } return true; }
  async get(k){ return this._alive(k) && this.kv.has(k) ? JSON.parse(this.kv.get(k)) : null; }
  async set(k, v, opts){ this.kv.set(k, JSON.stringify(v)); if(opts && opts.ttl) this.exp.set(k, Date.now()+opts.ttl*1000); else this.exp.delete(k); }
  async del(k){ this.kv.delete(k); this.lists.delete(k); this.sets.delete(k); this.exp.delete(k); }
  async incr(k, ttl){
    this._alive(k);
    const n = (this.kv.has(k) ? JSON.parse(this.kv.get(k)) : 0) + 1;
    this.kv.set(k, JSON.stringify(n));
    if(n === 1 && ttl) this.exp.set(k, Date.now()+ttl*1000);
    return n;
  }
  async addUnique(k, m){ let s = this.sets.get(k); if(!s){ s = new Set(); this.sets.set(k, s); } if(s.has(m)) return false; s.add(m); return true; }
  async push(k, v){ let l = this.lists.get(k); if(!l){ l = []; this.lists.set(k, l); } l.push(JSON.stringify(v)); return l.length; }
  async range(k, start){ const l = this.lists.get(k) || []; return l.slice(start).map(x=>JSON.parse(x)); }
  async len(k){ return (this.lists.get(k) || []).length; }
}

class FileStore extends MemoryStore {
  constructor(file){
    super(); this.file = file; this._t = null;
    try{
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.kv = new Map(Object.entries(d.kv||{})); this.lists = new Map(Object.entries(d.lists||{}));
      this.sets = new Map(Object.entries(d.sets||{}).map(([k,v])=>[k,new Set(v)])); this.exp = new Map(Object.entries(d.exp||{}));
    }catch(e){ /* arquivo novo */ }
  }
  _flush(){
    clearTimeout(this._t);
    this._t = setTimeout(()=>{
      const d = { kv:Object.fromEntries(this.kv), lists:Object.fromEntries(this.lists), sets:Object.fromEntries([...this.sets].map(([k,v])=>[k,[...v]])), exp:Object.fromEntries(this.exp) };
      fs.mkdirSync(path.dirname(this.file), { recursive:true });
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(d)); fs.renameSync(this.file + '.tmp', this.file);
    }, 50);
  }
  async set(...a){ await super.set(...a); this._flush(); }
  async del(...a){ await super.del(...a); this._flush(); }
  async incr(...a){ const r = await super.incr(...a); this._flush(); return r; }
  async addUnique(...a){ const r = await super.addUnique(...a); this._flush(); return r; }
  async push(...a){ const r = await super.push(...a); this._flush(); return r; }
}

class UpstashStore {
  constructor(url, token, fetchImpl){ this.url = url.replace(/\/$/, ''); this.token = token; this.f = fetchImpl || fetch; }
  async cmd(args){
    const res = await this.f(this.url, { method:'POST', headers:{ Authorization:'Bearer '+this.token, 'Content-Type':'application/json' }, body: JSON.stringify(args) });
    if(!res.ok) throw new Error('store status ' + res.status);
    const j = await res.json();
    if(j.error) throw new Error('store: ' + j.error);
    return j.result;
  }
  async get(k){ const r = await this.cmd(['GET', k]); return r == null ? null : JSON.parse(r); }
  async set(k, v, opts){ const a = ['SET', k, JSON.stringify(v)]; if(opts && opts.ttl) a.push('EX', String(opts.ttl)); await this.cmd(a); }
  async del(k){ await this.cmd(['DEL', k]); }
  async incr(k, ttl){ const n = await this.cmd(['INCR', k]); if(n === 1 && ttl) await this.cmd(['EXPIRE', k, String(ttl)]); return n; }
  async addUnique(k, m){ return (await this.cmd(['SADD', k, m])) === 1; }
  async push(k, v){ return this.cmd(['RPUSH', k, JSON.stringify(v)]); }
  async range(k, start){ const r = await this.cmd(['LRANGE', k, String(start), '-1']); return (r||[]).map(x=>JSON.parse(x)); }
  async len(k){ return this.cmd(['LLEN', k]); }
}

let singleton = null;
function getStore(){
  if(singleton) return singleton;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if(url && token) singleton = new UpstashStore(url, token);
  else if(process.env.VERCEL){
    throw new Error('Banco não configurado: conecte o Upstash Redis (Vercel → Storage) ou defina UPSTASH_REDIS_REST_URL/TOKEN.');
  }
  else singleton = new FileStore(process.env.ECI_DATA_FILE || path.join(process.cwd(), '.data', 'store.json'));
  return singleton;
}
function setStore(s){ singleton = s; }
module.exports = { MemoryStore, FileStore, UpstashStore, getStore, setStore };
