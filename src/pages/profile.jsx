import { useState } from 'react'
import { api } from '../api'
import { CATEGORIAS, textoCobro } from '../config'
import { Header, PhotoPicker, Stars, useSession, go } from '../ui'
import { ZoneSelect } from './auth'

export function MyProfile() {
  const { me, refresh } = useSession()
  const [f, setF] = useState({ name: me.name, phone: me.phone || '', zone: me.zone || '', trades: me.trades || [], bio: me.bio || '', photos: me.photos || [] })
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const set = (k) => (v) => setF({ ...f, [k]: v?.target ? v.target.value : v })
  const toggleTrade = (id) => set('trades')(f.trades.includes(id) ? f.trades.filter((t) => t !== id) : [...f.trades, id])
  const isPro = me.role === 'pro'

  async function save(e) {
    e.preventDefault()
    setErr('')
    try {
      await api.updateProfile(isPro ? f : { name: f.name, phone: f.phone, zone: f.zone })
      await refresh()
      setMsg('Guardado ✓')
      setTimeout(() => setMsg(''), 2000)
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
          <label>Zona<ZoneSelect value={f.zone} onChange={set('zone')} required /></label>
          {isPro && (
            <>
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

        <button className="btn" onClick={logout}>Cerrar sesión</button>
        {api.mode === 'demo' && (
          <button className="btn link" onClick={async () => { await api.resetDemo(); go('/'); refresh() }}>Reiniciar demo (borra datos de prueba)</button>
        )}
      </main>
    </>
  )
}
