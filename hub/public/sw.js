// Service worker: shows pushes and opens the right space on tap.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Silo', body: event.data && event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Silo', {
      body: data.body || '',
      tag: data.tag,
      renotify: true,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: data.url || '/', space: data.space, pkg: data.pkg },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url = '/', space, pkg } = event.notification.data || {};
  const target = new URL(url, self.location.origin);
  if (pkg) target.hash = `space=${encodeURIComponent(space)}&open=${encodeURIComponent(pkg)}`;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) {
        if (new URL(w.url).origin === target.origin) {
          await w.focus();
          return w.navigate(target.href);
        }
      }
      return self.clients.openWindow(target.href);
    })(),
  );
});
