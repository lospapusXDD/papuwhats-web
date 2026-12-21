const CACHE_NAME = 'papuwhats-cache-v3';

self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});

// Notificaciones push del servidor (llegan aunque la app esté cerrada)
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  const title = String(data.title || 'PapuWhats').slice(0, 80);
  const body = String(data.body || 'Tienes un mensaje nuevo').slice(0, 160);
  const tag = String(data.tag || 'papuwhats').slice(0, 80);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      // Si la app está abierta y a la vista, ella misma avisa: no repetir
      if (list.some((c) => c.visibilityState === 'visible' && c.focused)) return;
      return self.registration.showNotification(title, {
        body,
        tag,
        renotify: true,
        icon: './icon-192.png',
        badge: './icon-192.png',
        data: { chat: typeof data.chat === 'string' ? data.chat.slice(0, 80) : '' },
      });
    })
  );
});

// Al pulsar una notificación en Android o PC, enfocar la app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('./');
      }
    })
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || e.request.url.startsWith('chrome-extension')) return;
  e.respondWith(
    fetch(e.request).catch(() => caches.match(e.request))
  );
});
