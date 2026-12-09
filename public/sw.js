/*
 * Service worker mínimo da ORKTO.
 * Objetivo único: mostrar uma tela clara quando o aparelho está sem internet.
 * Nunca guarda respostas da API, de login ou dos dados do usuário: só a tela offline.
 */
const CACHE = 'orkto-offline-v2';
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  // Só navegação de página. API, login, assets e qualquer outra coisa seguem direto para a rede.
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
});
