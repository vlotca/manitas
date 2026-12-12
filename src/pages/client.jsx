import { useEffect, useState } from 'react'
import { api } from '../api'
import { CATEGORIAS, URGENCIA, PRECIO_URGENCIA, TEXTO_PRECIO_URGENCIA, conIva, catNombre, catIcono, lugar, zonasDe, nombreCompleto, nombreZona } from '../config'
import { Header, Stars, PhotoPicker, Gallery, useLoad, useSession, go, Loading, Avatar, Verified, PushCard, ReportBlock, FavButton, UnreadCard } from '../ui'
import { ZoneSelect } from './auth'
import { JobRow } from './jobs'
import { AddressPicker, direccionDe, textoDireccion } from './address'

export function ClientHome() {
  const { me } = useSession()
  const jobs = useLoad(() => api.listMyJobs(), [], 15000)
  const activos = (jobs.data || []).filter((j) => ['pendiente', 'abierta', 'aceptado', 'caducada'].includes(j.status))
  const favs = useLoad(() => api.listFavorites(), [])
  return (
    <>
      <Header title={`Hola, ${me.name.split(' ')[0]}`} />
      <main>
        <UnreadCard />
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
          <ZoneSelect value={zone} onChange={setZone} placeholder="Todas las provincias" />
        </div>
        {pros.loading && <Loading />}
        {pros.data?.length === 0 && <p className="muted center pad">No hay profesionales en esta provincia todavía. Prueba otra o usa URGENCIA.</p>}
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
  const link = `${location.origin}${location.pathname}#/p/${x.id}${mine && me.ref_code ? '?ref=' + me.ref_code : ''}`
  const shareText = `${nombreCompleto(x)} · ${x.trades.map(catNombre).join(', ')} en ${zonasDe(x).join(', ')}. Pídeme presupuesto en Socorrón:`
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
              <div className="small muted">📍 {zonasDe(x).map(nombreZona).join(', ')}{x.available ? ' · 🟢 Disponible' : ''}</div>
            </div>
          </div>
          <div className="tags">{x.trades.map((t) => <span key={t} className="tag">{catIcono(t)} {catNombre(t)}</span>)}</div>
          <p className="small muted">Trabaja en: {zonasDe(x).join(', ')}</p>
          {x.bio && <p>{x.bio}</p>}
        </div>
        {me?.role === 'cliente' && !mine && <FavButton proId={x.id} block />}
        {mine && <ShareBox link={link} text={shareText} title={nombreCompleto(x)} />}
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
        {!me && <p className="center small muted">Socorrón · reparaciones y reformas · <a href="#/legal">Privacidad</a></p>}
      </main>
    </>
  )
}

// Nueva solicitud: a un profesional concreto (proId), a los 3 más cercanos (sin proId) o urgencia
export function NewJob({ proId, urgent, query }) {
  const { me, refresh } = useSession()
  const pro = useLoad(() => (proId ? api.getProfile(proId) : null), [proId])
  const [f, setF] = useState({ category: query?.get('cat') || '', description: '', urgency: 'flexible', photos: [], phone: '', disponible: urgent ? 'Ahora mismo' : '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const habitual = direccionDe(me.direccion)
  const [otra, setOtra] = useState(!habitual)
  const [dir, setDir] = useState(habitual) // { address, zone, town, data }
  const [guardar, setGuardar] = useState(!habitual && 'direccion' in me)
  const set = (k) => (v) => setF((f) => ({ ...f, [k]: v?.target ? v.target.value : v }))
  const cats = pro.data ? CATEGORIAS.filter((c) => pro.data.trades.includes(c.id)) : CATEGORIAS
  const price = urgent && f.category ? PRECIO_URGENCIA[f.category] : null

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      if (!dir) throw new Error('Elige tu dirección de la lista y pon el número.')
      if (!f.disponible.trim()) throw new Error(urgent ? 'Indica cuándo estás disponible.' : 'Elige qué días puede pasar el profesional.')
      const { zone, town, address } = dir
      const aprox = dir.aprox || (dir.data ? direccionDe(dir.data)?.aprox : '') || ''
      if (!me.phone) {
        if (!/^[+\d][\d\s]{8,}$/.test(f.phone.trim())) throw new Error('Pon un teléfono válido para que el profesional pueda llamarte.')
        await api.updateProfile({ phone: f.phone.trim() })
        refresh()
      }
      if (otra && guardar && dir.data) await api.updateProfile({ direccion: dir.data }).then(refresh).catch(() => {})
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
          address,
          aprox,
          disponible: f.disponible.trim(),
        },
        proId,
      )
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
            ? 'Avisamos a los profesionales disponibles de tu provincia. El primero que acepta va para allá.'
            : proId
              ? 'Solo este profesional recibirá tu solicitud. Si no acepta, podrás enviarla a otros.'
              : 'La enviamos a los profesionales más adecuados de tu provincia. El primero que acepta se queda el trabajo. Si ninguno acepta, podrás enviarla a otros.'}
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
          {!otra ? (
            <div className="field">
              <span className="field-label">Dirección</span>
              <div className="addr-sel">
                <div className="grow"><b>{habitual.address}</b><div className="small muted">Tu dirección del perfil</div></div>
                <button type="button" className="link" onClick={() => { setOtra(true); setDir(null) }}>Otra dirección</button>
              </div>
            </div>
          ) : (
            <>
              <AddressPicker onChange={setDir} />
              {'direccion' in me && (
                <label className="check"><input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} /> Guardar como mi dirección habitual</label>
              )}
              {habitual && <button type="button" className="link" onClick={() => { setOtra(false); setDir(habitual) }}>Usar mi dirección: {textoDireccion(me.direccion)}</button>}
            </>
          )}
          {!me.phone && (
            <label>Tu teléfono
              <input type="tel" value={f.phone} onChange={set('phone')} required autoComplete="tel" placeholder="Para que el profesional te llame antes de ir" />
              <small className="muted" style={{ fontWeight: 400 }}>Solo lo verá el profesional que acepte el trabajo. Se guarda en tu perfil.</small>
            </label>
          )}
          {urgent ? (
            <Disponibilidad urgent value={f.disponible} onChange={set('disponible')} />
          ) : (
            <Visita onChange={(disponible, urgency) => setF((f) => ({ ...f, disponible, urgency }))} />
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

// Compartir el perfil público en redes. Instagram, YouTube y TikTok no permiten publicar desde un enlace:
// se copia el enlace para pegarlo en la bio, historia o descripción.
export function ShareBox({ link, text, title }) {
  const [copiado, setCopiado] = useState('')
  const t = encodeURIComponent(text)
  const u = encodeURIComponent(link)
  const redes = [
    { n: 'WhatsApp', c: 'wa', href: `https://wa.me/?text=${t}%20${u}` },
    { n: 'Facebook', c: 'fb', href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { n: 'X', c: 'x', href: `https://twitter.com/intent/tweet?text=${t}&url=${u}` },
    { n: 'Email', c: 'em', href: `mailto:?subject=${encodeURIComponent(title + ' en Socorrón')}&body=${t}%20${u}` },
  ]
  const copiar = async (para) => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      prompt('Copia tu enlace:', link)
    }
    setCopiado(para)
    setTimeout(() => setCopiado(''), 6000)
  }
  return (
    <div className="card share">
      <b>Compartir mi perfil</b>
      {navigator.share && (
        <button className="btn primary" onClick={() => navigator.share({ title, text, url: link }).catch(() => {})}>📤 Compartir… (todas las apps)</button>
      )}
      <div className="share-grid">
        {redes.map((r) => (
          <a key={r.n} className={'share-btn ' + r.c} href={r.href} target="_blank" rel="noreferrer">{r.n}</a>
        ))}
        {['Instagram', 'YouTube', 'TikTok'].map((n) => (
          <button key={n} type="button" className={'share-btn ' + n.toLowerCase()} onClick={() => copiar(n)}>{n}</button>
        ))}
        <button type="button" className="share-btn copy" onClick={() => copiar('enlace')}>🔗 Copiar enlace</button>
      </div>
      {copiado && (
        <p className="ok small">
          ✓ Enlace copiado.{' '}
          {copiado === 'Instagram' && 'Pégalo en tu biografía de Instagram o en una historia con el sticker de enlace.'}
          {copiado === 'YouTube' && 'Pégalo en la descripción de tus vídeos o en los enlaces de tu canal.'}
          {copiado === 'TikTok' && 'Pégalo en tu biografía de TikTok o en la descripción de un vídeo.'}
        </p>
      )}
    </div>
  )
}

// ¿Cuándo estás disponible? Opciones para marcar (varias) y una libre.
const OPC_URGENTE = ['Ahora mismo', 'En 1 hora', 'Esta tarde', 'Esta noche']
const OPC_NORMAL = ['Hoy', 'Mañana', 'Mañanas (8-12 h)', 'Mediodía (12-16 h)', 'Tardes (16-20 h)', 'Noches (18-22 h)', 'Lunes a viernes', 'Sábados', 'Domingos', 'Cualquier hora']
export function Disponibilidad({ urgent, value, onChange }) {
  const opciones = urgent ? OPC_URGENTE : OPC_NORMAL
  const partes = value ? value.split(' · ') : []
  const marcadas = partes.filter((p) => opciones.includes(p))
  const [otra, setOtra] = useState(partes.find((p) => !opciones.includes(p)) || '')
  const [abrirOtra, setAbrirOtra] = useState(!!otra)
  const emitir = (m, o) => onChange([...opciones.filter((x) => m.includes(x)), o.trim()].filter(Boolean).join(' · '))
  const toggle = (x) => emitir(marcadas.includes(x) ? marcadas.filter((y) => y !== x) : [...marcadas, x], otra)
  return (
    <div className="field">
      <span className="field-label">
        {urgent ? '¿Cuándo estás disponible?' : '¿Cuándo puede pasar el profesional a verlo?'} <small className="muted" style={{ fontWeight: 400 }}>(marca una o varias)</small>
      </span>
      {!urgent && <small className="muted">Para concertar la visita y darte presupuesto.</small>}
      <div className="chips">
        {opciones.map((x) => (
          <button type="button" key={x} className={'chip ' + (marcadas.includes(x) ? 'on' : '')} onClick={() => toggle(x)}>{marcadas.includes(x) ? '✓ ' : ''}{x}</button>
        ))}
        <button type="button" className={'chip ' + (abrirOtra ? 'on' : '')} onClick={() => setAbrirOtra(!abrirOtra)}>✏️ Otra</button>
      </div>
      {abrirOtra && (
        <input value={otra} maxLength={80} autoFocus placeholder="Escribe tu horario, ej.: martes y jueves a partir de las 18 h"
          onChange={(e) => { setOtra(e.target.value); emitir(marcadas, e.target.value) }} />
      )}
      {value && <small className="muted">El profesional verá: {value}</small>}
    </div>
  )
}

// Presupuesto: cuándo puede pasar el profesional. Dos ventanas (días y horario) que se abren al pulsar.
// El plazo de la solicitud sale de los días: solo hoy/mañana = 24-48 h; cualquier día = sin prisa; el resto = esta semana.
const DIAS = ['Hoy', 'Mañana', 'Esta semana', 'Lunes a viernes', 'Sábados', 'Domingos', 'Cualquier día']
const HORAS = ['Mañanas (8-12 h)', 'Mediodía (12-16 h)', 'Tardes (16-20 h)', 'Noches (18-22 h)', 'Cualquier hora']
const urgenciaDe = (dias) =>
  !dias.length || dias.includes('Cualquier día') ? 'flexible' : dias.every((d) => d === 'Hoy' || d === 'Mañana') ? 'pronto' : 'semana'

function Ventana({ titulo, resumen, abierta, onToggle, children }) {
  return (
    <div className={'ventana ' + (abierta ? 'open' : '')}>
      <button type="button" className="ventana-head" onClick={onToggle}>
        <span className="grow">
          <span className="small muted">{titulo}</span>
          <b className={resumen ? '' : 'muted'}>{resumen || 'Elegir…'}</b>
        </span>
        <span>{abierta ? '▴' : '▾'}</span>
      </button>
      {abierta && <div className="ventana-body">{children}</div>}
    </div>
  )
}

export function Visita({ onChange }) {
  const [dias, setDias] = useState([])
  const [horas, setHoras] = useState([])
  const [otra, setOtra] = useState('')
  const [abierta, setAbierta] = useState('')
  const toggle = (lista, set, x) => set(lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x])
  const diasTxt = DIAS.filter((d) => dias.includes(d)).join(', ')
  const horasTxt = [...HORAS.filter((h) => horas.includes(h)), otra.trim()].filter(Boolean).join(', ')
  const urgency = urgenciaDe(dias)
  useEffect(() => {
    onChange(diasTxt ? [diasTxt, horasTxt].filter(Boolean).join(' · ') : '', urgency)
  }, [diasTxt, horasTxt]) // eslint-disable-line
  return (
    <div className="field">
      <span className="field-label">¿Cuándo puede pasar el profesional a verlo?</span>
      <small className="muted">Para concertar la visita y darte presupuesto. Marca una o varias opciones.</small>
      <Ventana titulo="Días" resumen={diasTxt} abierta={abierta === 'd'} onToggle={() => setAbierta(abierta === 'd' ? '' : 'd')}>
        <div className="chips">
          {DIAS.map((d) => (
            <button type="button" key={d} className={'chip ' + (dias.includes(d) ? 'on' : '')} onClick={() => toggle(dias, setDias, d)}>{dias.includes(d) ? '✓ ' : ''}{d}</button>
          ))}
        </div>
        <button type="button" className="btn sm primary" onClick={() => setAbierta('h')}>Siguiente: horario</button>
      </Ventana>
      <Ventana titulo="Horario" resumen={horasTxt} abierta={abierta === 'h'} onToggle={() => setAbierta(abierta === 'h' ? '' : 'h')}>
        <div className="chips">
          {HORAS.map((h) => (
            <button type="button" key={h} className={'chip ' + (horas.includes(h) ? 'on' : '')} onClick={() => toggle(horas, setHoras, h)}>{horas.includes(h) ? '✓ ' : ''}{h}</button>
          ))}
        </div>
        <input value={otra} onChange={(e) => setOtra(e.target.value)} maxLength={80} placeholder="✏️ Otro horario, ej.: a partir de las 18 h" />
        <button type="button" className="btn sm primary" onClick={() => setAbierta('')}>Listo</button>
      </Ventana>
      {dias.length > 0 && <small className="muted">{URGENCIA.find((u) => u.id === urgency)?.nota}</small>}
    </div>
  )
}
