import { jwtVerify, SignJWT, type JWTPayload } from "jose";

/**
 * Módulo único de firma/verificación de JWT, compartido por `lib/auth.ts` (Node)
 * y `proxy.ts`. No importa Prisma para poder usarse en cualquier runtime.
 */

const SECRETO_DESARROLLO = "extrarango_dev_fallback_secret_key_at_least_32_chars";
const ENTORNOS_CON_FALLBACK = new Set(["development", "test"]);
const ALGORITMO = "HS256";

export const COOKIE_SESION = "auth_token";
export const DURACION_SESION_SEGUNDOS = 60 * 60 * 24 * 7; // 7 días (UX B2B, sin refresh tokens)

export interface PayloadSesion {
    id: number;
    rol: string;
    /** Versión de credenciales del usuario; si no coincide con la BD, la sesión se considera revocada. */
    tv: number;
}

let secretoCacheado: Uint8Array | null = null;

/**
 * Devuelve el secreto JWT. Solo en `development`/`test` se admite el secreto de desarrollo;
 * en cualquier otro entorno (producción, staging, NODE_ENV sin definir) falla si falta o es corto.
 */
export function obtenerSecretoJwt(): Uint8Array {
    if (secretoCacheado) return secretoCacheado;

    const secreto = process.env.JWT_SECRET;
    if (secreto && secreto.length >= 32) {
        secretoCacheado = new TextEncoder().encode(secreto);
        return secretoCacheado;
    }

    if (ENTORNOS_CON_FALLBACK.has(process.env.NODE_ENV ?? "")) {
        secretoCacheado = new TextEncoder().encode(SECRETO_DESARROLLO);
        return secretoCacheado;
    }

    throw new Error(
        "FALTA CONFIGURACIÓN CRÍTICA: la variable de entorno JWT_SECRET no está definida o tiene menos de 32 caracteres."
    );
}

export async function firmarToken(payload: PayloadSesion): Promise<string> {
    return new SignJWT({ ...payload })
        .setProtectedHeader({ alg: ALGORITMO })
        .setIssuedAt()
        .setExpirationTime(`${DURACION_SESION_SEGUNDOS}s`)
        .sign(obtenerSecretoJwt());
}

function esPayloadSesion(payload: JWTPayload): payload is JWTPayload & PayloadSesion {
    return typeof payload.id === "number" && typeof payload.rol === "string";
}

/** Verifica firma, algoritmo y expiración. Devuelve null si el token no es válido. */
export async function verificarFirmaToken(token: string): Promise<PayloadSesion | null> {
    try {
        const { payload } = await jwtVerify(token, obtenerSecretoJwt(), { algorithms: [ALGORITMO] });
        if (!esPayloadSesion(payload)) return null;
        return { id: payload.id, rol: payload.rol, tv: typeof payload.tv === "number" ? payload.tv : 0 };
    } catch {
        return null;
    }
}
