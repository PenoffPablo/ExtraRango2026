import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import db from "@/lib/db";
import { verificarAdmin } from "@/lib/auth";
import {
    calcularDescuentoAnticipado, calcularSaldoPendiente, montoPagadoEnPlazo, validarFechaTransferencia,
} from "@/lib/cuentas-bancarias";
import { emailPagoRegistradoCliente, programarEnvio } from "@/lib/notificaciones";
import { leerJson, parsearId, primerError, z } from "@/lib/validacion";

const pagoSchema = z.object({
    pedido_id: z.number().int().positive(),
    monto_ars: z.number().positive("El monto debe ser positivo").max(100_000_000, "El monto es demasiado alto"),
    metodo_pago: z.string().trim().min(1).max(50).optional(),
    referencia: z.string().trim().max(100).optional(),
    notas: z.string().trim().max(500).optional(),
    /** Fecha y hora real de la transferencia (ISO 8601). Si falta, se toma el momento del registro. */
    fecha_transferencia: z.iso.datetime({ offset: true, message: "La fecha de la transferencia no es válida." }).optional(),
});

const ESTADOS_SIN_PAGOS = new Set(["CANCELADO"]);

/**
 * POST /api/admin/pagos — Registrar un pago parcial (solo admin).
 * Todo ocurre en una transacción: el `increment` de total_pagado_ars bloquea la fila del pedido,
 * de modo que dos pagos simultáneos no se pisan.
 */
export async function POST(req: Request) {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const parsed = pagoSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }
        const { pedido_id, monto_ars, metodo_pago, referencia, notas } = parsed.data;

        const pedido = await db.pedidos.findUnique({ where: { id: pedido_id }, select: { id: true, estado: true, fecha_pedido: true, usuarios: { select: { email: true, nombre: true } } } });
        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }
        if (pedido.estado && ESTADOS_SIN_PAGOS.has(pedido.estado)) {
            return NextResponse.json({ error: "No se pueden registrar pagos en un pedido cancelado." }, { status: 409 });
        }

        const fechaTransferencia = parsed.data.fecha_transferencia ? new Date(parsed.data.fecha_transferencia) : new Date();
        const errorFecha = validarFechaTransferencia(fechaTransferencia, pedido.fecha_pedido ?? new Date(0));
        if (errorFecha) {
            return NextResponse.json({ error: errorFecha }, { status: 400 });
        }

        const resultado = await db.$transaction(async (tx) => {
            // Primero el UPDATE del pedido: toma el lock exclusivo de la fila antes de insertar el pago
            // (insertar primero toma un lock compartido por la FK y dos pagos simultáneos harían deadlock).
            // La condición sobre el estado se reevalúa dentro de la transacción.
            const actualizado = await tx.pedidos.update({
                where: { id: pedido_id, estado: { not: "CANCELADO" } },
                data: { total_pagado_ars: { increment: monto_ars } },
                select: { total_ars: true, monto_iva_ars: true, total_pagado_ars: true, descuento_anticipado: true, fecha_pedido: true, estado: true },
            });

            const pago = await tx.pagos.create({
                data: {
                    pedido_id,
                    monto_ars,
                    metodo_pago: metodo_pago || null,
                    referencia: referencia || null,
                    notas: notas || null,
                    fecha_transferencia: fechaTransferencia,
                    registrado_por: admin.id,
                },
            });

            const totalConIva = Number(actualizado.total_ars) + Number(actualizado.monto_iva_ars ?? 0);
            const totalPagado = Number(actualizado.total_pagado_ars ?? 0);
            let descuento = Number(actualizado.descuento_anticipado ?? 0);

            // M9: el descuento depende de CUÁNDO transfirió el cliente, no de cuándo se registra el pago
            const pagosDelPedido = await tx.pagos.findMany({
                where: { pedido_id },
                select: { monto_ars: true, fecha_transferencia: true, fecha_pago: true },
            });
            const descuentoNuevo = calcularDescuentoAnticipado({
                totalConIva,
                pagadoEnPlazo: montoPagadoEnPlazo(pagosDelPedido, actualizado.fecha_pedido ?? new Date(0)),
                totalPagado,
                descuentoYaAplicado: descuento,
            });

            const saldo = calcularSaldoPendiente(totalConIva, totalPagado, descuento + descuentoNuevo);
            const cambios: { descuento_anticipado?: number; estado?: "CONFIRMADO" } = {};
            if (descuentoNuevo > 0) {
                descuento = descuentoNuevo;
                cambios.descuento_anticipado = descuentoNuevo;
            }
            // Pedido saldado y todavía PENDIENTE → pasa automáticamente a CONFIRMADO
            if (saldo === 0 && actualizado.estado === "PENDIENTE") {
                cambios.estado = "CONFIRMADO";
            }
            if (Object.keys(cambios).length > 0) {
                await tx.pedidos.update({ where: { id: pedido_id }, data: cambios });
            }

            return { pago, totalPagado, descuento, saldo, confirmado: cambios.estado === "CONFIRMADO" };
        });

        programarEnvio(emailPagoRegistradoCliente({
            para: pedido.usuarios.email, nombre: pedido.usuarios.nombre, pedidoId: pedido_id, monto: monto_ars,
            totalPagado: resultado.totalPagado, descuento: resultado.descuento, saldo: resultado.saldo, confirmado: resultado.confirmado,
        }));

        return NextResponse.json({
            success: true,
            pago: resultado.pago,
            total_pagado_ars: resultado.totalPagado,
            descuento_anticipado: resultado.descuento,
            saldo_pendiente: resultado.saldo,
        });
    } catch (error) {
        // P2025: el pedido se canceló entre la lectura y la transacción
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
            return NextResponse.json({ error: "No se pueden registrar pagos en un pedido cancelado." }, { status: 409 });
        }
        console.error("ERROR_REGISTRAR_PAGO:", error);
        return NextResponse.json({ error: "Error interno al registrar el pago" }, { status: 500 });
    }
}

/**
 * GET /api/admin/pagos?pedido_id=X — Listar pagos de un pedido (solo admin)
 */
export async function GET(req: Request) {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const pedidoId = parsearId(new URL(req.url).searchParams.get("pedido_id"));
        if (!pedidoId) {
            return NextResponse.json({ error: "pedido_id inválido" }, { status: 400 });
        }

        const [pagos, pedido] = await Promise.all([
            db.pagos.findMany({
                where: { pedido_id: pedidoId },
                include: { usuarios: { select: { nombre: true, apellido: true } } },
                orderBy: { fecha_pago: "desc" },
            }),
            db.pedidos.findUnique({
                where: { id: pedidoId },
                select: { total_ars: true, total_pagado_ars: true, descuento_anticipado: true, monto_iva_ars: true },
            }),
        ]);

        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }

        const totalConIva = Number(pedido.total_ars) + Number(pedido.monto_iva_ars ?? 0);
        const totalPagado = Number(pedido.total_pagado_ars ?? 0);
        const descuento = Number(pedido.descuento_anticipado ?? 0);

        return NextResponse.json({
            pagos,
            resumen: {
                total_ars: Number(pedido.total_ars),
                monto_iva_ars: Number(pedido.monto_iva_ars ?? 0),
                total_con_iva: totalConIva,
                total_pagado_ars: totalPagado,
                descuento_anticipado: descuento,
                saldo_pendiente: calcularSaldoPendiente(totalConIva, totalPagado, descuento),
            },
        });
    } catch (error) {
        console.error("ERROR_LISTAR_PAGOS:", error);
        return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
}
