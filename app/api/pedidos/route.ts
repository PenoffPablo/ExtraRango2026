import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";
import { getDollarRate } from "@/lib/getDollar";
import { z } from "zod";
import { IVA_PORCENTAJE } from "@/lib/cuentas-bancarias";
import { validarPrescripcionOjo } from "@/lib/optical-engine";

const tratamientoSchema = z.object({
    id: z.number().int().positive()
});

const itemSchema = z.object({
    id: z.number().int().positive(),
    cantidad: z.number().int().min(1).max(100), // LÍMITE SUPERIOR Y NEGATIVO APLICADO
    ojo: z.enum(["DERECHO", "IZQUIERDO", "AMBOS"]).optional().default("AMBOS"),
    esfera: z.number().nullable().optional(),
    cilindro: z.number().nullable().optional(),
    eje: z.number().int().min(0).max(180).nullable().optional(),
    adicion: z.number().nullable().optional(),
    prisma: z.number().nullable().optional(),
    eje_prisma: z.number().int().min(0).max(360).nullable().optional(),
    ejePrisma: z.number().int().min(0).max(360).nullable().optional(),

    esferaOD: z.number().nullable().optional(),
    cilindroOD: z.number().nullable().optional(),
    ejeOD: z.number().int().min(0).max(180).nullable().optional(),
    adicionOD: z.number().nullable().optional(),
    prismaOD: z.number().nullable().optional(),
    ejePrismaOD: z.number().int().min(0).max(360).nullable().optional(),

    esferaOI: z.number().nullable().optional(),
    cilindroOI: z.number().nullable().optional(),
    ejeOI: z.number().int().min(0).max(180).nullable().optional(),
    adicionOI: z.number().nullable().optional(),
    prismaOI: z.number().nullable().optional(),
    ejePrismaOI: z.number().int().min(0).max(360).nullable().optional(),

    armazonTransversal: z.number().nullable().optional(),
    armazonAltura: z.number().nullable().optional(),
    armazonDiagonal: z.number().nullable().optional(),
    armazonPuente: z.number().nullable().optional(),
    tratamientos: z.array(tratamientoSchema).optional()
});

const pedidoSchema = z.object({
    idempotencyKey: z.string().min(10, { message: "Falta Clave de Idempotencia" }),
    tipo_comprobante: z.enum(["FACTURA_A", "REMITO"]),
    metodo_envio: z.string().min(1).default("ANDREANI"),
    direccion_envio: z.string().max(255).optional().nullable(),
    codigo_postal: z.string().max(10).optional().nullable(),
    localidad: z.string().max(100).optional().nullable(),
    provincia_envio: z.string().max(50).optional().nullable(),
    notas_cliente: z.string().max(1000).optional().nullable(),
    comprobante_transferencia: z.string().max(100).optional().nullable(),
    items: z.array(itemSchema).min(1, { message: "El carrito está vacío" })
});

export async function POST(req: Request) {
    try {
        const tokenPayload = await verificarToken();
        if (!tokenPayload) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const body = await req.json();
        
        // ZOD BOUNDARY VALIDATION
        const parsedResult = pedidoSchema.safeParse(body);
        if (!parsedResult.success) {
            return NextResponse.json({ 
                error: "Violación de protocolo detectada (Valores inválidos).", 
                detalles: parsedResult.error.format() 
            }, { status: 400 });
        }

        const {
            items,
            idempotencyKey,
            tipo_comprobante,
            metodo_envio,
            direccion_envio,
            codigo_postal,
            localidad,
            provincia_envio,
            notas_cliente,
            comprobante_transferencia
        } = parsedResult.data;

        const usuario_id = tokenPayload.id;

        // 1. Verdad Absoluta Cambiaria (Kill Switch Reactivado)
        const cotizacion = await getDollarRate();
        if (!cotizacion) {
            return NextResponse.json({ error: "Fallo crítico: Cotización cambiaria inoperativa o caducada. Ventas suspendidas por seguridad." }, { status: 503 });
        }

        // EXTRAER IDS ÚNICOS PARA BÚSQUEDA MASIVA EN BD
        const productoIds = [...new Set(items.map((i: any) => i.id))];
        const tratamientoIds = new Set<number>();
        for (const item of items) {
            if (item.tratamientos && Array.isArray(item.tratamientos)) {
                for (const t of item.tratamientos) {
                    tratamientoIds.add(t.id);
                }
            }
        }

        // BUSCAR VERDADEROS PRECIOS Y PARÁMETROS ÓPTICOS EN BD
        const productosBd = await db.productos.findMany({
            where: { id: { in: productoIds as number[] } },
            select: { 
                id: true, 
                nombre: true,
                precio_base_usd: true,
                linea: true,
                material: true,
                esfera_desde: true,
                esfera_hasta: true,
                cilindro_hasta: true,
                suma_max_pos: true,
                suma_max_neg: true,
                stock_actual: true,
            }
        });

        const tratamientosBd = await db.tratamientos.findMany({
            where: { id: { in: Array.from(tratamientoIds) } },
            select: { id: true, precio_usd: true }
        });

        // Crear mapas de búsqueda rápida con tipos explícitos
        const mapProductos = new Map<number, any>(productosBd.map((p: any) => [p.id, p]));
        const mapTratamientos = new Map<number, number>(tratamientosBd.map((t: any) => [t.id, Number(t.precio_usd)]));

        const expandedItems: any[] = [];
        for (const item of items) {
            if (item.ojo === "AMBOS" && item.esferaOD !== null && item.esferaOD !== undefined) {
                expandedItems.push({
                    ...item,
                    ojo: "DERECHO",
                    cantidad: 1,
                    esfera: item.esferaOD,
                    cilindro: item.cilindroOD,
                    eje: item.ejeOD,
                    adicion: item.adicionOD ?? item.adicion ?? null,
                    prisma: item.prismaOD ?? item.prisma ?? null,
                    eje_prisma: item.ejePrismaOD ?? item.ejePrisma ?? null,
                });
                expandedItems.push({
                    ...item,
                    ojo: "IZQUIERDO",
                    cantidad: 1,
                    esfera: item.esferaOI,
                    cilindro: item.cilindroOI,
                    eje: item.ejeOI,
                    adicion: item.adicionOI ?? item.adicion ?? null,
                    prisma: item.prismaOI ?? item.prisma ?? null,
                    eje_prisma: item.ejePrismaOI ?? item.ejePrisma ?? null,
                });
            } else {
                expandedItems.push(item);
            }
        }

        // 2. VALIDACIÓN ÓPTICA Y TÉCNICA SERVER-SIDE CON MOTOR UNIFICADO
        for (const item of expandedItems) {
            const prod = mapProductos.get(item.id);
            if (!prod) {
                return NextResponse.json({ error: `El producto ID ${item.id} no existe en el catálogo.` }, { status: 400 });
            }

            const resultado = validarPrescripcionOjo({
                esfera: item.esfera,
                cilindro: item.cilindro,
                eje: item.eje,
                adicion: item.adicion,
                prisma: item.prisma,
                eje_prisma: item.eje_prisma
            }, prod);

            if (!resultado.valido) {
                return NextResponse.json({ error: resultado.error }, { status: 400 });
            }
        }

        // 3. RECÁLCULO SERVER-SIDE Y PREPARACIÓN DE DETALLES
        let server_total_usd = 0;
        const detalles_preparados = expandedItems.map((item: any) => {
            const prod = mapProductos.get(item.id);
            if (!prod) throw new Error(`Producto ${item.id} no existe o no tiene precio válido en BD`);
            const precio_base_par = Number(prod.precio_base_usd);

            // Regla principal: Ojo único = 50% del precio base
            const precio_producto_unitario_usd = precio_base_par / 2;

            // Recalcular tratamientos unitarios
            let precio_tratamientos_unitario_usd = 0;
            if (item.tratamientos && Array.isArray(item.tratamientos)) {
                for (const t of item.tratamientos) {
                    const trat_precio_par = mapTratamientos.get(t.id);
                    if (trat_precio_par !== undefined) {
                        precio_tratamientos_unitario_usd += (Number(trat_precio_par) / 2);
                    }
                }
            }

            const precioUnitarioDefinitivo_usd = precio_producto_unitario_usd + precio_tratamientos_unitario_usd;
            const cantidad = Number(item.cantidad);
            const subtotalUsd = precioUnitarioDefinitivo_usd * cantidad;

            server_total_usd += subtotalUsd;

            return {
                producto_id: item.id,
                cantidad: cantidad,
                nombre_snapshot: item.nombre || null,
                precio_unitario_usd: precioUnitarioDefinitivo_usd,
                precio_unitario_ars: precioUnitarioDefinitivo_usd * cotizacion,
                subtotal_usd: subtotalUsd,
                subtotal_ars: subtotalUsd * cotizacion,
                ojo: item.ojo || "AMBOS",
                esfera: item.esfera !== undefined && item.esfera !== null ? Number(item.esfera) : null,
                cilindro: item.cilindro !== undefined && item.cilindro !== null ? Number(item.cilindro) : null,
                eje: item.eje !== undefined && item.eje !== null ? Number(item.eje) : null,
                adicion: item.adicion !== undefined && item.adicion !== null ? Number(item.adicion) : null,
                prisma: item.prisma !== undefined && item.prisma !== null ? Number(item.prisma) : null,
                eje_prisma: item.eje_prisma !== undefined && item.eje_prisma !== null ? Number(item.eje_prisma) : null,
                armazon_transversal: item.armazonTransversal !== undefined && item.armazonTransversal !== null ? Number(item.armazonTransversal) : null,
                armazon_altura: item.armazonAltura !== undefined && item.armazonAltura !== null ? Number(item.armazonAltura) : null,
                armazon_diagonal: item.armazonDiagonal !== undefined && item.armazonDiagonal !== null ? Number(item.armazonDiagonal) : null,
                armazon_puente: item.armazonPuente !== undefined && item.armazonPuente !== null ? Number(item.armazonPuente) : null,

                tratamientosOriginales: item.tratamientos || []
            };
        });

        // 4. Calcular IVA si corresponde (Factura A = +21%)
        const total_ars_base = server_total_usd * cotizacion;
        const monto_iva_ars = tipo_comprobante === "FACTURA_A" ? total_ars_base * IVA_PORCENTAJE : 0;

        // 5. Recuperar datos de envío por defecto del usuario si no vinieron explícitos
        const usuarioDb = await db.usuarios.findUnique({
            where: { id: Number(usuario_id) },
            select: { calle: true, numeracion: true, departamento: true, localidad: true, codigo_postal: true, provincia: true }
        });

        const direccionDefinitiva = direccion_envio || (usuarioDb && usuarioDb.calle ? `${usuarioDb.calle} ${usuarioDb.numeracion || ''}${usuarioDb.departamento ? ' Dpto ' + usuarioDb.departamento : ''}`.trim() : null);
        const cpDefinitivo = codigo_postal || usuarioDb?.codigo_postal || null;
        const localidadDefinitiva = localidad || usuarioDb?.localidad || null;
        const provinciaDefinitiva = provincia_envio || usuarioDb?.provincia || null;

        let notasClienteFinal = notas_cliente ? notas_cliente.trim() : "";
        if (comprobante_transferencia && comprobante_transferencia.trim()) {
            const prefijo = `[Comprobante Transferencia: ${comprobante_transferencia.trim()}]`;
            notasClienteFinal = notasClienteFinal ? `${prefijo} ${notasClienteFinal}` : prefijo;
        }

        // 6. Crear Pedido y Detalles de forma transaccional (ACID) - Todo fabricado a pedido
        let nuevoPedido;
        try {
            nuevoPedido = await db.$transaction(async (tx) => {
                return await tx.pedidos.create({
                    data: {
                        usuario_id: Number(usuario_id),
                        idempotency_key: idempotencyKey,
                        estado: "PENDIENTE",
                        metodo_envio: metodo_envio,
                        direccion_envio: direccionDefinitiva,
                        codigo_postal: cpDefinitivo,
                        localidad: localidadDefinitiva,
                        provincia_envio: provinciaDefinitiva,
                        notas_cliente: notasClienteFinal || null,
                        cotizacion_dolar_dia: cotizacion,
                        total_usd: server_total_usd,
                        total_ars: total_ars_base,
                        tipo_comprobante: tipo_comprobante,
                        monto_iva_ars: monto_iva_ars,

                        detalles_pedido: {
                            create: detalles_preparados.map(d => {
                                const { tratamientosOriginales, ...detallePuro } = d;

                                const tratamientosCreate = tratamientosOriginales
                                    .filter((trat: any) => mapTratamientos.has(trat.id))
                                    .map((trat: any) => ({
                                        tratamiento_id: trat.id,
                                        precio_usd: Number(mapTratamientos.get(trat.id) || 0) / 2
                                    }));

                                return {
                                    ...detallePuro,
                                    detalles_pedido_tratamientos: tratamientosCreate.length > 0
                                        ? { create: tratamientosCreate }
                                        : undefined
                                };
                            })
                        }
                    },
                    include: {
                        detalles_pedido: true
                    }
                });
            });
        } catch (dbError: any) {

            // P2002 = Violación de restricción única (Idempotencia)
            if (dbError.code === 'P2002') {
                const pedidoPrevio = await db.pedidos.findUnique({
                    where: { idempotency_key: idempotencyKey }
                });
                if (pedidoPrevio) {
                    console.warn(`[IDEMPOTENCIA] Bloqueada orden duplicada. Devolviendo ID original: ${pedidoPrevio.id}`);
                    return NextResponse.json({ success: true, pedidoId: pedidoPrevio.id });
                }
            }
            throw dbError;
        }

        return NextResponse.json({ 
            success: true, 
            pedidoId: nuevoPedido.id,
            total_ars: total_ars_base,
            monto_iva_ars: monto_iva_ars,
            tipo_comprobante: tipo_comprobante,
            comprobante_transferencia: comprobante_transferencia || null,
        });

    } catch (error: any) {
        console.error("ERROR_CREAR_PEDIDO:", error);

        if (error.code === 'P2003') {
            return NextResponse.json({ error: "Algunos productos o tratamientos de tu carrito ya no existen en la base de datos." }, { status: 400 });
        }

        return NextResponse.json({ error: error?.message || "Error interno del servidor" }, { status: 500 });
    }
}