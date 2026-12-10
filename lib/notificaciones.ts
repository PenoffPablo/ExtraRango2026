import { after } from "next/server";
import { botonHtml, enviarCorreo, escaparHtml, plantillaHtml, urlApp, type Correo } from "@/lib/email";
import {
    cuentaBancaria, DESCUENTO_ANTICIPADO_PORCENTAJE, DESCUENTO_HORAS_LIMITE, filasCuentaBancaria,
    WHATSAPP_EXTRARANGO_DISPLAY, WHATSAPP_EXTRARANGO_NUMERO, type TipoComprobante,
} from "@/lib/cuentas-bancarias";

/**
 * Emails automáticos de pedidos, pagos y reclamos. Las funciones `email*` son puras (arman el
 * Correo) y `programarEnvio` los manda después de responder, sin demorar ni romper la operación.
 * Los avisos internos van a ADMIN_EMAIL (una o varias direcciones separadas por coma).
 */

export const pesos = (n: number) => `$${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Direcciones del equipo que reciben los avisos internos. */
export function emailsAdmin(): string[] {
    return (process.env.ADMIN_EMAIL ?? "").split(",").map(e => e.trim()).filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
}

/** Envía los correos después de la respuesta (con `after`). Los null se ignoran. */
export function programarEnvio(...correos: (Correo | Correo[] | null)[]) {
    const lista = correos.flat().filter((c): c is Correo => c !== null);
    if (lista.length === 0) return;
    after(async () => {
        for (const correo of lista) await enviarCorreo(correo);
    });
}

function enlace(ruta: string, texto: string): { html: string; texto: string } {
    const base = urlApp();
    if (!base) return { html: "", texto: "" };
    return { html: botonHtml(`${base}${ruta}`, texto), texto: `\n${texto}: ${base}${ruta}` };
}

const p = (texto: string) => `<p>${texto}</p>`;

/** Correo para cada dirección de ADMIN_EMAIL (lista vacía si no está configurado). */
function paraAdmins(asunto: string, lineas: string[], ruta: string): Correo[] {
    const destinos = emailsAdmin();
    if (destinos.length === 0) return [];
    const link = enlace(ruta, "Abrir en el panel");
    const html = plantillaHtml(asunto, lineas.map(l => p(escaparHtml(l))).join("") + link.html);
    const texto = lineas.join("\n") + link.texto;
    return destinos.map(para => ({ para, asunto, texto, html }));
}

// ---------------------------------------------------------------- Pedidos

export function emailPedidoCreadoCliente(params: {
    para: string; nombre: string; pedidoId: number; cantidadItems: number;
    totalConIva: number; tipoComprobante: TipoComprobante;
}): Correo {
    const { para, nombre, pedidoId, cantidadItems, totalConIva, tipoComprobante } = params;
    const cuenta = cuentaBancaria(tipoComprobante);
    const conDescuento = Math.round(totalConIva * (1 - DESCUENTO_ANTICIPADO_PORCENTAJE) * 100) / 100;
    const comprobante = tipoComprobante === "FACTURA_A" ? "Factura A (IVA incluido)" : "Remito";
    const datos = cuenta ? filasCuentaBancaria(cuenta) : [];
    // Sin cuenta configurada no se inventa un CBU: los datos se piden por WhatsApp
    const pedirPorWhatsApp = `Para recibir los datos de la transferencia, escribinos por WhatsApp al ${WHATSAPP_EXTRARANGO_DISPLAY} indicando el pedido #${pedidoId}: https://wa.me/${WHATSAPP_EXTRARANGO_NUMERO}`;
    const link = enlace("/perfil", "Ver mi pedido");
    const asunto = `Recibimos tu pedido #${pedidoId}`;
    const texto = [
        `Hola ${nombre}:`,
        "",
        `Recibimos tu pedido #${pedidoId} (${cantidadItems} producto${cantidadItems === 1 ? "" : "s"}, ${comprobante}).`,
        `Total: ${pesos(totalConIva)}.`,
        `Si transferís al menos ${pesos(conDescuento)} dentro de las ${DESCUENTO_HORAS_LIMITE} h, tenés un ${Math.round(DESCUENTO_ANTICIPADO_PORCENTAJE * 100)}% de descuento.`,
        "",
        ...(cuenta ? ["Datos para la transferencia:", ...datos.map(([k, v]) => `${k}: ${v}`)] : [pedirPorWhatsApp]),
        "",
        "Después de transferir, informá el N° de comprobante desde tu perfil.",
        "Todos los cristales se fabrican a pedido. El envío lo abonás al correo al recibirlo.",
    ].join("\n") + link.texto;
    const html = plantillaHtml(asunto, `
${p(`Hola ${escaparHtml(nombre)}:`)}
${p(`Recibimos tu pedido <strong>#${pedidoId}</strong> (${cantidadItems} producto${cantidadItems === 1 ? "" : "s"}, ${comprobante}).`)}
<p style="font-size:22px;font-weight:bold;color:#1F4E79;margin:8px 0">${pesos(totalConIva)}</p>
${p(`Si transferís al menos <strong>${pesos(conDescuento)}</strong> dentro de las ${DESCUENTO_HORAS_LIMITE} h, tenés un ${Math.round(DESCUENTO_ANTICIPADO_PORCENTAJE * 100)}% de descuento.`)}
${cuenta ? `<table role="presentation" style="width:100%;border-collapse:collapse;font-size:13px;background:#f9fafb;border-radius:8px">
${datos.map(([k, v]) => `<tr><td style="padding:6px 10px;color:#6b7280">${k}</td><td style="padding:6px 10px;font-weight:bold;font-family:monospace">${escaparHtml(v)}</td></tr>`).join("")}
</table>` : p(`Para recibir los datos de la transferencia, escribinos por <a href="https://wa.me/${WHATSAPP_EXTRARANGO_NUMERO}" style="color:#1F4E79;font-weight:bold">WhatsApp al ${WHATSAPP_EXTRARANGO_DISPLAY}</a> indicando el pedido <strong>#${pedidoId}</strong>.`)}
${p("Después de transferir, informá el N° de comprobante desde tu perfil.")}
<p style="font-size:13px;color:#4b5563">Todos los cristales se fabrican a pedido. El envío lo abonás al correo al recibirlo.</p>
${link.html}`);
    return { para, asunto, texto, html };
}

export function emailPedidoNuevoAdmin(params: { pedidoId: number; cliente: string; totalConIva: number; tipoComprobante: TipoComprobante }): Correo[] {
    const { pedidoId, cliente, totalConIva, tipoComprobante } = params;
    return paraAdmins(`Pedido nuevo #${pedidoId}`, [
        `${cliente} hizo el pedido #${pedidoId}.`,
        `Total: ${pesos(totalConIva)} (${tipoComprobante === "FACTURA_A" ? "Factura A" : "Remito"}).`,
    ], "/admin/pedidos");
}

const MENSAJES_ESTADO: Partial<Record<string, { titulo: string; mensaje: string }>> = {
    CONFIRMADO: { titulo: "pago confirmado", mensaje: "Confirmamos tu pago: el pedido pasa a fabricación." },
    EN_PROCESO: { titulo: "en fabricación", mensaje: "Tu pedido está en fabricación." },
    ENVIADO: { titulo: "despachado", mensaje: "Tu pedido fue despachado. El envío lo abonás al correo al recibirlo." },
    FINALIZADO: { titulo: "finalizado", mensaje: "Tu pedido quedó finalizado. ¡Gracias por tu compra!" },
    CANCELADO: { titulo: "cancelado", mensaje: "Tu pedido fue cancelado. Si tenés dudas, escribinos por WhatsApp." },
};

/** null si el estado no se notifica al cliente (p. ej. PENDIENTE). */
export function emailCambioEstadoCliente(params: { para: string; nombre: string; pedidoId: number; estado: string }): Correo | null {
    const { para, nombre, pedidoId, estado } = params;
    const aviso = MENSAJES_ESTADO[estado];
    if (!aviso) return null;
    const { titulo, mensaje } = aviso;
    const asunto = `Pedido #${pedidoId}: ${titulo}`;
    const link = enlace("/perfil", "Ver mi pedido");
    return {
        para,
        asunto,
        texto: `Hola ${nombre}:\n\n${mensaje}` + link.texto,
        html: plantillaHtml(asunto, p(`Hola ${escaparHtml(nombre)}:`) + p(escaparHtml(mensaje)) + link.html),
    };
}

export function emailPedidoCanceladoPorClienteAdmin(params: { pedidoId: number; cliente: string }): Correo[] {
    return paraAdmins(`Pedido #${params.pedidoId} cancelado por el cliente`, [
        `${params.cliente} canceló el pedido #${params.pedidoId}.`,
    ], "/admin/pedidos");
}

// ---------------------------------------------------------------- Pagos y comprobantes

export function emailPagoRegistradoCliente(params: {
    para: string; nombre: string; pedidoId: number; monto: number;
    totalPagado: number; descuento: number; saldo: number; confirmado: boolean;
}): Correo {
    const { para, nombre, pedidoId, monto, totalPagado, descuento, saldo, confirmado } = params;
    const lineas = [
        `Registramos tu pago de ${pesos(monto)} para el pedido #${pedidoId}.`,
        `Total pagado: ${pesos(totalPagado)}.`,
        ...(descuento > 0 ? [`Descuento por pago anticipado: ${pesos(descuento)}.`] : []),
        saldo > 0 ? `Saldo pendiente: ${pesos(saldo)}.` : "El pedido está saldado.",
        ...(confirmado ? ["Tu pedido quedó confirmado y pasa a fabricación."] : []),
    ];
    const asunto = `Pago recibido – pedido #${pedidoId}`;
    const link = enlace("/perfil", "Ver mi pedido");
    return {
        para,
        asunto,
        texto: `Hola ${nombre}:\n\n${lineas.join("\n")}` + link.texto,
        html: plantillaHtml(asunto, p(`Hola ${escaparHtml(nombre)}:`) + lineas.map(l => p(escaparHtml(l))).join("") + link.html),
    };
}

export function emailComprobanteInformadoAdmin(params: { pedidoId: number; cliente: string; numero: string }): Correo[] {
    return paraAdmins(`Comprobante informado – pedido #${params.pedidoId}`, [
        `${params.cliente} informó el comprobante de transferencia ${params.numero} para el pedido #${params.pedidoId}.`,
        "Verificalo en el banco y registrá el pago con la fecha real de la transferencia.",
    ], "/admin/pedidos");
}

// ---------------------------------------------------------------- Reclamos

export function emailReclamoNuevoAdmin(params: { reclamoId: number; pedidoId: number; cliente: string; tipo: string; descripcion: string }): Correo[] {
    return paraAdmins(`Reclamo nuevo #${params.reclamoId} (pedido #${params.pedidoId})`, [
        `${params.cliente} abrió un reclamo (${params.tipo}) sobre el pedido #${params.pedidoId}:`,
        params.descripcion.slice(0, 1000),
    ], "/admin/reclamos");
}

export function emailReclamoActualizadoCliente(params: { para: string; nombre: string; reclamoId: number; pedidoId: number; estado: string; respuesta: string | null }): Correo {
    const { para, nombre, reclamoId, pedidoId, estado, respuesta } = params;
    const estadoTexto = estado.replace("_", " ").toLowerCase();
    const asunto = `Tu reclamo #${reclamoId} (pedido #${pedidoId}): ${estadoTexto}`;
    const lineas = [`Actualizamos tu reclamo sobre el pedido #${pedidoId}. Estado: ${estadoTexto}.`, ...(respuesta ? ["Respuesta:", respuesta] : [])];
    const link = enlace("/reclamos", "Ver mis reclamos");
    return {
        para,
        asunto,
        texto: `Hola ${nombre}:\n\n${lineas.join("\n")}` + link.texto,
        html: plantillaHtml(asunto, p(`Hola ${escaparHtml(nombre)}:`) +
            p(escaparHtml(lineas[0])) +
            (respuesta ? `<blockquote style="margin:12px 0;padding:10px 14px;border-left:4px solid #00D1C1;background:#f9fafb;white-space:pre-wrap">${escaparHtml(respuesta)}</blockquote>` : "") +
            link.html),
    };
}
