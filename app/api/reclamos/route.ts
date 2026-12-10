import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";
import { emailReclamoNuevoAdmin, programarEnvio } from "@/lib/notificaciones";
import { consumirIntento, LIMITES } from "@/lib/rate-limit";
import { leerJson, primerError, z } from "@/lib/validacion";

const reclamoSchema = z.object({
    pedido_id: z.number().int().positive(),
    tipo: z.enum(["PRODUCTO_DEFECTUOSO", "RECETA_INCORRECTA", "DEMORA_ENVIO", "FACTURACION", "OTRO"]),
    descripcion: z.string().trim()
        .min(10, "La descripción debe tener al menos 10 caracteres")
        .max(2000, "La descripción no puede superar los 2000 caracteres"),
});

/**
 * POST /api/reclamos — Crear un nuevo reclamo (usuario autenticado, solo sobre sus pedidos)
 */
export async function POST(req: Request) {
    try {
        const usuario = await verificarToken();
        if (!usuario) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const parsed = reclamoSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }
        const { pedido_id, tipo, descripcion } = parsed.data;

        const limite = consumirIntento(`reclamos:${usuario.id}`, LIMITES.RECLAMOS_POR_USUARIO.max, LIMITES.RECLAMOS_POR_USUARIO.ventanaMs);
        if (!limite.permitido) {
            return NextResponse.json(
                { error: "Alcanzaste el máximo de reclamos por hora. Intentá más tarde." },
                { status: 429, headers: { "Retry-After": String(limite.reintentarEn) } }
            );
        }

        const pedido = await db.pedidos.findFirst({
            where: { id: pedido_id, usuario_id: usuario.id },
            select: { id: true, usuarios: { select: { nombre: true, apellido: true, razon_social: true } } },
        });
        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado o no te pertenece." }, { status: 404 });
        }

        const reclamo = await db.reclamos.create({
            data: {
                usuario_id: usuario.id,
                pedido_id,
                tipo,
                descripcion: descripcion.replace(/[<>]/g, ""),
                estado: "ABIERTO",
            },
        });

        const u = pedido.usuarios;
        programarEnvio(emailReclamoNuevoAdmin({
            reclamoId: reclamo.id, pedidoId: pedido_id, tipo, descripcion: reclamo.descripcion,
            cliente: u.razon_social || `${u.nombre} ${u.apellido}`,
        }));
        return NextResponse.json({ success: true, reclamo });
    } catch (error) {
        console.error("ERROR_CREAR_RECLAMO:", error);
        return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
}

/**
 * GET /api/reclamos — Listar reclamos del usuario autenticado
 */
export async function GET() {
    try {
        const usuario = await verificarToken();
        if (!usuario) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const reclamos = await db.reclamos.findMany({
            where: { usuario_id: usuario.id },
            include: { pedidos: { select: { id: true, fecha_pedido: true, estado: true, total_ars: true } } },
            orderBy: { fecha_creacion: "desc" },
        });

        return NextResponse.json(reclamos);
    } catch (error) {
        console.error("ERROR_LISTAR_RECLAMOS:", error);
        return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
}
