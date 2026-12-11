import { useEffect, useRef, useState, useCallback, createContext, useContext } from 'react'
import { api } from './api'

// ─── Sesión ───
export const SessionCtx = createContext(null)
export const useSession = () => useContext(SessionCtx)

// ─── Router por hash (#/ruta), funciona en cualquier hosting estático ───
export function useRoute() {
  const get = () => (location.hash.slice(1) || '/').split('?')
  const [r, setR] = useState(get)
  useEffect(() => {
    const f = () => {
      setR(get())
      window.scrollTo(0, 0)
    }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return { path: r[0], query: new URLSearchParams(r[1] || '') }
}
export const go = (p) => (location.hash = p)

// Carga asíncrona con recarga periódica opcional
export function useLoad(fn, deps = [], every = 0) {
  const [state, set] = useState({ data: null, loading: true, error: null })
  const fnRef = useRef(fn)
  fnRef.current = fn
  const reload = useCallback(async () => {
    try {
      const data = await fnRef.current()
      set({ data, loading: false, error: null })
    } catch (e) {
      set((s) => ({ ...s, loading: false, error: e.message }))
    }
  }, [])
  useEffect(() => {
    set((s) => ({ ...s, loading: true }))
    reload()
    if (!every) return
    const t = setInterval(reload, every)
    return () => clearInterval(t)
  }, deps) // eslint-disable-line
  return { ...state, reload }
}

export function Header({ title, back }) {
  return (
    <header className="top">
      {back && (
        <button className="back" onClick={() => (history.length > 1 ? history.back() : go('/'))} aria-label="Volver">
          ‹
        </button>
      )}
      <h1>{title}</h1>
    </header>
  )
}

export function Stars({ value, count, size }) {
  if (value == null) return <span className="muted small">Sin valoraciones</span>
  return (
    <span className={'stars ' + (size || '')}>
      {'★'.repeat(Math.round(value))}
      <span className="off">{'★'.repeat(5 - Math.round(value))}</span>
      <span className="muted small"> {value.toFixed(1)}{count != null ? ` (${count})` : ''}</span>
    </span>
  )
}

export function StarInput({ value, onChange }) {
  return (
    <div className="starinput">
      {[1, 2, 3, 4, 5].map((n) => (
        <button type="button" key={n} className={n <= value ? 'on' : ''} onClick={() => onChange(n)}>
          ★
        </button>
      ))}
    </div>
  )
}

const ESTADOS = {
  pendiente: ['Pendiente', 'amber'],
  abierta: ['Buscando profesional', 'red'],
  aceptado: ['Aceptado', 'green'],
  rechazado: ['Rechazado', 'grey'],
  terminado: ['Terminado', 'blue'],
  cancelado: ['Cancelado', 'grey'],
}
export const StatusBadge = ({ status }) => <span className={'badge ' + ESTADOS[status]?.[1]}>{ESTADOS[status]?.[0] || status}</span>

export function PhotoPicker({ photos, setPhotos, max = 6 }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function add(e) {
    const files = [...e.target.files].slice(0, max - photos.length)
    e.target.value = ''
    setBusy(true)
    setErr('')
    try {
      const urls = []
      for (const f of files) urls.push(await api.uploadPhoto(f))
      setPhotos([...photos, ...urls])
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }
  return (
    <div>
      <div className="photos">
        {photos.map((p, i) => (
          <div key={i} className="ph">
            <img src={p} alt="" />
            <button type="button" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        {photos.length < max && (
          <label className="ph add">
            {busy ? '…' : '📷 +'}
            <input type="file" accept="image/*" multiple onChange={add} hidden />
          </label>
        )}
      </div>
      {err && <p className="error">{err}</p>}
    </div>
  )
}

export function Gallery({ photos }) {
  const [open, setOpen] = useState(null)
  if (!photos?.length) return null
  return (
    <>
      <div className="photos">
        {photos.map((p, i) => (
          <div key={i} className="ph" onClick={() => setOpen(p)}>
            <img src={p} alt="" />
          </div>
        ))}
      </div>
      {open && (
        <div className="lightbox" onClick={() => setOpen(null)}>
          <img src={open} alt="" />
        </div>
      )}
    </>
  )
}

export const fecha = (iso) =>
  new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export const Loading = () => <p className="muted center pad">Cargando…</p>
