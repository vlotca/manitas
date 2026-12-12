// Service worker: instalar la app, abrirla sin conexión y recibir avisos.
const CACHE = 'manitas-v5'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './logo.svg']
self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}))
})
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
)
const guardar = (req, res) => {
  if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
  return res
}
self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin) return
  // Archivos con huella (assets/…): nunca cambian, se sirven del móvil al instante
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => guardar(req, res))))
    return
  }
  // Página e iconos: se intenta la red, pero con mala cobertura a los 3 s se abre la copia guardada
  e.respondWith(
    new Promise((resolve) => {
      let hecho = false
      const copia = () => caches.match(req).then((r) => r || caches.match('./'))
      const t = setTimeout(() => copia().then((r) => { if (r && !hecho) { hecho = true; resolve(r) } }), 3000)
      fetch(req)
        .then((res) => { clearTimeout(t); guardar(req, res); if (!hecho) { hecho = true; resolve(res) } })
        .catch(() => { clearTimeout(t); copia().then((r) => { if (!hecho) { hecho = true; resolve(r || Response.error()) } }) })
    })
  )
})

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data.json()
  } catch {
    d = { title: 'Socorrón', body: e.data?.text() }
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'Socorrón', {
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
