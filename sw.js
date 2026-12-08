// sw.js — Fut Amigos (PWA de verdade)
// Cache versionado só do app (HTML/CSS/JS). Mídia (escudos, estádios, sons:
// ~209 MB) NUNCA entra no cache — ela continua vindo da rede.
const CACHE = 'fut-amigos-v3'; // AUMENTAR A CADA PUBLICAÇÃO — sem isso o celular continua servindo os arquivos velhos do cache (foi o que travou o ranking e o painel em 2026-12-08).
const APP_SHELL = [
  './',
  './index.html',
  './admin.html',
  './calendario.html',
  './dashboard.html',
  './escalacao.html',
  './mercado.html',
  './partida.html',
  './pelada.html',
  './perfil.html',
  './ranking.html',
  './css/style.css',
  './js/firebase-config.js',
  './js/auth.js',
  './js/admin.js',
  './js/calendario.js',
  './js/dashboard.js',
  './js/escalacao.js',
  './js/lendas.js',
  './js/matchEngine.js',
  './js/mercado.js',
  './js/midia.js',
  './js/motor.js',
  './js/olheiro.js',
  './js/pelada.js',
  './js/perfil.js',
  './js/ranking.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Só o app shell: mesma origem, sem mídia e sem Firebase/Google.
  const ehApp = url.origin === self.location.origin
    && !url.pathname.match(/\.(png|jpg|jpeg|webp|mp3|wav|ogg)$/i)
    && !url.pathname.includes('/esculdos/')
    && !url.pathname.includes('/estadios/')
    && !url.pathname.includes('/sounds/');
  if (!ehApp || event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const rede = fetch(event.request).then((res) => {
        if (res && res.ok) {
          const copia = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copia));
        }
        return res;
      }).catch(() => cached);
      return cached || rede;
    })
  );
});
