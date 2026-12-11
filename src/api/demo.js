// Backend de DEMOSTRACIÓN: todo se guarda en el propio navegador (localStorage).
// Sirve para probar la app sin servidor. Cada móvil tiene sus propios datos.
import { zonasDe } from '../config'
import { resizeImage, blobToDataUrl } from '../lib/image'

const KEY = 'manitas_demo_v2'
const SESSION = 'manitas_demo_session'
const uid = () => Math.random().toString(36).slice(2, 10)
const now = () => new Date().toISOString()
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString()

function seed() {
  const pros = [
    { id: 'p1', name: 'Andrei Popescu', zone: 'Zona Sur', zones: ['Zona Sur', 'Madrid capital'], town: 'Getafe', trades: ['fontaneria', 'manitas'], bio: 'Fontanero con 15 años de experiencia. Averías, cambio de grifería, termos y calentadores.', available: true },
    { id: 'p2', name: 'Luis Martín', zone: 'Zona Sur', zones: ['Zona Sur'], town: 'Parla', trades: ['electricidad'], bio: 'Electricista autorizado. Cuadros, enchufes, iluminación LED, boletines.', available: true },
    { id: 'p3', name: 'Mihai Rusu', zone: 'Zona Sureste', zones: ['Zona Sureste', 'Zona Este'], town: 'Chinchón', trades: ['albanileria', 'pintura', 'manitas'], bio: 'Reformas pequeñas, alicatados, pintura interior y exterior. Comarca de Chinchón y Las Vegas.', available: true },
    { id: 'p4', name: 'Carmen López', zone: 'Madrid capital', zones: ['Madrid capital'], town: 'Villaverde', trades: ['pintura'], bio: 'Pintura de pisos completos, gotelé fuera, lacados.', available: false },
    { id: 'p5', name: 'Javier Sanz', zone: 'Zona Sureste', zones: ['Zona Sureste', 'Zona Sur'], town: 'Aranjuez', trades: ['carpinteria', 'manitas'], bio: 'Carpintería a medida, ajuste de puertas, montaje de muebles y armarios.', available: true },
  ].map((p) => ({ role: 'pro', email: p.id + '@demo', phone: '600 000 000', photos: [], created_at: ago(500), ...p }))
  const clients = [
    { id: 'c1', role: 'cliente', name: 'Ana García', email: 'ana@demo', phone: '611 111 111', zone: 'Zona Sur', zones: [], town: 'Getafe', trades: [], bio: '', photos: [], available: false, created_at: ago(300) },
  ]
  const jobs = [
    { id: 'j1', client_id: 'c1', pro_id: 'p1', type: 'directa', category: 'fontaneria', description: 'Gotea el grifo de la cocina y el sifón pierde agua.', photos: [], zone: 'Zona Sur', town: 'Getafe', urgency: 'semana', price: null, status: 'terminado', created_at: ago(200), finished_at: ago(150) },
  ]
  const reviews = [
    { id: 'r1', job_id: 'j1', from_id: 'c1', to_id: 'p1', stars: 5, comment: 'Puntual y limpio. Lo dejó perfecto.', created_at: ago(140) },
    { id: 'r2', job_id: 'j1', from_id: 'p1', to_id: 'c1', stars: 5, comment: 'Clienta muy amable, todo claro.', created_at: ago(139) },
    { id: 'r3', job_id: 'x', from_id: 'c1', to_id: 'p3', stars: 4, comment: 'Buen alicatado, tardó un día más de lo previsto.', created_at: ago(400) },
    { id: 'r4', job_id: 'y', from_id: 'c1', to_id: 'p2', stars: 5, comment: 'Arregló el cuadro en una hora.', created_at: ago(380) },
  ]
  return { profiles: [...pros, ...clients], jobs, messages: [], reviews }
}

function load() {
  const raw = localStorage.getItem(KEY)
  if (raw) return JSON.parse(raw)
  const d = seed()
  save(d)
  return d
}
function save(d) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d))
  } catch {
    throw new Error('Memoria del navegador llena (modo demo). Usa "Reiniciar demo" en el perfil.')
  }
}
const me = () => localStorage.getItem(SESSION)
const mustMe = () => {
  const id = me()
  if (!id) throw new Error('No has iniciado sesión')
  return id
}

function withRating(d, p) {
  const rs = d.reviews.filter((r) => r.to_id === p.id)
  const rating = rs.length ? rs.reduce((a, r) => a + r.stars, 0) / rs.length : null
  return { ...p, rating, reviews_count: rs.length }
}

export const demo = {
  mode: 'demo',

  async getSession() {
    const d = load()
    const p = d.profiles.find((x) => x.id === me())
    return p ? withRating(d, p) : null
  },
  async demoUsers() {
    const d = load()
    return d.profiles
  },
  async loginAs(id) {
    localStorage.setItem(SESSION, id)
  },
  async signUp({ email, name, role, zone, town }) {
    const d = load()
    if (d.profiles.some((p) => p.email === email)) throw new Error('Ese email ya existe')
    const p = { id: uid(), role, name, email, phone: '', zone: zone || '', zones: zone ? [zone] : [], town: town || '', trades: [], bio: '', photos: [], available: role === 'pro', created_at: now() }
    d.profiles.push(p)
    save(d)
    localStorage.setItem(SESSION, p.id)
    return p
  },
  async signIn({ email }) {
    const d = load()
    const p = d.profiles.find((x) => x.email === email)
    if (!p) throw new Error('No existe ninguna cuenta con ese email')
    localStorage.setItem(SESSION, p.id)
  },
  async signOut() {
    localStorage.removeItem(SESSION)
  },
  async resetPassword() {
    throw new Error('No disponible en modo demo')
  },
  async updatePassword() {},
  async deleteAccount() {
    const d = load()
    const id = mustMe()
    d.profiles = d.profiles.filter((p) => p.id !== id)
    d.jobs = d.jobs.filter((j) => j.client_id !== id && j.pro_id !== id)
    save(d)
    localStorage.removeItem(SESSION)
  },
  async mfaStatus() {
    return { enabled: false, unsupported: true }
  },
  async getContact(jobId) {
    const d = load()
    const j = d.jobs.find((x) => x.id === jobId)
    if (!j || !['aceptado', 'terminado'].includes(j.status)) return null
    const otherId = j.client_id === me() ? j.pro_id : j.client_id
    return d.profiles.find((p) => p.id === otherId)?.phone || null
  },
  async resetDemo() {
    localStorage.removeItem(KEY)
    localStorage.removeItem(SESSION)
  },

  async updateProfile(patch) {
    const d = load()
    const p = d.profiles.find((x) => x.id === mustMe())
    Object.assign(p, patch)
    save(d)
    return p
  },
  async getProfile(id) {
    const d = load()
    const p = d.profiles.find((x) => x.id === id)
    return p ? withRating(d, p) : null
  },
  async listPros({ category, zone } = {}) {
    const d = load()
    return d.profiles
      .filter((p) => p.role === 'pro')
      .filter((p) => !category || p.trades.includes(category))
      .filter((p) => !zone || zonasDe(p).includes(zone))
      .map((p) => withRating(d, p))
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
  },
  async uploadPhoto(file) {
    const blob = await resizeImage(file, 700, 0.6)
    return blobToDataUrl(blob)
  },

  async createJob(job) {
    const d = load()
    const j = { id: uid(), client_id: mustMe(), pro_id: null, photos: [], price: null, created_at: now(), ...job }
    j.status = j.type === 'urgencia' ? 'abierta' : 'pendiente'
    d.jobs.push(j)
    save(d)
    return j
  },
  async getJob(id) {
    return load().jobs.find((j) => j.id === id) || null
  },
  async listMyJobs() {
    const id = mustMe()
    return load()
      .jobs.filter((j) => j.client_id === id || j.pro_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  },
  async listOpenUrgencias() {
    const d = load()
    const p = d.profiles.find((x) => x.id === mustMe())
    return d.jobs
      .filter((j) => j.type === 'urgencia' && j.status === 'abierta')
      .filter((j) => p.trades.includes(j.category) && zonasDe(p).includes(j.zone))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  },
  async respondJob(id, accept) {
    const d = load()
    const j = d.jobs.find((x) => x.id === id)
    if (j.pro_id !== mustMe() || j.status !== 'pendiente') throw new Error('Esta solicitud ya no está pendiente')
    j.status = accept ? 'aceptado' : 'rechazado'
    j.accepted_at = accept ? now() : null
    save(d)
  },
  async acceptUrgencia(id) {
    const d = load()
    const j = d.jobs.find((x) => x.id === id)
    if (!j || j.status !== 'abierta') return false
    j.status = 'aceptado'
    j.pro_id = mustMe()
    j.accepted_at = now()
    save(d)
    return true
  },
  async setStatus(id, status) {
    const d = load()
    const j = d.jobs.find((x) => x.id === id)
    j.status = status
    if (status === 'terminado') j.finished_at = now()
    save(d)
  },

  async listMessages(jobId) {
    return load().messages.filter((m) => m.job_id === jobId)
  },
  async sendMessage(jobId, text) {
    const d = load()
    d.messages.push({ id: uid(), job_id: jobId, sender_id: mustMe(), text, created_at: now() })
    save(d)
  },

  async listReviews(userId) {
    const d = load()
    return d.reviews
      .filter((r) => r.to_id === userId)
      .map((r) => ({ ...r, from_name: d.profiles.find((p) => p.id === r.from_id)?.name || '' }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  },
  async myReviewFor(jobId) {
    return load().reviews.find((r) => r.job_id === jobId && r.from_id === me()) || null
  },
  async addReview({ job_id, to_id, stars, comment }) {
    const d = load()
    d.reviews.push({ id: uid(), job_id, from_id: mustMe(), to_id, stars, comment, created_at: now() })
    save(d)
  },
}
