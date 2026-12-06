const cacheName = 'quality-library-shell-sections-1';
const shell = ['./','./index.html','./?vista=scrivania','./?vista=biblioteca','./?vista=schede-rapide','./?vista=raccolte','./?vista=academy','./?vista=backup','./views.mjs?v=sections-1','./glass.mjs?v=1','./appearance.mjs?v=preferences-3','./library.css?v=sections-1','./library.mjs?v=sections-1','./workspace.mjs?v=academy-study-1','./prototype.mjs','./manifest.webmanifest','./library-icon.svg'];
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell))));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('quality-library-shell-') && key !== cacheName).map(key => caches.delete(key))))
));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization') ||
      !shell.some(path => new URL(path, self.registration.scope).href === request.url)) return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()));
});
