import { useState } from 'react'
import { api } from '../api'
import { APP_NAME, ZONAS } from '../config'
import { useLoad } from '../ui'

export function ZoneSelect({ value, onChange, required, placeholder = 'Elige tu zona' }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} required={required}>
      <option value="">{placeholder}</option>
      {ZONAS.map((z) => (
        <option key={z.id} value={z.id}>{z.id} ({z.ejemplos.split(',').slice(0, 3).join(',')}…)</option>
      ))}
    </select>
  )
}

export function Login({ onDone }) {
  const [tab, setTab] = useState('entrar')
  const [f, setF] = useState({ email: '', password: '', name: '', role: 'cliente', zone: '', town: '' })
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target?.value ?? e })
  const demoUsers = useLoad(() => (api.mode === 'demo' ? api.demoUsers() : []), [])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      if (tab === 'entrar') await api.signIn(f)
      else {
        const r = await api.signUp(f)
        if (r?.needsConfirm) {
          setMsg('Te hemos enviado un email para confirmar la cuenta. Ábrelo y luego entra aquí.')
          setTab('entrar')
          setBusy(false)
          return
        }
      }
      onDone()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }

  return (
    <div className="login">
      <div className="brand">
        <img className="logo" src="./logo.svg" alt="" />
        <h1>{APP_NAME}</h1>
        <p>Reparaciones y reformas pequeñas en Madrid y alrededores</p>
      </div>

      <div className="tabs">
        <button className={tab === 'entrar' ? 'on' : ''} onClick={() => setTab('entrar')}>Entrar</button>
        <button className={tab === 'registro' ? 'on' : ''} onClick={() => setTab('registro')}>Crear cuenta</button>
      </div>

      <form onSubmit={submit} className="card form">
        {tab === 'registro' && (
          <>
            <div className="roles">
              <button type="button" className={f.role === 'cliente' ? 'on' : ''} onClick={() => set('role')('cliente')}>
                <b>Necesito un profesional</b>
                <span>Cliente</span>
              </button>
              <button type="button" className={f.role === 'pro' ? 'on' : ''} onClick={() => set('role')('pro')}>
                <b>Soy profesional</b>
                <span>Recibir trabajos</span>
              </button>
            </div>
            <label>Nombre<input value={f.name} onChange={set('name')} required /></label>
            <label>Zona<ZoneSelect value={f.zone} onChange={set('zone')} required /></label>
            <label>Localidad o barrio<input value={f.town} onChange={set('town')} placeholder="Ej.: Coslada, Usera, Chinchón…" /></label>
          </>
        )}
        <label>Email<input type="email" value={f.email} onChange={set('email')} required autoComplete="email" /></label>
        {api.mode !== 'demo' && (
          <label>Contraseña<input type="password" value={f.password} onChange={set('password')} required minLength={6} autoComplete={tab === 'entrar' ? 'current-password' : 'new-password'} /></label>
        )}
        {err && <p className="error">{err}</p>}
        {msg && <p className="ok">{msg}</p>}
        <button className="btn primary" disabled={busy}>{busy ? '…' : tab === 'entrar' ? 'Entrar' : 'Crear cuenta'}</button>
      </form>

      {api.mode === 'demo' && (
        <div className="card">
          <p className="small"><b>Modo demo:</b> los datos se guardan solo en este móvil. Entra rápido como:</p>
          <div className="demo-users">
            {demoUsers.data?.map((u) => (
              <button key={u.id} className="chip" onClick={async () => { await api.loginAs(u.id); onDone() }}>
                {u.role === 'pro' ? '🛠️' : '🙋'} {u.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
