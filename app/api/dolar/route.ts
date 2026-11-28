import { NextResponse } from "next/server";
import { getDollarRate } from "@/lib/getDollar";

export const dynamic = "force-dynamic";

/** GET /api/dolar — Cotización vigente, o 503 si no hay una válida (ventas suspendidas). */
export async function GET() {
    const cotizacion = await getDollarRate();
    if (!cotizacion) {
        return NextResponse.json(
            { valor: null, error: "Cotización del dólar no disponible" },
            { status: 503, headers: { "Cache-Control": "no-store" } }
        );
    }
    return NextResponse.json({ valor: cotizacion }, { headers: { "Cache-Control": "no-store" } });
}
