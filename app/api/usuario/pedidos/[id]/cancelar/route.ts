import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";

export async function PATCH(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const tokenPayload = await verificarToken(request);
        if (!tokenPayload) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const pedidoId = parseInt((await params).id);
        if (isNaN(pedidoId)) {
            return NextResponse.json({ error: "ID de pedido inválido" }, { status: 400 });
        }

        // Buscar pedido
        const pedido = await db.pedidos.findUnique({
            where: { id: pedidoId },
        });

        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }

        // Seguridad: El pedido debe pertenecer al usuario autenticado (o ser ADMIN)
        if (tokenPayload.rol !== "ADMIN" && pedido.usuario_id !== tokenPayload.id) {
            return NextResponse.json({ error: "No tienes permiso para cancelar este pedido" }, { status: 403 });
        }

        // Solo cancelar si está PENDIENTE
        if (pedido.estado !== "PENDIENTE") {
            return NextResponse.json(
                { error: "No se puede cancelar un pedido que ya está en proceso o terminado" },
                { status: 400 }
            );
        }

        // Actualizamos el estado
        const pedidoCancelado = await db.pedidos.update({
            where: { id: pedidoId },
            data: { estado: "CANCELADO" },
        });

        return NextResponse.json(pedidoCancelado);
    } catch (error) {
        console.error("ERROR_CANCELAR_PEDIDO:", error);
        return NextResponse.json({ error: "Error interno al cancelar el pedido" }, { status: 500 });
    }
}