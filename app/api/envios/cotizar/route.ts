import { NextResponse } from "next/server";
import db from "@/lib/db";
import { consumirIntento, LIMITES, obtenerIp } from "@/lib/rate-limit";
import { leerJson, primerError, z } from "@/lib/validacion";

const cotizarSchema = z.object({
    codigo_postal: z.string().trim().regex(/^[A-Za-z]?\d{4}[A-Za-z]{0,3}$/, "Código postal inválido (ej: 5500 o M5500ABC)."),
});

/** Parte numérica de un CP o CPA ("M5500ABC" → 5500, "10000" → 10000). */
function cpNumerico(cp: string): number | null {
    const match = cp.match(/\d+/);
    return match ? Number(match[0]) : null;
}

/**
 * POST /api/envios/cotizar — Estimación INFORMATIVA del costo de envío según zonas_envio.
 * El envío no se cobra en el pedido: lo abona el cliente al correo al recibirlo.
 */
export async function POST(req: Request) {
    try {
        const limite = consumirIntento(`envios-ip:${obtenerIp(req)}`, LIMITES.COTIZAR_ENVIO_POR_IP.max, LIMITES.COTIZAR_ENVIO_POR_IP.ventanaMs);
        if (!limite.permitido) {
            return NextResponse.json({ error: "Demasiadas consultas. Intentá en un minuto." }, { status: 429 });
        }

        const parsed = cotizarSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }

        const cp = parsed.data.codigo_postal.toUpperCase();
        const cpNum = cpNumerico(cp);

        // Los rangos se guardan como texto: se comparan numéricamente para no confundir "1000" con "10000"
        const zonas = await db.zonas_envio.findMany({ where: { activo: true } });
        const zona = cpNum === null ? undefined : zonas.find(z => {
            const desde = cpNumerico(z.cp_desde);
            const hasta = cpNumerico(z.cp_hasta);
            return desde !== null && hasta !== null && cpNum >= desde && cpNum <= hasta;
        });

        if (!zona) {
            return NextResponse.json(
                { error: "No encontramos cobertura de envío para tu código postal. Contactanos para coordinar.", codigo_postal: cp },
                { status: 404 }
            );
        }

        return NextResponse.json({
            codigo_postal: cp,
            provincia: zona.provincia,
            pago_en_destino: true,
            opciones: [
                { transportista: "ANDREANI", nombre: "Andreani", costo_ars: Number(zona.costo_andreani), dias_estimados: zona.dias_andreani },
                { transportista: "CORREO_ARGENTINO", nombre: "Correo Argentino", costo_ars: Number(zona.costo_correo), dias_estimados: zona.dias_correo },
            ],
        });
    } catch (error) {
        console.error("ERROR_COTIZAR_ENVIO:", error);
        return NextResponse.json({ error: "Error interno al cotizar envío" }, { status: 500 });
    }
}
