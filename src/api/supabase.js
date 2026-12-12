// Backend con Supabase (cuentas, base de datos, fotos y avisos).
import { createClient } from '@supabase/supabase-js'
import { resizeImage } from '../lib/image'
import { MINUTOS_URGENCIA } from '../config'

export function makeSupabaseApi(url, key) {
  const sb = createClient(url, key)
  const ok = ({ data, error }) => {
    if (error) throw new Error(error.message)
    return data
  }
  const uidNow = async () => {
    const { data } = await sb.auth.getSession()
    const id = data.session?.user?.id
    if (!id) throw new Error('No has iniciado sesión')
    return id
  }
  const myBlocks = async () => {
    const { data } = await sb.auth.getSession()
    if (!data.session) return []
    return (ok(await sb.from('blocks').select('blocked')) || []).map((b) => b.blocked)
  }

  const api = {
    onAuthChange: (cb) => sb.auth.onAuthStateChange((event) => setTimeout(() => cb(event), 0)).data.subscription,

    // ─── Cuenta ───
    async getSession() {
      const { data } = await sb.auth.getSession()
      const id = data.session?.user?.id
      if (!id) return null
      const aal = ok(await sb.auth.mfa.getAuthenticatorAssuranceLevel())
      if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') return { needsMfa: true }
      const me = ok(await sb.rpc('my_profile'))[0]
      if (!me) return null
      const r = ok(await sb.from('profiles_rated').select('rating, reviews_count').eq('id', id).maybeSingle())
      const admin = ok(await sb.rpc('is_admin'))
      return { ...me, ...r, is_admin: admin }
    },
    async signUp({ email, password, name, role, zone, ref }) {
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { name, role, zone, ...(ref?.trim() ? { ref: ref.trim().toUpperCase() } : {}) }, emailRedirectTo: location.origin + location.pathname },
      })
      if (error) throw new Error(error.message)
      if (!data.session) return { needsConfirm: true }
      return data.user
    },
    async signIn({ email, password }) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error)
        throw new Error(
          error.message === 'Invalid login credentials'
            ? 'Email o contraseña incorrectos'
            : error.message === 'Email not confirmed'
              ? 'Confirma tu email: abre el enlace que te hemos enviado'
              : error.message,
        )
    },
    async signOut() {
      await sb.auth.signOut()
    },
    async changeEmail(email) {
      ok(await sb.auth.updateUser({ email }, { emailRedirectTo: location.origin + location.pathname }))
    },
    async resetPassword(email) {
      ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }))
    },
    async updatePassword(password) {
      ok(await sb.auth.updateUser({ password }))
    },
    // Volver a pedir contraseña (y código 2FA si lo tiene) antes de algo irreversible
    async reauth(password, code) {
      const { data } = await sb.auth.getSession()
      const email = data.session?.user?.email
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw new Error('Contraseña incorrecta')
      const aal = ok(await sb.auth.mfa.getAuthenticatorAssuranceLevel())
      if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        if (!code) throw new Error('Escribe el código de tu app de verificación')
        await api.mfaVerify(null, code)
      }
    },
    async deleteAccount() {
      ok(await sb.rpc('delete_my_account'))
      await sb.auth.signOut({ scope: 'local' })
    },

    // ─── Verificación en 2 pasos ───
    async mfaStatus() {
      const f = ok(await sb.auth.mfa.listFactors())
      return { enabled: f.totp.length > 0, factorId: f.totp[0]?.id }
    },
    async mfaEnroll() {
      const f = ok(await sb.auth.mfa.listFactors())
      for (const x of f.all.filter((x) => x.status === 'unverified')) await sb.auth.mfa.unenroll({ factorId: x.id })
      const d = ok(await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Socorrón ' + Date.now() }))
      return { factorId: d.id, qr: d.totp.qr_code, secret: d.totp.secret }
    },
    async mfaVerify(factorId, code) {
      if (!factorId) factorId = ok(await sb.auth.mfa.listFactors()).totp[0]?.id
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.trim() })
      if (error) throw new Error(/invalid|expired/i.test(error.message) ? 'Código incorrecto o caducado' : error.message)
    },
    async mfaDisable(factorId) {
      ok(await sb.auth.mfa.unenroll({ factorId }))
      await sb.auth.refreshSession()
    },

    // ─── Perfiles ───
    async updateProfile(patch) {
      const id = await uidNow()
      ok(await sb.from('profiles').update(patch).eq('id', id))
    },
    async getProfile(id) {
      return ok(await sb.from('profiles_rated').select('*').eq('id', id).maybeSingle())
    },
    async listPros({ category, zone } = {}) {
      let q = sb.from('profiles_rated').select('*').eq('role', 'pro')
      if (category) q = q.contains('trades', [category])
      if (zone) q = q.contains('zones', [zone])
      const [rows, blocked] = await Promise.all([q.then(ok), myBlocks()])
      return rows
        .filter((p) => !blocked.includes(p.id))
        .sort((a, b) => (b.verif_status === 'verificado') - (a.verif_status === 'verificado') || (b.rating || 0) - (a.rating || 0))
    },
    // ─── Mis profesionales (cartera del cliente) ───
    async listFavorites() {
      const favs = ok(await sb.from('favorites').select('pro_id').order('created_at', { ascending: false }))
      if (!favs.length) return []
      const ids = favs.map((f) => f.pro_id)
      const rows = ok(await sb.from('profiles_rated').select('*').in('id', ids))
      return ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean)
    },
    async isFavorite(proId) {
      return !!ok(await sb.from('favorites').select('pro_id').eq('pro_id', proId).maybeSingle())
    },
    async setFavorite(proId, on) {
      if (on) ok(await sb.from('favorites').upsert({ client_id: await uidNow(), pro_id: proId }, { ignoreDuplicates: true }))
      else ok(await sb.from('favorites').delete().eq('pro_id', proId))
    },
    async uploadPhoto(file, bucket = 'fotos') {
      const id = await uidNow()
      const isImg = file.type.startsWith('image/')
      const body = isImg ? await resizeImage(file, bucket === 'documentos' ? 1600 : 1000) : file
      const ext = isImg ? 'jpg' : (file.name.split('.').pop() || 'pdf').toLowerCase()
      const path = `${id}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
      ok(await sb.storage.from(bucket).upload(path, body, { contentType: isImg ? 'image/jpeg' : file.type }))
      return bucket === 'fotos' ? sb.storage.from('fotos').getPublicUrl(path).data.publicUrl : path
    },
    async requestVerification(file) {
      const path = await api.uploadPhoto(file, 'documentos')
      ok(await sb.rpc('request_verification', { doc: path }))
    },
    async docUrl(path) {
      return ok(await sb.storage.from('documentos').createSignedUrl(path, 600)).signedUrl
    },

    // ─── Trabajos y ofertas ───
    async createJob({ address, aprox, ...job }, target) {
      const client_id = await uidNow()
      const status = job.type === 'urgencia' ? 'abierta' : 'pendiente'
      const j = ok(await sb.from('jobs').insert({ ...job, pro_id: null, client_id, status }).select().single())
      const r = await sb.from('job_address').insert({ job_id: j.id, address, ...(aprox ? { aprox } : {}) })
      // Por si aún no se ha ejecutado 020_direccion_verificados.sql
      ok(r.error && /aprox/.test(r.error.message) ? await sb.from('job_address').insert({ job_id: j.id, address }) : r)
      if (j.type === 'directa') {
        try {
          await api.sendOffers(j.id, target || null)
        } catch (e) {
          j.offerError = e.message
        }
      }
      return j
    },
    async sendOffers(jobId, target = null) {
      return ok(await sb.rpc('send_offers', { job: jobId, target }))
    },
    async listOffers(jobId) {
      return ok(await sb.from('job_offers').select('*, pro:profiles!job_offers_pro_id_fkey(name)').eq('job_id', jobId).order('round').order('created_at'))
    },
    async listMyOffers() {
      const id = await uidNow()
      return ok(await sb.from('job_offers').select('*, job:jobs(*)').eq('pro_id', id).eq('status', 'pendiente').order('created_at', { ascending: false }))
    },
    async myOfferFor(jobId) {
      const id = await uidNow()
      return ok(await sb.from('job_offers').select('*').eq('job_id', jobId).eq('pro_id', id).maybeSingle())
    },
    async acceptOffer(id) {
      return ok(await sb.rpc('accept_offer', { offer: id }))
    },
    async rejectOffer(id) {
      ok(await sb.rpc('reject_offer', { offer: id }))
    },
    async getJob(id) {
      return ok(await sb.from('jobs').select('*').eq('id', id).maybeSingle())
    },
    async listMyJobs() {
      const id = await uidNow()
      return ok(await sb.from('jobs').select('*').or(`client_id.eq.${id},pro_id.eq.${id}`).order('created_at', { ascending: false }))
    },
    async listOpenUrgencias() {
      await uidNow()
      const me = ok(await sb.rpc('my_profile'))[0]
      if (!me || !me.trades.length || !me.zones.length) return []
      const [rows, blocked] = await Promise.all([
        sb.from('jobs').select('*').eq('type', 'urgencia').eq('status', 'abierta').in('category', me.trades).in('zone', me.zones).gt('created_at', new Date(Date.now() - MINUTOS_URGENCIA * 60e3).toISOString()).order('created_at', { ascending: false }).then(ok),
        myBlocks(),
      ])
      return rows.filter((j) => j.client_id !== me.id && !blocked.includes(j.client_id))
    },
    async reopenUrgencia(id) {
      ok(await sb.rpc('reopen_urgencia', { job: id }))
    },
    async urgenciaADirecta(id) {
      return ok(await sb.rpc('urgencia_a_directa', { job: id }))
    },
    async myActivity() {
      return ok(await sb.rpc('my_activity'))
    },
    async acceptUrgencia(id) {
      return ok(await sb.rpc('accept_urgencia', { job: id }))
    },
    async setStatus(id, status) {
      ok(await sb.rpc('set_job_status', { job: id, new_status: status }))
    },
    async ausenciasCliente(jobId) {
      return ok(await sb.rpc('ausencias_cliente', { job: jobId }))
    },
    async reportarAusencia(jobId) {
      ok(await sb.rpc('reportar_ausencia', { job: jobId }))
    },
    async disputarAusencia(jobId) {
      ok(await sb.rpc('disputar_ausencia', { job: jobId }))
    },
    async marcarCumplido(jobId, ok_) {
      ok(await sb.rpc('marcar_cumplido', { job: jobId, ok: ok_ }))
    },
    async misInvitaciones() {
      return ok(await sb.rpc('mis_invitaciones'))
    },
    async refInfo(code) {
      return ok(await sb.rpc('ref_info', { code }))
    },
    async getAddress(jobId) {
      return ok(await sb.rpc('job_address_for', { job: jobId }))
    },
    async getContact(jobId) {
      return ok(await sb.rpc('job_contact', { job: jobId }))
    },

    // ─── Presupuestos ───
    async listQuotes(jobId) {
      return ok(await sb.from('quotes').select('*').eq('job_id', jobId).order('created_at'))
    },
    async sendQuote({ job_id, amount, fecha, notes }) {
      const pro_id = await uidNow()
      ok(await sb.from('quotes').insert({ job_id, pro_id, amount, fecha: fecha || null, notes }))
    },
    async respondQuote(id, accept) {
      ok(await sb.rpc('respond_quote', { quote: id, accept }))
    },

    // ─── Chat ───
    async unread() {
      return ok(await sb.rpc('mis_no_leidos'))
    },
    async markRead(jobId) {
      await sb.rpc('marcar_leido', { job: jobId })
    },
    async listMessages(jobId) {
      return ok(await sb.from('messages').select('*').eq('job_id', jobId).order('created_at'))
    },
    async sendMessage(jobId, text, photo = null) {
      const sender_id = await uidNow()
      ok(await sb.from('messages').insert({ job_id: jobId, sender_id, text, photo }))
    },

    // ─── Valoraciones ───
    async listReviews(userId) {
      const rows = ok(await sb.from('reviews').select('*, from:profiles!reviews_from_id_fkey(name)').eq('to_id', userId).order('created_at', { ascending: false }))
      return rows.map((r) => ({ ...r, from_name: r.from?.name || '' }))
    },
    async myReviewFor(jobId) {
      const id = await uidNow()
      return ok(await sb.from('reviews').select('*').eq('job_id', jobId).eq('from_id', id).maybeSingle())
    },
    async addReview({ job_id, to_id, stars, comment }) {
      const from_id = await uidNow()
      ok(await sb.from('reviews').insert({ job_id, from_id, to_id, stars, comment }))
    },

    // ─── Denunciar y bloquear ───
    async report({ target_id, job_id, reason }) {
      const reporter_id = await uidNow()
      ok(await sb.from('reports').insert({ reporter_id, target_id, job_id: job_id || null, reason }))
    },
    async isBlocked(id) {
      return (await myBlocks()).includes(id)
    },
    async block(id) {
      const blocker = await uidNow()
      ok(await sb.from('blocks').upsert({ blocker, blocked: id }))
    },
    async unblock(id) {
      const blocker = await uidNow()
      ok(await sb.from('blocks').delete().eq('blocker', blocker).eq('blocked', id))
    },

    // ─── Administración ───
    adminUsers: async (q = '') => ok(await sb.rpc('admin_users', { q })),
    adminJobs: async () => ok(await sb.rpc('admin_jobs')),
    adminReports: async () => ok(await sb.rpc('admin_reports')),
    adminSetBlocked: async (uid, value) => ok(await sb.rpc('admin_set_blocked', { uid, value })),
    adminSetVerif: async (uid, value) => ok(await sb.rpc('admin_set_verif', { uid, value })),
    adminResolve: async (rid, note) => ok(await sb.rpc('admin_resolve_report', { rid, note })),

    // ─── Avisos push ───
    async savePush(sub) {
      const user_id = await uidNow()
      const j = sub.toJSON()
      ok(await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, user_id, p256dh: j.keys.p256dh, auth: j.keys.auth }))
    },
    async removePush(endpoint) {
      ok(await sb.from('push_subscriptions').delete().eq('endpoint', endpoint))
    },
  }
  return api
}
