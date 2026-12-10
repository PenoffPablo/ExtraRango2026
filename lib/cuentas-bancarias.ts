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
 * Descuento anticipado del 10% sobre el total con IVA. Se otorga una sola vez si lo transferido
 * DENTRO de las 24 h desde el pedido (según la fecha real de cada transferencia) cubre al menos
 * el 90% (con tolerancia de $1) sin llegar al 100%. Devuelve el descuento a registrar (0 si no corresponde).
 */
export function calcularDescuentoAnticipado(params: {
    totalConIva: number;
    /** Suma de los pagos cuya transferencia ocurrió dentro del plazo (ver `montoPagadoEnPlazo`). */
    pagadoEnPlazo: number;
    /** Total pagado acumulado (a tiempo o no). Si ya cubre el 100% no hay saldo que bonificar. */
    totalPagado: number;
    descuentoYaAplicado: number;
}): number {
    const { totalConIva, pagadoEnPlazo, totalPagado, descuentoYaAplicado } = params;
    if (descuentoYaAplicado > 0) return 0;
    if (totalPagado >= totalConIva) return 0;

    const esperadoConDescuento = redondear2(totalConIva * (1 - DESCUENTO_ANTICIPADO_PORCENTAJE));
    if (pagadoEnPlazo >= esperadoConDescuento - TOLERANCIA_PAGO_ARS && pagadoEnPlazo < totalConIva) {
        return redondear2(totalConIva * DESCUENTO_ANTICIPADO_PORCENTAJE);
    }
    return 0;
}

export interface PagoParaDescuento {
    monto_ars: number | string | { toString(): string };
    /** Fecha real de la transferencia; si falta se usa la fecha en que se registró el pago. */
    fecha_transferencia?: Date | string | null;
    fecha_pago: Date | string;
}

/** Suma de los pagos transferidos dentro de las 24 h (inclusive) desde la creación del pedido. */
export function montoPagadoEnPlazo(pagos: PagoParaDescuento[], fechaPedido: Date | string): number {
    const total = pagos
        .filter((p) => esDescuentoVigente(fechaPedido, new Date(p.fecha_transferencia ?? p.fecha_pago)))
        .reduce((suma, p) => suma + Number(p.monto_ars), 0);
    return redondear2(total);
}

/**
 * Las fechas de transferencia se cargan en hora de Argentina (UTC−3, sin horario de verano),
 * sin importar la zona horaria de la computadora del admin.
 */
export const ZONA_HORARIA_AR = "America/Argentina/Buenos_Aires";

/** "2026-03-10T09:30" (hora de Argentina, de un <input type="datetime-local">) → ISO 8601 con offset −03:00. */
export function fechaLocalArgentinaAIso(valor: string): string | null {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor)) return null;
    const fecha = new Date(`${valor}:00-03:00`);
    return Number.isNaN(fecha.getTime()) ? null : fecha.toISOString();
}

/** Fecha y hora actual de Argentina en el formato de <input type="datetime-local">. */
export function ahoraArgentinaLocal(ahora: Date = new Date()): string {
    return new Date(ahora.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

/** Margen para relojes desfasados al validar fechas de transferencia. */
const MARGEN_FECHA_MS = 10 * 60 * 1000;

/**
 * Valida la fecha real de una transferencia que carga el admin: no puede estar en el futuro
 * ni ser anterior al pedido (con 10 minutos de margen). Devuelve el error o null.
 */
export function validarFechaTransferencia(fecha: Date, fechaPedido: Date | string, ahora: Date = new Date()): string | null {
    if (Number.isNaN(fecha.getTime())) return "La fecha de la transferencia no es válida.";
    if (fecha.getTime() > ahora.getTime() + MARGEN_FECHA_MS) return "La fecha de la transferencia no puede estar en el futuro.";
    if (fecha.getTime() < new Date(fechaPedido).getTime() - MARGEN_FECHA_MS) {
        return "La fecha de la transferencia no puede ser anterior al pedido.";
    }
    return null;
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

/** Limpia el N° de comprobante que informa el cliente (sin caracteres de marcado). */
export function normalizarComprobante(texto: string): string {
    return texto.replace(/[<>\[\]]/g, "").replace(/\s{2,}/g, " ").trim();
}

/** Último comprobante informado (la API los devuelve del más nuevo al más viejo). */
export function comprobanteVigente(comprobantes?: { numero: string }[] | null): string | null {
    return comprobantes?.[0]?.numero ?? null;
}
