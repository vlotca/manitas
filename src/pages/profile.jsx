import { InviteCard } from './invite'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { CATEGORIAS, textoCobro, zonasDe, nombreZona } from '../config'
import { ZoneSelect } from './auth'
import { AddressPicker } from './address'
import { Header, PhotoPicker, Stars, useSession, go, Avatar, Verified } from '../ui'
import { MfaSettings } from './mfa'

export function MyProfile() {
  const { me, refresh } = useSession()
  const [f, setF] = useState({ name: me.name, apellidos: me.apellidos || '', phone: me.phone || '', zone: me.zone || '', zones: zonasDe(me), trades: me.trades || [], bio: me.bio || '', photos: me.photos || [], avatar: me.avatar || null })
  const [dir, setDir] = useState(undefined)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const set = (k) => (v) => setF({ ...f, [k]: v?.target ? v.target.value : v })
  const toggleZone = (id) => set('zones')(f.zones.includes(id) ? f.zones.filter((z) => z !== id) : [...f.zones, id])
  const toggleTrade = (id) => set('trades')(f.trades.includes(id) ? f.trades.filter((t) => t !== id) : [...f.trades, id])
  const isPro = me.role === 'pro'

  async function save(e) {
    e.preventDefault()
    setErr('')
    try {
      const patch = isPro ? { ...f, zone: f.zones[0] || f.zone, town: '' } : { name: f.name, apellidos: f.apellidos, phone: f.phone, town: '', avatar: f.avatar }
      if (!('apellidos' in me)) delete patch.apellidos // hasta ejecutar 010_apellidos.sql
      if (!isPro && 'direccion' in me && dir) patch.direccion = dir.data
      await api.updateProfile(patch)
      await refresh()
      setMsg('Guardado ✓')
      setTimeout(() => setMsg(''), 2000)
    } catch (e) {
      setErr(e.message)
    }
  }
  async function changeAvatar(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const url = await api.uploadPhoto(file)
      await api.updateProfile({ avatar: url })
      setF({ ...f, avatar: url })
      refresh()
    } catch (e) {
      setErr(e.message)
    }
  }
  async function logout() {
    await api.signOut()
    go('/')
    refresh()
  }

  return (
    <>
      <Header title="Mi perfil" />
      <main>
        <div className="card pro">
          <label className="avatar-edit">
            <Avatar p={{ ...me, avatar: f.avatar }} size="lg" />
            <span>📷</span>
            <input type="file" accept="image/*" hidden onChange={changeAvatar} />
          </label>
          <div className="grow">
            <b>{me.name}</b> <Verified p={me} />
            <div className="small muted">{isPro ? 'Profesional' : 'Cliente'}</div>
            <Stars value={me.rating} count={me.reviews_count} />
          </div>
        </div>
        {me.is_admin && <button className="btn" onClick={() => go('/admin')}>🛠️ Panel de administración</button>}
        {isPro && <button className="btn sm" onClick={() => go(`/pro/${me.id}`)}>Ver y compartir mi perfil público</button>}
        <InviteCard />

        <form className="form" onSubmit={save}>
          <label>Nombre<input value={f.name} onChange={set('name')} required /></label>
          {'apellidos' in me && <label>Apellidos<input value={f.apellidos} onChange={set('apellidos')} maxLength={80} autoComplete="family-name" /></label>}
          <EmailField email={me.email} />
          {!isPro && 'direccion' in me && <AddressPicker initial={me.direccion} onChange={setDir} required={false} nota="Se usa al pedir un servicio. Al pedirlo puedes poner otra." />}
          <label>Teléfono<input type="tel" value={f.phone} onChange={set('phone')} placeholder="Se muestra solo cuando hay trabajo aceptado" /></label>
          {isPro && (
            <>
              <div className="field">
                <span className="field-label">Provincias donde trabajas</span>
                <div className="tags">
                  {f.zones.map((z) => (
                    <button type="button" key={z} className="tag sel on" onClick={() => toggleZone(z)} title="Quitar">{nombreZona(z)} ✕</button>
                  ))}
                </div>
                <ZoneSelect value="" onChange={(z) => z && !f.zones.includes(z) && toggleZone(z)} placeholder={f.zones.length ? '+ Añadir otra provincia' : 'Elige provincia'} />
              </div>
              <label>Oficios
                <div className="tags">
                  {CATEGORIAS.map((c) => (
                    <button type="button" key={c.id} className={'tag sel ' + (f.trades.includes(c.id) ? 'on' : '')} onClick={() => toggleTrade(c.id)}>
                      {c.icono} {c.nombre}
                    </button>
                  ))}
                </div>
              </label>
              <label>Sobre ti<textarea rows={3} value={f.bio} onChange={set('bio')} placeholder="Experiencia, qué haces, horario…" /></label>
              <label>Fotos de trabajos<PhotoPicker photos={f.photos} setPhotos={set('photos')} max={12} /></label>
              <p className="small muted">Tarifa para profesionales: {textoCobro()}</p>
            </>
          )}
          {err && <p className="error">{err}</p>}
          <button className="btn primary">{msg || 'Guardar'}</button>
        </form>

        {isPro && <Verification />}
        <PushSettings />
        <MfaSettings />
        <button className="btn" onClick={logout}>Cerrar sesión</button>
        <a className="btn link" href="#/legal">Privacidad y condiciones</a>
        <button className="btn link danger-link" onClick={() => go('/borrar-cuenta')}>Borrar mi cuenta…</button>
      </main>
    </>
  )
}

function Verification() {
  const { me, refresh } = useSession()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function upload(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    setErr('')
    try {
      await api.requestVerification(file)
      await refresh()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }
  const st = me.verif_status
  return (
    <div className="card form">
      <div className="row">
        <b>Profesional verificado</b>
        {st === 'verificado' && <span className="verified">✔ Verificado</span>}
        {st === 'pendiente' && <span className="badge amber">En revisión</span>}
        {st === 'rechazado' && <span className="badge grey">No verificado</span>}
      </div>
      {st !== 'verificado' && (
        <>
          <p className="small muted">
            Sube tu alta de autónomo (certificado de situación censal de Hacienda, modelo 036/037 o recibo de autónomo) o, si eres empresa, el CIF. Lo revisamos y te ponemos la insignia, que te coloca por delante en las búsquedas. Solo lo ve el administrador.
          </p>
          {st === 'rechazado' && <p className="small error">No hemos podido verificar el documento anterior. Sube otro más claro.</p>}
          <label className="btn">
            {busy ? 'Subiendo…' : st === 'pendiente' ? 'Cambiar documento' : 'Subir documento (foto o PDF)'}
            <input type="file" accept="image/*,application/pdf" hidden onChange={upload} />
          </label>
        </>
      )}
      {err && <p className="error">{err}</p>}
    </div>
  )
}

function PushSettings() {
  const [m, setM] = useState(null)
  const [on, setOn] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    import('../lib/push').then(async (mod) => {
      setM(mod)
      setOn(await mod.pushActive())
    })
  }, [])
  if (!m || on === null) return null
  async function toggle() {
    setErr('')
    try {
      if (on) await m.disablePush()
      else await m.enablePush()
      setOn(!on)
    } catch (e) {
      setErr(e.message)
    }
  }
  return (
    <div className="card form">
      <div className="row">
        <b>🔔 Avisos en este móvil</b>
        <span className={'badge ' + (on ? 'green' : 'grey')}>{on ? 'Activados' : 'Desactivados'}</span>
      </div>
      {m.isIOS() && !m.isStandalone() && !on ? (
        <p className="small muted">En iPhone: pulsa Compartir (□↑) › Añadir a pantalla de inicio, y abre Socorrón desde ese icono para poder activarlos.</p>
      ) : (
        <button className="btn" onClick={toggle}>{on ? 'Desactivar' : 'Activar'}</button>
      )}
      {err && <p className="error">{err}</p>}
    </div>
  )
}

// Borrar cuenta: varios pasos para no hacerlo por error
export function DeleteAccount() {
  useSession()
  const [ok1, setOk1] = useState(false)
  const [word, setWord] = useState('')
  const [pw, setPw] = useState('')
  const [code, setCode] = useState('')
  const [mfa, setMfa] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api.mfaStatus().then((s) => setMfa(s.enabled)).catch(() => {})
  }, [])
  const ready = ok1 && word.trim().toUpperCase() === 'BORRAR' && pw.length >= 6 && (!mfa || code.length === 6)

  async function submit(e) {
    e.preventDefault()
    if (!ready) return
    setBusy(true)
    setErr('')
    try {
      await api.reauth(pw, code)
      await api.deleteAccount()
      location.hash = '/'
      location.reload()
    } catch (e) {
      setErr(e.message)
      setBusy(false)
    }
  }
  return (
    <>
      <Header title="Borrar mi cuenta" back />
      <main>
        <form className="form" onSubmit={submit}>
          <div className="card warn">
            <b>Esto no se puede deshacer.</b> Se borrarán para siempre tu perfil, tus fotos, tus trabajos, los mensajes y las valoraciones (las que has hecho y las que has recibido).
          </div>
          <label className="check">
            <input type="checkbox" checked={ok1} onChange={(e) => setOk1(e.target.checked)} />
            <span>Entiendo que perderé todos mis datos y no se pueden recuperar.</span>
          </label>
          <label><span>Escribe <b>BORRAR</b> para confirmar</span><input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" /></label>
          <label>Tu contraseña<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></label>
          {mfa && (
            <label>Código de tu app de verificación
              <input className="code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </label>
          )}
          {err && <p className="error">{err}</p>}
          <button className="btn danger" disabled={!ready || busy}>{busy ? 'Borrando…' : 'Borrar mi cuenta definitivamente'}</button>
          <button type="button" className="btn" onClick={() => history.back()}>No, volver</button>
        </form>
      </main>
    </>
  )
}

// Email: verificado al registrarse. Para cambiarlo se envía un enlace de confirmación.
function EmailField({ email }) {
  const [edit, setEdit] = useState(false)
  const [nuevo, setNuevo] = useState('')
  const [dir, setDir] = useState(undefined)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function enviar() {
    setErr('')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nuevo.trim())) return setErr('Escribe un email válido.')
    setBusy(true)
    try {
      await api.changeEmail(nuevo.trim())
      setMsg(`Te hemos enviado un enlace a ${nuevo.trim()}. El cambio se hace cuando lo abras (puede que también llegue un aviso a tu email actual).`)
      setEdit(false)
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }
  return (
    <div className="field">
      <span className="field-label">Email</span>
      <div className="row">
        <input value={email || ''} readOnly className="grow" />
        <span className="badge green">✓ Verificado</span>
      </div>
      {!edit && <button type="button" className="link" onClick={() => setEdit(true)}>Cambiar email</button>}
      {edit && (
        <div className="row">
          <input type="email" className="grow" value={nuevo} onChange={(e) => setNuevo(e.target.value)} placeholder="Nuevo email" autoComplete="email" />
          <button type="button" className="btn sm primary" disabled={busy} onClick={enviar}>Enviar enlace</button>
        </div>
      )}
      {msg && <p className="ok small">{msg}</p>}
      {err && <p className="error">{err}</p>}
    </div>
  )
}
