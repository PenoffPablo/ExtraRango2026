import db from "@/lib/db";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";

// 1. Validación estricta de seguridad (Existencia y Entropía)
const JWT_SECRET_VAR = process.env.JWT_SECRET || (process.env.NODE_ENV !== "production" ? "extrarango_dev_fallback_secret_key_at_least_32_chars" : "");
if (!JWT_SECRET_VAR || JWT_SECRET_VAR.length < 32) {
    if (process.env.NODE_ENV === "production") {
        throw new Error("FALTA CONFIGURACIÓN CRÍTICA: La variable de entorno JWT_SECRET no está definida o es insegura (mínimo 32 caracteres).");
    }
}

const SECRET = new TextEncoder().encode(JWT_SECRET_VAR || "extrarango_dev_fallback_secret_key_at_least_32_chars");

export async function crearToken(payload: { id: number; rol: string }) {
    const token = await new SignJWT(payload)
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        // 2. Expiración de 7 días adaptada a UX B2B (Sin sistema de Refresh Tokens)
        .setExpirationTime("7d")
        .sign(SECRET);
    return token;
}

export async function verificarToken(_req?: Request) {
    // Lectura nativa de cookies en Next.js (App Router)
    const cookieStore = await cookies();
    const token = cookieStore.get("auth_token")?.value;

    if (!token) return null;

    try {
        const { payload } = await jwtVerify(token, SECRET);
        const userPayload = payload as { id: number; rol: string };

        // Confirmar que el usuario existe y sigue activo
        const usuario = await db.usuarios.findUnique({
            where: { id: userPayload.id },
            select: { id: true, rol: true, activo: true }
        });

        if (!usuario || usuario.activo === false) {
            return null;
        }

        return { id: usuario.id, rol: usuario.rol || userPayload.rol };
    } catch {
        return null;
    }
}

export async function verificarAdmin(req?: Request) {
    const payload = await verificarToken(req);
    
    // Si el JWT es inválido, manipulado, expirado o el usuario está inactivo, cortamos acá
    if (!payload || payload.rol !== "ADMIN") return null;

    // Confirmar en BD que el administrador sigue activo y con rol ADMIN
    const usuario = await db.usuarios.findUnique({
        where: { id: payload.id },
        select: { id: true, rol: true, activo: true, nombre: true, email: true }
    });

    if (usuario && usuario.rol === "ADMIN" && usuario.activo !== false) {
        return usuario;
    }

    return null;
}