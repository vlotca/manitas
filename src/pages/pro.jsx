import { useEffect, useRef } from 'react'
import { api } from '../api'
import { catNombre, zonasDe } from '../config'
import { Header, useLoad, useSession, go } from '../ui'
import { JobRow } from './jobs'

export function ProHome() {
  const { me, refresh } = useSession()
  const urg = useLoad(() => (me.available ? api.listOpenUrgencias() : []), [me.available], 10000)
  const jobs = useLoad(() => api.listMyJobs(), [], 15000)
  const pendientes = (jobs.data || []).filter((j) => j.status === 'pendiente')
  const enCurso = (jobs.data || []).filter((j) => j.status === 'aceptado')

  // Vibra y avisa cuando entra una urgencia nueva
  const seen = useRef(null)
  useEffect(() => {
    if (!urg.data) return
    const ids = urg.data.map((j) => j.id)
    if (seen.current && ids.some((id) => !seen.current.includes(id))) {
      navigator.vibrate?.([300, 100, 300])
      if (window.Notification?.permission === 'granted') new Notification('🚨 Nueva urgencia cerca de ti')
    }
    seen.current = ids
  }, [urg.data])

  async function toggle() {
    if (!me.available && window.Notification?.permission === 'default') Notification.requestPermission()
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
            Completa tu perfil (oficios y zona) para recibir trabajos. <b>Ir al perfil ›</b>
          </div>
        )}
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
                <div className="urg-price">{catNombre(j.category)} · <b>{j.price} €</b> precio de salida</div>
              </div>
            ))}
          </>
        )}

        <h2>Solicitudes para ti ({pendientes.length})</h2>
        {pendientes.length === 0 && <p className="muted small">Sin solicitudes pendientes.</p>}
        {pendientes.map((j) => <JobRow key={j.id} j={j} />)}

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
