// Si hay claves de Supabase se usa el backend real; si no, el modo demo (datos en el navegador).
import { demo } from './demo'
import { makeSupabaseApi } from './supabase'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const api = url && key ? makeSupabaseApi(url, key) : demo
