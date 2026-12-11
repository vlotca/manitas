// Supabase Edge Function "push": envía un aviso a todos los móviles de un usuario.
// La llama la base de datos (notify_user) con la cabecera x-push-secret.
// Secretos necesarios en Supabase (Edge Functions › Secrets): PUSH_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY')!
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY')!
const PUSH_SECRET = Deno.env.get('PUSH_SECRET')!

webpush.setVapidDetails('mailto:sllotca+manitas@gmail.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

Deno.serve(async (req) => {
  if (req.headers.get('x-push-secret') !== PUSH_SECRET) return new Response('No autorizado', { status: 401 })
  const { user_id, title, body, url } = await req.json()
  const { data: subs, error } = await sb.from('push_subscriptions').select('*').eq('user_id', user_id)
  if (error) return new Response(error.message, { status: 500 })

  const payload = JSON.stringify({ title, body, url })
  let sent = 0
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'high' })
        sent++
      } catch (e) {
        // Suscripción caducada o anulada: se borra
        if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        else console.error('push error', e?.statusCode, e?.body)
      }
    }),
  )
  return Response.json({ sent })
})
