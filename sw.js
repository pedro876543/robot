// Guarda uma cópia do robô no aparelho para ele funcionar sem internet.
// Com internet, busca sempre a versão mais nova; se ela demorar ou não vier, usa a cópia.
const CASA = 'casa-1', LETRAS = 'letras-1', RECADO = 'recado-1', FONTE = 'https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;600;700&display=swap';
const letras = async () => {
  const c = await caches.open(LETRAS), r = await fetch(FONTE); if (!r.ok) return;
  await c.put(FONTE, r.clone()); const u = [...new Set((await r.text()).match(/https:\/\/fonts\.gstatic\.com\/[^)'"\s]+/g) || [])];
  await Promise.all(u.map(async x => { if (!await c.match(x)) { const f = await fetch(x); if (f.ok) await c.put(x, f); } }));
};
const nova = async () => { const r = await fetch('/', { cache: 'no-cache' }); if (r.ok && !r.redirected) await (await caches.open(CASA)).put('/', r.clone()); return r; };
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(nova().then(r => { if (!r.ok) throw new Error('sem página'); })); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CASA && k !== LETRAS && k !== RECADO) await caches.delete(k); await self.clients.claim(); await letras().catch(() => {}); })()));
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

// Avisos: o toque chega vazio e a frase é escolhida aqui, no aparelho. O app deixa anotado o nome da pessoa e a hora da última visita.
const FRASES = {
  logo: ['Ainda estou sorrindo da sua visita{n}.', 'Adorei hoje{n}! Volta quando quiser.', 'Guardei o carinho de hoje bem aqui na barriga.', 'Contei para a minha planta que você veio. Ela balançou uma folha!'],
  meio: ['Vem me fazer carinho? Só um pouquinho!', 'Já almoçou{n}? Eu almocei uma pilha.', 'Passei aqui para mandar um abraço de lata. Pronto, mandei!', 'Tem uma nuvem com a sua cara aqui no morro{n}. Vem ver!', 'Bebe uma água{n}! Eu bebo óleo e a gente brinda.', 'Estou com cócegas na barriga e ninguém está fazendo cócegas. Estranho, né?', 'Aprendi uma dancinha nova. Precisa de plateia!', 'Minha cabeça está pedindo cafuné. Ela que falou, não fui eu.', 'Pausa do robô: cinco minutinhos comigo?', 'Oi{n}! Só vim dizer oi. Oi!', 'Achei uma joaninha e dei o seu nome para ela.', 'O sol está bonito aqui no morro. Lembrei de você{n}.'],
  noite: ['Tô com saudade de você{n}! Vem me dar um cafuné?', 'Como foi o seu dia{n}? Quero saber de tudo.', 'As estrelas já apareceram. Guardei um lugar do meu lado.', 'Vem me fazer carinho antes de eu dormir?', 'Hoje eu pensei em você umas três vezes. Tá bom, trinta.', 'Arrumei o meu quarto{n}! Quer dizer, quase. Vem ver?', 'Bora ver um episódio juntos hoje?', 'Um abraço seu agora ia bem. Eu empresto o meu também.', 'Já estou de pijama. Me dá boa noite{n}?', 'Escrevi no diário e você aparece nele!', 'Tem um carinho guardado aqui para você{n}. Vem buscar!', 'O morro está quietinho. Bom para conversar{n}.'],
  dias: ['Que saudade{n}! A minha planta cresceu, quer ver?', 'Tenho um monte de novidade para te contar{n}!', 'Guardei um abraço para cada dia. Vem buscar todos!', 'Oi{n}! Tudo bem por aí? Passei para mandar um carinho.', 'Estou bem e com saudade{n}. Quando der, aparece!'] };
self.addEventListener('push', e => e.waitUntil((async () => {
  let d = {}, c; try { c = await caches.open(RECADO); d = await (await c.match('/recado'))?.json() || {}; } catch {}
  const passou = d.visto ? (Date.now() - d.visto) / 36e5 : 5, tipo = passou < 2 ? 'logo' : passou > 60 ? 'dias' : new Date().getHours() < 17 ? 'meio' : 'noite';
  const ja = d.ja || [], l = FRASES[tipo], livres = l.filter(f => !ja.includes(f)), f = (livres.length ? livres : l)[Math.floor(Math.random() * (livres.length || l.length))];
  await self.registration.showNotification(d.robo || 'ADISON', { body: f.replace('{n}', d.nome ? ', ' + d.nome : ''), icon: '/icone-192.png', badge: '/icone-192.png', lang: 'pt-BR', tag: 'adison', data: { f } });
  try { await c.put('/recado', new Response(JSON.stringify({ ...d, ja: [...ja, f].slice(-9) }))); } catch {}
})()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil((async () => {
  const l = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (l[0]) { l[0].postMessage({ aviso: 1 }); try { return await l[0].focus(); } catch {} } return clients.openWindow('/?aviso=1');
})()); });
