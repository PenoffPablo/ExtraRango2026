import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";

/** GET /api/usuario/pedidos — Historial del cliente (sin notas internas del admin). */
export async function GET() {
    try {
        const usuario = await verificarToken();
        if (!usuario) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const pedidos = await db.pedidos.findMany({
            where: { usuario_id: usuario.id },
            omit: { notas_admin: true, idempotency_key: true },
            include: {
                detalles_pedido: {
                    include: {
                        productos: { select: { nombre: true } },
                        detalles_pedido_tratamientos: { include: { tratamientos: { select: { id: true, codigo: true, nombre: true, categoria: true } } } },
                    },
                },
                comprobantes_pago: { select: { id: true, numero: true, fecha_informado: true }, orderBy: { fecha_informado: "desc" } },
            },
            orderBy: { fecha_pedido: "desc" },
            take: 200,
        });

        return NextResponse.json(pedidos);
    } catch (error) {
        console.error("ERROR_HISTORIAL:", error);
        return NextResponse.json({ error: "Error al obtener historial" }, { status: 500 });
    }
}
