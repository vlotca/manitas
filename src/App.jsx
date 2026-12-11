import { useEffect, useState, useCallback } from 'react'
import { api } from './api'
import { SessionCtx, useRoute, Loading } from './ui'
import { Login } from './pages/auth'
import { ClientHome, ProList, ProProfile, NewJob } from './pages/client'
import { ProHome } from './pages/pro'
import { Jobs, JobDetail } from './pages/jobs'
import { MyProfile } from './pages/profile'

export default function App() {
  const [me, setMe] = useState(undefined)
  const refresh = useCallback(async () => setMe(await api.getSession()), [])
  useEffect(() => {
    refresh()
    const sub = api.onAuthChange?.(refresh)
    return () => sub?.unsubscribe()
  }, [refresh])
  const { path, query } = useRoute()

  if (me === undefined) return <Loading />
  if (!me) return <Login onDone={refresh} />

  const seg = path.split('/').filter(Boolean)
  let page
  switch (seg[0]) {
    case 'pros': page = <ProList query={query} />; break
    case 'pro': page = <ProProfile id={seg[1]} />; break
    case 'nuevo': page = <NewJob proId={seg[1]} />; break
    case 'urgencia': page = <NewJob urgent />; break
    case 'trabajos': page = <Jobs />; break
    case 'trabajo': page = <JobDetail id={seg[1]} />; break
    case 'perfil': page = <MyProfile />; break
    default: page = me.role === 'pro' ? <ProHome /> : <ClientHome />
  }
  const tab = seg[0] === 'trabajos' || seg[0] === 'trabajo' ? 't' : seg[0] === 'perfil' ? 'p' : 'h'

  return (
    <SessionCtx.Provider value={{ me, refresh }}>
      {api.mode === 'demo' && <div className="demo-bar">MODO DEMO · datos solo en este móvil</div>}
      <div className="page" key={path}>{page}</div>
      <nav className="tabbar">
        <a href="#/" className={tab === 'h' ? 'on' : ''}><span>🏠</span>Inicio</a>
        <a href="#/trabajos" className={tab === 't' ? 'on' : ''}><span>📋</span>Trabajos</a>
        <a href="#/perfil" className={tab === 'p' ? 'on' : ''}><span>👤</span>Perfil</a>
      </nav>
    </SessionCtx.Provider>
  )
}
