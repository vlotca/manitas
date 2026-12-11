import { useEffect, useRef } from 'react'
import { api } from '../api'
import { catNombre, zonasDe } from '../config'
import { Header, useLoad, useSession, go, PushCard, UnreadCard } from '../ui'
import { JobRow } from './jobs'

export function ProHome() {
  const { me, refresh } = useSession()
  const urg = useLoad(() => (me.available ? api.listOpenUrgencias() : []), [me.available], 10000)
  const offers = useLoad(() => api.listMyOffers(), [], 10000)
  const jobs = useLoad(() => api.listMyJobs(), [], 15000)
  const activity = useLoad(() => api.myActivity(), [])
  const enCurso = (jobs.data || []).filter((j) => j.status === 'aceptado')
  const solicitudes = (offers.data || []).filter((o) => o.job?.status === 'pendiente')

  // Vibra cuando entra algo nuevo con la app abierta
  const seen = useRef(null)
  useEffect(() => {
    if (!urg.data || !offers.data) return
    const ids = [...urg.data.map((j) => j.id), ...offers.data.map((o) => o.id)]
    if (seen.current && ids.some((id) => !seen.current.includes(id))) navigator.vibrate?.([300, 100, 300])
    seen.current = ids
  }, [urg.data, offers.data])

  async function toggle() {
    await api.updateProfile({ available: !me.available })
    refresh()
  }

  const incompleto = !me.trades?.length || !zonasDe(me).length
  return (
    <>
      <Header title={`Hola, ${me.name.split(' ')[0]}`} />
      <main>
        {incompleto && (
          <div className="card warn" onClick={() => go('/perfil')}>
            Completa tu perfil (oficios y provincias) para recibir trabajos. <b>Ir al perfil ›</b>
          </div>
        )}
        <UnreadCard />
        {activity.data?.incumplidos > 0 && (
          <div className="card warn">
            <b>{activity.data.incumplidos === 1 ? 'Un cliente indica' : `${activity.data.incumplidos} clientes indican`} que no fuiste en el horario acordado.</b>{' '}
            Por eso ahora recibes las solicitudes después que los demás profesionales. Acepta solo los trabajos que puedas atender en el horario del cliente.
          </div>
        )}
        {activity.data?.sin_responder > 0 && (
          <div className="card warn">
            <b>Has dejado sin responder {activity.data.sin_responder} {activity.data.sin_responder === 1 ? 'solicitud' : 'solicitudes'} este mes.</b>{' '}
            Si no respondes (aunque sea para rechazar), recibirás menos solicitudes{activity.data.sin_responder >= 3 ? ' y no te llegarán urgencias' : ''}. Activa los avisos para no perderte ninguna.
          </div>
        )}
        <PushCard text="Activa los avisos para recibir solicitudes y urgencias aunque tengas la app cerrada." />
        <button className={'avail ' + (me.available ? 'on' : '')} onClick={toggle}>
          <span className="sw" />
          <div>
            <b>{me.available ? 'Disponible para urgencias' : 'No disponible para urgencias'}</b>
            <small>{me.available ? `Recibes avisos de: ${zonasDe(me).join(', ') || 'elige zonas en tu perfil'}` : 'Actívalo cuando puedas salir ya'}</small>
          </div>
        </button>

        {me.available && (
          <>
            <h2>🚨 Urgencias cerca ({urg.data?.length || 0})</h2>
            {urg.data?.length === 0 && <p className="muted small">Ninguna ahora mismo. Se actualiza sola.</p>}
            {urg.data?.map((j) => (
              <div key={j.id} className="urg-wrap">
                <JobRow j={j} />
                <div className="urg-price">{catNombre(j.category)} · <b>{j.price} € + IVA</b> primera hora</div>
              </div>
            ))}
          </>
        )}

        <h2>Solicitudes para ti ({solicitudes.length})</h2>
        {solicitudes.length === 0 && <p className="muted small">Sin solicitudes pendientes.</p>}
        {solicitudes.map((o) => <JobRow key={o.id} j={o.job} badge={<span className="badge amber">Nueva</span>} />)}

        {enCurso.length > 0 && (
          <>
            <h2>En curso</h2>
            {enCurso.map((j) => <JobRow key={j.id} j={j} />)}
          </>
        )}
      </main>
    </>
  )
}
