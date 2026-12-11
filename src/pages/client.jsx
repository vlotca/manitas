import { useState } from 'react'
import { api } from '../api'
import { CATEGORIAS, URGENCIA, PRECIO_URGENCIA, TEXTO_PRECIO_URGENCIA, conIva, catNombre, catIcono, lugar, zonasDe, nombreCompleto } from '../config'
import { Header, Stars, PhotoPicker, Gallery, useLoad, useSession, go, Loading, Avatar, Verified, PushCard, ReportBlock, FavButton } from '../ui'
import { ZoneSelect } from './auth'
import { JobRow } from './jobs'
import { situar } from '../lib/geo'

export function ClientHome() {
  const { me } = useSession()
  const jobs = useLoad(() => api.listMyJobs(), [], 15000)
  const activos = (jobs.data || []).filter((j) => ['pendiente', 'abierta', 'aceptado', 'caducada'].includes(j.status))
  const favs = useLoad(() => api.listFavorites(), [])
  return (
    <>
      <Header title={`Hola, ${me.name.split(' ')[0]}`} />
      <main>
        <PushCard text="Activa los avisos para enterarte cuando un profesional acepte o te escriba." />
        <button className="urgent-cta" onClick={() => go('/urgencia')}>
          <span className="big">🚨 URGENCIA</span>
          <span>Fuga, apagón, cerradura… Aviso a los profesionales cercanos disponibles ahora</span>
        </button>

        <h2>¿Qué necesitas?</h2>
        <div className="cats">
          {CATEGORIAS.map((c) => (
            <button key={c.id} className="cat" onClick={() => go(`/pros?cat=${c.id}`)}>
              <span className="ico">{c.icono}</span>
              {c.nombre}
            </button>
          ))}
        </div>

        {activos.length > 0 && (
          <>
            <h2>Tus trabajos en curso</h2>
            {activos.map((j) => <JobRow key={j.id} j={j} />)}
          </>
        )}

        {favs.data?.length > 0 && (
          <>
            <h2>⭐ Mis profesionales</h2>
            {favs.data.map((p) => (
              <ProCard key={p.id} p={p} action={<button className="btn sm primary" onClick={(e) => { e.stopPropagation(); go(`/nuevo/${p.id}`) }}>Pedir</button>} />
            ))}
          </>
        )}
      </main>
    </>
  )
}

export function ProList({ query }) {
  const { me } = useSession()
  const [cat, setCat] = useState(query.get('cat') || '')
  const [zone, setZone] = useState(me.role === 'pro' ? me.zone || '' : '')
  const pros = useLoad(() => api.listPros({ category: cat, zone }), [cat, zone])
  return (
    <>
      <Header title={cat ? catNombre(cat) : 'Profesionales'} back />
      <main>
        {cat && (
          <button className="btn primary" onClick={() => go(`/nuevo?cat=${cat}`)}>
            Pedir presupuesto a los 3 más cercanos
          </button>
        )}
        <p className="small muted center">o elige tú a un profesional concreto:</p>
        <div className="filters">
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todos los oficios</option>
            {CATEGORIAS.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
          <ZoneSelect value={zone} onChange={setZone} placeholder="Todas las zonas" />
        </div>
        {pros.loading && <Loading />}
        {pros.data?.length === 0 && <p className="muted center pad">No hay profesionales en esta zona todavía. Prueba otra zona o usa URGENCIA.</p>}
        {pros.data?.map((p) => <ProCard key={p.id} p={p} />)}
      </main>
    </>
  )
}

export function ProCard({ p, action }) {
  return (
    <div className="card pro" onClick={() => go(`/pro/${p.id}`)}>
      <Avatar p={p} />
      <div className="grow">
        <b>{nombreCompleto(p)}</b> <Verified p={p} />
        <div><Stars value={p.rating} count={p.reviews_count} /></div>
        <div className="small muted">📍 {zonasDe(p).join(", ")} · {p.trades.map(catIcono).join(' ')}</div>
      </div>
      {p.available && <span className="dot" title="Disponible" />}
      {action}
    </div>
  )
}

// Perfil de un profesional. También es la página pública que se comparte por WhatsApp (#/p/id), visible sin cuenta.
export function ProProfile({ id }) {
  const me = useSession()?.me
  const p = useLoad(() => api.getProfile(id), [id])
  const reviews = useLoad(() => api.listReviews(id), [id])
  if (!p.data) return <><Header title="" back={!!me} />{p.loading ? <Loading /> : <p className="pad">No encontrado</p>}</>
  const x = p.data
  const mine = me?.id === x.id
  const link = `${location.origin}${location.pathname}#/p/${x.id}`
  const share = () => {
    const text = `${nombreCompleto(x)} · ${x.trades.map(catNombre).join(', ')} en ${lugar(x)}. Pídeme presupuesto en Manitas: ${link}`
    if (navigator.share) navigator.share({ title: x.name, text }).catch(() => {})
    else window.open('https://wa.me/?text=' + encodeURIComponent(text))
  }
  const pedir = () => {
    if (me) return go(`/nuevo/${x.id}`)
    sessionStorage.setItem('after_login', `/nuevo/${x.id}`)
    go('/')
  }
  return (
    <>
      <Header title={nombreCompleto(x)} back={!!me} />
      <main>
        <div className="card">
          <div className="pro">
            <Avatar p={x} size="lg" />
            <div className="grow">
              <b>{nombreCompleto(x)}</b> <Verified p={x} />
              <div><Stars value={x.rating} count={x.reviews_count} /></div>
              <div className="small muted">📍 {lugar(x)}{x.available ? ' · 🟢 Disponible' : ''}</div>
            </div>
          </div>
          <div className="tags">{x.trades.map((t) => <span key={t} className="tag">{catIcono(t)} {catNombre(t)}</span>)}</div>
          <p className="small muted">Trabaja en: {zonasDe(x).join(', ')}</p>
          {x.bio && <p>{x.bio}</p>}
        </div>
        {me?.role === 'cliente' && !mine && <FavButton proId={x.id} block />}
        {mine && <button className="btn whatsapp" onClick={share}>Compartir mi perfil por WhatsApp</button>}
        {x.photos?.length > 0 && (<><h2>Trabajos realizados</h2><Gallery photos={x.photos} /></>)}
        <h2>Valoraciones</h2>
        {reviews.data?.length === 0 && <p className="muted">Aún sin valoraciones.</p>}
        {reviews.data?.map((r) => (
          <div key={r.id} className="card review">
            <Stars value={r.stars} /> {r.from_name && <span className="small muted">· {r.from_name}</span>}
            {r.comment && <p>{r.comment}</p>}
          </div>
        ))}
        {me && !mine && <ReportBlock targetId={x.id} />}
        {(!me || me.role === 'cliente') && (
          <div className="sticky-cta">
            <button className="btn primary" onClick={pedir}>Pedir presupuesto a {x.name.split(' ')[0]}</button>
          </div>
        )}
        {!me && <p className="center small muted">Manitas · reparaciones y reformas en Madrid · <a href="#/legal">Privacidad</a></p>}
      </main>
    </>
  )
}

// Nueva solicitud: a un profesional concreto (proId), a los 3 más cercanos (sin proId) o urgencia
export function NewJob({ proId, urgent, query }) {
  const { me } = useSession()
  const pro = useLoad(() => (proId ? api.getProfile(proId) : null), [proId])
  const [f, setF] = useState({ category: query?.get('cat') || '', description: '', zone: '', town: '', urgency: 'semana', photos: [], address: localStorage.getItem('manitas_dir') || '', disponible: urgent ? 'Ahora, estoy en casa' : '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [geo, setGeo] = useState('') // '', 'buscando', 'ok', 'fallo'
  const set = (k) => (v) => setF((f) => ({ ...f, [k]: v?.target ? v.target.value : v }))
  const setAddress = (e) => {
    const address = e.target.value
    setF((f) => ({ ...f, address, ...(geo === 'fallo' ? {} : { zone: '', town: '' }) }))
    if (geo !== 'fallo') setGeo('')
  }
  async function locate() {
    const a = f.address.trim()
    if (a.length < 5) return null
    setGeo('buscando')
    const r = await situar(a)
    if (r) {
      setF((f) => ({ ...f, zone: r.zone, town: r.town }))
      setGeo('ok')
    } else setGeo('fallo')
    return r
  }
  const cats = pro.data ? CATEGORIAS.filter((c) => pro.data.trades.includes(c.id)) : CATEGORIAS
  const price = urgent && f.category ? PRECIO_URGENCIA[f.category] : null

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      let { zone, town } = f
      if (!zone) {
        const r = geo === 'fallo' ? null : await locate()
        if (!r) {
          setGeo('fallo')
          throw new Error('No hemos encontrado la dirección en el mapa. Revisa que lleve calle, número y localidad, o elige tu zona.')
        }
        ;({ zone, town } = r)
      }
      const j = await api.createJob(
        {
          type: urgent ? 'urgencia' : 'directa',
          category: f.category,
          description: f.description,
          zone,
          town,
          urgency: urgent ? 'urgente' : f.urgency,
          photos: f.photos,
          price,
          address: f.address.trim(),
          disponible: f.disponible.trim(),
        },
        proId,
      )
      localStorage.setItem('manitas_dir', f.address.trim())
      if (j.offerError) sessionStorage.setItem('job_msg_' + j.id, j.offerError)
      go(`/trabajo/${j.id}`)
    } catch (e) {
      setErr(e.message)
      setBusy(false)
    }
  }

  const title = urgent ? '🚨 Urgencia' : proId ? `Solicitud a ${pro.data?.name?.split(' ')[0] || ''}` : 'Pedir presupuesto'
  return (
    <>
      <Header title={title} back />
      <main>
        <p className="muted small">
          {urgent
            ? 'Avisamos a los profesionales disponibles de tu zona. El primero que acepta va para allá.'
            : proId
              ? 'Solo este profesional recibirá tu solicitud. Si no acepta, podrás enviarla a otros.'
              : 'La enviamos a los 3 profesionales más cercanos. El primero que acepta se queda el trabajo. Si ninguno acepta, podrás enviarla a otros 3.'}
        </p>
        <form className="form" onSubmit={submit}>
          <label>Tipo de trabajo
            <div className="cats sm">
              {cats.map((c) => (
                <button type="button" key={c.id} className={'cat ' + (f.category === c.id ? 'on' : '')} onClick={() => set('category')(c.id)}>
                  <span className="ico">{c.icono}</span>{c.nombre}
                </button>
              ))}
            </div>
          </label>
          <label>¿Qué pasa? Cuéntalo con detalle
            <textarea rows={4} value={f.description} onChange={set('description')} required placeholder="Ej.: pierde agua el latiguillo del lavabo, el suelo está mojado…" />
          </label>
          <label>Fotos (ayudan mucho)<PhotoPicker photos={f.photos} setPhotos={set('photos')} /></label>
          <label>Dirección completa
            <input value={f.address} onChange={setAddress} onBlur={() => !f.zone && geo !== 'fallo' && locate()} required minLength={5} maxLength={200} autoComplete="street-address" placeholder="Calle, número, piso, puerta y localidad" />
            {geo === 'buscando' && <small className="muted">Buscando la dirección…</small>}
            {geo === 'ok' && <small className="ok">📍 {[f.town, f.zone].filter(Boolean).join(' · ')} <a href="#" onClick={(e) => { e.preventDefault(); setGeo('fallo') }}>¿no es correcto?</a></small>}
            <small className="muted">Solo la ven los profesionales a los que llega tu solicitud.</small>
          </label>
          {geo === 'fallo' && <label>Zona<ZoneSelect value={f.zone} onChange={set('zone')} required /></label>}
          <label>¿Cuándo estás disponible?
            <input value={f.disponible} onChange={set('disponible')} required maxLength={120} placeholder="Ej.: lunes a viernes de 17 a 20 h, sábado mañana" />
            {!urgent && (
              <div className="chips">
                {['Mañanas', 'Tardes', 'Cualquier hora', 'Fines de semana'].map((t) => (
                  <button type="button" key={t} className="chip" onClick={() => set('disponible')(f.disponible ? f.disponible + ', ' + t.toLowerCase() : t)}>{t}</button>
                ))}
              </div>
            )}
          </label>
          {!urgent && (
            <label>¿Para cuándo?
              <div className="seg">
                {URGENCIA.map((u) => (
                  <button type="button" key={u.id} className={f.urgency === u.id ? 'on' : ''} onClick={() => set('urgency')(u.id)}>{u.nombre}</button>
                ))}
              </div>
            </label>
          )}
          {urgent && price && (
            <div className="price">
              <span>Primera hora</span>
              <b>{price} € + IVA</b>
              <small>{conIva(price)} € con IVA</small>
              <small>{TEXTO_PRECIO_URGENCIA}</small>
            </div>
          )}
          {err && <p className="error">{err}</p>}
          <button className={'btn ' + (urgent ? 'danger' : 'primary')} disabled={busy || !f.category}>
            {busy ? 'Enviando…' : urgent ? 'Pedir profesional ya' : 'Enviar solicitud'}
          </button>
        </form>
      </main>
    </>
  )
}
