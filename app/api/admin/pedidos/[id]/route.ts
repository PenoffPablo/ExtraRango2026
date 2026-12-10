import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";
import { parsearId } from "@/lib/validacion";

/**
 * GET /api/admin/pedidos/[id] — Detalle de un pedido (remito).
 * Accesible para el ADMIN o el dueño del pedido; las notas internas solo las ve el ADMIN.
 */
export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
    try {
        const usuario = await verificarToken();
        if (!usuario) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const id = parsearId((await props.params).id);
        if (!id) {
            return NextResponse.json({ error: "ID de pedido inválido" }, { status: 400 });
        }

        const pedido = await db.pedidos.findUnique({
            where: { id },
            include: {
                usuarios: {
                    select: {
                        id: true, nombre: true, apellido: true, email: true, telefono: true, cuil: true,
                        calle: true, numeracion: true, departamento: true, localidad: true, codigo_postal: true,
                        provincia: true, razon_social: true, condicion_fiscal: true,
                    },
                },
                detalles_pedido: {
                    include: {
                        productos: { select: { id: true, nombre: true, codigo_sku: true, material: true, linea: true, indice_refraccion: true } },
                        detalles_pedido_tratamientos: {
                            include: { tratamientos: { select: { id: true, codigo: true, nombre: true, categoria: true } } },
                        },
                    },
                },
                comprobantes_pago: { select: { id: true, numero: true, fecha_informado: true }, orderBy: { fecha_informado: "desc" } },
            },
        });

        if (!pedido) {
            return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
        }

        if (usuario.rol !== "ADMIN" && pedido.usuario_id !== usuario.id) {
            return NextResponse.json({ error: "Acceso denegado a este pedido" }, { status: 403 });
        }

        if (usuario.rol !== "ADMIN") {
            const { notas_admin: _notasInternas, ...pedidoCliente } = pedido;
            void _notasInternas;
            return NextResponse.json(pedidoCliente);
        }

        return NextResponse.json(pedido);
    } catch (error) {
        console.error("ERROR_REMITO:", error);
        return NextResponse.json({ error: "Error interno al recuperar el pedido" }, { status: 500 });
    }
}
