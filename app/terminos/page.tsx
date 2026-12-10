import type { Metadata } from "next";
import Link from "next/link";
import DocumentoLegal, { CONTACTO_LEGAL, Seccion } from "@/components/DocumentoLegal";
import { DESCUENTO_ANTICIPADO_PORCENTAJE, DESCUENTO_HORAS_LIMITE, IVA_PORCENTAJE } from "@/lib/cuentas-bancarias";

const IVA = Math.round(IVA_PORCENTAJE * 100);
const DESCUENTO = Math.round(DESCUENTO_ANTICIPADO_PORCENTAJE * 100);

export const metadata: Metadata = {
    title: "Términos y condiciones | ExtraRango",
    description: "Condiciones de uso y de venta de ExtraRango para ópticas y laboratorios.",
};

export default function TerminosPage() {
    return (
        <DocumentoLegal titulo="Términos y condiciones">
            <Seccion titulo="1. Quiénes somos y a quién vendemos">
                <p>
                    ExtraRango ({CONTACTO_LEGAL.domicilio}) comercializa cristales oftálmicos fabricados a pedido.
                    Este sitio está destinado exclusivamente a <strong>ópticas, laboratorios y profesionales del rubro</strong>, que
                    compran para su actividad comercial. No vendemos a consumidores finales.
                </p>
                <p>Al registrarte y usar el sitio aceptás estos términos. Si no estás de acuerdo, no uses el sitio.</p>
            </Seccion>

            <Seccion titulo="2. Tu cuenta">
                <p>
                    Los datos que cargás al registrarte (razón social, CUIT/CUIL, domicilio de entrega y contacto) tienen que ser
                    verdaderos y estar actualizados: los usamos para facturar y despachar. Podés modificarlos desde <Link href="/perfil" className="underline">Mi perfil</Link>.
                </p>
                <p>
                    Sos responsable de mantener tu contraseña en secreto y de los pedidos hechos desde tu cuenta. Si sospechás que alguien
                    más accedió, cambiala o avisanos de inmediato.
                </p>
            </Seccion>

            <Seccion titulo="3. Recetas y fabricación a pedido">
                <p>
                    Cada cristal se fabrica a medida con los valores que cargás (esfera, cilindro, eje, adición, prisma y medidas del armazón).
                    <strong> La exactitud de la receta es responsabilidad de quien hace el pedido.</strong> El sitio controla que los valores estén
                    dentro del rango que admite cada producto, pero no revisa la prescripción profesional.
                </p>
                <p>No trabajamos con stock: el plazo de entrega depende del producto y de los tratamientos elegidos.</p>
            </Seccion>

            <Seccion titulo="4. Precios">
                <p>
                    Los precios de catálogo se expresan en dólares estadounidenses y son <strong>por par</strong> de cristales. Si pedís un solo ojo,
                    se cobra el 50% del cristal y de cada tratamiento. Los tratamientos marcados como &quot;A consultar&quot; se cotizan aparte.
                </p>
                <p>
                    El importe en pesos se calcula con la cotización del dólar vigente al confirmar el pedido, y esa cotización queda fija para
                    ese pedido. Si no hay una cotización actualizada, el sitio no toma pedidos hasta que se restablezca.
                </p>
                <p>
                    Podés elegir Factura A (se suma el IVA del {IVA}%) o Remito. El costo del envío no está incluido: lo cobra el
                    transporte al recibir el pedido.
                </p>
            </Seccion>

            <Seccion titulo="5. Pago">
                <p>
                    Los pedidos se pagan por transferencia bancaria a las cuentas que se informan al confirmar el pedido. Una vez transferido,
                    informá el número de comprobante desde Mi perfil. El pedido pasa a fabricación cuando se acredita el pago.
                </p>
                <p>
                    <strong>Descuento por pago anticipado:</strong> si dentro de las {DESCUENTO_HORAS_LIMITE} horas de hecho el pedido transferís al menos el {100 - DESCUENTO}% del total,
                    se aplica un descuento del {DESCUENTO}% sobre el total. Se toma la fecha real de cada transferencia.
                </p>
            </Seccion>

            <Seccion titulo="6. Cancelaciones">
                <p>
                    Podés cancelar un pedido desde Mi perfil mientras esté pendiente y no tenga pagos registrados. Después de eso, por tratarse
                    de productos fabricados a medida, la cancelación queda sujeta a acuerdo con ExtraRango.
                </p>
            </Seccion>

            <Seccion titulo="7. Envíos">
                <p>
                    Despachamos al domicilio de entrega de tu cuenta por el transporte acordado. El costo lo abonás al transporte al recibir.
                    Revisá el paquete al recibirlo y, si llega dañado, dejalo asentado ante el transporte y avisanos.
                </p>
            </Seccion>

            <Seccion titulo="8. Reclamos y garantía">
                <p>
                    Si un cristal llega con un defecto de fabricación o no coincide con lo pedido, cargá un reclamo desde{" "}
                    <Link href="/reclamos" className="underline">Reclamos</Link> indicando el número de pedido. Lo revisamos y te respondemos por
                    el mismo medio y por email. No se consideran defectos los errores en la receta cargada.
                </p>
            </Seccion>

            <Seccion titulo="9. Responsabilidad">
                <p>
                    Hacemos lo posible para que el sitio funcione sin interrupciones y con información correcta, pero puede haber cortes o
                    errores. Si un precio publicado es claramente erróneo, podemos cancelar el pedido afectado y devolver lo pagado.
                </p>
            </Seccion>

            <Seccion titulo="10. Cambios en estos términos">
                <p>
                    Podemos actualizar estos términos. La versión vigente es la publicada en esta página, con su fecha de actualización, y
                    se aplica a los pedidos hechos a partir de ese momento.
                </p>
            </Seccion>

            <Seccion titulo="11. Ley aplicable y contacto">
                <p>
                    Se aplican las leyes de la República Argentina. Ante cualquier conflicto, las partes se someten a los tribunales ordinarios
                    de la Ciudad de Mendoza.
                </p>
                <p>Contacto: {CONTACTO_LEGAL.telefono} — {CONTACTO_LEGAL.domicilio}.</p>
            </Seccion>
        </DocumentoLegal>
    );
}
