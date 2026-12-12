// ─── Ajustes de negocio: todo lo que se puede cambiar sin tocar el resto ───

export const APP_NAME = 'Socorrón'

export const CATEGORIAS = [
  { id: 'fontaneria', nombre: 'Fontanería', icono: '🚰' },
  { id: 'electricidad', nombre: 'Electricidad', icono: '⚡' },
  { id: 'albanileria', nombre: 'Albañilería', icono: '🧱' },
  { id: 'carpinteria', nombre: 'Carpintería', icono: '🪚' },
  { id: 'pintura', nombre: 'Pintura', icono: '🎨' },
  { id: 'manitas', nombre: 'Manitas general', icono: '🔧' },
]

// Zonas = capitales de provincia de España (cada una cubre su provincia). El profesional elige en cuáles trabaja;
// la del cliente se saca del código postal de su dirección (los 2 primeros dígitos = provincia).
// Si un día hay muchos profesionales en una provincia, se puede volver a dividir en zonas más pequeñas.
export const ZONAS = [
  { id: 'A Coruña', provincia: 'A Coruña', cp: '15' },
  { id: 'Albacete', provincia: 'Albacete', cp: '02' },
  { id: 'Alicante', provincia: 'Alicante', cp: '03' },
  { id: 'Almería', provincia: 'Almería', cp: '04' },
  { id: 'Ávila', provincia: 'Ávila', cp: '05' },
  { id: 'Badajoz', provincia: 'Badajoz', cp: '06' },
  { id: 'Barcelona', provincia: 'Barcelona', cp: '08' },
  { id: 'Bilbao', provincia: 'Bizkaia', cp: '48' },
  { id: 'Burgos', provincia: 'Burgos', cp: '09' },
  { id: 'Castellón de la Plana', provincia: 'Castellón', cp: '12' },
  { id: 'Ceuta', provincia: 'Ceuta', cp: '51' },
  { id: 'Ciudad Real', provincia: 'Ciudad Real', cp: '13' },
  { id: 'Cuenca', provincia: 'Cuenca', cp: '16' },
  { id: 'Cáceres', provincia: 'Cáceres', cp: '10' },
  { id: 'Cádiz', provincia: 'Cádiz', cp: '11' },
  { id: 'Córdoba', provincia: 'Córdoba', cp: '14' },
  { id: 'Girona', provincia: 'Girona', cp: '17' },
  { id: 'Granada', provincia: 'Granada', cp: '18' },
  { id: 'Guadalajara', provincia: 'Guadalajara', cp: '19' },
  { id: 'Huelva', provincia: 'Huelva', cp: '21' },
  { id: 'Huesca', provincia: 'Huesca', cp: '22' },
  { id: 'Jaén', provincia: 'Jaén', cp: '23' },
  { id: 'Las Palmas de Gran Canaria', provincia: 'Las Palmas', cp: '35' },
  { id: 'León', provincia: 'León', cp: '24' },
  { id: 'Lleida', provincia: 'Lleida', cp: '25' },
  { id: 'Logroño', provincia: 'La Rioja', cp: '26' },
  { id: 'Lugo', provincia: 'Lugo', cp: '27' },
  { id: 'Madrid', provincia: 'Madrid', cp: '28' },
  { id: 'Melilla', provincia: 'Melilla', cp: '52' },
  { id: 'Murcia', provincia: 'Murcia', cp: '30' },
  { id: 'Málaga', provincia: 'Málaga', cp: '29' },
  { id: 'Ourense', provincia: 'Ourense', cp: '32' },
  { id: 'Oviedo', provincia: 'Asturias', cp: '33' },
  { id: 'Palencia', provincia: 'Palencia', cp: '34' },
  { id: 'Palma', provincia: 'Islas Baleares', cp: '07' },
  { id: 'Pamplona', provincia: 'Navarra', cp: '31' },
  { id: 'Pontevedra', provincia: 'Pontevedra', cp: '36' },
  { id: 'Salamanca', provincia: 'Salamanca', cp: '37' },
  { id: 'San Sebastián', provincia: 'Gipuzkoa', cp: '20' },
  { id: 'Santa Cruz de Tenerife', provincia: 'Santa Cruz de Tenerife', cp: '38' },
  { id: 'Santander', provincia: 'Cantabria', cp: '39' },
  { id: 'Segovia', provincia: 'Segovia', cp: '40' },
  { id: 'Sevilla', provincia: 'Sevilla', cp: '41' },
  { id: 'Soria', provincia: 'Soria', cp: '42' },
  { id: 'Tarragona', provincia: 'Tarragona', cp: '43' },
  { id: 'Teruel', provincia: 'Teruel', cp: '44' },
  { id: 'Toledo', provincia: 'Toledo', cp: '45' },
  { id: 'Valencia', provincia: 'Valencia', cp: '46' },
  { id: 'Valladolid', provincia: 'Valladolid', cp: '47' },
  { id: 'Vitoria-Gasteiz', provincia: 'Álava', cp: '01' },
  { id: 'Zamora', provincia: 'Zamora', cp: '49' },
  { id: 'Zaragoza', provincia: 'Zaragoza', cp: '50' },
]
export const zonaPorCP = (cp) => ZONAS.find((z) => z.cp === String(cp || '').slice(0, 2))?.id || ''
export const nombreZona = (id) => {
  const z = ZONAS.find((z) => z.id === id)
  return z && z.provincia !== z.id ? `${z.id} (${z.provincia})` : id || ''
}
export const zonasDe = (p) => (p?.zones?.length ? p.zones : p?.zone ? [p.zone] : [])
export const nombreCompleto = (x) => [x?.name, x?.apellidos].filter(Boolean).join(' ')
export const lugar = (x) => [...new Set([x.town, x.zone].filter(Boolean))].join(', ')

// Plazos. Con plazo, el profesional que acepta se compromete a ir dentro de él (si no, pasa al final de la cola).
// "Sin prisa" no tiene plazo y la solicitud se envía de golpe a más profesionales.
export const URGENCIA = [
  { id: 'flexible', nombre: 'Sin prisa', horas: 0, envio: 6, nota: 'Sin plazo. Se envía a 6 profesionales a la vez.' },
  { id: 'semana', nombre: 'Esta semana', horas: 168, envio: 3, nota: 'El profesional que acepte se compromete a ir en el horario que has elegido.' },
  { id: 'pronto', nombre: 'En 24-48 h', horas: 48, envio: 3, nota: 'El profesional que acepte se compromete a ir en el horario que has elegido.' },
]
// Cuándo se pregunta al cliente si el trabajo está terminado (horas desde que se acepta)
export const avisoTerminadoDe = (j) =>
  j?.accepted_at ? new Date(new Date(j.accepted_at).getTime() + (j.type === 'urgencia' ? 6 : j.urgency === 'pronto' ? 48 : 168) * 3600e3) : null
export const plazoDe = (j) => {
  const u = URGENCIA.find((u) => u.id === j?.urgency)
  return u?.horas && j.accepted_at ? new Date(new Date(j.accepted_at).getTime() + u.horas * 3600e3) : null
}

// Precio de URGENCIAS (sin IVA): desplazamiento + primera hora de mano de obra. Editable por oficio.
// Si se cambia, cambiar también precio_urgencia() en SQL (019_seguridad.sql).
export const PRECIO_URGENCIA = {
  fontaneria: 150,
  electricidad: 150,
  albanileria: 150,
  carpinteria: 150,
  pintura: 150,
  manitas: 150,
}
export const IVA = 0.21
export const conIva = (n) => (Math.round(n * (1 + IVA) * 100) / 100).toLocaleString('es-ES', { minimumFractionDigits: 2 })
export const TEXTO_PRECIO_URGENCIA = 'Incluye el desplazamiento y la primera hora de trabajo en casa. Si hace falta más tiempo, se acuerda con el profesional. Los materiales pequeños de hasta 15 € (el 10 % del precio) están incluidos; si cuestan más, se pagan aparte.'

// Modelo de cobro al profesional. Opciones previstas: 'gratis' | 'por_trabajo' | 'cuota'
export const COBRO = {
  modelo: 'gratis',
  por_trabajo: 5, // € por trabajo aceptado
  cuota: 15, // €/mes
}
export const textoCobro = () =>
  COBRO.modelo === 'gratis'
    ? 'Gratis durante el lanzamiento.'
    : COBRO.modelo === 'por_trabajo'
      ? `${COBRO.por_trabajo} € por trabajo aceptado. Rechazar no cuesta nada.`
      : `${COBRO.cuota} €/mes, trabajos ilimitados.`

export const catNombre = (id) => CATEGORIAS.find((c) => c.id === id)?.nombre || id
export const catIcono = (id) => CATEGORIAS.find((c) => c.id === id)?.icono || '🔧'

// Datos legales (aviso legal y privacidad)
export const LEGAL = {
  titular: 'Veaceslav Lotca',
  nif: 'Y1960136K',
  domicilio: 'C/ Abad Juan Catalán 22, 28032 Madrid',
  email: 'sllotca+manitas@gmail.com',
  fecha: '12 de diciembre de 2026',
  diasBackup: 7, // Supabase guarda copias diarias como máximo 7 días (plan Pro); en el plan gratis no hay copias accesibles
  get cobro() {
    return textoCobro()
  },
}

// Clave pública para avisos push (la privada está solo en Supabase)
export const VAPID_PUBLIC_KEY = 'BEScRZO_6dBdHQr49RfH9z7ErMwltKidrDFORId4ksmrc6d7NRZNqouB0-MaKVoRDN0wxNbleJMIvDrWwksPRSQ'

// Horas que tiene un profesional para responder una solicitud (igual que offer_hours() en la base de datos)
export const HORAS_OFERTA = 24

// Minutos que dura una urgencia abierta (igual que urgencia_minutes() en la base de datos)
export const MINUTOS_URGENCIA = 30
