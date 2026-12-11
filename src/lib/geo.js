// Situar una dirección en una de las zonas amplias de Madrid.
// Usa Photon (Komoot), buscador de direcciones basado en OpenStreetMap, pensado para autocompletar.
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

// Sugerencias de direcciones mientras se escribe (Photon de Komoot, basado en OpenStreetMap)
const ciudad = (p) => p.city || p.town || p.village || p.locality || p.county || ''
export async function sugerencias(q, signal) {
  const u = 'https://photon.komoot.io/api/?' + new URLSearchParams({ q, limit: '8', lang: 'default', bbox: '-4.6,39.8,-3.0,41.2' })
  const r = await fetch(u, { signal })
  if (!r.ok) throw new Error('geo ' + r.status)
  const { features } = await r.json()
  const vistos = new Set()
  const out = []
  for (const f of features) {
    const p = f.properties
    const calle = p.street || (p.type === 'street' ? p.name : '')
    if (!calle) continue
    const town = ciudad(p)
    const numero = p.housenumber || ''
    const key = [calle, numero, p.postcode, town].join('|')
    if (vistos.has(key)) continue
    vistos.add(key)
    const [lon, lat] = f.geometry.coordinates
    out.push({ calle, numero, cp: p.postcode || '', town, zone: zonaDe(lat, lon, town), barrio: p.district || '' })
  }
  return out.slice(0, 5)
}
