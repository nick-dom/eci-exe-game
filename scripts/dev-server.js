/* Servidor local: estáticos de public/ + funções de api/ (mesma lógica da Vercel). Uso: npm run dev */
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 3000);
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json', '.png':'image/png', '.woff2':'font/woff2', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml' };
const REWRITES = [[/^\/api\/auth\/(\w+)$/, '/api/auth', 'action'], [/^\/api\/ai\/line$/, '/api/ai', 'kind=line'], [/^\/api\/account\/(\w+)$/, '/api/account', 'action']];

function start(port){
  return new Promise(resolve => {
    const srv = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://localhost');
      let p = u.pathname;
      if(p.startsWith('/api/')){
        for(const [re, target, key] of REWRITES){ const m = re.exec(p); if(m){ p = target; u.search = key.includes('=') ? '?' + key : '?' + key + '=' + m[1]; break; } }
        const file = path.join(root, p + '.js');
        if(!file.startsWith(path.join(root, 'api')) || !fs.existsSync(file)){ res.statusCode = 404; return res.end('{"error":"não encontrado"}'); }
        req.url = p + u.search;
        return require(file)(req, res);
      }
      if(p === '/') p = '/index.html';
      const f = path.join(root, 'public', path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
      if(!f.startsWith(path.join(root, 'public')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.statusCode = 404; return res.end('404'); }
      res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream');
      if(p === '/sw.js') res.setHeader('Cache-Control', 'no-cache');
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(port, () => resolve(srv));
  });
}
if(require.main === module) start(PORT).then(() => console.log('ECI.EXE em http://localhost:' + PORT));
module.exports = { start };
