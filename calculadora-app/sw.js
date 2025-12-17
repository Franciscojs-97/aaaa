// Define os ficheiros que queremos guardar em cache
const CACHE_NAME = 'calculadora-horas-cache-v1';
const urlsToCache = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './icon-512x512.png'
];

// Evento de Instalação: guarda os ficheiros em cache
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Cache aberto');
        return cache.addAll(urlsToCache);
      })
  );
});

// Evento de Fetch: serve os ficheiros a partir do cache se estiver offline
self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        // Se encontrarmos no cache, retornamos o ficheiro guardado
        if (response) {
          return response;
        }
        // Se não, continuamos com a requisição normal à rede
        return fetch(event.request);
      })
  );
});