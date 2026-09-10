import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
    try {
        const tokenPayload = await verificarToken(req);
        if (!tokenPayload) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const params = await props.params;
        const id = Number(params.id);
        if (isNaN(id)) {
            return NextResponse.json({ error: "ID de pedido inválido" }, { status: 400 });
        }

        const pedido = await db.pedidos.findUnique({
            where: { id: id },
            include: {
                usuarios: {
                    select: {
                        id: true,
                        nombre: true,
                        apellido: true,
                        email: true,
                        telefono: true,
                        cuil: true,
                        calle: true,
                        numeracion: true,
                        departamento: true,
                        localidad: true,
                        codigo_postal: true,
                        provincia: true,
                        razon_social: true,
                        condicion_fiscal: true,
                    }
                },
                detalles_pedido: {
                    include: {
                        productos: true,
                        detalles_pedido_tratamientos: {
                            include: {
                                tratamientos: true
                            }
                        }
                    }
                }
            }
        });

        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }

        // Control de Acceso: Sólo el administrador o el dueño del pedido pueden verlo
        if (tokenPayload.rol !== "ADMIN" && pedido.usuario_id !== tokenPayload.id) {
            return NextResponse.json({ error: "Acceso denegado a este pedido" }, { status: 403 });
        }

        return NextResponse.json(pedido);

    } catch (error) {
        console.error("ERROR_REMITO:", error);
        return NextResponse.json({ error: "Error interno al recuperar el pedido" }, { status: 500 });
    }
}