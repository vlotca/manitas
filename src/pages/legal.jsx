import { APP_NAME, LEGAL } from '../config'
import { Header } from '../ui'

export function Legal() {
  const L = LEGAL
  const email = <a href={`mailto:${L.email}`}>{L.email}</a>
  return (
    <>
      <Header title="Privacidad y condiciones" back />
      <main className="legal">
        <p className="small muted">Última actualización: {L.fecha}</p>

        <h2>1. Quién somos</h2>
        <p>{APP_NAME} es un servicio de {L.titular}, NIF {L.nif}, con domicilio en {L.domicilio}. Contacto: {email}.</p>
        <p>{APP_NAME} pone en contacto a personas que necesitan reparaciones o reformas pequeñas con profesionales independientes. {APP_NAME} no ejecuta los trabajos, no cobra ni intermedia en los pagos y no es parte del contrato entre cliente y profesional.</p>

        <h2>2. Condiciones de uso</h2>
        <p><b>Registro.</b> Hay que ser mayor de 18 años, dar datos verdaderos y no compartir el acceso a la cuenta.</p>
        <p><b>Profesionales.</b> Cada profesional es responsable de su trabajo, de estar dado de alta como autónomo o empresa, de tener los permisos y seguros que exija su oficio, de emitir factura al cliente y de cumplir con los derechos que la ley reconoce a los consumidores (garantía y, cuando proceda, desistimiento).</p>
        <p><b>Precios.</b> El presupuesto y el precio final se acuerdan entre cliente y profesional. Los precios mostrados incluyen IVA salvo que se indique lo contrario. En las urgencias, el precio de salida (más IVA) incluye solo el desplazamiento y la primera hora de mano de obra; los materiales de hasta el 10 % de ese precio están incluidos; los materiales de mayor importe y el tiempo adicional se acuerdan aparte antes de realizarse.</p>
        <p><b>Orden de los resultados.</b> Los profesionales se muestran según oficio, provincia y valoraciones. Nadie paga por aparecer antes.</p>
        <p><b>Valoraciones.</b> Solo puede valorar quien ha tenido un trabajo aceptado con ese profesional a través de {APP_NAME}. Deben ser honestas y referirse a ese trabajo. Están prohibidos los insultos, los datos personales de terceros y la publicidad. Podemos retirar las valoraciones que incumplan estas normas.</p>
        <p><b>Fotos.</b> No subas fotos en las que aparezcan otras personas, matrículas o documentos sin su permiso.</p>
        <p><b>Avisos de contenido ilegal.</b> Si ves un contenido ilegal o que incumple estas condiciones, escríbenos a {email} indicando dónde está y por qué. Lo revisaremos. Si retiramos un contenido o suspendemos una cuenta, explicaremos el motivo a la persona afectada, que puede responder al mismo email.</p>
        <p><b>Suspensión.</b> Podemos suspender o borrar cuentas que hagan un uso fraudulento o abusivo.</p>
        <p><b>Invitaciones.</b> Cada usuario tiene un código para invitar a otras personas. Los profesionales que invitan reciben días de prioridad en el reparto de solicitudes cuando un profesional invitado se verifica o un cliente invitado termina su primer trabajo, y meses gratis que solo se aplicarán si en el futuro {APP_NAME} cobra una cuota. Estos premios no tienen valor en dinero, no se pueden canjear ni transferir, tienen límites (90 días de prioridad y 12 meses gratis como máximo) y se pierden si se usan cuentas falsas o se hace trampa.</p>
        <p><b>Responsabilidad.</b> {APP_NAME} no garantiza la calidad, el precio ni el resultado de los trabajos, ni responde de los daños causados por clientes o profesionales. Las reclamaciones sobre un trabajo se dirigen a la otra parte.</p>
        <p><b>Uso para profesionales.</b> {L.cobro} Si pasa a ser de pago, avisaremos con al menos 30 días de antelación y podrás borrar tu cuenta antes.</p>
        <p><b>Cambios.</b> Avisaremos por email o en la aplicación de cualquier cambio importante en estas condiciones.</p>
        <p>Estas condiciones se rigen por la ley española.</p>

        <h2>3. Qué datos tratamos y para qué</h2>
        <p>Nombre, email, teléfono, provincia, dirección de los trabajos que pides, oficios, fotos, descripciones de trabajos, mensajes del chat y valoraciones. Los usamos solo para que funcione el servicio: crear tu cuenta, mostrar tu perfil, enviar y gestionar solicitudes y permitir el contacto entre las dos partes. La base legal es la ejecución del servicio que pides al registrarte (art. 6.1.b RGPD). No tomamos decisiones automatizadas sobre ti.</p>
        <p>Tu teléfono solo se muestra a la otra parte cuando hay un trabajo aceptado entre los dos. Tu email no se muestra a otros usuarios. No leemos los mensajes del chat salvo para atender una denuncia o un requerimiento legal. No vendemos ni cedemos datos a terceros ni los usamos para publicidad.</p>

        <h2>4. Dónde se guardan</h2>
        <p>Los datos se alojan en Supabase, con servidores en la Unión Europea, que actúa como encargado del tratamiento con contrato conforme al art. 28 RGPD. La web se sirve desde GitHub Pages (GitHub Inc., Estados Unidos), que registra datos técnicos como la dirección IP para mostrar la página; esa transferencia está amparada por el Marco de Privacidad de Datos UE-EE. UU. Para situar en su provincia la dirección de cada solicitud se usa el buscador de direcciones Photon (Komoot GmbH, Alemania), basado en OpenStreetMap, al que solo se envía el texto que se escribe en el campo de dirección.</p>

        <h2>5. Cuánto tiempo</h2>
        <p>Mientras tengas la cuenta. Si la borras desde «Mi perfil», se eliminan tu perfil, tus trabajos, mensajes y valoraciones. Las copias de seguridad se borran automáticamente en un máximo de {L.diasBackup} días.</p>

        <h2>6. Tus derechos</h2>
        <p>Puedes pedir acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo a {email}. Si no estás conforme, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>

        <h2>7. Cookies</h2>
        <p>Solo usamos el almacenamiento del navegador imprescindible para mantener tu sesión iniciada. No hay cookies de analítica ni de publicidad.</p>
      </main>
    </>
  )
}
