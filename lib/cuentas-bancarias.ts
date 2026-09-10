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
export function extraerComprobante(notas?: string | null): string | null {
    if (!notas) return null;
    const match = notas.match(/\[Comprobante Transferencia:\s*([^\]]+)\]/i);
    return match ? match[1].trim() : null;
}
