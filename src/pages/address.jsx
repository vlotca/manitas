import { useEffect, useRef, useState } from 'react'
import { sugerencias } from '../lib/geo'
import { ZoneSelect } from './auth'
import { ZONAS, zonaPorCP, nombreZona } from '../config'

export const textoDireccion = (d) =>
  !d ? '' : d.manual ? d.address : `${d.calle} ${d.numero}${d.piso ? ', ' + d.piso : ''}, ${[d.cp, d.town].filter(Boolean).join(' ')}`
// Calle y localidad sin número ni piso (lo que ve un profesional no verificado antes de aceptar)
export const textoAprox = (d) =>
  !d ? '' : d.manual ? [d.town, nombreZona(d.zone)].filter(Boolean).join(', ') : `${d.calle}, ${[d.cp, d.town].filter(Boolean).join(' ')}`
// Datos de una dirección guardada → lo que necesita la solicitud
export const direccionDe = (d) => (d && (d.manual ? d.address && d.zone : d.calle && d.numero && d.zone) ? { address: textoDireccion(d), aprox: textoAprox(d), zone: d.zone, town: d.town || '', data: d } : null)

// Dirección con autocompletado: se escribe, se elige la calle de la lista y se añade número y piso.
// initial: dirección guardada (perfil). onChange({ address, zone, town, data }) cuando está completa, o null.
export function AddressPicker({ initial, onChange, required = true, nota = 'Solo la ven los profesionales a los que llega tu solicitud.' }) {
  const ini = initial && !initial.manual && initial.calle ? { ...initial, zone: ZONAS.some((z) => z.id === initial.zone) ? initial.zone : zonaPorCP(initial.cp) } : null
  const [sel, setSel] = useState(ini)
  const [editando, setEditando] = useState(false)
  const [q, setQ] = useState('')
  const [list, setList] = useState([])
  const [buscando, setBuscando] = useState(false)
  const [fallo, setFallo] = useState(false)
  const [manual, setManual] = useState(!!initial?.manual)
  const [m, setM] = useState(initial?.manual ? { address: initial.address, zone: initial.zone } : { address: '', zone: '' })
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
    onChange(manual ? direccionDe({ manual: true, ...m }) : direccionDe(sel))
  }, [sel, manual, m]) // eslint-disable-line

  if (manual)
    return (
      <>
        <label>Dirección completa
          <input value={m.address} onChange={(e) => setM({ ...m, address: e.target.value })} required={required} minLength={5} maxLength={200} placeholder="Calle, número, piso, puerta, código postal y localidad" />
        </label>
        <label>Provincia<ZoneSelect value={m.zone} onChange={(zone) => setM({ ...m, zone })} required={required} /></label>
        <button type="button" className="link" onClick={() => setManual(false)}>Buscar la dirección en el mapa</button>
      </>
    )

  if (sel && !editando && sel.numero?.trim() && sel.zone)
    return (
      <div className="field">
        <span className="field-label">Dirección</span>
        <div className="addr-sel">
          <div className="grow">
            <b>{sel.calle} {sel.numero}{sel.piso ? ', ' + sel.piso : ''}</b>
            <div className="small muted">{[sel.cp, sel.town].filter(Boolean).join(' ')}{sel.zone && sel.zone !== sel.town ? ' · ' + sel.zone : ''}</div>
          </div>
          <button type="button" className="link" onClick={() => setEditando(true)}>Editar</button>
        </div>
        {nota && <small className="muted">{nota}</small>}
      </div>
    )

  if (sel)
    return (
      <div className="field">
        <span className="field-label">Dirección</span>
        <div className="addr-sel col">
          <div className="row">
            <div className="grow">
              <b>{sel.calle}</b>
              <div className="small muted">{[sel.cp, sel.town].filter(Boolean).join(' ')}{sel.zone && sel.zone !== sel.town ? ' · ' + sel.zone : ''}</div>
            </div>
            <button type="button" className="link" onClick={() => { setSel(null); setQ('') }}>Cambiar calle</button>
          </div>
          <div className="row">
            <label className="grow">Número
              <input value={sel.numero} onChange={(e) => setSel({ ...sel, numero: e.target.value })} required maxLength={10} inputMode="text" placeholder="Ej.: 22" autoFocus={!sel.numero} />
            </label>
            <label className="grow">Piso y puerta
              <input value={sel.piso || ''} onChange={(e) => setSel({ ...sel, piso: e.target.value })} maxLength={40} placeholder="Ej.: 3º B (opcional)" />
            </label>
          </div>
          {!sel.zone && <label>Provincia<ZoneSelect value="" onChange={(zone) => setSel({ ...sel, zone })} required /></label>}
          {sel.numero?.trim() && sel.zone && <button type="button" className="btn sm primary" onClick={() => setEditando(false)}>Listo</button>}
        </div>
        {nota && <small className="muted">{nota}</small>}
      </div>
    )

  return (
    <div className="field">
      <span className="field-label">Dirección</span>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Empieza a escribir tu calle y localidad…" autoComplete="off" />
      {/* Campo oculto para que el formulario no se envíe sin elegir dirección */}
      {required && <input tabIndex={-1} className="req-hidden" value="" onChange={() => {}} required onInvalid={(e) => e.target.setCustomValidity('Elige tu dirección de la lista')} />}
      {buscando && <small className="muted">Buscando…</small>}
      {list.length > 0 && (
        <div className="addr-list">
          {list.map((d, i) => (
            <button type="button" key={i} onClick={() => { setSel({ ...d, piso: '' }); setEditando(true) }}>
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
