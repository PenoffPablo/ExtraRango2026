import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";
import { escribirComprobanteEnNotas } from "@/lib/cuentas-bancarias";
import { leerJson, parsearId, primerError, z } from "@/lib/validacion";

const comprobanteSchema = z.object({
    comprobante: z.string().trim().min(2, "El número de comprobante es demasiado corto").max(100, "Máximo 100 caracteres"),
});

/**
 * PATCH /api/usuario/pedidos/[id]/comprobante — El cliente informa el N° de transferencia.
 * Solo mientras el pedido está PENDIENTE (antes de que el admin registre/valide el pago).
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const usuario = await verificarToken();
        if (!usuario) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const pedidoId = parsearId((await params).id);
        if (!pedidoId) {
            return NextResponse.json({ error: "ID de pedido inválido" }, { status: 400 });
        }

        const parsed = comprobanteSchema.safeParse(await leerJson(request));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }

        const pedido = await db.pedidos.findUnique({
            where: { id: pedidoId },
            select: { id: true, usuario_id: true, estado: true, notas_cliente: true },
        });
        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }
        if (usuario.rol !== "ADMIN" && pedido.usuario_id !== usuario.id) {
            return NextResponse.json({ error: "No tienes permiso para modificar este pedido" }, { status: 403 });
        }
        if (pedido.estado !== "PENDIENTE") {
            return NextResponse.json(
                { error: "El comprobante solo puede informarse mientras el pedido está pendiente de pago." },
                { status: 409 }
            );
        }

        const notasFinales = escribirComprobanteEnNotas(pedido.notas_cliente, parsed.data.comprobante);
        await db.pedidos.update({ where: { id: pedidoId }, data: { notas_cliente: notasFinales } });

        return NextResponse.json({
            success: true,
            pedidoId,
            comprobante: parsed.data.comprobante.replace(/[<>\[\]]/g, "").trim(),
            notas_cliente: notasFinales,
        });
    } catch (error) {
        console.error("ERROR_REGISTRAR_COMPROBANTE:", error);
        return NextResponse.json({ error: "Error interno al registrar el comprobante" }, { status: 500 });
    }
}
