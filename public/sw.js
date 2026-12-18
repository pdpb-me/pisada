// Pisada service worker. It makes the app installable, and deliberately
// caches nothing: every open loads the latest version from GitHub Pages.
// (The app needs the internet anyway to read and save your logs.)
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {
  // No respondWith: the browser handles every request normally
})

// Reminders (see src/lib/nudges.ts): the sender's message arrives here even when the app
// is closed, and is shown as a notification. A newer one of the same kind replaces the old.
self.addEventListener('push', (event) => {
  let nudge = {}
  try {
    nudge = event.data ? event.data.json() : {}
  } catch {
    // not ours: show the plain one below
  }
  event.waitUntil(
    self.registration.showNotification(nudge.title || 'Pisada', {
      body: nudge.body || '',
      tag: `pisada-${nudge.kind || 'note'}`,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-monochrome-512.png',
    }),
  )
})

// A tap opens Pisada (at Today), or brings it to the front if it is already open
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url.startsWith(self.registration.scope) && !w.url.includes('/demo/'))
      return open ? open.focus() : self.clients.openWindow(self.registration.scope)
    }),
  )
})
