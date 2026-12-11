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

// Zonas agrupadas. "Cercano" = mismo grupo (se usa para avisar en urgencias).
export const ZONAS = {
  'Madrid sur (ciudad)': ['Usera', 'Villaverde', 'Carabanchel', 'Latina', 'Puente de Vallecas', 'Villa de Vallecas', 'Moratalaz'],
  'Sur metropolitano': ['Getafe', 'Leganés', 'Fuenlabrada', 'Alcorcón', 'Móstoles', 'Parla', 'Pinto', 'Valdemoro'],
  'Sureste': ['Rivas-Vaciamadrid', 'Arganda del Rey', 'San Martín de la Vega', 'Ciempozuelos', 'Aranjuez'],
  'Comarca de Chinchón': ['Chinchón', 'Colmenar de Oreja', 'Morata de Tajuña', 'Villaconejos', 'Titulcia', 'Valdelaguna', 'Belmonte de Tajo', 'Villarejo de Salvanés'],
}
export const TODAS_ZONAS = Object.values(ZONAS).flat()
export const grupoDeZona = (z) => Object.keys(ZONAS).find((g) => ZONAS[g].includes(z)) || null

export const URGENCIA = [
  { id: 'flexible', nombre: 'Sin prisa' },
  { id: 'semana', nombre: 'Esta semana' },
  { id: 'pronto', nombre: 'En 24-48 h' },
]

// Precio de salida de URGENCIAS (incluye desplazamiento y primera hora). Editable.
export const PRECIO_URGENCIA = {
  fontaneria: 60,
  electricidad: 60,
  albanileria: 70,
  carpinteria: 60,
  pintura: 60,
  manitas: 45,
}
export const TEXTO_PRECIO_URGENCIA = 'Incluye desplazamiento y primera hora. Materiales aparte.'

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
