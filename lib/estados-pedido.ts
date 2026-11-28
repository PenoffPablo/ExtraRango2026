/**
 * Máquina de estados de los pedidos. La usan la API (validación) y el panel admin (botones).
 * CONFIRMADO lo asigna automáticamente el registro de pagos al quedar saldado.
 */

export const ESTADOS_PEDIDO = ["PENDIENTE", "CONFIRMADO", "EN_PROCESO", "ENVIADO", "FINALIZADO", "CANCELADO"] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export const TRANSICIONES_PEDIDO: Record<EstadoPedido, readonly EstadoPedido[]> = {
    PENDIENTE: ["CONFIRMADO", "EN_PROCESO", "CANCELADO"],
    CONFIRMADO: ["EN_PROCESO", "CANCELADO"],
    EN_PROCESO: ["ENVIADO", "FINALIZADO", "CANCELADO"],
    ENVIADO: ["FINALIZADO"],
    FINALIZADO: [],
    CANCELADO: [],
};

export function esEstadoPedido(valor: unknown): valor is EstadoPedido {
    return typeof valor === "string" && (ESTADOS_PEDIDO as readonly string[]).includes(valor);
}

export function puedeTransicionar(desde: string | null | undefined, hacia: EstadoPedido): boolean {
    if (!esEstadoPedido(desde)) return false;
    return TRANSICIONES_PEDIDO[desde].includes(hacia);
}

export function etiquetaEstado(estado: string | null | undefined): string {
    return (estado || "").replace(/_/g, " ");
}

export const ESTADOS_RECLAMO = ["ABIERTO", "EN_REVISION", "RESUELTO", "CERRADO"] as const;
export type EstadoReclamo = (typeof ESTADOS_RECLAMO)[number];
