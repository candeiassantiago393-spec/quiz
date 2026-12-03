/* Service worker offline-first.
   Estratégia: stale-while-revalidate para tudo o que é da mesma origem.
   O que está em cache serve de imediato (essencial em túneis), e a rede
   atualiza silenciosamente em segundo plano para a próxima abertura. */

const VERSION = 'engquiz-v1.2.0';

const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/store.js',
  './js/srs.js',
  './js/bank.js',
  './js/ui.js',
  './js/quiz.js',
  './js/calc.js',
  './js/achievements.js',
  './data/index.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

/** Adiciona um a um para que um ficheiro em falta não aborte a instalação toda. */
async function addSafely(cache, urls) {
  await Promise.all(urls.map(async url => {
    try { await cache.add(new Request(url, { cache: 'reload' })); }
    catch (err) { console.warn('[sw] não foi possível pré-carregar', url, err.message); }
  }));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await addSafely(cache, CORE);

    // Os ficheiros de perguntas são descobertos a partir do índice,
    // para que acrescentar um tema novo não exija tocar neste ficheiro.
    try {
      const res = await fetch('./data/index.json', { cache: 'reload' });
      const index = await res.json();
      const files = (index.topics || []).map(t => `./data/${t.file}`);
      await addSafely(cache, files);
    } catch (err) {
      console.warn('[sw] índice de temas indisponível na instalação', err.message);
    }

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(staleWhileRevalidate(event));
});

async function staleWhileRevalidate(event) {
  const req = event.request;
  const cache = await caches.open(VERSION);
  const cached = await cache.match(req, { ignoreSearch: true });

  const fromNetwork = fetch(req).then(res => {
    if (res && res.ok && res.type !== 'opaque') cache.put(req, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);

  if (cached) {
    event.waitUntil(fromNetwork);
    return cached;
  }

  const res = await fromNetwork;
  if (res) return res;

  if (req.mode === 'navigate') {
    const shell = await cache.match('./index.html');
    if (shell) return shell;
  }
  return new Response('Sem ligação e sem cópia local deste recurso.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

self.addEventListener('message', event => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});
