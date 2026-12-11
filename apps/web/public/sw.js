/*
 * AskaPeer's service worker. Push notifications only.
 *
 * ⚠️ No fetch handler and no cache, on purpose. A worker that caches can go on serving an old
 * version of the app after a deploy. Add one only as a decision of its own.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // Fall through. ⚠️ Something must always be shown: iOS withdraws permission from an app
    // that receives a push and shows nothing.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'AskaPeer', {
      body: message.body || 'You have a new notification',
      tag: message.tag,
      icon: '/icons/icon-192.png',
      data: { url: message.url || '/activity' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/activity', self.location.origin);
  // Only ever a page of ours.
  const target = url.origin === self.location.origin ? url.href : self.location.origin;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open) {
        try {
          await open.focus();
          await open.navigate(target);
          return;
        } catch {
          // A window this worker does not control cannot be steered; open a new one.
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
