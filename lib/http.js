/* utilidades de handler Vercel */
const MAX_BODY = 64 * 1024;
async function readJson(req){
  if(req.body && typeof req.body === 'object') return req.body;   // Vercel já faz parse
  const chunks = []; let n = 0;
  for await (const c of req){ n += c.length; if(n > MAX_BODY) throw Object.assign(new Error('corpo grande demais'), { status: 413 }); chunks.push(c); }
  const raw = Buffer.concat(chunks).toString('utf8');
  if(!raw) return {};
  try{ return JSON.parse(raw); }catch(e){ throw Object.assign(new Error('JSON inválido'), { status: 400 }); }
}
function send(res, status, obj){
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
const ip = req => String((req.headers['x-forwarded-for'] || req.socket && req.socket.remoteAddress || 'x')).split(',')[0].trim();
/* CORS só para origens do app nativo (Capacitor) e as listadas em ECI_ALLOWED_ORIGINS; o site em si é same-origin */
function cors(req, res){
  const allowed = (process.env.ECI_ALLOWED_ORIGINS || 'https://localhost,capacitor://localhost,http://localhost').split(',').map(x => x.trim());
  const o = req.headers.origin;
  if(o && allowed.includes(o)){
    res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  }
}
function handler(fn){
  return async (req, res) => {
    try{
      cors(req, res);
      if(req.method === 'OPTIONS'){ res.statusCode = 204; return res.end(); }
      await fn(req, res);
    }catch(e){
      const status = e.status || 500;
      if(status >= 500) console.error('[api]', e && e.stack || e);
      send(res, status, { error: status >= 500 ? 'erro interno' : e.message });
    }
  };
}
module.exports = { readJson, send, ip, handler };
