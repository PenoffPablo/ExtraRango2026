import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarAdmin } from "@/lib/auth";
import { ESTADOS_RECLAMO } from "@/lib/estados-pedido";
import { leerJson, primerError, z } from "@/lib/validacion";

/**
 * GET /api/admin/reclamos — Listar todos los reclamos (solo admin)
 */
export async function GET() {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const reclamos = await db.reclamos.findMany({
            include: {
                usuarios: { select: { nombre: true, apellido: true, email: true, telefono: true } },
                pedidos: { select: { id: true, fecha_pedido: true, estado: true, total_ars: true } },
            },
            orderBy: { fecha_creacion: "desc" },
            take: 500,
        });
        return NextResponse.json(reclamos);
    } catch (error) {
        console.error("ERROR_ADMIN_RECLAMOS:", error);
        return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
}

const actualizarReclamoSchema = z.object({
    id: z.number().int().positive(),
    estado: z.enum(ESTADOS_RECLAMO),
    respuesta_admin: z.string().trim().max(2000).optional().nullable(),
});

/**
 * PUT /api/admin/reclamos — Actualizar estado y respuesta de un reclamo (solo admin)
 */
export async function PUT(req: Request) {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const parsed = actualizarReclamoSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }
        const { id, estado, respuesta_admin } = parsed.data;

        const existe = await db.reclamos.findUnique({ where: { id }, select: { id: true } });
        if (!existe) {
            return NextResponse.json({ error: "Reclamo no encontrado" }, { status: 404 });
        }

        const reclamoActualizado = await db.reclamos.update({
            where: { id },
            data: {
                estado,
                ...(respuesta_admin ? { respuesta_admin: respuesta_admin.replace(/[<>]/g, "") } : {}),
                fecha_resolucion: estado === "RESUELTO" || estado === "CERRADO" ? new Date() : null,
            },
        });

        return NextResponse.json({ success: true, reclamo: reclamoActualizado });
    } catch (error) {
        console.error("ERROR_UPDATE_RECLAMO:", error);
        return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
}
