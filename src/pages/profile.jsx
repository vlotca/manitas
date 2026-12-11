import { useState } from 'react'
import { api } from '../api'
import { CATEGORIAS, ZONAS, textoCobro, zonasDe } from '../config'
import { Header, PhotoPicker, Stars, useSession, go } from '../ui'
import { ZoneSelect } from './auth'
import { MfaSettings } from './mfa'

export function MyProfile() {
  const { me, refresh } = useSession()
  const [f, setF] = useState({ name: me.name, phone: me.phone || '', zone: me.zone || '', zones: zonasDe(me), town: me.town || '', trades: me.trades || [], bio: me.bio || '', photos: me.photos || [] })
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
      await api.updateProfile(isPro ? { ...f, zone: f.zones[0] || f.zone } : { name: f.name, phone: f.phone, zone: f.zone, town: f.town })
      await refresh()
      setMsg('Guardado ✓')
      setTimeout(() => setMsg(''), 2000)
    } catch (e) {
      setErr(e.message)
    }
  }
  async function borrar() {
    if (!confirm('¿Borrar tu cuenta? Se eliminan tu perfil, trabajos, mensajes y valoraciones. No se puede deshacer.')) return
    try {
      await api.deleteAccount()
      go('/')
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
        <div className="card row">
          <div>
            <b>{me.name}</b>
            <div className="small muted">{isPro ? 'Profesional' : 'Cliente'} · {me.email}</div>
          </div>
          <Stars value={me.rating} count={me.reviews_count} />
        </div>
        {isPro && me.id && <button className="btn sm" onClick={() => go(`/pro/${me.id}`)}>Ver mi perfil público</button>}

        <form className="form" onSubmit={save}>
          <label>Nombre<input value={f.name} onChange={set('name')} required /></label>
          <label>Teléfono<input type="tel" value={f.phone} onChange={set('phone')} placeholder="Se muestra solo cuando hay trabajo aceptado" /></label>
          {!isPro && <label>Zona<ZoneSelect value={f.zone} onChange={set('zone')} required /></label>}
          <label>Localidad o barrio<input value={f.town} onChange={set('town')} placeholder="Ej.: Coslada, Usera, Chinchón…" /></label>
          {isPro && (
            <>
              <label>Zonas donde trabajas
                <div className="tags">
                  {ZONAS.map((z) => (
                    <button type="button" key={z.id} className={'tag sel ' + (f.zones.includes(z.id) ? 'on' : '')} onClick={() => toggleZone(z.id)}>
                      {z.id}
                    </button>
                  ))}
                </div>
              </label>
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

        <MfaSettings />
        <button className="btn" onClick={logout}>Cerrar sesión</button>
        <a className="btn link" href="#/legal">Privacidad y condiciones</a>
        <button className="btn link danger-link" onClick={borrar}>Borrar mi cuenta</button>
        {api.mode === 'demo' && (
          <button className="btn link" onClick={async () => { await api.resetDemo(); go('/'); refresh() }}>Reiniciar demo (borra datos de prueba)</button>
        )}
      </main>
    </>
  )
}
