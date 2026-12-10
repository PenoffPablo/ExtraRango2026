/**
 * Formas de las respuestas JSON de la API tal como llegan al navegador.
 * Los Decimal de Prisma se serializan como string; por eso los importes son `number | string`
 * y se convierten con Number() al mostrarlos.
 */

export type Decimal = number | string;

export interface TratamientoDetalleApi {
    id?: number;
    precio_usd?: Decimal;
    tratamientos?: { id: number; codigo: string; nombre: string; categoria?: string | null } | null;
}

export interface DetallePedidoApi {
    id: number;
    producto_id?: number;
    cantidad: number;
    nombre_snapshot?: string | null;
    precio_unitario_usd?: Decimal;
    precio_unitario_ars?: Decimal | null;
    subtotal_usd?: Decimal;
    subtotal_ars?: Decimal | null;
    ojo: "DERECHO" | "IZQUIERDO" | "AMBOS";
    esfera?: Decimal | null;
    cilindro?: Decimal | null;
    eje?: number | null;
    adicion?: Decimal | null;
    prisma?: Decimal | null;
    eje_prisma?: number | null;
    armazon_transversal?: Decimal | null;
    armazon_altura?: Decimal | null;
    armazon_diagonal?: Decimal | null;
    armazon_puente?: Decimal | null;
    campo_visual_mm?: Decimal | null;
    productos?: { nombre?: string; codigo_sku?: string | null; material?: string | null; linea?: string | null } | null;
    detalles_pedido_tratamientos?: TratamientoDetalleApi[];
}

/** Nombres de los tratamientos de un renglón del pedido, para mostrarlos (admin, remito, perfil). */
export function nombresTratamientos(detalle: Pick<DetallePedidoApi, "detalles_pedido_tratamientos">): string[] {
    return (detalle.detalles_pedido_tratamientos ?? [])
        .map((t) => t.tratamientos?.nombre)
        .filter((n): n is string => Boolean(n));
}

export interface UsuarioPedidoApi {
    id?: number;
    nombre: string;
    apellido?: string;
    email?: string;
    telefono?: string | null;
    cuil?: string | null;
    calle?: string | null;
    numeracion?: string | null;
    departamento?: string | null;
    localidad?: string | null;
    codigo_postal?: string | null;
    provincia?: string | null;
    razon_social?: string | null;
    condicion_fiscal?: string | null;
}

export interface PedidoApi {
    id: number;
    usuario_id?: number;
    fecha_pedido: string;
    estado: string;
    cotizacion_dolar_dia?: Decimal;
    total_usd?: Decimal;
    total_ars: Decimal;
    monto_iva_ars?: Decimal | null;
    total_pagado_ars?: Decimal | null;
    descuento_anticipado?: Decimal | null;
    tipo_comprobante?: "FACTURA_A" | "REMITO" | null;
    metodo_envio?: string | null;
    direccion_envio?: string | null;
    codigo_postal?: string | null;
    localidad?: string | null;
    provincia_envio?: string | null;
    notas_cliente?: string | null;
    notas_admin?: string | null;
    usuarios?: UsuarioPedidoApi;
    detalles_pedido: DetallePedidoApi[];
    /** Comprobantes de transferencia informados por el cliente, del más nuevo al más viejo. */
    comprobantes_pago?: ComprobantePagoApi[];
}

export interface ComprobantePagoApi {
    id: number;
    numero: string;
    fecha_informado: string;
}

export interface PagoApi {
    id: number;
    monto_ars: Decimal;
    metodo_pago?: string | null;
    referencia?: string | null;
    notas?: string | null;
    fecha_pago: string;
    fecha_transferencia?: string | null;
}

export interface ResumenPagoApi {
    total_ars: number;
    monto_iva_ars: number;
    total_con_iva: number;
    total_pagado_ars: number;
    descuento_anticipado: number;
    saldo_pendiente: number;
}

export interface ReclamoApi {
    id: number;
    pedido_id: number;
    tipo: string;
    descripcion: string;
    estado: "ABIERTO" | "EN_REVISION" | "RESUELTO" | "CERRADO";
    fecha_creacion: string;
    fecha_resolucion?: string | null;
    respuesta_admin?: string | null;
    usuarios?: { nombre: string; apellido?: string; email?: string; telefono?: string | null };
    pedidos?: { id: number; fecha_pedido: string; estado: string; total_ars: Decimal };
}

export interface ErrorApi {
    error?: string;
}

/** Lee el mensaje de error de una respuesta JSON de la API. */
export async function mensajeError(res: Response, porDefecto = "Ocurrió un error"): Promise<string> {
    try {
        const data = (await res.json()) as ErrorApi;
        return data.error || porDefecto;
    } catch {
        return porDefecto;
    }
}

export const formatoPesos = (n: Decimal | null | undefined, decimales = 2) =>
    Number(n ?? 0).toLocaleString("es-AR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
