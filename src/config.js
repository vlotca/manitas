// ─── Ajustes de negocio: todo lo que se puede cambiar sin tocar el resto ───

export const APP_NAME = 'Manitas'

export const CATEGORIAS = [
  { id: 'fontaneria', nombre: 'Fontanería', icono: '🚰' },
  { id: 'electricidad', nombre: 'Electricidad', icono: '⚡' },
  { id: 'albanileria', nombre: 'Albañilería', icono: '🧱' },
  { id: 'carpinteria', nombre: 'Carpintería', icono: '🪚' },
  { id: 'pintura', nombre: 'Pintura', icono: '🎨' },
  { id: 'manitas', nombre: 'Manitas general', icono: '🔧' },
]

// Zonas amplias (se puede afinar más adelante). El profesional elige en cuáles trabaja;
// el cliente elige una y pone su dirección completa en cada solicitud.
export const ZONAS = [
  { id: 'Madrid capital', ejemplos: 'Todos los distritos' },
  { id: 'Zona Norte', ejemplos: 'Alcobendas, San Sebastián de los Reyes, Tres Cantos, Colmenar Viejo, Algete' },
  { id: 'Zona Este', ejemplos: 'Coslada, San Fernando de Henares, Torrejón, Alcalá de Henares, Mejorada, Velilla' },
  { id: 'Zona Sur', ejemplos: 'Getafe, Leganés, Fuenlabrada, Alcorcón, Móstoles, Parla, Pinto, Valdemoro' },
  { id: 'Zona Sureste', ejemplos: 'Rivas, Arganda, Chinchón, Aranjuez, Morata, Colmenar de Oreja, Villarejo' },
  { id: 'Zona Oeste', ejemplos: 'Pozuelo, Majadahonda, Las Rozas, Boadilla, Villaviciosa de Odón' },
  { id: 'Sierra', ejemplos: 'Collado Villalba, Galapagar, Torrelodones, Guadarrama, Sierra Norte' },
]
export const zonasDe = (p) => (p?.zones?.length ? p.zones : p?.zone ? [p.zone] : [])
export const nombreCompleto = (x) => [x?.name, x?.apellidos].filter(Boolean).join(' ')
export const lugar = (x) => x.zone || ''

export const URGENCIA = [
  { id: 'flexible', nombre: 'Sin prisa' },
  { id: 'semana', nombre: 'Esta semana' },
  { id: 'pronto', nombre: 'En 24-48 h' },
]

// Precio de URGENCIAS: primera hora, todo incluido. Editable por oficio.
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
export const TEXTO_PRECIO_URGENCIA = 'Precio sin IVA. Incluye el desplazamiento y la primera hora de trabajo en casa: el tiempo de ida y vuelta no cuenta. Si hace falta más tiempo, se acuerda con el profesional.'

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
  fecha: '11 de diciembre de 2026',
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
