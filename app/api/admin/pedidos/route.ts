import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import db from "@/lib/db";
import { verificarAdmin } from "@/lib/auth";
import { ESTADOS_PEDIDO, esEstadoPedido, etiquetaEstado, puedeTransicionar } from "@/lib/estados-pedido";
import { emailCambioEstadoCliente, programarEnvio } from "@/lib/notificaciones";
import { leerBusqueda, leerPaginacion, respuestaPaginada } from "@/lib/paginacion";
import { leerJson, primerError, z } from "@/lib/validacion";

/** Filtro del listado: `?estado=` y `?q=` (N° de pedido, nombre, apellido, email o razón social). */
function filtroPedidos(params: URLSearchParams): Prisma.pedidosWhereInput {
    const where: Prisma.pedidosWhereInput = {};
    const estado = params.get("estado");
    if (esEstadoPedido(estado)) where.estado = estado;

    const q = leerBusqueda(params);
    if (q) {
        const numero = /^#?\d{1,9}$/.test(q) ? Number(q.replace("#", "")) : null;
        where.OR = [
            ...(numero ? [{ id: numero }] : []),
            { usuarios: { nombre: { contains: q } } },
            { usuarios: { apellido: { contains: q } } },
            { usuarios: { email: { contains: q } } },
            { usuarios: { razon_social: { contains: q } } },
        ];
    }
    return where;
}

/** GET /api/admin/pedidos?pagina=&por_pagina=&estado=&q= — Listado paginado (solo admin). */
export async function GET(req: Request) {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const params = new URL(req.url).searchParams;
        const paginacion = leerPaginacion(params);
        const where = filtroPedidos(params);
        const [pedidos, total] = await Promise.all([
            db.pedidos.findMany({
                where,
                include: {
                    usuarios: { select: { nombre: true, apellido: true, email: true, telefono: true } },
                    detalles_pedido: {
                        include: {
                            productos: { select: { nombre: true, codigo_sku: true } },
                            detalles_pedido_tratamientos: { include: { tratamientos: { select: { id: true, codigo: true, nombre: true, categoria: true } } } },
                        },
                    },
                    comprobantes_pago: { select: { id: true, numero: true, fecha_informado: true }, orderBy: { fecha_informado: "desc" } },
                },
                orderBy: [{ fecha_pedido: "desc" }, { id: "desc" }],
                skip: paginacion.skip,
                take: paginacion.porPagina,
            }),
            db.pedidos.count({ where }),
        ]);
        return NextResponse.json(respuestaPaginada(pedidos, total, paginacion));
    } catch (error) {
        console.error("ERROR_PEDIDOS:", error);
        return NextResponse.json({ error: "Error al obtener pedidos" }, { status: 500 });
    }
}

const cambioEstadoSchema = z.object({
    id: z.number().int().positive(),
    estado: z.enum(ESTADOS_PEDIDO),
});

export async function PUT(req: Request) {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const parsed = cambioEstadoSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }
        const { id, estado } = parsed.data;

        const pedido = await db.pedidos.findUnique({ where: { id }, select: { estado: true, usuarios: { select: { email: true, nombre: true } } } });
        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }
        if (!puedeTransicionar(pedido.estado, estado)) {
            return NextResponse.json(
                { error: `No se puede pasar un pedido de ${etiquetaEstado(pedido.estado)} a ${etiquetaEstado(estado)}.` },
                { status: 409 }
            );
        }

        // La condición sobre el estado anterior evita carreras con otro cambio simultáneo
        const resultado = await db.pedidos.updateMany({
            where: { id, estado: pedido.estado },
            data: { estado },
        });
        if (resultado.count === 0) {
            return NextResponse.json({ error: "El pedido cambió de estado mientras tanto. Recargá e intentá de nuevo." }, { status: 409 });
        }

        programarEnvio(emailCambioEstadoCliente({ para: pedido.usuarios.email, nombre: pedido.usuarios.nombre, pedidoId: id, estado }));
        return NextResponse.json({ success: true, pedido: { id, estado } });
    } catch (error) {
        console.error("ERROR_UPDATE:", error);
        return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
}
