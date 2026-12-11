import { APP_NAME, LEGAL } from '../config'
import { Header } from '../ui'

// BORRADOR: revisar antes de abrir a usuarios reales.
export function Legal() {
  const L = LEGAL
  const email = L.email || '[email de contacto]'
  return (
    <>
      <Header title="Privacidad y condiciones" back />
      <main className="legal">
        <p className="small muted">Última actualización: {L.fecha}</p>

        <h2>1. Quién somos</h2>
        <p>{APP_NAME} es un servicio de {L.titular}, NIF {L.nif}, con domicilio en {L.domicilio}. Contacto: {email}.</p>
        <p>{APP_NAME} pone en contacto a personas que necesitan reparaciones o reformas pequeñas con profesionales independientes. {APP_NAME} no ejecuta los trabajos ni es parte del acuerdo entre cliente y profesional.</p>

        <h2>2. Condiciones de uso</h2>
        <ul>
          <li>Hay que ser mayor de 18 años y dar datos verdaderos.</li>
          <li>Cada profesional es responsable de su trabajo, de estar dado de alta y de tener los permisos y seguros que exija su oficio, y de emitir su factura al cliente.</li>
          <li>El presupuesto y el precio final se acuerdan entre cliente y profesional. En las urgencias, el precio de salida indicado incluye desplazamiento y primera hora; materiales y horas extra se acuerdan aparte.</li>
          <li>Las valoraciones deben ser honestas y referirse a un trabajo real. Están prohibidos los insultos, los datos personales de terceros y la publicidad.</li>
          <li>Podemos suspender o borrar cuentas que hagan un uso fraudulento o abusivo.</li>
          <li>Uso para profesionales: {L.cobro}</li>
          <li>Estas condiciones se rigen por la ley española.</li>
        </ul>

        <h2>3. Qué datos tratamos y para qué</h2>
        <p>Nombre, email, teléfono, zona y localidad, oficios, fotos, descripciones de trabajos, mensajes del chat y valoraciones. Los usamos solo para que funcione el servicio: crear tu cuenta, mostrar tu perfil, enviar y gestionar solicitudes y permitir el contacto entre las dos partes. La base legal es la ejecución del servicio que pides al registrarte (art. 6.1.b RGPD).</p>
        <p>Tu teléfono solo se muestra a la otra parte cuando hay un trabajo aceptado entre los dos. Tu email no se muestra a otros usuarios. No vendemos ni cedemos datos a terceros ni los usamos para publicidad.</p>

        <h2>4. Dónde se guardan</h2>
        <p>Los datos se alojan en Supabase (servidores en la Unión Europea), que actúa como encargado del tratamiento. La web se sirve desde GitHub Pages.</p>

        <h2>5. Cuánto tiempo</h2>
        <p>Mientras tengas la cuenta. Si la borras desde «Mi perfil», se eliminan tu perfil, tus trabajos, mensajes y valoraciones.</p>

        <h2>6. Tus derechos</h2>
        <p>Puedes pedir acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo a {email}. Si no estás conforme, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>

        <h2>7. Cookies</h2>
        <p>Solo usamos el almacenamiento del navegador imprescindible para mantener tu sesión iniciada. No hay cookies de analítica ni de publicidad.</p>
      </main>
    </>
  )
}
