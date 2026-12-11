// Situar una dirección en una de las zonas amplias de Madrid.
// Usa el buscador de direcciones de OpenStreetMap (Nominatim). Uso bajo: 1 consulta por solicitud.
import { ZONAS } from '../config.js'

const SOL = { lat: 40.4168, lon: -3.7038 }
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// Zona por municipio (ejemplos de config) o, si no está, por rumbo y distancia desde la Puerta del Sol
export function zonaDe(lat, lon, municipio) {
  const m = norm(municipio)
  if (m === 'madrid') return 'Madrid capital'
  if (m) {
    const z = ZONAS.find((z) => z.ejemplos.split(',').some((e) => norm(e) && (m.includes(norm(e)) || norm(e).includes(m))))
    if (z && z.id !== 'Madrid capital') return z.id
  }
  const dy = (lat - SOL.lat) * 111
  const dx = (lon - SOL.lon) * 84.6
  const km = Math.hypot(dx, dy)
  const rumbo = (Math.atan2(dx, dy) * 180) / Math.PI + 360
  const b = rumbo % 360
  if (km < 6) return 'Madrid capital'
  if (b >= 290 && b < 345) return km > 22 ? 'Sierra' : 'Zona Oeste'
  if (b >= 345 || b < 45) return km > 45 ? 'Sierra' : 'Zona Norte'
  if (b < 110) return 'Zona Este'
  if (b < 165) return 'Zona Sureste'
  if (b < 245) return 'Zona Sur'
  return 'Zona Oeste'
}

async function buscar(q) {
  const u = new URL('https://nominatim.openstreetmap.org/search')
  u.search = new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '1', countrycodes: 'es', 'accept-language': 'es', viewbox: '-4.6,41.2,-3.0,39.8', bounded: '1' })
  const r = await fetch(u)
  if (!r.ok) throw new Error('geo ' + r.status)
  return (await r.json())[0]
}

// Devuelve { zone, town } o null si no se encuentra
export async function situar(direccion) {
  const base = direccion
    .replace(/\bc\/\s*/gi, 'Calle ')
    .replace(/\bav(da)?\.?\s+/gi, 'Avenida ')
    .replace(/\bpza\.?\s+|\bpl\.\s*/gi, 'Plaza ')
    .replace(/\bctra\.?\s+/gi, 'Carretera ')
    .replace(/\bpº\s*/gi, 'Paseo ')
  const limpia = base
    .replace(/\b(\d+)\s*[ºª°]\s*[a-z]?\b/gi, ' ')
    .replace(/\b(piso|puerta|planta|bajo|esc(alera)?|portal|izq(da)?|dcha|derecha|izquierda)\b\.?\s*\w*/gi, ' ')
    .replace(/\s+/g, ' ')
  const cp = (direccion.match(/\b28\d{3}\b/) || [])[0]
  const partes = limpia.split(',').map((x) => x.trim()).filter(Boolean)
  const localidad = partes.length > 1 ? partes[partes.length - 1].replace(/\b\d{5}\b/, '').trim() : ''
  const intentos = [base, limpia, limpia.replace(/\b\d{5}\b/, ''), cp && [cp, localidad].filter(Boolean).join(' '), localidad]
  let hit = null
  for (const q of [...new Set(intentos.filter((x) => x && x.trim().length > 2))]) {
    try {
      hit = await buscar(q + ', Comunidad de Madrid')
    } catch {
      return null
    }
    if (hit) break
  }
  if (!hit) return null
  const a = hit.address || {}
  const town = a.city || a.town || a.village || a.municipality || ''
  return { zone: zonaDe(+hit.lat, +hit.lon, town), town }
}
