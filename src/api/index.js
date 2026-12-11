import { makeSupabaseApi } from './supabase'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
if (!url || !key) throw new Error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (.env.production o .env.local)')

export const api = makeSupabaseApi(url, key)
