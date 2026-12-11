// Direcciones de toda España con autocompletado. Usa Photon (Komoot), buscador basado en OpenStreetMap.
// La zona (provincia) sale del código postal.
import { zonaPorCP, ZONAS } from '../config.js'

const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const zonaPorNombre = (...n) => ZONAS.find((z) => n.some((x) => x && [norm(z.provincia), norm(z.id)].includes(norm(x).replace(/^provincia de /, ''))))?.id || ''

// Sugerencias de direcciones mientras se escribe (Photon de Komoot, basado en OpenStreetMap)
const ciudad = (p) => p.city || p.town || p.village || p.locality || p.county || ''
export async function sugerencias(q, signal) {
  const u = 'https://photon.komoot.io/api/?' + new URLSearchParams({ q, limit: '8', lang: 'default', bbox: '-18.4,27.5,4.5,44.0' })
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
    out.push({ calle, numero, cp: p.postcode || '', town, zone: zonaPorCP(p.postcode) || zonaPorNombre(p.county, p.state, town), barrio: p.district || '' })
  }
  return out.slice(0, 5)
}
