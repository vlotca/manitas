// Backend REAL con Supabase (cuentas, base de datos y fotos compartidas entre usuarios).
import { createClient } from '@supabase/supabase-js'
import { grupoDeZona } from '../config'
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
    onAuthChange: (cb) => sb.auth.onAuthStateChange(() => cb()).data.subscription,

    async getSession() {
      const { data } = await sb.auth.getSession()
      const id = data.session?.user?.id
      if (!id) return null
      return ok(await sb.from('profiles_rated').select('*').eq('id', id).maybeSingle())
    },
    async signUp({ email, password, name, role, zone }) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name, role, zone } } })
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
      return ok(await sb.from('profiles').update(patch).eq('id', id).select().single())
    },
    async getProfile(id) {
      return ok(await sb.from('profiles_rated').select('*').eq('id', id).maybeSingle())
    },
    async listPros({ category, zone } = {}) {
      let q = sb.from('profiles_rated').select('*').eq('role', 'pro')
      if (category) q = q.contains('trades', [category])
      let rows = ok(await q)
      if (zone) {
        const g = grupoDeZona(zone)
        rows = rows.filter((p) => grupoDeZona(p.zone) === g)
      }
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
      const id = await uidNow()
      const me = ok(await sb.from('profiles').select('*').eq('id', id).single())
      if (!me.trades.length) return []
      const rows = ok(await sb.from('jobs').select('*').eq('type', 'urgencia').eq('status', 'abierta').in('category', me.trades).order('created_at', { ascending: false }))
      const g = grupoDeZona(me.zone)
      return rows.filter((j) => grupoDeZona(j.zone) === g)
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
