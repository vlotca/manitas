// Service worker: instalar la app, abrirla sin conexión y recibir avisos.
const CACHE = 'manitas-v3'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put(req, copy))
        return res
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./')))
  )
})

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data.json()
  } catch {
    d = { title: 'Manitas', body: e.data?.text() }
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'Manitas', {
      body: d.body || '',
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      data: { url: d.url || '#/' },
      tag: d.url,
      renotify: true,
    })
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL('./' + (e.notification.data?.url || ''), self.registration.scope).href
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const w = list.find((c) => c.url.startsWith(self.registration.scope))
      if (w) return w.navigate(url).then((c) => (c || w).focus())
      return self.clients.openWindow(url)
    })
  )
})
