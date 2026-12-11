import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { catNombre, catIcono, URGENCIA, TEXTO_PRECIO_URGENCIA, lugar } from '../config'
import { Header, StatusBadge, Gallery, Stars, StarInput, useLoad, useSession, go, fecha, Loading } from '../ui'

export function JobRow({ j }) {
  return (
    <div className="card job" onClick={() => go(`/trabajo/${j.id}`)}>
      <span className="ico">{catIcono(j.category)}</span>
      <div className="grow">
        <b>{j.type === 'urgencia' ? '🚨 ' : ''}{catNombre(j.category)}</b>
        <div className="small muted ellipsis">{j.description}</div>
        <div className="small muted">📍 {lugar(j)} · {fecha(j.created_at)}</div>
      </div>
      <StatusBadge status={j.status} />
    </div>
  )
}

export function Jobs() {
  const jobs = useLoad(() => api.listMyJobs(), [], 15000)
  const [tab, setTab] = useState('activos')
  const act = ['pendiente', 'abierta', 'aceptado']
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

export function JobDetail({ id }) {
  const { me } = useSession()
  const job = useLoad(() => api.getJob(id), [id], 8000)
  const j = job.data
  const isClient = j && j.client_id === me.id
  const otherId = j && (isClient ? j.pro_id : j.client_id)
  const other = useLoad(() => (otherId ? api.getProfile(otherId) : null), [otherId])
  const contactable = j && ['aceptado', 'terminado'].includes(j.status)
  const phone = useLoad(() => (contactable ? api.getContact(j.id) : null), [contactable, j?.id])
  const [err, setErr] = useState('')

  if (!j) return <><Header title="Trabajo" back />{job.loading ? <Loading /> : <p className="pad">No encontrado</p>}</>

  const act = async (fn) => {
    setErr('')
    try {
      await fn()
      job.reload()
    } catch (e) {
      setErr(e.message)
    }
  }
  const takeUrgencia = () =>
    act(async () => {
      const ok = await api.acceptUrgencia(j.id)
      if (!ok) throw new Error('Otro profesional la ha aceptado antes.')
    })

  const chatOpen = ['aceptado', 'terminado'].includes(j.status) && otherId
  return (
    <>
      <Header title={(j.type === 'urgencia' ? '🚨 ' : '') + catNombre(j.category)} back />
      <main>
        <div className="card">
          <div className="row"><StatusBadge status={j.status} /><span className="small muted">{fecha(j.created_at)}</span></div>
          <p>{j.description}</p>
          <Gallery photos={j.photos} />
          <div className="small muted">📍 {lugar(j)}{j.urgency && j.type !== 'urgencia' ? ' · ' + (URGENCIA.find((u) => u.id === j.urgency)?.nombre || '') : ''}</div>
          {j.price && <div className="price sm"><span>Precio de salida</span><b>{j.price} €</b><small>{TEXTO_PRECIO_URGENCIA}</small></div>}
        </div>

        {other.data && (
          <div className="card pro" onClick={() => other.data.role === 'pro' && go(`/pro/${other.data.id}`)}>
            <div className="avatar">{other.data.name[0]}</div>
            <div className="grow">
              <span className="small muted">{isClient ? 'Profesional' : 'Cliente'}</span>
              <div><b>{other.data.name}</b></div>
              <Stars value={other.data.rating} count={other.data.reviews_count} />
            </div>
            {chatOpen && phone.data && <a className="btn sm" href={`tel:${phone.data.replace(/\s/g, '')}`} onClick={(e) => e.stopPropagation()}>📞</a>}
          </div>
        )}

        {/* Acciones según rol y estado */}
        <div className="actions">
          {!isClient && j.status === 'pendiente' && j.pro_id === me.id && (
            <>
              <button className="btn primary" onClick={() => act(() => api.respondJob(j.id, true))}>Aceptar</button>
              <button className="btn" onClick={() => act(() => api.respondJob(j.id, false))}>Rechazar</button>
            </>
          )}
          {!isClient && j.status === 'abierta' && <button className="btn danger" onClick={takeUrgencia}>Me lo quedo · voy para allá</button>}
          {isClient && ['pendiente', 'abierta'].includes(j.status) && (
            <button className="btn" onClick={() => act(() => api.setStatus(j.id, 'cancelado'))}>Cancelar solicitud</button>
          )}
          {isClient && j.status === 'rechazado' && (
            <button className="btn primary" onClick={() => go(`/pros?cat=${j.category}`)}>Buscar otro profesional</button>
          )}
          {j.status === 'aceptado' && <button className="btn primary" onClick={() => act(() => api.setStatus(j.id, 'terminado'))}>Marcar como terminado</button>}
        </div>
        {j.status === 'abierta' && isClient && <p className="muted small center">Avisando a profesionales cercanos… Esta pantalla se actualiza sola.</p>}
        {err && <p className="error">{err}</p>}

        {j.status === 'terminado' && otherId && <ReviewBox job={j} toId={otherId} />}
        {chatOpen && <Chat jobId={j.id} />}
      </main>
    </>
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
  const end = useRef(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [msgs.data?.length])
  async function send(e) {
    e.preventDefault()
    if (!text.trim()) return
    const t = text
    setText('')
    await api.sendMessage(jobId, t.trim())
    msgs.reload()
  }
  return (
    <div className="chat card">
      <b>Chat</b>
      <div className="msgs">
        {msgs.data?.length === 0 && <p className="muted small">Escribe para acordar día, hora y presupuesto.</p>}
        {msgs.data?.map((m) => (
          <div key={m.id} className={'msg ' + (m.sender_id === me.id ? 'me' : '')}>
            {m.text}
            <small>{fecha(m.created_at)}</small>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="send">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Mensaje…" />
        <button className="btn primary">➤</button>
      </form>
    </div>
  )
}
