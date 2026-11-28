/**
 * Datos de cuentas bancarias para transferencias.
 * 
 * FACTURA_A → Procynter SRL (se aplica 21% IVA)
 * REMITO    → Ricardo Impagliazzo (sin IVA)
 * 
 * CBUs FICTICIOS para desarrollo. Reemplazar con los reales en producción.
 */
export const CUENTAS_BANCARIAS = {
    FACTURA_A: {
        titular: "Procynter SRL",
        cuit: "30-71234567-9",
        banco: "Banco Nación Argentina",
        cbu: "0110599940059941000215",
        alias: "PROCYNTER.OPTICA.SRL",
        tipo_cuenta: "Cuenta Corriente en Pesos",
    },
    REMITO: {
        titular: "Ricardo Impagliazzo",
        cuit: "20-28345678-3",
        banco: "Banco Galicia",
        cbu: "0070055830004036263016",
        alias: "RICARDO.OPTICA.GAL",
        tipo_cuenta: "Caja de Ahorro en Pesos",
    },
} as const;

export type TipoComprobante = "FACTURA_A" | "REMITO";

/** Porcentaje de IVA que se aplica cuando el cliente solicita Factura A */
export const IVA_PORCENTAJE = 0.21;

/** Horas límite para aplicar el descuento del 10% por pago anticipado */
export const DESCUENTO_HORAS_LIMITE = 24;

/** Porcentaje de descuento por pago anticipado */
export const DESCUENTO_ANTICIPADO_PORCENTAJE = 0.10;

/** Diferencia en pesos tolerada al comparar pagos contra montos esperados (redondeos bancarios). */
export const TOLERANCIA_PAGO_ARS = 1;

const MS_POR_HORA = 60 * 60 * 1000;

function redondear2(valor: number): number {
    return Math.round((valor + Number.EPSILON) * 100) / 100;
}

/**
 * Totales de un pedido a partir del total ARS sin impuestos.
 * El IVA (21%) solo se suma con Factura A. El comprobante lo elige libremente el cliente.
 */
export function calcularTotalesPedido(totalArsSinIva: number, tipoComprobante: TipoComprobante) {
    const base = redondear2(totalArsSinIva);
    const iva = tipoComprobante === "FACTURA_A" ? redondear2(base * IVA_PORCENTAJE) : 0;
    const totalConIva = redondear2(base + iva);
    return {
        totalArs: base,
        montoIvaArs: iva,
        totalConIva,
        totalConDescuentoAnticipado: redondear2(totalConIva * (1 - DESCUENTO_ANTICIPADO_PORCENTAJE)),
    };
}

/** Milisegundos que quedan para el vencimiento del descuento anticipado (negativo si venció). */
export function msRestantesDescuento(fechaPedido: Date | string, ahora: Date = new Date()): number {
    return new Date(fechaPedido).getTime() + DESCUENTO_HORAS_LIMITE * MS_POR_HORA - ahora.getTime();
}

/** El descuento sigue vigente hasta las 24 h exactas desde la creación del pedido (inclusive). */
export function esDescuentoVigente(fechaPedido: Date | string, ahora: Date = new Date()): boolean {
    return msRestantesDescuento(fechaPedido, ahora) >= 0;
}

/**
 * Descuento anticipado del 10% sobre el total con IVA. Se otorga una sola vez si, dentro de las
 * 24 h desde el pedido, lo pagado cubre al menos el 90% (con tolerancia de $1) sin llegar al 100%.
 * Devuelve el descuento a registrar (0 si no corresponde).
 */
export function calcularDescuentoAnticipado(params: {
    totalConIva: number;
    totalPagado: number;
    descuentoYaAplicado: number;
    fechaPedido: Date | string;
    ahora?: Date;
}): number {
    const { totalConIva, totalPagado, descuentoYaAplicado, fechaPedido, ahora = new Date() } = params;
    if (descuentoYaAplicado > 0) return 0;
    if (!esDescuentoVigente(fechaPedido, ahora)) return 0;

    const esperadoConDescuento = redondear2(totalConIva * (1 - DESCUENTO_ANTICIPADO_PORCENTAJE));
    if (totalPagado >= esperadoConDescuento - TOLERANCIA_PAGO_ARS && totalPagado < totalConIva) {
        return redondear2(totalConIva * DESCUENTO_ANTICIPADO_PORCENTAJE);
    }
    return 0;
}

/** Saldo que le queda por pagar al cliente (nunca negativo). */
export function calcularSaldoPendiente(totalConIva: number, totalPagado: number, descuento: number): number {
    return Math.max(0, redondear2(totalConIva - totalPagado - descuento));
}

/** Teléfono oficial de WhatsApp de ExtraRango para comprobantes y notificaciones */
export const WHATSAPP_EXTRARANGO_NUMERO = "5492615542045";
export const WHATSAPP_EXTRARANGO_DISPLAY = "261 554 2045";

/**
 * Genera el enlace wa.me para notificar un pedido al laboratorio ExtraRango por WhatsApp
 */
export function generarLinkWhatsAppPedido(params: {
    pedidoId: number | string;
    clienteNombre?: string;
    totalArs: number;
    tipoComprobante?: string;
    comprobanteTransferencia?: string | null;
}): string {
    const { pedidoId, clienteNombre, totalArs, tipoComprobante, comprobanteTransferencia } = params;
    const totalFormateado = Number(totalArs).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const tipo = tipoComprobante === "FACTURA_A" ? "Factura A" : "Remito";

    let texto = `¡Hola ExtraRango! 👋\nAcabo de realizar el pedido *#${pedidoId}*`;
    if (clienteNombre) {
        texto += ` a nombre de *${clienteNombre}*`;
    }
    texto += `.\n💰 *Total:* $${totalFormateado} (${tipo})`;

    if (comprobanteTransferencia && comprobanteTransferencia.trim() !== "") {
        texto += `\n📄 *N° de Transferencia / Comprobante:* ${comprobanteTransferencia.trim()}`;
    }
    texto += `\n\nAdjunto el comprobante de transferencia por aquí para procesar la orden. ¡Muchas gracias!`;

    return `https://wa.me/${WHATSAPP_EXTRARANGO_NUMERO}?text=${encodeURIComponent(texto)}`;
}

/**
 * Extrae el número de comprobante de transferencia guardado dentro de notas_cliente si existe
 */
const REGEX_TAG_COMPROBANTE = /\[Comprobante Transferencia:\s*([^\]]+)\]/i;
const REGEX_TAG_COMPROBANTE_GLOBAL = /\[\s*Comprobante\s+Transferencia\s*:[^\]]*\]?/gi;

export function extraerComprobante(notas?: string | null): string | null {
    if (!notas) return null;
    const match = notas.match(REGEX_TAG_COMPROBANTE);
    return match ? match[1].trim() : null;
}

/**
 * Quita de un texto libre del cliente cualquier etiqueta con el formato reservado del comprobante,
 * para que no pueda hacerse pasar por un comprobante registrado.
 */
export function limpiarEtiquetaComprobante(texto: string): string {
    return texto.replace(REGEX_TAG_COMPROBANTE_GLOBAL, "").replace(/\s{2,}/g, " ").trim();
}

/** Inserta o reemplaza la etiqueta del comprobante al principio de las notas del cliente. */
export function escribirComprobanteEnNotas(notas: string | null | undefined, comprobante: string): string {
    const limpio = comprobante.replace(/[<>\[\]]/g, "").trim();
    const resto = limpiarEtiquetaComprobante(notas || "");
    const tag = `[Comprobante Transferencia: ${limpio}]`;
    return resto ? `${tag} ${resto}` : tag;
}
