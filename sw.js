const cacheName = 'quality-library-shell-academy-ai-1';
const shell = ['./','./index.html','./?vista=scrivania','./?vista=biblioteca','./?vista=schede-rapide','./?vista=raccolte','./?vista=academy','./?vista=backup','./views.mjs?v=sections-1','./glass.mjs?v=1','./appearance.mjs?v=category-columns-1','./library.css?v=academy-ai-1','./library.mjs?v=academy-ai-1','./workspace.mjs?v=espanol360-4','./academy-ai.mjs?v=1','./academy-ai-client.mjs?v=1','./prototype.mjs','./prototype.mjs?v=reader-dock-1','./manifest.webmanifest','./library-icon.svg',"./espanol360/engine.mjs","./espanol360/ui.mjs","./espanol360/import.mjs","./espanol360/sync.mjs","./espanol360/merge.mjs","./espanol360/dele.mjs","./espanol360/lezioni.json","./espanol360/esercizi.json","./espanol360/vocaboli.json","./espanol360/grammatica.json","./espanol360/romanzo.json","./espanol360/verbos.json"];
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('quality-library-shell-') && key !== cacheName).map(key => caches.delete(key)))).then(()=>self.clients.claim())
));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization') ||
      !shell.some(path => new URL(path, self.registration.scope).href === request.url)) return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()));
});
