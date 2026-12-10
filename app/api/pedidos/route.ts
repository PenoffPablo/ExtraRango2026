import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth";
import { getDollarRate } from "@/lib/getDollar";
import { normalizarComprobante } from "@/lib/cuentas-bancarias";
import { emailPedidoCreadoCliente, emailPedidoNuevoAdmin, programarEnvio } from "@/lib/notificaciones";
import { pedidoSchema, prepararPedido } from "@/lib/pedidos";
import { consumirIntento, LIMITES } from "@/lib/rate-limit";
import { leerJson, primerError } from "@/lib/validacion";

/**
 * Si la clave de idempotencia ya existe, devuelve el pedido original a su dueño o 409 si es de
 * otro usuario (sin revelar el pedido). Devuelve null si la clave no se usó.
 */
async function buscarPedidoIdempotente(clave: string, usuarioId: number): Promise<NextResponse | null> {
    const pedidoPrevio = await db.pedidos.findUnique({
        where: { idempotency_key: clave },
        select: { id: true, usuario_id: true, total_ars: true, monto_iva_ars: true, tipo_comprobante: true },
    });
    if (!pedidoPrevio) return null;
    if (pedidoPrevio.usuario_id !== usuarioId) {
        return NextResponse.json({ error: "La clave de idempotencia ya fue utilizada." }, { status: 409 });
    }
    return NextResponse.json({
        success: true,
        pedidoId: pedidoPrevio.id,
        total_ars: Number(pedidoPrevio.total_ars),
        monto_iva_ars: Number(pedidoPrevio.monto_iva_ars ?? 0),
        tipo_comprobante: pedidoPrevio.tipo_comprobante,
    });
}

const ERROR_COTIZACION ="La cotización del dólar no está disponible en este momento. Las ventas están suspendidas temporalmente; intentá más tarde.";

export async function POST(req: Request) {
    try {
        const usuario = await verificarToken();
        if (!usuario) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const parsed = pedidoSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }
        const datos = parsed.data;

        // 0. Reintento con la misma clave (doble clic, red inestable): no cuenta para el límite
        const previo = await buscarPedidoIdempotente(datos.idempotencyKey, usuario.id);
        if (previo) return previo;

        // 1. Kill switch cambiario: sin cotización válida no se vende
        const cotizacion = await getDollarRate();
        if (!cotizacion || !(cotizacion > 0)) {
            return NextResponse.json({ error: ERROR_COTIZACION }, { status: 503 });
        }

        // 2. Validación óptica y recálculo de precios desde la BD
        const preparado = await prepararPedido(datos.items, cotizacion, datos.tipo_comprobante);
        if (!preparado.ok) {
            return NextResponse.json({ error: preparado.error }, { status: 400 });
        }

        // Solo cuentan los pedidos válidos que se van a crear (los rechazos no agotan el cupo)
        const limite = consumirIntento(`pedidos:${usuario.id}`, LIMITES.PEDIDOS_POR_USUARIO.max, LIMITES.PEDIDOS_POR_USUARIO.ventanaMs);
        if (!limite.permitido) {
            return NextResponse.json(
                { error: "Superaste la cantidad de pedidos permitidos por hora. Intentá más tarde." },
                { status: 429, headers: { "Retry-After": String(limite.reintentarEn) } }
            );
        }

        // 3. Dirección de envío: la del pedido o la del perfil del usuario
        const usuarioDb = await db.usuarios.findUnique({
            where: { id: usuario.id },
            select: {
                calle: true, numeracion: true, departamento: true, localidad: true, codigo_postal: true, provincia: true,
                nombre: true, apellido: true, email: true, razon_social: true,
            },
        });
        const direccionPerfil = usuarioDb?.calle
            ? `${usuarioDb.calle} ${usuarioDb.numeracion || ""}${usuarioDb.departamento ? " Dpto " + usuarioDb.departamento : ""}`.trim()
            : null;

        // 4. Notas libres y comprobante por separado: el comprobante va a su propia tabla
        const notasCliente = datos.notas_cliente?.trim() || null;
        const comprobanteLimpio = normalizarComprobante(datos.comprobante_transferencia ?? "");
        const comprobante = comprobanteLimpio.length >= 2 ? comprobanteLimpio : null;

        try {
            const nuevoPedido = await db.$transaction(async (tx) => {
                return tx.pedidos.create({
                    data: {
                        usuario_id: usuario.id,
                        idempotency_key: datos.idempotencyKey,
                        estado: "PENDIENTE",
                        metodo_envio: datos.metodo_envio,
                        direccion_envio: datos.direccion_envio || direccionPerfil,
                        codigo_postal: datos.codigo_postal || usuarioDb?.codigo_postal || null,
                        localidad: datos.localidad || usuarioDb?.localidad || null,
                        provincia_envio: datos.provincia_envio || usuarioDb?.provincia || null,
                        notas_cliente: notasCliente,
                        comprobantes_pago: comprobante ? { create: { usuario_id: usuario.id, numero: comprobante } } : undefined,
                        cotizacion_dolar_dia: cotizacion,
                        total_usd: preparado.totalUsd,
                        total_ars: preparado.totalArs,
                        tipo_comprobante: datos.tipo_comprobante,
                        monto_iva_ars: preparado.montoIvaArs,
                        detalles_pedido: {
                            create: preparado.detalles.map(({ tratamientos, ...detalle }) => ({
                                ...detalle,
                                detalles_pedido_tratamientos: tratamientos.length > 0 ? { create: tratamientos } : undefined,
                            })),
                        },
                    },
                    select: { id: true },
                });
            });

            if (usuarioDb) {
                programarEnvio(
                    emailPedidoCreadoCliente({
                        para: usuarioDb.email, nombre: usuarioDb.nombre, pedidoId: nuevoPedido.id,
                        cantidadItems: datos.items.length, totalConIva: preparado.totalConIva, tipoComprobante: datos.tipo_comprobante,
                    }),
                    emailPedidoNuevoAdmin({
                        pedidoId: nuevoPedido.id, totalConIva: preparado.totalConIva, tipoComprobante: datos.tipo_comprobante,
                        cliente: usuarioDb.razon_social || `${usuarioDb.nombre} ${usuarioDb.apellido}`,
                    }),
                );
            }

            return NextResponse.json({
                success: true,
                pedidoId: nuevoPedido.id,
                total_ars: preparado.totalArs,
                monto_iva_ars: preparado.montoIvaArs,
                total_con_iva: preparado.totalConIva,
                tipo_comprobante: datos.tipo_comprobante,
                comprobante_transferencia: comprobante,
            });
        } catch (dbError) {
            // P2002 = otra petición con la misma clave se creó entre medio (carrera)
            if (dbError instanceof Prisma.PrismaClientKnownRequestError && dbError.code === "P2002") {
                const previoCarrera = await buscarPedidoIdempotente(datos.idempotencyKey, usuario.id);
                if (previoCarrera) return previoCarrera;
            }
            throw dbError;
        }
    } catch (error) {
        console.error("ERROR_CREAR_PEDIDO:", error);
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
            return NextResponse.json({ error: "Algunos productos o tratamientos de tu carrito ya no existen." }, { status: 400 });
        }
        return NextResponse.json({ error: "Error interno al crear el pedido. Intentá nuevamente." }, { status: 500 });
    }
}
