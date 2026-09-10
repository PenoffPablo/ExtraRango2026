import db from "@/lib/db";

/**
 * Obtiene la cotización del dólar oficial para ExtraRango.
 * Estrategia de Caché Horaria:
 * 1. Lee la cotización de la tabla configuracion_sistema (tiempo de respuesta < 2ms).
 * 2. Si fue actualizada hace menos de 60 minutos, la devuelve directamente.
 * 3. Si pasaron 60 minutos o más, consulta a Bluelytics para refrescar la cotización y la persiste.
 * 4. Si Bluelytics está fuera de servicio o demora, continúa operando con la última cotización de la BDD.
 */
export async function getDollarRate(): Promise<number> {
    try {
        const configObj = await db.configuracion_sistema.findUnique({ where: { id: 1 } });
        
        const ahora = Date.now();
        const minutosPasados = configObj 
            ? (ahora - configObj.ultima_actualizacion.getTime()) / (1000 * 60)
            : 999999;

        // Si la cotización en BDD tiene menos de 60 minutos, la usamos directamente (0 latencia)
        if (configObj && minutosPasados < 60) {
            return Number(configObj.dolar_oficial);
        }

        // Si pasaron más de 60 minutos o no hay registro, intentamos refrescar con Bluelytics
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 4000); // 4s timeout

            const response = await fetch("https://api.bluelytics.com.ar/v2/latest", {
                signal: controller.signal,
                headers: { "Accept": "application/json" }
            });
            clearTimeout(timeoutId);

            if (response.ok) {
                const data = await response.json();
                const rate = Number(data.oficial?.value_sell || data.blue?.value_sell);

                if (rate && !isNaN(rate) && rate > 0) {
                    await db.configuracion_sistema.upsert({
                        where: { id: 1 },
                        update: { dolar_oficial: rate, ultima_actualizacion: new Date() },
                        create: { id: 1, dolar_oficial: rate, ultima_actualizacion: new Date() }
                    });
                    console.log(`[BLUELYTICS_ACTUALIZADO] Dólar oficial actualizado a: $${rate} ARS`);
                    return rate;
                }
            }
        } catch {
            console.warn(`[BLUELYTICS_OFFLINE] No se pudo conectar con Bluelytics. Continuando con cotización previa.`);
        }

        // Si la llamada externa falló pero tenemos un valor previo en BDD, lo usamos
        if (configObj) {
            const horas = (minutosPasados / 60).toFixed(1);
            console.warn(`[COTIZACION_BDD] Operando con cotización almacenada ($${configObj.dolar_oficial}) de hace ${horas} horas.`);
            return Number(configObj.dolar_oficial);
        }

        // Fallback de contingencia inicial si la BDD estuviera vacía
        const fallbackRate = 1480;
        await db.configuracion_sistema.upsert({
            where: { id: 1 },
            update: { dolar_oficial: fallbackRate, ultima_actualizacion: new Date() },
            create: { id: 1, dolar_oficial: fallbackRate, ultima_actualizacion: new Date() }
        }).catch(() => {});

        return fallbackRate;

    } catch (error) {
        console.error("Error crítico en servicio de cotización:", error);
        return 1480;
    }
}