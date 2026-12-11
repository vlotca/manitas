import { api } from '../api'
import { VAPID_PUBLIC_KEY } from '../config'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

function b64ToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4)
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

async function subscribe() {
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) })
  await api.savePush(sub)
}

// Pide permiso y activa los avisos en este móvil
export async function enablePush() {
  if (!pushSupported()) throw new Error(isIOS() ? 'En iPhone, primero añade la app a la pantalla de inicio y ábrela desde ahí.' : 'Este navegador no admite avisos.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Has bloqueado los avisos. Actívalos en los ajustes del navegador para esta web.')
  await subscribe()
}

// Al entrar: si ya dio permiso, renovar la suscripción en silencio
export async function refreshPush() {
  try {
    if (pushSupported() && Notification.permission === 'granted') await subscribe()
  } catch {
    /* sin avisos en este dispositivo */
  }
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (sub) {
    await api.removePush(sub.endpoint).catch(() => {})
    await sub.unsubscribe()
  }
}

export async function pushActive() {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  const reg = await navigator.serviceWorker.getRegistration()
  return !!(await reg?.pushManager.getSubscription())
}
