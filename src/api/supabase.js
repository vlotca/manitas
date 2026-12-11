// Backend REAL con Supabase (cuentas, base de datos y fotos compartidas entre usuarios).
import { createClient } from '@supabase/supabase-js'
import { resizeImage } from '../lib/image'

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

  return {
    mode: 'supabase',
    onAuthChange: (cb) => sb.auth.onAuthStateChange((event) => setTimeout(() => cb(event), 0)).data.subscription,

    async getSession() {
      const { data } = await sb.auth.getSession()
      const id = data.session?.user?.id
      if (!id) return null
      const aal = ok(await sb.auth.mfa.getAuthenticatorAssuranceLevel())
      if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') return { needsMfa: true }
      const me = ok(await sb.rpc('my_profile'))[0]
      if (!me) return null
      const r = ok(await sb.from('profiles_rated').select('rating, reviews_count').eq('id', id).maybeSingle())
      return { ...me, ...r }
    },
    async resetPassword(email) {
      ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }))
    },
    async updatePassword(password) {
      ok(await sb.auth.updateUser({ password }))
    },
    async deleteAccount() {
      ok(await sb.rpc('delete_my_account'))
      await sb.auth.signOut()
    },
    // ─── Verificación en 2 pasos (TOTP) ───
    async mfaStatus() {
      const f = ok(await sb.auth.mfa.listFactors())
      return { enabled: f.totp.length > 0, factorId: f.totp[0]?.id }
    },
    async mfaEnroll() {
      const f = ok(await sb.auth.mfa.listFactors())
      for (const x of f.all.filter((x) => x.status === 'unverified')) await sb.auth.mfa.unenroll({ factorId: x.id })
      const d = ok(await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Manitas ' + Date.now() }))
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
    async getContact(jobId) {
      return ok(await sb.rpc('job_contact', { job: jobId }))
    },
    async signUp({ email, password, name, role, zone, town }) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name, role, zone, town }, emailRedirectTo: location.origin + location.pathname } })
      if (error) throw new Error(error.message)
      if (!data.session) return { needsConfirm: true }
      return data.user
    },
    async signIn({ email, password }) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos' : error.message)
    },
    async signOut() {
      await sb.auth.signOut()
    },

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
      const rows = ok(await q)
      return rows.sort((a, b) => (b.rating || 0) - (a.rating || 0))
    },
    async uploadPhoto(file) {
      const id = await uidNow()
      const blob = await resizeImage(file)
      const path = `${id}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`
      ok(await sb.storage.from('fotos').upload(path, blob, { contentType: 'image/jpeg' }))
      return sb.storage.from('fotos').getPublicUrl(path).data.publicUrl
    },

    async createJob(job) {
      const client_id = await uidNow()
      const status = job.type === 'urgencia' ? 'abierta' : 'pendiente'
      return ok(await sb.from('jobs').insert({ ...job, client_id, status }).select().single())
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
      return ok(await sb.from('jobs').select('*').eq('type', 'urgencia').eq('status', 'abierta').in('category', me.trades).in('zone', me.zones).order('created_at', { ascending: false }))
    },
    async respondJob(id, accept) {
      ok(await sb.rpc('respond_job', { job: id, accept }))
    },
    async acceptUrgencia(id) {
      return ok(await sb.rpc('accept_urgencia', { job: id }))
    },
    async setStatus(id, status) {
      ok(await sb.rpc('set_job_status', { job: id, new_status: status }))
    },

    async listMessages(jobId) {
      return ok(await sb.from('messages').select('*').eq('job_id', jobId).order('created_at'))
    },
    async sendMessage(jobId, text) {
      const sender_id = await uidNow()
      ok(await sb.from('messages').insert({ job_id: jobId, sender_id, text }))
    },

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
  }
}
