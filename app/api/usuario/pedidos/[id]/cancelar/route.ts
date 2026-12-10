import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";
import { emailPedidoCanceladoPorClienteAdmin, programarEnvio } from "@/lib/notificaciones";
import { parsearId } from "@/lib/validacion";

export async function PATCH(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const usuario = await verificarToken();
        if (!usuario) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const pedidoId = parsearId((await params).id);
        if (!pedidoId) {
            return NextResponse.json({ error: "ID de pedido inválido" }, { status: 400 });
        }

        const pedido = await db.pedidos.findUnique({
            where: { id: pedidoId },
            select: { id: true, usuario_id: true, estado: true, total_pagado_ars: true, usuarios: { select: { nombre: true, apellido: true, razon_social: true } } },
        });
        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }

        const esAdmin = usuario.rol === "ADMIN";
        if (!esAdmin && pedido.usuario_id !== usuario.id) {
            return NextResponse.json({ error: "No tienes permiso para cancelar este pedido" }, { status: 403 });
        }
        if (pedido.estado !== "PENDIENTE") {
            return NextResponse.json({ error: "No se puede cancelar un pedido que ya está en proceso o terminado" }, { status: 400 });
        }
        if (!esAdmin && Number(pedido.total_pagado_ars ?? 0) > 0) {
            return NextResponse.json(
                { error: "El pedido ya tiene pagos registrados. Para cancelarlo comunicate con ExtraRango." },
                { status: 409 }
            );
        }

        // Actualización condicional: si otro proceso cambió el estado mientras tanto, no se cancela
        const resultado = await db.pedidos.updateMany({
            where: { id: pedidoId, estado: "PENDIENTE", ...(esAdmin ? {} : { usuario_id: usuario.id, total_pagado_ars: 0 }) },
            data: { estado: "CANCELADO" },
        });
        if (resultado.count === 0) {
            return NextResponse.json({ error: "El pedido cambió de estado y ya no puede cancelarse. Recargá la página." }, { status: 409 });
        }

        if (!esAdmin) {
            const u = pedido.usuarios;
            programarEnvio(emailPedidoCanceladoPorClienteAdmin({ pedidoId, cliente: u.razon_social || `${u.nombre} ${u.apellido}` }));
        }
        return NextResponse.json({ id: pedidoId, estado: "CANCELADO" });
    } catch (error) {
        console.error("ERROR_CANCELAR_PEDIDO:", error);
        return NextResponse.json({ error: "Error interno al cancelar el pedido" }, { status: 500 });
    }
}
