import { useEffect, useState, useCallback, lazy, Suspense } from 'react'
import { api } from './api'
import { SessionCtx, useRoute, Loading, go, useLoad } from './ui'
import { Login, NewPassword } from './pages/auth'
import { MfaChallenge } from './pages/mfa'
import { ClientHome, ProList, ProProfile, NewJob } from './pages/client'
import { ProHome } from './pages/pro'
import { Jobs, JobDetail } from './pages/jobs'
import { MyProfile, DeleteAccount } from './pages/profile'
import { refreshPush } from './lib/push'

// Pantallas poco usadas: se descargan solo al abrirlas
const Legal = lazy(() => import('./pages/legal').then((m) => ({ default: m.Legal })))
const Admin = lazy(() => import('./pages/admin').then((m) => ({ default: m.Admin })))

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
  const seg = path.split('/').filter(Boolean)

  // Enlace de invitación (#/r/CODIGO o ?ref=CODIGO): se guarda el código para el registro
  const refUrl = seg[0] === 'r' ? seg[1] : query.get('ref')
  useEffect(() => {
    if (refUrl && /^[A-Za-z]{4}-\d{4}$/.test(refUrl)) sessionStorage.setItem('ref', refUrl.toUpperCase())
    if (seg[0] === 'r') go('/')
  }, [refUrl]) // eslint-disable-line

  // Al entrar: renovar avisos y volver a donde quería ir (p. ej. desde un perfil compartido)
  useEffect(() => {
    if (!me?.id) return
    refreshPush()
    const next = sessionStorage.getItem('after_login')
    if (next) {
      sessionStorage.removeItem('after_login')
      go(next)
    }
  }, [me?.id])

  // Páginas públicas (sin cuenta)
  if (path === '/legal') return <div className="page"><SessionCtx.Provider value={me ? { me, refresh } : null}><Suspense fallback={<Loading />}><Legal /></Suspense></SessionCtx.Provider></div>
  if (me === undefined) return <Loading />
  if (seg[0] === 'p' && !me?.id) return <div className="page"><SessionCtx.Provider value={null}><ProProfile id={seg[1]} /></SessionCtx.Provider></div>

  if (me?.needsMfa) return <MfaChallenge onDone={refresh} />
  if (recovery && me) return <NewPassword onDone={() => { setRecovery(false); location.hash = '/' }} />
  if (!me) return <Login onDone={refresh} />

  let page
  switch (seg[0]) {
    case 'pros': page = <ProList query={query} />; break
    case 'pro': case 'p': page = <ProProfile id={seg[1]} />; break
    case 'nuevo': page = <NewJob proId={seg[1]} query={query} />; break
    case 'urgencia': page = <NewJob urgent />; break
    case 'trabajos': page = <Jobs />; break
    case 'trabajo': page = <JobDetail id={seg[1]} />; break
    case 'perfil': page = <MyProfile />; break
    case 'borrar-cuenta': page = <DeleteAccount />; break
    case 'admin': page = me.is_admin ? <Admin /> : null; break
    default: page = me.role === 'pro' ? <ProHome /> : <ClientHome />
  }
  const tab = seg[0] === 'trabajos' || seg[0] === 'trabajo' ? 't' : seg[0] === 'perfil' ? 'p' : 'h'

  return (
    <SessionCtx.Provider value={{ me, refresh }}>
      <div className="page" key={path}><Suspense fallback={<Loading />}>{page}</Suspense></div>
      <TabBar tab={tab} />
    </SessionCtx.Provider>
  )
}

function TabBar({ tab }) {
  const u = useLoad(() => api.unread(), [tab], 20000)
  const unread = (u.data || []).reduce((a, x) => a + x.n, 0)
  return (
    <nav className="tabbar">
      <a href="#/" className={tab === 'h' ? 'on' : ''}><span>🏠</span>Inicio</a>
      <a href="#/trabajos" className={tab === 't' ? 'on' : ''}><span>📋{unread > 0 && <i className="tab-badge">{unread}</i>}</span>Trabajos</a>
      <a href="#/perfil" className={tab === 'p' ? 'on' : ''}><span>👤</span>Perfil</a>
    </nav>
  )
}
