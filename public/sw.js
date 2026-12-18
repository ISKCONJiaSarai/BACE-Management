// Service Worker for ISKCON BACE Jia Sarai — Android & Desktop Notifications

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { title: 'BACE Notification', body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'ISKCON BACE Jia Sarai';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/icon-192.png',
    tag: payload.tag || ('bace_' + Date.now()),
    vibrate: [180, 90, 180],
    data: {
      link: payload.link || '#/notifications',
      id: payload.id || ''
    }
  };

  event.waitUntil(Promise.all([self.registration.showNotification(title, options),
    self.clients.matchAll({type:'window',includeUncontrolled:true}).then(tabs=>tabs.forEach(tab=>tab.postMessage({type:'BACE_NOTIF_REFRESH'})))]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetHash = (event.notification.data && event.notification.data.link) || '#/notifications';
  const targetUrl = new URL('/' + (targetHash.startsWith('#') ? targetHash : '#' + targetHash), self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'BACE_NOTIF_CLICK', link: targetHash, id: event.notification.data?.id || '' });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
