import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";
import { z } from "zod";

const comprobanteSchema = z.object({
    comprobante: z.string().min(2, "El número de comprobante es demasiado corto").max(100, "Máximo 100 caracteres")
});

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

        const body = await request.json();
        const parsed = comprobanteSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ error: parsed.error.issues[0]?.message || "Datos inválidos" }, { status: 400 });
        }

        const nuevoComprobante = parsed.data.comprobante.replace(/[<>]/g, "").trim();

        // Buscar pedido
        const pedido = await db.pedidos.findUnique({
            where: { id: pedidoId },
        });

        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }

        // Seguridad: El pedido debe pertenecer al usuario autenticado (o ser ADMIN)
        if (tokenPayload.rol !== "ADMIN" && pedido.usuario_id !== tokenPayload.id) {
            return NextResponse.json({ error: "No tienes permiso para modificar este pedido" }, { status: 403 });
        }

        if (pedido.estado === "CANCELADO") {
            return NextResponse.json(
                { error: "No se puede registrar comprobante en un pedido cancelado" },
                { status: 400 }
            );
        }

        // Actualizar notas_cliente preservando notas previas
        let notasActuales = pedido.notas_cliente || "";
        const tagRegex = /\[Comprobante Transferencia:\s*[^\]]+\]/i;
        const nuevoTag = `[Comprobante Transferencia: ${nuevoComprobante}]`;

        let notasFinales = "";
        if (tagRegex.test(notasActuales)) {
            notasFinales = notasActuales.replace(tagRegex, nuevoTag);
        } else {
            notasFinales = notasActuales ? `${nuevoTag} ${notasActuales}` : nuevoTag;
        }

        const pedidoActualizado = await db.pedidos.update({
            where: { id: pedidoId },
            data: { notas_cliente: notasFinales },
        });

        return NextResponse.json({
            success: true,
            pedidoId: pedidoActualizado.id,
            comprobante: nuevoComprobante,
            notas_cliente: pedidoActualizado.notas_cliente
        });

    } catch (error) {
        console.error("ERROR_REGISTRAR_COMPROBANTE:", error);
        return NextResponse.json({ error: "Error interno al registrar el comprobante" }, { status: 500 });
    }
}
