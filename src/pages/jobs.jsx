import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { catNombre, catIcono, URGENCIA, TEXTO_PRECIO_URGENCIA, conIva, plazoDe, avisoTerminadoDe, HORAS_OFERTA, MINUTOS_URGENCIA, lugar, nombreCompleto } from '../config'
import { Header, StatusBadge, Gallery, Stars, StarInput, useLoad, useSession, go, fecha, Loading, Avatar, Verified, ReportBlock, FavButton } from '../ui'

export function JobRow({ j, badge }) {
  return (
    <div className="card job" role="link" tabIndex={0} onClick={() => go(`/trabajo/${j.id}`)} onKeyDown={(e) => e.key === 'Enter' && go(`/trabajo/${j.id}`)}>
      <span className="ico">{catIcono(j.category)}</span>
      <div className="grow">
        <b>{j.type === 'urgencia' ? '🚨 ' : ''}{catNombre(j.category)}</b>
        <div className="small muted ellipsis">{j.description}</div>
        <div className="small muted">📍 {lugar(j)} · {fecha(j.created_at)}</div>
        {j.disponible && <div className="job-disp ellipsis">🕒 {j.disponible}</div>}
      </div>
      {badge || <StatusBadge status={j.status} />}
    </div>
  )
}

export function Jobs() {
  const jobs = useLoad(() => api.listMyJobs(), [], 15000)
  const [tab, setTab] = useState('activos')
  const act = ['pendiente', 'abierta', 'aceptado', 'caducada']
  const list = (jobs.data || []).filter((j) => (tab === 'activos' ? act.includes(j.status) : !act.includes(j.status)))
  return (
    <>
      <Header title="Trabajos" />
      <main>
        <div className="tabs">
          <button className={tab === 'activos' ? 'on' : ''} onClick={() => setTab('activos')}>En curso</button>
          <button className={tab === 'hist' ? 'on' : ''} onClick={() => setTab('hist')}>Historial</button>
        </div>
        {jobs.loading && !jobs.data && <Loading />}
        {jobs.data && list.length === 0 && <p className="muted center pad">Nada por aquí.</p>}
        {list.map((j) => <JobRow key={j.id} j={j} />)}
      </main>
    </>
  )
}

const minutosRestantes = (j) => Math.ceil((new Date(j.created_at).getTime() + MINUTOS_URGENCIA * 60e3 - Date.now()) / 60e3)
const caducada = (o) => o.status === 'pendiente' && Date.now() - new Date(o.created_at) > HORAS_OFERTA * 3600e3
const OFERTA = { pendiente: 'Esperando respuesta', aceptada: '✅ Aceptada', rechazada: 'Rechazada', expirada: 'Sin respuesta' }

export function JobDetail({ id }) {
  const { me } = useSession()
  const job = useLoad(() => api.getJob(id), [id], 8000)
  const j = job.data
  const isClient = j && j.client_id === me.id
  const otherId = j && (isClient ? j.pro_id : j.client_id)
  const other = useLoad(() => (otherId ? api.getProfile(otherId) : null), [otherId])
  const contactable = j && ['aceptado', 'terminado'].includes(j.status)
  // Profesional no verificado antes de aceptar: solo ve calle y localidad
  const dirParcial = j && !isClient && j.pro_id !== me.id && me.verif_status !== 'verificado'
  const address = useLoad(() => (j ? api.getAddress(j.id) : null), [j?.id, j?.status])
  const ausencias = useLoad(() => (j && j.client_id !== me.id ? api.ausenciasCliente(j.id) : null), [j?.id])
  const phone = useLoad(() => (contactable ? api.getContact(j.id) : null), [contactable, j?.id])
  const offers = useLoad(() => (j && isClient && j.type === 'directa' ? api.listOffers(j.id) : null), [j?.id, j?.status, isClient], 15000)
  const myOffer = useLoad(() => (j && !isClient && j.type === 'directa' && j.status === 'pendiente' ? api.myOfferFor(j.id) : null), [j?.id, j?.status, isClient])
  const [err, setErr] = useState(() => sessionStorage.getItem('job_msg_' + id) || '')
  const [confirmar, setConfirmar] = useState('')

  if (!j) return <><Header title="Trabajo" back />{job.loading ? <Loading /> : <p className="pad">No encontrado o ya no disponible.</p>}</>

  const act = async (fn) => {
    setErr('')
    sessionStorage.removeItem('job_msg_' + id)
    try {
      await fn()
    } catch (e) {
      setErr(e.message)
    }
    job.reload()
    offers.reload()
    myOffer.reload()
  }
  const takeUrgencia = () =>
    act(async () => {
      if (!(await api.acceptUrgencia(j.id))) throw new Error('Otro profesional la ha aceptado antes.')
    })
  const takeOffer = () =>
    act(async () => {
      if (!(await api.acceptOffer(myOffer.data.id))) throw new Error('Otro profesional la ha aceptado antes o la solicitud ha caducado.')
    })

  const pendientes = (offers.data || []).filter((o) => o.status === 'pendiente' && !caducada(o))
  const puedeAmpliar = isClient && j.type === 'directa' && j.status === 'pendiente' && offers.data && pendientes.length === 0
  const chatOpen = ['aceptado', 'terminado'].includes(j.status) && otherId

  return (
    <>
      <Header title={(j.type === 'urgencia' ? '🚨 ' : '') + catNombre(j.category)} back />
      <main>
        <div className="card">
          <div className="row"><StatusBadge status={j.status} /><span className="small muted">{fecha(j.created_at)}</span></div>
          <p>{j.description}</p>
          <Gallery photos={j.photos} />
          <div className="small muted">📍 {lugar(j)}{j.urgency && j.type !== 'urgencia' && !j.disponible ? ' · ' + (URGENCIA.find((u) => u.id === j.urgency)?.nombre || '') : ''}</div>
          {j.disponible && <div className="disp-box">🕒 <span><span className="small">{j.type === 'urgencia' ? 'El cliente está disponible' : 'Horario para la visita'}</span><b>{j.disponible}</b></span></div>}
          {address.data ? (
            <div className="small">🏠 <b>{address.data}</b>{' '}
              <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address.data + ', España')} target="_blank" rel="noreferrer">Ver en mapa</a>
              {dirParcial && <div className="muted">El número y el piso se ven al aceptar. Los profesionales verificados ven la dirección completa desde el principio.</div>}
            </div>
          ) : null}
          {j.price && <div className="price sm"><span>Primera hora</span><b>{j.price} € + IVA</b><small>{conIva(j.price)} € con IVA</small><small>{TEXTO_PRECIO_URGENCIA}</small></div>}
        </div>

        {/* Cliente: a quién se ha enviado */}
        {isClient && j.type === 'directa' && j.status === 'pendiente' && offers.data && (
          <div className="card">
            <b>Enviada a</b>
            <div className="offers">
              {offers.data.map((o) => (
                <div key={o.id} className="offer">
                  <a href={`#/pro/${o.pro_id}`}>{o.pro?.name}</a>
                  <span className="small muted">{caducada(o) ? 'Sin respuesta' : OFERTA[o.status]}</span>
                </div>
              ))}
              {offers.data.length === 0 && <p className="small muted">Aún no se ha enviado a nadie.</p>}
            </div>
            {pendientes.length > 0 && <p className="small muted">El primero que acepte se queda el trabajo. Tienen {HORAS_OFERTA} h para responder.</p>}
            {puedeAmpliar && (
              <button className="btn primary" style={{ marginTop: 8, width: '100%' }} onClick={() => act(() => api.sendOffers(j.id))}>
                Enviar a otros profesionales
              </button>
            )}
          </div>
        )}

        {other.data && (
          <div className="card pro" onClick={() => other.data.role === 'pro' && go(`/pro/${other.data.id}`)}>
            <Avatar p={other.data} />
            <div className="grow">
              <span className="small muted">{isClient ? 'Profesional' : 'Cliente'}</span>
              <div><b>{nombreCompleto(other.data)}</b> <Verified p={other.data} /></div>
              <Stars value={other.data.rating} count={other.data.reviews_count} />
            </div>
            {chatOpen && phone.data && <a className="btn sm" href={`tel:${phone.data.replace(/\s/g, '')}`} onClick={(e) => e.stopPropagation()} aria-label="Llamar">📞</a>}
          </div>
        )}
        {isClient && other.data?.role === 'pro' && chatOpen && <FavButton proId={other.data.id} block />}

        {!isClient && ausencias.data > 0 && (
          <p className="small warn-text">⚠️ Este cliente no estuvo en casa en {ausencias.data} {ausencias.data === 1 ? 'visita reciente' : 'visitas recientes'}. Llámale antes de ir.</p>
        )}
        {!isClient && j.status === 'aceptado' && (
          <div className="card">
            {phone.data && <a className="btn primary" style={{ width: '100%' }} href={`tel:${phone.data.replace(/\s/g, '')}`}>📞 Llamar al cliente antes de ir</a>}
            {!j.ausencia && (
              <button className="btn" style={{ width: '100%', marginTop: 8 }}
                onClick={() => confirm('¿Llamaste al cliente antes de ir? Márcalo solo si fuiste a la dirección y no había nadie. El cliente recibirá un aviso y podrá negarlo.') && act(() => api.reportarAusencia(j.id))}>
                🚪 Fui y el cliente no estaba
              </button>
            )}
            {j.ausencia === 'reportada' && <p className="small muted center">Has indicado que el cliente no estaba. Podéis hablar por el chat para quedar otro día.</p>}
            {j.ausencia === 'disputada' && <p className="small muted center">El cliente dice que sí estaba. Lo revisará el administrador.</p>}
          </div>
        )}
        {isClient && j.ausencia === 'reportada' && (
          <div className="card warn">
            <b>El profesional indica que fue y no estabas.</b> Si es así, llámale o escríbele para quedar otro día. Si no estabas varias veces, durante un tiempo no podrás pedir urgencias.
            <div className="row" style={{ marginTop: 8 }}>
              {phone.data && <a className="btn primary grow" href={`tel:${phone.data.replace(/\s/g, '')}`}>📞 Llamar</a>}
              <button className="btn grow" onClick={() => confirm('¿Seguro que estabas en casa? Lo revisará el administrador.') && act(() => api.disputarAusencia(j.id))}>Sí estaba</button>
            </div>
          </div>
        )}

        {plazoDe(j) && j.status === 'aceptado' && j.cumplido == null && (
          <p className="small center muted">⏱ {isClient ? 'El profesional se ha comprometido a ir' : 'Te has comprometido a ir'}: {j.disponible || 'en el horario del cliente'}</p>
        )}
        {isClient && j.status === 'aceptado' && Date.now() > avisoTerminadoDe(j) && (
          <div className="card warn">
            <b>¿Ya está terminado el trabajo?</b> Si está hecho, márcalo como terminado y podrás valorar al profesional.
            <button className="btn primary" style={{ width: '100%', marginTop: 8 }} onClick={() => act(() => api.setStatus(j.id, 'terminado'))}>Sí, está terminado</button>
          </div>
        )}
        {isClient && plazoDe(j) && ['aceptado', 'terminado'].includes(j.status) && j.cumplido == null && (j.status === 'terminado' || Date.now() > plazoDe(j)) && (
          <div className="card warn">
            <b>¿Fue {other.data?.name?.split(' ')[0] || 'el profesional'} en el horario acordado ({j.disponible || URGENCIA.find((u) => u.id === j.urgency)?.nombre})?</b>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn primary grow" onClick={() => act(() => api.marcarCumplido(j.id, true))}>Sí, a tiempo</button>
              <button className="btn grow" onClick={() => confirm('¿Confirmas que no fue en el horario acordado? Recibirá menos solicitudes.') && act(() => api.marcarCumplido(j.id, false))}>No vino a tiempo</button>
            </div>
          </div>
        )}
        {j.cumplido === false && <p className="small center muted">El cliente indicó que no se cumplió el horario acordado.</p>}

        <div className="actions">
          {myOffer.data?.status === 'pendiente' && !confirmar && (
            <>
              <button className="btn primary" onClick={() => setConfirmar('oferta')}>Aceptar el trabajo</button>
              <button className="btn" onClick={() => act(() => api.rejectOffer(myOffer.data.id))}>Rechazar</button>
              <p className="small muted center">Se ha enviado a varios profesionales: el primero que acepta se lo queda.</p>
            </>
          )}
          {!isClient && j.status === 'abierta' && minutosRestantes(j) > 0 && !confirmar && (
            <button className="btn danger" onClick={() => setConfirmar('urgencia')}>Me lo quedo · voy para allá</button>
          )}
          {confirmar && (
            <div className="card confirm-box">
              <b>Antes de aceptar, revisa que puedes:</b>
              {j.disponible && <div>🕒 <b>{j.type === 'urgencia' ? 'El cliente está disponible:' : 'El cliente puede recibirte:'}</b> {j.disponible}</div>}
              {j.type === 'urgencia' && <div>🚨 Es una urgencia: tienes que salir ya. Precio: {j.price} € + IVA la primera hora.</div>}
              {URGENCIA.find((u) => u.id === j.urgency)?.horas > 0 && j.type !== 'urgencia' && (
                <div>⏱ Te comprometes a ir en ese horario. Si no cumples, recibirás las solicitudes después que los demás profesionales.</div>
              )}
              {address.data && <div>🏠 {address.data}{dirParcial ? ' (número y piso al aceptar)' : ''}</div>}
              <button className="btn primary" onClick={() => { const t = confirmar; setConfirmar(''); t === 'urgencia' ? takeUrgencia() : takeOffer() }}>
                ✓ Sí, puedo en ese horario. Acepto
              </button>
              <button className="btn" onClick={() => setConfirmar('')}>Volver</button>
            </div>
          )}
          {isClient && ['pendiente', 'abierta'].includes(j.status) && (
            <button className="btn" onClick={() => confirm('¿Cancelar la solicitud?') && act(() => api.setStatus(j.id, 'cancelado'))}>Cancelar solicitud</button>
          )}
          {j.status === 'aceptado' && <button className="btn primary" onClick={() => confirm('¿Marcar el trabajo como terminado?') && act(() => api.setStatus(j.id, 'terminado'))}>Marcar como terminado</button>}
        </div>
        {j.status === 'abierta' && (
          <p className="muted small center">
            {isClient ? 'Avisando a profesionales cercanos… ' : ''}
            {minutosRestantes(j) > 0 ? `Caduca en ${minutosRestantes(j)} min.` : 'Caducando…'}
          </p>
        )}
        {j.status === 'caducada' && isClient && (
          <div className="card form">
            <b>Nadie ha podido aceptar tu urgencia en {MINUTOS_URGENCIA} minutos</b>
            <button className="btn danger" onClick={() => act(() => api.reopenUrgencia(j.id))}>Volver a avisar ({MINUTOS_URGENCIA} min más)</button>
            <button className="btn primary" onClick={() => act(() => api.urgenciaADirecta(j.id))}>Pedir presupuesto normal a 3 profesionales</button>
          </div>
        )}
        {j.status === 'caducada' && !isClient && <p className="muted center">Esta urgencia ha caducado.</p>}
        {err && <p className="error">{err}</p>}

        {chatOpen && <Quotes job={j} isClient={isClient} />}
        {j.status === 'terminado' && otherId && <ReviewBox job={j} toId={otherId} />}
        {chatOpen && <Chat jobId={j.id} />}
        {otherId && <ReportBlock targetId={otherId} jobId={j.id} />}
      </main>
    </>
  )
}

function Quotes({ job, isClient }) {
  const quotes = useLoad(() => api.listQuotes(job.id), [job.id], 15000)
  const [f, setF] = useState({ amount: '', fecha: '', notes: '' })
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const list = quotes.data || []
  const pendiente = list.some((q) => q.status === 'pendiente')
  const aceptado = list.some((q) => q.status === 'aceptado')

  async function send(e) {
    e.preventDefault()
    setErr('')
    try {
      await api.sendQuote({ job_id: job.id, amount: Number(String(f.amount).replace(',', '.')), fecha: f.fecha, notes: f.notes })
      setOpen(false)
      setF({ amount: '', fecha: '', notes: '' })
      quotes.reload()
    } catch (e) {
      setErr(e.message)
    }
  }
  async function respond(q, accept) {
    try {
      await api.respondQuote(q.id, accept)
      quotes.reload()
    } catch (e) {
      setErr(e.message)
    }
  }
  if (!list.length && (isClient || job.status !== 'aceptado')) return null
  return (
    <div className="card form">
      <b>Presupuesto</b>
      {list.map((q) => (
        <div key={q.id} className="card quote">
          <div className="row">
            <span className="amount">{Number(q.amount).toLocaleString('es-ES')} €</span>
            <StatusBadge status={q.status === 'aceptado' ? 'aceptado' : q.status === 'rechazado' ? 'rechazado' : 'pendiente'} />
          </div>
          <div className="small muted">IVA incluido{q.fecha ? ' · Fecha: ' + new Date(q.fecha).toLocaleDateString('es-ES') : ''}</div>
          {q.notes && <p>{q.notes}</p>}
          {isClient && q.status === 'pendiente' && (
            <div className="row">
              <button className="btn" onClick={() => respond(q, false)}>Rechazar</button>
              <button className="btn primary" onClick={() => respond(q, true)}>Aceptar presupuesto</button>
            </div>
          )}
        </div>
      ))}
      {!isClient && job.status === 'aceptado' && !pendiente && !aceptado && !open && (
        <button className="btn primary" onClick={() => setOpen(true)}>{list.length ? 'Enviar otro presupuesto' : 'Enviar presupuesto'}</button>
      )}
      {open && (
        <form className="form" onSubmit={send}>
          <label>Importe total (IVA incluido)<input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required placeholder="Ej.: 180" /></label>
          <label>Fecha prevista<input type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></label>
          <label>Qué incluye<textarea rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Mano de obra, materiales, retirada de escombro…" /></label>
          <div className="row">
            <button type="button" className="btn link" onClick={() => setOpen(false)}>Cancelar</button>
            <button className="btn primary">Enviar</button>
          </div>
        </form>
      )}
      {err && <p className="error">{err}</p>}
    </div>
  )
}

function ReviewBox({ job, toId }) {
  const mine = useLoad(() => api.myReviewFor(job.id), [job.id])
  const [stars, setStars] = useState(0)
  const [comment, setComment] = useState('')
  const [err, setErr] = useState('')
  if (mine.loading) return null
  if (mine.data) return <div className="card"><span className="small muted">Tu valoración: </span><Stars value={mine.data.stars} /></div>
  async function send() {
    try {
      await api.addReview({ job_id: job.id, to_id: toId, stars, comment })
      mine.reload()
    } catch (e) {
      setErr(e.message)
    }
  }
  return (
    <div className="card form">
      <b>Valora este trabajo</b>
      <StarInput value={stars} onChange={setStars} />
      <textarea rows={2} placeholder="Comentario (opcional)" value={comment} onChange={(e) => setComment(e.target.value)} />
      {err && <p className="error">{err}</p>}
      <button className="btn primary" disabled={!stars} onClick={send}>Enviar valoración</button>
    </div>
  )
}

function Chat({ jobId }) {
  const { me } = useSession()
  const msgs = useLoad(() => api.listMessages(jobId), [jobId], 4000)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [zoom, setZoom] = useState(null)
  const end = useRef(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
    if (msgs.data) api.markRead(jobId).catch(() => {})
  }, [msgs.data?.length]) // eslint-disable-line
  async function send(e) {
    e.preventDefault()
    if (!text.trim()) return
    const t = text
    setText('')
    try {
      await api.sendMessage(jobId, t.trim())
    } catch (e) {
      setErr(e.message)
    }
    msgs.reload()
  }
  async function sendPhoto(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setErr('')
    try {
      const url = await api.uploadPhoto(file)
      await api.sendMessage(jobId, '', url)
      msgs.reload()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }
  return (
    <div className="chat card">
      <b>Chat</b>
      <div className="msgs">
        {msgs.data?.length === 0 && <p className="muted small">Escribe para acordar día, hora y presupuesto.</p>}
        {msgs.data?.map((m) => (
          <div key={m.id} className={'msg ' + (m.sender_id === me.id ? 'me' : '')}>
            {m.photo && <img src={m.photo} loading="lazy" decoding="async" alt="" onClick={() => setZoom(m.photo)} />}
            {m.text}
            <small>{fecha(m.created_at)}</small>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="send">
        <label className="ph-btn" title="Enviar foto">
          {busy ? '…' : '📷'}
          <input type="file" accept="image/*" hidden onChange={sendPhoto} />
        </label>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Mensaje…" />
        <button className="btn primary">➤</button>
      </form>
      {err && <p className="error">{err}</p>}
      {zoom && <div className="lightbox" onClick={() => setZoom(null)}><img src={zoom} alt="" /></div>}
    </div>
  )
}
