/**
 * Limitador de frecuencia en memoria (ventana deslizante por clave).
 *
 * Limitación conocida: el estado vive en la memoria de cada instancia del servidor. Con varias
 * instancias (serverless / escalado horizontal) el límite efectivo se multiplica por la cantidad
 * de instancias. Para un límite global, reemplazar el almacén por Redis/Upstash manteniendo esta API.
 */

interface ResultadoLimite {
    permitido: boolean;
    /** Segundos hasta que se libere un intento (solo si no está permitido). */
    reintentarEn: number;
}

const registros = new Map<string, number[]>();
let ultimaLimpieza = 0;

function limpiar(ahora: number, ventanaMs: number) {
    if (ahora - ultimaLimpieza < 60_000) return;
    ultimaLimpieza = ahora;
    for (const [clave, marcas] of registros) {
        const vigentes = marcas.filter(t => ahora - t < ventanaMs);
        if (vigentes.length === 0) registros.delete(clave);
        else registros.set(clave, vigentes);
    }
}

export function consumirIntento(clave: string, maxIntentos: number, ventanaMs: number): ResultadoLimite {
    const ahora = Date.now();
    limpiar(ahora, ventanaMs);

    const vigentes = (registros.get(clave) ?? []).filter(t => ahora - t < ventanaMs);
    if (vigentes.length >= maxIntentos) {
        registros.set(clave, vigentes);
        const reintentarEn = Math.ceil((vigentes[0] + ventanaMs - ahora) / 1000);
        return { permitido: false, reintentarEn };
    }

    vigentes.push(ahora);
    registros.set(clave, vigentes);
    return { permitido: true, reintentarEn: 0 };
}

/** Borra los intentos de una clave (p. ej. tras un login correcto). */
export function reiniciarIntentos(clave: string) {
    registros.delete(clave);
}

/**
 * IP del cliente. Se prefiere `x-real-ip` (la fija el proxy/CDN) y, si no está, el último valor de
 * `x-forwarded-for`, que es el que agregó el proxy más cercano: el primero lo controla el cliente y
 * permitiría saltear el límite. Detrás de varios proxies, configurar el CDN para que fije x-real-ip.
 */
export function obtenerIp(req: Request): string {
    const real = req.headers.get("x-real-ip")?.trim();
    if (real) return real;
    const reenviada = req.headers.get("x-forwarded-for");
    if (reenviada) {
        const partes = reenviada.split(",").map(p => p.trim()).filter(Boolean);
        if (partes.length > 0) return partes[partes.length - 1];
    }
    return "desconocida";
}

/** Solo para tests. */
export function _reiniciarTodo() {
    registros.clear();
    ultimaLimpieza = 0;
}

export const LIMITES = {
    LOGIN_POR_IP: { max: 20, ventanaMs: 15 * 60_000 },
    LOGIN_POR_EMAIL: { max: 5, ventanaMs: 15 * 60_000 },
    REGISTRO_POR_IP: { max: 5, ventanaMs: 60 * 60_000 },
    PEDIDOS_POR_USUARIO: { max: 10, ventanaMs: 60 * 60_000 },
    RECLAMOS_POR_USUARIO: { max: 5, ventanaMs: 60 * 60_000 },
    RECUPERAR_POR_IP: { max: 10, ventanaMs: 60 * 60_000 },
    RECUPERAR_POR_EMAIL: { max: 3, ventanaMs: 60 * 60_000 },
    RESTABLECER_POR_IP: { max: 10, ventanaMs: 15 * 60_000 },
} as const;
