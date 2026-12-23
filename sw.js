// Guarda uma cópia do robô no aparelho para ele funcionar sem internet.
// Com internet, busca sempre a versão mais nova; se ela demorar ou não vier, usa a cópia.
const CASA = 'casa-1', LETRAS = 'letras-1', FONTE = 'https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;600;700&display=swap';
const letras = async () => {
  const c = await caches.open(LETRAS), r = await fetch(FONTE); if (!r.ok) return;
  await c.put(FONTE, r.clone()); const u = [...new Set((await r.text()).match(/https:\/\/fonts\.gstatic\.com\/[^)'"\s]+/g) || [])];
  await Promise.all(u.map(async x => { if (!await c.match(x)) { const f = await fetch(x); if (f.ok) await c.put(x, f); } }));
};
const nova = async () => { const r = await fetch('/', { cache: 'no-cache' }); if (r.ok && !r.redirected) await (await caches.open(CASA)).put('/', r.clone()); return r; };
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(nova().then(r => { if (!r.ok) throw new Error('sem página'); })); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CASA && k !== LETRAS) await caches.delete(k); await self.clients.claim(); await letras().catch(() => {}); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate' && u.origin === location.origin && (u.pathname === '/' || u.pathname === '/index.html')) {
    const rede = nova(), copia = caches.match('/'); e.waitUntil(rede.catch(() => {}));
    e.respondWith((async () => {
      const c = await copia; if (!c) return rede;
      const espera = new Promise(ok => setTimeout(() => ok(null), 3500)), r = await Promise.race([rede.catch(() => null), espera]); return r && r.ok ? r : c;
    })());
  } else if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') e.respondWith(caches.match(e.request.url).then(c => c || fetch(e.request)));
});
