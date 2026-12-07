// Service worker do Licitador: abre sem internet (tela salva), recebe notificações e abre o link certo ao tocar.
const VERSAO = 'licitador-v2';
const BASE = ['/', '/app.js', '/offline.html', '/manifest.webmanifest', '/icones/icone-192.png', '/icones/badge-96.png',
  '/fontes/schibsted-grotesk-latin-400-normal.woff2', '/fontes/schibsted-grotesk-latin-600-normal.woff2', '/fontes/schibsted-grotesk-latin-800-normal.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSAO).then(c => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (r.mode === 'navigate') {
    // Páginas: sempre da rede; sem internet, a última versão salva (ou a tela "sem conexão").
    e.respondWith(fetch(r).then(res => { if (res.ok && u.pathname === '/') caches.open(VERSAO).then(c => c.put('/', res.clone())); return res; })
      .catch(() => caches.match(u.pathname === '/' ? '/' : r).then(x => x || caches.match('/offline.html'))));
    return;
  }
  if (/^\/(fontes|icones)\//.test(u.pathname) || u.pathname === '/app.js') {
    e.respondWith(caches.match(r).then(x => x || fetch(r).then(res => { if (res.ok) caches.open(VERSAO).then(c => c.put(r, res.clone())); return res; })));
  }
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { corpo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Licitador', {
    body: d.corpo || 'Há novidades para você.', icon: '/icones/icone-192.png', badge: '/icones/badge-96.png',
    tag: d.tag || 'licitador', renotify: true, data: { url: d.url || '/#oportunidades' }, lang: 'pt-BR',
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL(e.notification.data?.url || '/', location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if (c.url.startsWith(location.origin) && 'focus' in c) { c.navigate(alvo).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(alvo);
  }));
});
