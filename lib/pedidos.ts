import db from "@/lib/db";
import { z } from "@/lib/validacion";
import { calcularTotalesPedido, type TipoComprobante } from "@/lib/cuentas-bancarias";
import { MAX_PRODUCTOS_PEDIDO } from "@/lib/limites";
import {
    calcularDetalleOjo,
    precioTratamientoUsd,
    redondear,
    validarCampoVisual,
    validarPrescripcionOjo,
    validarSeleccionTratamientos,
    type TratamientoItem,
} from "@/lib/optical-engine";

/**
 * Lógica de servidor del pedido: validación de entrada, recálculo de precios desde la BD
 * y armado de los detalles. La usan POST /api/pedidos (crear) y POST /api/pedidos/cotizar (vista previa).
 */

export const METODOS_ENVIO = ["ANDREANI", "CORREO_ARGENTINO", "OCA"] as const;
export const MAX_ITEMS_PEDIDO = MAX_PRODUCTOS_PEDIDO;

const esfera = z.number().min(-30).max(30);
const cilindro = z.number().min(-15).max(15);
const eje = z.number().int().min(0).max(180);
const adicion = z.number().min(0).max(5);
const prisma = z.number().min(0).max(20);
const ejePrisma = z.number().int().min(0).max(360);
const medidaArmazon = z.number().min(0).max(999);
const campoVisual = z.number().min(0).max(50);
const opcional = <T extends z.ZodType>(schema: T) => schema.nullable().optional();

const itemSchema = z.object({
    id: z.number().int().positive(),
    cantidad: z.number().int().min(1).max(20),
    ojo: z.enum(["DERECHO", "IZQUIERDO", "AMBOS"]).optional().default("AMBOS"),
    esfera: opcional(esfera),
    cilindro: opcional(cilindro),
    eje: opcional(eje),
    adicion: opcional(adicion),
    prisma: opcional(prisma),
    eje_prisma: opcional(ejePrisma),
    ejePrisma: opcional(ejePrisma),
    campoVisualMm: opcional(campoVisual),

    esferaOD: opcional(esfera),
    cilindroOD: opcional(cilindro),
    ejeOD: opcional(eje),
    adicionOD: opcional(adicion),
    prismaOD: opcional(prisma),
    ejePrismaOD: opcional(ejePrisma),
    campoVisualMmOD: opcional(campoVisual),

    esferaOI: opcional(esfera),
    cilindroOI: opcional(cilindro),
    ejeOI: opcional(eje),
    adicionOI: opcional(adicion),
    prismaOI: opcional(prisma),
    ejePrismaOI: opcional(ejePrisma),
    campoVisualMmOI: opcional(campoVisual),

    armazonTransversal: opcional(medidaArmazon),
    armazonAltura: opcional(medidaArmazon),
    armazonDiagonal: opcional(medidaArmazon),
    armazonPuente: opcional(medidaArmazon),
    tratamientos: z.array(z.object({ id: z.number().int().positive() })).max(10).optional(),
}).superRefine((item, ctx) => {
    const exigirNumero = (valor: number | null | undefined, campo: string, etiqueta: string) => {
        if (typeof valor !== "number") {
            ctx.addIssue({ code: "custom", path: [campo], message: `${etiqueta} es obligatoria y debe ser un número.` });
        }
    };

    if (item.ojo === "AMBOS") {
        if (item.cantidad % 2 !== 0) {
            ctx.addIssue({
                code: "custom",
                path: ["cantidad"],
                message: "Para ambos ojos, la cantidad debe ser par: 2 cristales por cada par.",
            });
        }
        exigirNumero(item.esferaOD, "esferaOD", "La esfera del ojo derecho");
        exigirNumero(item.cilindroOD, "cilindroOD", "El cilindro del ojo derecho");
        exigirNumero(item.esferaOI, "esferaOI", "La esfera del ojo izquierdo");
        exigirNumero(item.cilindroOI, "cilindroOI", "El cilindro del ojo izquierdo");
    } else {
        exigirNumero(item.esfera, "esfera", "La esfera");
        exigirNumero(item.cilindro, "cilindro", "El cilindro");
    }
});

export const itemsPedidoSchema = z.object({
    tipo_comprobante: z.enum(["FACTURA_A", "REMITO"], { message: "Elegí Factura A o Remito." }),
    items: z.array(itemSchema)
        .min(1, { message: "El carrito está vacío" })
        .max(MAX_ITEMS_PEDIDO, { message: `El pedido admite como máximo ${MAX_ITEMS_PEDIDO} productos.` }),
});

export const pedidoSchema = itemsPedidoSchema.extend({
    idempotencyKey: z.string().min(10, { message: "Falta la clave de idempotencia" }).max(100),
    metodo_envio: z.enum(METODOS_ENVIO).default("ANDREANI"),
    direccion_envio: z.string().max(255).optional().nullable(),
    codigo_postal: z.string().max(10).optional().nullable(),
    localidad: z.string().max(100).optional().nullable(),
    provincia_envio: z.string().max(50).optional().nullable(),
    notas_cliente: z.string().max(1000).optional().nullable(),
    comprobante_transferencia: z.string().max(100).optional().nullable(),
});

export type ItemPedido = z.infer<typeof itemSchema>;
type Ojo = "DERECHO" | "IZQUIERDO";

interface ProductoBd {
    id: number;
    nombre: string;
    precio_base_usd: unknown;
    linea: string | null;
    material: string | null;
    esfera_desde: unknown;
    esfera_hasta: unknown;
    cilindro_hasta: unknown;
    suma_max_pos: unknown;
    suma_max_neg: unknown;
}

export interface DetallePreparado {
    producto_id: number;
    cantidad: number;
    nombre_snapshot: string;
    precio_unitario_usd: number;
    precio_unitario_ars: number;
    subtotal_usd: number;
    subtotal_ars: number;
    ojo: Ojo;
    esfera: number | null;
    cilindro: number | null;
    eje: number | null;
    adicion: number | null;
    prisma: number | null;
    eje_prisma: number | null;
    armazon_transversal: number | null;
    armazon_altura: number | null;
    armazon_diagonal: number | null;
    armazon_puente: number | null;
    campo_visual_mm: number | null;
    tratamientos: { tratamiento_id: number; precio_usd: number }[];
}

export type ResultadoPreparacion =
    | {
        ok: true;
        detalles: DetallePreparado[];
        totalUsd: number;
        totalArs: number;
        montoIvaArs: number;
        totalConIva: number;
        totalConDescuentoAnticipado: number;
        /** Subtotal ARS sin IVA de cada ítem del carrito, en el mismo orden recibido. */
        subtotalesItemsArs: number[];
    }
    | { ok: false; error: string };

const valor = (n: number | null | undefined) => (n === null || n === undefined ? null : Number(n));

/** Desdobla un ítem en la receta de cada ojo (AMBOS → OD + OI; cantidad = cristales). */
function recetasPorOjo(item: ItemPedido) {
    if (item.ojo === "AMBOS") {
        const cantidad = item.cantidad / 2;
        return [
            {
                ojo: "DERECHO" as const, etiqueta: "Ojo derecho", cantidad,
                esfera: valor(item.esferaOD), cilindro: valor(item.cilindroOD), eje: valor(item.ejeOD),
                adicion: valor(item.adicionOD ?? item.adicion), prisma: valor(item.prismaOD ?? item.prisma),
                eje_prisma: valor(item.ejePrismaOD ?? item.ejePrisma ?? item.eje_prisma),
                campo_visual_mm: valor(item.campoVisualMmOD ?? item.campoVisualMm),
            },
            {
                ojo: "IZQUIERDO" as const, etiqueta: "Ojo izquierdo", cantidad,
                esfera: valor(item.esferaOI), cilindro: valor(item.cilindroOI), eje: valor(item.ejeOI),
                adicion: valor(item.adicionOI ?? item.adicion), prisma: valor(item.prismaOI ?? item.prisma),
                eje_prisma: valor(item.ejePrismaOI ?? item.ejePrisma ?? item.eje_prisma),
                campo_visual_mm: valor(item.campoVisualMmOI ?? item.campoVisualMm),
            },
        ];
    }
    return [{
        ojo: item.ojo, etiqueta: item.ojo === "DERECHO" ? "Ojo derecho" : "Ojo izquierdo", cantidad: item.cantidad,
        esfera: valor(item.esfera), cilindro: valor(item.cilindro), eje: valor(item.eje),
        adicion: valor(item.adicion), prisma: valor(item.prisma),
        eje_prisma: valor(item.eje_prisma ?? item.ejePrisma),
        campo_visual_mm: valor(item.campoVisualMm),
    }];
}

/**
 * Relee productos y tratamientos de la BD, valida receta y tratamientos con el motor óptico
 * y recalcula todos los importes. Nunca usa precios enviados por el cliente.
 */
export async function prepararPedido(
    items: ItemPedido[],
    cotizacion: number,
    tipoComprobante: TipoComprobante
): Promise<ResultadoPreparacion> {
    const productoIds = [...new Set(items.map(i => i.id))];
    const tratamientoIds = [...new Set(items.flatMap(i => (i.tratamientos ?? []).map(t => t.id)))];

    const productosBd: ProductoBd[] = await db.productos.findMany({
        where: { id: { in: productoIds } },
        select: {
            id: true, nombre: true, precio_base_usd: true, linea: true, material: true,
            esfera_desde: true, esfera_hasta: true, cilindro_hasta: true, suma_max_pos: true, suma_max_neg: true,
        },
    });
    const catalogoTratamientos: TratamientoItem[] = tratamientoIds.length === 0 ? [] : (await db.tratamientos.findMany({
        where: { id: { in: tratamientoIds } },
        select: { id: true, codigo: true, nombre: true, categoria: true, precio_usd: true, estado: true },
    })).map(t => ({ ...t, precio_usd: Number(t.precio_usd) }));

    const productos = new Map(productosBd.map(p => [p.id, p]));
    const detalles: DetallePreparado[] = [];
    const subtotalesItemsUsd: number[] = [];
    let totalUsd = 0;

    for (const item of items) {
        const prod = productos.get(item.id);
        if (!prod) return { ok: false, error: `El producto #${item.id} no existe en el catálogo.` };

        const limites = {
            nombre: prod.nombre, linea: prod.linea, material: prod.material,
            esfera_desde: prod.esfera_desde as number | null, esfera_hasta: prod.esfera_hasta as number | null,
            cilindro_hasta: prod.cilindro_hasta as number | null,
            suma_max_pos: prod.suma_max_pos as number | null, suma_max_neg: prod.suma_max_neg as number | null,
        };

        const seleccion = validarSeleccionTratamientos(limites, (item.tratamientos ?? []).map(t => t.id), catalogoTratamientos);
        if (!seleccion.valido) return { ok: false, error: seleccion.error };

        const tratamientosParUsd = seleccion.tratamientos.reduce((acc, t) => acc + precioTratamientoUsd(t), 0);
        const precioBaseParUsd = Number(prod.precio_base_usd);
        if (!Number.isFinite(precioBaseParUsd) || precioBaseParUsd < 0) {
            return { ok: false, error: `El producto "${prod.nombre}" no tiene un precio válido.` };
        }

        let subtotalItemUsd = 0;
        for (const rx of recetasPorOjo(item)) {
            const resultado = validarPrescripcionOjo(rx, limites);
            if (!resultado.valido) return { ok: false, error: `${rx.etiqueta}: ${resultado.error}` };

            const errorCampo = validarCampoVisual(rx.campo_visual_mm, prod.nombre);
            if (errorCampo) return { ok: false, error: `${rx.etiqueta}: ${errorCampo}` };

            const importes = calcularDetalleOjo(precioBaseParUsd, tratamientosParUsd, rx.cantidad, cotizacion);
            subtotalItemUsd += ((precioBaseParUsd + tratamientosParUsd) / 2) * rx.cantidad;

            detalles.push({
                producto_id: prod.id,
                cantidad: rx.cantidad,
                nombre_snapshot: prod.nombre,
                precio_unitario_usd: importes.precioUnitarioUsd,
                precio_unitario_ars: importes.precioUnitarioArs,
                subtotal_usd: importes.subtotalUsd,
                subtotal_ars: importes.subtotalArs,
                ojo: rx.ojo,
                esfera: rx.esfera,
                cilindro: rx.cilindro,
                eje: rx.eje,
                adicion: rx.adicion,
                prisma: rx.prisma,
                eje_prisma: rx.eje_prisma,
                armazon_transversal: valor(item.armazonTransversal),
                armazon_altura: valor(item.armazonAltura),
                armazon_diagonal: valor(item.armazonDiagonal),
                armazon_puente: valor(item.armazonPuente),
                campo_visual_mm: rx.campo_visual_mm,
                tratamientos: seleccion.tratamientos.map(t => ({
                    tratamiento_id: t.id,
                    precio_usd: redondear(precioTratamientoUsd(t) / 2, 4),
                })),
            });
        }
        subtotalesItemsUsd.push(subtotalItemUsd);
        totalUsd += subtotalItemUsd;
    }

    const totales = calcularTotalesPedido(totalUsd * cotizacion, tipoComprobante);
    return {
        ok: true,
        detalles,
        totalUsd: redondear(totalUsd),
        totalArs: totales.totalArs,
        montoIvaArs: totales.montoIvaArs,
        totalConIva: totales.totalConIva,
        totalConDescuentoAnticipado: totales.totalConDescuentoAnticipado,
        subtotalesItemsArs: subtotalesItemsUsd.map(u => redondear(u * cotizacion)),
    };
}
