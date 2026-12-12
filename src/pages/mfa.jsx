import { useEffect, useState } from 'react'
import { api } from '../api'
import { APP_NAME } from '../config'

// Pantalla al entrar: pedir el código de la app de verificación
export function MfaChallenge({ onDone }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await api.mfaVerify(null, code)
      onDone()
    } catch (e) {
      setErr(e.message)
      setBusy(false)
    }
  }
  return (
    <div className="login">
      <div className="brand"><img className="logo" src="./logo.svg" alt="" /><h1>{APP_NAME}</h1></div>
      <form onSubmit={submit} className="card form">
        <b>Verificación en 2 pasos</b>
        <p className="small muted">Abre tu app de códigos (Google Authenticator, Microsoft Authenticator…) y escribe el código de 6 cifras de Socorrón.</p>
        <input className="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus required />
        {err && <p className="error">{err}</p>}
        <button className="btn primary" disabled={busy || code.length !== 6}>{busy ? '…' : 'Verificar'}</button>
        <button type="button" className="btn link" onClick={async () => { await api.signOut(); onDone() }}>Salir</button>
      </form>
    </div>
  )
}

// Bloque en Mi perfil para activar / desactivar
export function MfaSettings() {
  const [st, setSt] = useState(null)
  const [enr, setEnr] = useState(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const load = () => api.mfaStatus().then(setSt).catch((e) => setErr(e.message))
  useEffect(() => {
    load()
  }, [])
  if (!st || st.unsupported) return null

  async function start() {
    setErr('')
    try {
      setEnr(await api.mfaEnroll())
    } catch (e) {
      setErr(e.message)
    }
  }
  async function confirm(e) {
    e.preventDefault()
    setErr('')
    try {
      await api.mfaVerify(enr.factorId, code)
      setEnr(null)
      setCode('')
      load()
    } catch (e) {
      setErr(e.message)
    }
  }
  async function disable() {
    if (!window.confirm('¿Desactivar la verificación en 2 pasos?')) return
    try {
      await api.mfaDisable(st.factorId)
      load()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <div className="card form">
      <div className="row">
        <b>Verificación en 2 pasos</b>
        <span className={'badge ' + (st.enabled ? 'green' : 'grey')}>{st.enabled ? 'Activada' : 'Desactivada'}</span>
      </div>
      {!st.enabled && !enr && (
        <>
          <p className="small muted">Además de la contraseña, al entrar te pediremos un código de una app como Google Authenticator. Recomendado para profesionales.</p>
          <button className="btn" onClick={start}>Activar</button>
        </>
      )}
      {enr && (
        <form className="form" onSubmit={confirm}>
          <p className="small">1. Instala <b>Google Authenticator</b> o <b>Microsoft Authenticator</b>.<br />2. Pulsa «+» y escanea este código (o copia la clave si estás en el mismo móvil).</p>
          <img className="qr" src={enr.qr} alt="Código QR" />
          <code className="secret" onClick={() => navigator.clipboard?.writeText(enr.secret)}>{enr.secret}</code>
          <p className="small">3. Escribe el código de 6 cifras que te da la app:</p>
          <input className="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
          <button className="btn primary" disabled={code.length !== 6}>Confirmar y activar</button>
          <button type="button" className="btn link" onClick={() => setEnr(null)}>Cancelar</button>
        </form>
      )}
      {st.enabled && <button className="btn" onClick={disable}>Desactivar</button>}
      {err && <p className="error">{err}</p>}
    </div>
  )
}
