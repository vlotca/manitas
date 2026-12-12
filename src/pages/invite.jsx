import { useEffect, useState } from 'react'
import { api } from '../api'
import { useLoad, useSession } from '../ui'
import { APP_NAME } from '../config'

const enlaceDe = (code) => `${location.origin}${location.pathname}#/r/${code}`
const fechaCorta = (d) => new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })

// Invitar con código, enlace o QR. Los profesionales ganan prioridad y meses gratis.
export function InviteCard() {
  const { me } = useSession()
  const inv = useLoad(() => api.misInvitaciones(), [])
  const [qr, setQr] = useState('')
  const [copiado, setCopiado] = useState(false)
  const code = inv.data?.code
  const link = code ? enlaceDe(code) : ''
  useEffect(() => {
    if (!link) return
    import('qrcode').then((Q) => Q.toDataURL(link, { width: 600, margin: 2, errorCorrectionLevel: 'M' })).then(setQr).catch(() => {})
  }, [link])
  if (!code) return null
  const isPro = me.role === 'pro'
  const texto = isPro
    ? `Te invito a ${APP_NAME}, la app de reparaciones y reformas. Regístrate con mi código ${code}:`
    : `Para reparaciones en casa uso ${APP_NAME}. Regístrate con mi código ${code}:`
  async function copiar() {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      prompt('Copia tu enlace:', link)
    }
    setCopiado(true)
    setTimeout(() => setCopiado(false), 3000)
  }
  const d = inv.data
  return (
    <div className="card invite">
      <b>🎁 Invita {isPro ? 'y gana' : 'a tus conocidos'}</b>
      {isPro ? (
        <p className="small">
          Por cada <b>profesional</b> que se registre con tu código y se verifique: <b>30 días de prioridad</b> en las solicitudes y <b>1 mes gratis</b> si algún día hay cuota.
          Por cada <b>cliente</b> que termine su primer trabajo: <b>7 días de prioridad</b>.
        </p>
      ) : (
        <p className="small muted">Comparte tu enlace o enseña el QR. Se registran con tu código ya puesto.</p>
      )}
      <div className="invite-code" aria-label="Tu código">{code}</div>
      {qr && (
        <div className="invite-qr">
          <img src={qr} alt={'QR con tu enlace de invitación ' + code} />
          <a className="btn sm" href={qr} download={`socorron-${code}.png`}>⬇️ Descargar QR para imprimir</a>
        </div>
      )}
      <div className="row">
        {navigator.share && (
          <button className="btn primary grow" onClick={() => navigator.share({ title: APP_NAME, text: texto, url: link }).catch(() => {})}>📤 Compartir</button>
        )}
        <a className="btn grow" href={`https://wa.me/?text=${encodeURIComponent(texto + ' ' + link)}`} target="_blank" rel="noreferrer">WhatsApp</a>
        <button className="btn grow" onClick={copiar}>{copiado ? '✓ Copiado' : '🔗 Copiar'}</button>
      </div>
      {isPro && (
        <div className="invite-stats small">
          <span><b>{d.invitados}</b> {d.invitados === 1 ? 'invitado' : 'invitados'}</span>
          <span><b>{d.premiados}</b> {d.premiados === 1 ? 'premio' : 'premios'}</span>
          <span><b>{d.meses_gratis}</b> {d.meses_gratis === 1 ? 'mes gratis' : 'meses gratis'}</span>
          {d.prioridad_hasta && <span className="ok">⭐ Prioridad hasta el {fechaCorta(d.prioridad_hasta)}</span>}
        </div>
      )}
    </div>
  )
}

// Campo del registro: muestra quién te invita
export function RefField({ value, onChange }) {
  const [quien, setQuien] = useState(null)
  useEffect(() => {
    setQuien(null)
    const c = value.trim()
    if (!/^[A-Za-z]{4}-\d{4}$/.test(c)) return
    const t = setTimeout(() => api.refInfo(c).then((n) => setQuien(n ? `✓ Te invita ${n}` : 'Código no encontrado')).catch(() => {}), 300)
    return () => clearTimeout(t)
  }, [value])
  return (
    <label>
      Código de invitación <span className="muted small">(opcional)</span>
      <input value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} placeholder="Ej.: JAVI-4821" autoCapitalize="characters" maxLength={9} />
      {quien && <span className={'small ' + (quien.startsWith('✓') ? 'ok' : 'muted')}>{quien}</span>}
    </label>
  )
}
