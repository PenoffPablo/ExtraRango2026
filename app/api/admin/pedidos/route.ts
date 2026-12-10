import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarAdmin } from "@/lib/auth";
import { ESTADOS_PEDIDO, etiquetaEstado, puedeTransicionar } from "@/lib/estados-pedido";
import { leerJson, primerError, z } from "@/lib/validacion";

const LIMITE_LISTADO = 500;

export async function GET() {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const pedidos = await db.pedidos.findMany({
            include: {
                usuarios: { select: { nombre: true, apellido: true, email: true, telefono: true } },
                detalles_pedido: {
                    include: {
                        productos: { select: { nombre: true, codigo_sku: true } },
                        detalles_pedido_tratamientos: { include: { tratamientos: { select: { id: true, codigo: true, nombre: true, categoria: true } } } },
                    },
                },
            },
            orderBy: { fecha_pedido: "desc" },
            take: LIMITE_LISTADO,
        });
        return NextResponse.json(pedidos);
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

        const pedido = await db.pedidos.findUnique({ where: { id }, select: { estado: true } });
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

        return NextResponse.json({ success: true, pedido: { id, estado } });
    } catch (error) {
        console.error("ERROR_UPDATE:", error);
        return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
}
