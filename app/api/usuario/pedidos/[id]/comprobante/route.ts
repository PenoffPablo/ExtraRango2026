import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";
import { normalizarComprobante } from "@/lib/cuentas-bancarias";
import { emailComprobanteInformadoAdmin, programarEnvio } from "@/lib/notificaciones";
import { leerJson, parsearId, primerError, z } from "@/lib/validacion";

/** Avisos de comprobante por pedido (evita llenar el historial). */
const MAX_COMPROBANTES_POR_PEDIDO = 5;

const comprobanteSchema = z.object({
    comprobante: z.string().trim().min(2, "El número de comprobante es demasiado corto").max(100, "Máximo 100 caracteres"),
});

/**
 * PATCH /api/usuario/pedidos/[id]/comprobante — El cliente informa el N° de transferencia.
 * Solo mientras el pedido está PENDIENTE. Cada aviso queda como una fila de `comprobantes_pago`
 * (historial): no se sobrescribe el anterior ni se mezcla con las notas del cliente.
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
            select: {
                id: true, usuario_id: true, estado: true, _count: { select: { comprobantes_pago: true } },
                usuarios: { select: { nombre: true, apellido: true, razon_social: true } },
            },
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

        if (pedido._count.comprobantes_pago >= MAX_COMPROBANTES_POR_PEDIDO) {
            return NextResponse.json(
                { error: "Ya informaste varios comprobantes para este pedido. Escribinos por WhatsApp si necesitás corregirlo." },
                { status: 409 }
            );
        }

        const numero = normalizarComprobante(parsed.data.comprobante);
        if (numero.length < 2) {
            return NextResponse.json({ error: "El número de comprobante es demasiado corto" }, { status: 400 });
        }
        const comprobante = await db.comprobantes_pago.create({
            data: { pedido_id: pedidoId, usuario_id: usuario.id, numero },
            select: { id: true, numero: true, fecha_informado: true },
        });

        const u = pedido.usuarios;
        programarEnvio(emailComprobanteInformadoAdmin({ pedidoId, numero, cliente: u.razon_social || `${u.nombre} ${u.apellido}` }));
        return NextResponse.json({ success: true, pedidoId, comprobante });
    } catch (error) {
        console.error("ERROR_REGISTRAR_COMPROBANTE:", error);
        return NextResponse.json({ error: "Error interno al registrar el comprobante" }, { status: 500 });
    }
}
