import db from "@/lib/db";

/** Minutos durante los que la cotización guardada se usa sin consultar Bluelytics. */
export const COTIZACION_CACHE_MINUTOS = 60;
/** Antigüedad máxima tolerada si Bluelytics no responde; pasado ese plazo se suspenden las ventas. */
export const COTIZACION_MAX_ANTIGUEDAD_HORAS = 24;

/**
 * Obtiene la cotización del dólar oficial para ExtraRango.
 * 1. Si la cotización de `configuracion_sistema` tiene menos de 60 minutos, la devuelve.
 * 2. Si no, consulta Bluelytics (timeout 4 s) y persiste el valor nuevo.
 * 3. Si Bluelytics falla, usa la cotización guardada solo si tiene menos de 24 h.
 * 4. En cualquier otro caso devuelve `null` (kill switch: /api/pedidos responde 503).
 */
export async function getDollarRate(): Promise<number | null> {
    try {
        const configObj = await db.configuracion_sistema.findUnique({ where: { id: 1 } });
        const valorGuardado = configObj ? Number(configObj.dolar_oficial) : NaN;
        const minutosPasados = configObj
            ? (Date.now() - configObj.ultima_actualizacion.getTime()) / 60_000
            : Infinity;

        if (configObj && valorGuardado > 0 && minutosPasados < COTIZACION_CACHE_MINUTOS) {
            return valorGuardado;
        }

        const cotizacionNueva = await consultarBluelytics();
        if (cotizacionNueva !== null) {
            await db.configuracion_sistema.upsert({
                where: { id: 1 },
                update: { dolar_oficial: cotizacionNueva, ultima_actualizacion: new Date() },
                create: { id: 1, dolar_oficial: cotizacionNueva, ultima_actualizacion: new Date() },
            });
            return cotizacionNueva;
        }

        if (configObj && valorGuardado > 0 && minutosPasados < COTIZACION_MAX_ANTIGUEDAD_HORAS * 60) {
            console.warn(`[COTIZACION_BDD] Bluelytics no responde; se usa la cotización guardada de hace ${(minutosPasados / 60).toFixed(1)} h.`);
            return valorGuardado;
        }

        console.error("[COTIZACION_CADUCADA] No hay cotización válida: ventas suspendidas.");
        return null;
    } catch (error) {
        console.error("Error crítico en servicio de cotización:", error);
        return null;
    }
}

async function consultarBluelytics(): Promise<number | null> {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const response = await fetch("https://api.bluelytics.com.ar/v2/latest", {
            signal: controller.signal,
            headers: { Accept: "application/json" },
        });
        clearTimeout(timeoutId);
        if (!response.ok) return null;

        const data = await response.json();
        const rate = Number(data?.oficial?.value_sell || data?.blue?.value_sell);
        return Number.isFinite(rate) && rate > 0 ? rate : null;
    } catch {
        console.warn("[BLUELYTICS_OFFLINE] No se pudo conectar con Bluelytics.");
        return null;
    }
}
