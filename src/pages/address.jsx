import { useEffect, useRef, useState } from 'react'
import { sugerencias } from '../lib/geo'
import { ZoneSelect } from './auth'
import { ZONAS, zonaPorCP } from '../config'

const KEY = 'manitas_dir2'
const texto = (d) => `${d.calle} ${d.numero}${d.piso ? ', ' + d.piso : ''}, ${[d.cp, d.town].filter(Boolean).join(' ')}`

// Dirección con autocompletado: el cliente escribe, elige la calle de la lista y añade número y piso.
// Devuelve con onChange({ address, zone, town }) cuando está completa, o null.
export function AddressPicker({ onChange }) {
  const guardada = (() => {
    try {
      const d = JSON.parse(localStorage.getItem(KEY))
      if (d && !ZONAS.some((z) => z.id === d.zone)) d.zone = zonaPorCP(d.cp)
      return d
    } catch {
      return null
    }
  })()
  const [sel, setSel] = useState(guardada?.calle ? guardada : null)
  const [q, setQ] = useState('')
  const [list, setList] = useState([])
  const [buscando, setBuscando] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [manual, setManual] = useState(false)
  const [m, setM] = useState({ address: '', zone: '' })
  const ctrl = useRef(null)

  // Buscar mientras escribe (con pausa para no saturar)
  useEffect(() => {
    if (sel || manual || q.trim().length < 3) return setList([])
    const t = setTimeout(async () => {
      ctrl.current?.abort()
      ctrl.current = new AbortController()
      setBuscando(true)
      try {
        setList(await sugerencias(q.trim(), ctrl.current.signal))
        setFallo(false)
      } catch (e) {
        if (e.name !== 'AbortError') setFallo(true)
      }
      setBuscando(false)
    }, 400)
    return () => clearTimeout(t)
  }, [q, sel, manual])

  // Avisar al formulario
  useEffect(() => {
    if (manual) onChange(m.address.trim().length >= 5 && m.zone ? { address: m.address.trim(), zone: m.zone, town: '' } : null)
    else if (sel && sel.numero.trim() && sel.zone) {
      localStorage.setItem(KEY, JSON.stringify(sel))
      onChange({ address: texto(sel), zone: sel.zone, town: sel.town })
    } else onChange(null)
  }, [sel, manual, m]) // eslint-disable-line

  if (manual)
    return (
      <>
        <label>Dirección completa
          <input value={m.address} onChange={(e) => setM({ ...m, address: e.target.value })} required minLength={5} maxLength={200} placeholder="Calle, número, piso, puerta, código postal y localidad" />
        </label>
        <label>Provincia<ZoneSelect value={m.zone} onChange={(zone) => setM({ ...m, zone })} required /></label>
        <button type="button" className="link" onClick={() => setManual(false)}>Buscar la dirección en el mapa</button>
      </>
    )

  if (sel)
    return (
      <div className="field">
        <span className="field-label">Dirección</span>
        <div className="addr-sel">
          <div className="grow">
            <b>{sel.calle}</b>
            <div className="small muted">{[sel.cp, sel.town].filter(Boolean).join(' ')}{sel.zone && sel.zone !== sel.town ? ' · ' + sel.zone : ''}</div>
          </div>
          <button type="button" className="link" onClick={() => { setSel(null); setQ('') }}>Cambiar</button>
        </div>
        <div className="row">
          <label className="grow">Número
            <input value={sel.numero} onChange={(e) => setSel({ ...sel, numero: e.target.value })} required maxLength={10} inputMode="text" placeholder="Ej.: 22" />
          </label>
          <label className="grow">Piso y puerta
            <input value={sel.piso || ''} onChange={(e) => setSel({ ...sel, piso: e.target.value })} maxLength={40} placeholder="Ej.: 3º B (opcional)" />
          </label>
        </div>
        {!sel.zone && <label>Provincia<ZoneSelect value="" onChange={(zone) => setSel({ ...sel, zone })} required /></label>}
        <small className="muted">Solo la ven los profesionales a los que llega tu solicitud.</small>
      </div>
    )

  return (
    <div className="field">
      <span className="field-label">Dirección</span>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Empieza a escribir tu calle y localidad…" autoComplete="off" />
      {/* Campo oculto para que el formulario no se envíe sin elegir dirección */}
      <input tabIndex={-1} className="req-hidden" value="" onChange={() => {}} required onInvalid={(e) => e.target.setCustomValidity('Elige tu dirección de la lista')} />
      {buscando && <small className="muted">Buscando…</small>}
      {list.length > 0 && (
        <div className="addr-list">
          {list.map((d, i) => (
            <button type="button" key={i} onClick={() => setSel({ ...d, piso: '' })}>
              <b>{d.calle}{d.numero ? ' ' + d.numero : ''}</b>
              <span className="small muted">{[d.cp, d.town].filter(Boolean).join(' ')}{d.barrio && d.barrio !== d.town ? ' · ' + d.barrio : ''}</span>
            </button>
          ))}
        </div>
      )}
      {!buscando && q.trim().length >= 3 && list.length === 0 && !fallo && <small className="muted">Sin resultados. Prueba con el nombre de la calle y la localidad.</small>}
      {fallo && <small className="error">No se ha podido buscar la dirección.</small>}
      <button type="button" className="link" onClick={() => setManual(true)}>No encuentro mi dirección</button>
    </div>
  )
}
