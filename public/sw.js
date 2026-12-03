/* ECI.EXE — service worker: funcionamento offline do jogo.
   O PROGRESSO NÃO MORA AQUI (fica em localStorage/IndexedDB), então trocar de versão nunca apaga save. */
const BUILD = 'eci-2026-12-03-2';           // troque a cada deploy
const CACHE = 'eci-static-' + BUILD;
const PRECACHE = [
  './', 'index.html', 'style.css', 'config.js', 'game.js', 'ai.js', 'settings.js', 'mobile.js', 'sync.js', 'terminal.js', 'pwa.js', 'data/puzzles.json',
  'manifest.webmanifest',
  'fonts/press-start-2p-latin-400-normal.woff2', 'fonts/share-tech-mono-latin-400-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png',
  'assets/hero-portrait.png', 'assets/east.png', 'assets/north-east.png', 'assets/north.png', 'assets/north-west.png',
  'assets/west.png', 'assets/south-west.png', 'assets/south.png', 'assets/south-east.png',
];

self.addEventListener('install', e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(PRECACHE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', e=>{
  e.waitUntil(
    caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('eci-static-') && k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});
self.addEventListener('fetch', e=>{
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin !== location.origin) return;           // nunca intercepta terceiros
  if(url.pathname.startsWith('/api/')) return;         // API: sempre rede (o cliente cuida do offline com fila de eventos)
  // estáticos: cache primeiro, atualiza em segundo plano (stale-while-revalidate)
  e.respondWith(
    caches.open(CACHE).then(async cache=>{
      const hit = await cache.match(req, { ignoreSearch:true });
      const net = fetch(req).then(res=>{ if(res && res.ok) cache.put(req, res.clone()); return res; }).catch(()=>null);
      return hit || (await net) || (req.mode==='navigate' ? cache.match('index.html') : Response.error());
    })
  );
});
