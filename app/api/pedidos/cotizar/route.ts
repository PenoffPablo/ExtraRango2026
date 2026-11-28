import { NextResponse } from "next/server";
import { verificarToken } from "@/lib/auth";
import { getDollarRate } from "@/lib/getDollar";
import { itemsPedidoSchema, prepararPedido } from "@/lib/pedidos";
import { leerJson, primerError } from "@/lib/validacion";

/**
 * POST /api/pedidos/cotizar — Vista previa de los totales que calculará el servidor
 * (mismo cálculo que POST /api/pedidos, sin persistir). La usa el checkout para mostrar
 * el "Total a Transferir" real en lugar de los precios guardados en el carrito.
 */
export async function POST(req: Request) {
    try {
        const usuario = await verificarToken();
        if (!usuario) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const parsed = itemsPedidoSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }

        const cotizacion = await getDollarRate();
        if (!cotizacion || !(cotizacion > 0)) {
            return NextResponse.json({ error: "La cotización del dólar no está disponible; las ventas están suspendidas temporalmente." }, { status: 503 });
        }

        const preparado = await prepararPedido(parsed.data.items, cotizacion, parsed.data.tipo_comprobante);
        if (!preparado.ok) {
            return NextResponse.json({ error: preparado.error }, { status: 400 });
        }

        return NextResponse.json({
            cotizacion,
            total_usd: preparado.totalUsd,
            total_ars: preparado.totalArs,
            monto_iva_ars: preparado.montoIvaArs,
            total_con_iva: preparado.totalConIva,
            total_con_descuento: preparado.totalConDescuentoAnticipado,
            subtotales_items_ars: preparado.subtotalesItemsArs,
        });
    } catch (error) {
        console.error("ERROR_COTIZAR_PEDIDO:", error);
        return NextResponse.json({ error: "Error interno al calcular el pedido." }, { status: 500 });
    }
}
