import type { Metadata } from "next";
import Link from "next/link";
import DocumentoLegal, { CONTACTO_LEGAL, Seccion } from "@/components/DocumentoLegal";

export const metadata: Metadata = {
    title: "Política de privacidad | ExtraRango",
    description: "Cómo trata ExtraRango los datos personales de sus clientes (Ley 25.326).",
};

export default function PrivacidadPage() {
    return (
        <DocumentoLegal titulo="Política de privacidad">
            <Seccion titulo="1. Responsable de los datos">
                <p>
                    El responsable de la base de datos es ExtraRango, con domicilio en {CONTACTO_LEGAL.domicilio} (teléfono {CONTACTO_LEGAL.telefono}).
                    Tratamos tus datos de acuerdo con la Ley 25.326 de Protección de los Datos Personales y su normativa complementaria.
                </p>
            </Seccion>

            <Seccion titulo="2. Qué datos recopilamos">
                <ul className="list-disc pl-5 space-y-1">
                    <li><strong>De tu cuenta:</strong> nombre y apellido, email, teléfono, CUIT/CUIL, razón social, condición fiscal y domicilio de entrega.</li>
                    <li><strong>De tus pedidos:</strong> productos, valores de receta (esfera, cilindro, eje, adición, prisma y medidas del armazón), tratamientos, importes, pagos, comprobantes de transferencia, notas y reclamos.</li>
                    <li><strong>Técnicos:</strong> la dirección IP de cada intento de ingreso o registro, que usamos solo para frenar abusos y no guardamos en la base de datos.</li>
                </ul>
                <p>
                    Los valores de receta que cargás son datos técnicos para fabricar el cristal. No te pedimos el nombre del paciente: si lo
                    escribís en las notas, hacelo solo cuando sea necesario para identificar el trabajo.
                </p>
                <p>Tu contraseña se guarda cifrada (con un algoritmo de un solo sentido): nadie, ni siquiera nosotros, puede leerla.</p>
            </Seccion>

            <Seccion titulo="3. Para qué los usamos">
                <ul className="list-disc pl-5 space-y-1">
                    <li>Gestionar tu cuenta y tus pedidos: fabricación, facturación, cobro y despacho.</li>
                    <li>Enviarte emails sobre tus pedidos, pagos, reclamos y la recuperación de tu contraseña.</li>
                    <li>Atender reclamos y cumplir obligaciones legales, fiscales y contables.</li>
                    <li>Proteger el sitio contra accesos indebidos.</li>
                </ul>
                <p>No usamos tus datos para publicidad ni los vendemos.</p>
            </Seccion>

            <Seccion titulo="4. Con quién los compartimos">
                <ul className="list-disc pl-5 space-y-1">
                    <li><strong>Proveedor de hosting y correo</strong> (Hostinger): aloja el sitio, la base de datos y el envío de emails.</li>
                    <li><strong>Transporte:</strong> nombre, domicilio y teléfono de entrega, para despachar el pedido.</li>
                    <li><strong>Organismos públicos</strong> (por ejemplo, ARCA/AFIP), cuando la ley lo exija.</li>
                </ul>
                <p>
                    El mapa del pie de página lo muestra Google Maps, que puede registrar tu visita según su propia política de privacidad.
                </p>
            </Seccion>

            <Seccion titulo="5. Cookies y almacenamiento en tu navegador">
                <p>
                    Usamos una única cookie, <code>auth_token</code>, para mantener tu sesión iniciada (dura 7 días). Además, tu navegador guarda el
                    carrito y una copia de los datos de tu perfil en su almacenamiento local, para no perderlos al recargar. Esa copia se borra al cerrar sesión. No usamos cookies de publicidad ni de
                    seguimiento.
                </p>
            </Seccion>

            <Seccion titulo="6. Cuánto tiempo los guardamos">
                <p>
                    Mientras tengas tu cuenta activa. Los datos de pedidos, pagos y facturación se conservan durante el plazo que exigen las normas
                    fiscales y comerciales (hasta diez años), aunque desactives la cuenta.
                </p>
            </Seccion>

            <Seccion titulo="7. Tus derechos">
                <p>
                    Podés ver y corregir tus datos desde <Link href="/perfil" className="underline">Mi perfil</Link>, y desactivar tu cuenta desde
                    ahí mismo. Para pedir acceso, rectificación o supresión de tus datos, comunicate al {CONTACTO_LEGAL.telefono} o por escrito a{" "}
                    {CONTACTO_LEGAL.domicilio}. Te respondemos dentro de los plazos de la ley (10 días corridos para el acceso y 5 días hábiles para
                    la rectificación o supresión).
                </p>
                <p className="text-xs text-gray-500 border-l-4 border-gray-200 pl-3">
                    El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos
                    no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3
                    de la Ley N° 25.326. La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley N° 25.326, tiene
                    la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento
                    de las normas vigentes en materia de protección de datos personales.
                </p>
            </Seccion>

            <Seccion titulo="8. Seguridad">
                <p>
                    El sitio funciona solo con conexión cifrada (HTTPS), las contraseñas se guardan cifradas y el acceso a la base de datos está
                    restringido. Ningún sistema es infalible: si detectamos un incidente que afecte tus datos, te lo vamos a informar.
                </p>
            </Seccion>

            <Seccion titulo="9. Cambios en esta política">
                <p>Si cambiamos esta política, publicamos la nueva versión en esta página con su fecha de actualización.</p>
            </Seccion>
        </DocumentoLegal>
    );
}
