import { useState } from 'react'
import { api } from '../api'
import { catNombre, lugar } from '../config'
import { Header, useLoad, fecha, Loading, StatusBadge, go } from '../ui'

export function Admin() {
  const [tab, setTab] = useState('denuncias')
  return (
    <>
      <Header title="Administración" back />
      <main>
        <div className="tabs admin-tabs">
          {[
            ['denuncias', 'Denuncias'],
            ['verif', 'Verificar'],
            ['usuarios', 'Usuarios'],
            ['trabajos', 'Trabajos'],
          ].map(([id, n]) => (
            <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{n}</button>
          ))}
        </div>
        {tab === 'denuncias' && <Reports />}
        {tab === 'verif' && <Users onlyVerif />}
        {tab === 'usuarios' && <Users />}
        {tab === 'trabajos' && <AdminJobs />}
      </main>
    </>
  )
}

function Reports() {
  const r = useLoad(() => api.adminReports(), [])
  const [notes, setNotes] = useState({})
  if (r.loading) return <Loading />
  if (r.error) return <p className="error">{r.error}</p>
  if (!r.data.length) return <p className="muted center pad">No hay denuncias.</p>
  return r.data.map((x) => (
    <div key={x.id} className="card form">
      <div className="row">
        <b>{x.reporter_name} → {x.target_name}</b>
        <span className={'badge ' + (x.status === 'pendiente' ? 'red' : 'grey')}>{x.status}</span>
      </div>
      <div className="small muted">{fecha(x.created_at)}{x.job_id ? ' · ' : ''}{x.job_id && <a href={`#/trabajo/${x.job_id}`}>ver trabajo</a>}</div>
      <p>{x.reason}</p>
      {x.admin_note && <p className="small muted">Nota: {x.admin_note}</p>}
      <div className="row">
        <button className="btn sm" onClick={async () => { await api.adminSetBlocked(x.target_id, !x.target_blocked); r.reload() }}>
          {x.target_blocked ? 'Desbloquear a ' : 'Bloquear a '}{x.target_name}
        </button>
      </div>
      {x.status === 'pendiente' && (
        <div className="send">
          <input placeholder="Nota (qué has hecho)" value={notes[x.id] || ''} onChange={(e) => setNotes({ ...notes, [x.id]: e.target.value })} />
          <button className="btn primary sm" onClick={async () => { await api.adminResolve(x.id, notes[x.id] || ''); r.reload() }}>Resolver</button>
        </div>
      )}
    </div>
  ))
}

function Users({ onlyVerif }) {
  const [q, setQ] = useState('')
  const u = useLoad(() => api.adminUsers(q), [q])
  const list = (u.data || []).filter((x) => !onlyVerif || x.verif_status === 'pendiente')
  async function verDoc(path) {
    const w = window.open('', '_blank')
    const url = await api.docUrl(path)
    if (w) w.location = url
    else location.href = url
  }
  return (
    <>
      {!onlyVerif && <input placeholder="Buscar por nombre, email o localidad" value={q} onChange={(e) => setQ(e.target.value)} />}
      {u.loading && !u.data && <Loading />}
      {u.error && <p className="error">{u.error}</p>}
      {u.data && list.length === 0 && <p className="muted center pad">{onlyVerif ? 'No hay verificaciones pendientes.' : 'Sin resultados.'}</p>}
      {list.map((x) => (
        <div key={x.id} className="card form">
          <div className="row">
            <b>{x.name || '(sin nombre)'}</b>
            <span className="small muted">{x.role === 'pro' ? 'Profesional' : 'Cliente'}</span>
          </div>
          <div className="kv">{x.email} · {x.phone || 'sin teléfono'}<br />{lugar(x)} · {x.jobs} trabajos · alta {fecha(x.created_at)}</div>
          <div className="row">
            {x.blocked ? <span className="badge red">Bloqueado</span> : <span />}
            {x.verif_status !== 'none' && <span className="badge amber">Verificación: {x.verif_status}</span>}
          </div>
          {x.verif_doc && <button className="btn sm" onClick={() => verDoc(x.verif_doc)}>Ver documento</button>}
          {x.role === 'pro' && x.verif_status === 'pendiente' && (
            <div className="row">
              <button className="btn sm" onClick={async () => { await api.adminSetVerif(x.id, 'rechazado'); u.reload() }}>Rechazar</button>
              <button className="btn primary sm" onClick={async () => { await api.adminSetVerif(x.id, 'verificado'); u.reload() }}>✔ Verificar</button>
            </div>
          )}
          {x.role === 'pro' && x.verif_status === 'verificado' && (
            <button className="btn link small" onClick={async () => { await api.adminSetVerif(x.id, 'none'); u.reload() }}>Quitar verificación</button>
          )}
          <div className="row">
            {x.role === 'pro' && <button className="btn link small" onClick={() => go(`/pro/${x.id}`)}>Ver perfil</button>}
            <button className="btn sm" onClick={async () => { if (confirm(x.blocked ? '¿Desbloquear?' : '¿Bloquear esta cuenta? No podrá usar la app.')) { await api.adminSetBlocked(x.id, !x.blocked); u.reload() } }}>
              {x.blocked ? 'Desbloquear' : 'Bloquear cuenta'}
            </button>
          </div>
        </div>
      ))}
    </>
  )
}

function AdminJobs() {
  const j = useLoad(() => api.adminJobs(), [])
  if (j.loading) return <Loading />
  if (j.error) return <p className="error">{j.error}</p>
  return j.data.map((x) => (
    <div key={x.id} className="card">
      <div className="row">
        <b>{x.type === 'urgencia' ? '🚨 ' : ''}{catNombre(x.category)}</b>
        <StatusBadge status={x.status} />
      </div>
      <div className="kv">{x.client_name} → {x.pro_name || '—'} · {lugar(x)} · {fecha(x.created_at)}</div>
      <div className="small ellipsis">{x.description}</div>
    </div>
  ))
}
