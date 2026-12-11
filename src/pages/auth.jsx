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

export function NewPassword({ onDone }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  async function submit(e) {
    e.preventDefault()
    try {
      await api.updatePassword(pw)
      onDone()
    } catch (e) {
      setErr(e.message)
    }
  }
  return (
    <div className="login">
      <div className="brand"><img className="logo" src="./logo.svg" alt="" /><h1>{APP_NAME}</h1></div>
      <form onSubmit={submit} className="card form">
        <b>Elige una contraseña nueva</b>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={6} required autoComplete="new-password" />
        {err && <p className="error">{err}</p>}
        <button className="btn primary">Guardar contraseña</button>
      </form>
    </div>
  )
}

export function Login({ onDone }) {
  const [tab, setTab] = useState('entrar')
  const [f, setF] = useState({ email: '', password: '', name: '', role: 'cliente', zone: '', town: '' })
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [acepta, setAcepta] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target?.value ?? e })
  const demoUsers = useLoad(() => (api.mode === 'demo' ? api.demoUsers() : []), [])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      if (tab === 'olvido') {
        await api.resetPassword(f.email)
        setMsg('Te hemos enviado un email con un enlace para poner una contraseña nueva.')
        setBusy(false)
        return
      }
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
        {api.mode !== 'demo' && tab !== 'olvido' && (
          <label>Contraseña<input type="password" value={f.password} onChange={set('password')} required minLength={6} autoComplete={tab === 'entrar' ? 'current-password' : 'new-password'} /></label>
        )}
        {tab === 'registro' && (
          <label className="check">
            <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} required />
            <span>Soy mayor de 18 años y acepto las <a href="#/legal">condiciones y la política de privacidad</a></span>
          </label>
        )}
        {err && <p className="error">{err}</p>}
        {msg && <p className="ok">{msg}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? '…' : tab === 'entrar' ? 'Entrar' : tab === 'olvido' ? 'Enviar enlace' : 'Crear cuenta'}
        </button>
        {api.mode !== 'demo' && tab === 'entrar' && (
          <button type="button" className="btn link" onClick={() => { setTab('olvido'); setErr(''); setMsg('') }}>¿Has olvidado tu contraseña?</button>
        )}
        {tab === 'olvido' && (
          <button type="button" className="btn link" onClick={() => setTab('entrar')}>Volver</button>
        )}
      </form>
      <p className="center small"><a href="#/legal">Privacidad y condiciones</a></p>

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
