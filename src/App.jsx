import { useEffect, useState, useCallback } from 'react'
import { api } from './api'
import { SessionCtx, useRoute, Loading } from './ui'
import { Login, NewPassword } from './pages/auth'
import { Legal } from './pages/legal'
import { MfaChallenge } from './pages/mfa'
import { ClientHome, ProList, ProProfile, NewJob } from './pages/client'
import { ProHome } from './pages/pro'
import { Jobs, JobDetail } from './pages/jobs'
import { MyProfile } from './pages/profile'

export default function App() {
  const [me, setMe] = useState(undefined)
  const [recovery, setRecovery] = useState(location.hash.includes('type=recovery'))
  const refresh = useCallback(async () => {
    try {
      setMe(await api.getSession())
    } catch {
      setMe(null)
    }
  }, [])
  useEffect(() => {
    refresh()
    const sub = api.onAuthChange?.((event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      refresh()
    })
    return () => sub?.unsubscribe()
  }, [refresh])
  const { path, query } = useRoute()

  if (path === '/legal') return <div className="page"><Legal /></div>
  if (me === undefined) return <Loading />
  if (me?.needsMfa) return <MfaChallenge onDone={refresh} />
  if (recovery && me) return <NewPassword onDone={() => { setRecovery(false); location.hash = '/' }} />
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
