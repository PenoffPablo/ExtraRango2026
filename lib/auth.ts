import db from "@/lib/db";
import { cookies } from "next/headers";
import {
    COOKIE_SESION,
    DURACION_SESION_SEGUNDOS,
    firmarToken,
    verificarFirmaToken,
} from "@/lib/jwt";

export interface UsuarioSesion {
    id: number;
    rol: string;
}

export async function crearToken(payload: { id: number; rol: string; tokenVersion: number }) {
    return firmarToken({ id: payload.id, rol: payload.rol, tv: payload.tokenVersion });
}

/** Guarda el JWT en la cookie HttpOnly de sesión. */
export async function guardarCookieSesion(token: string) {
    const cookieStore = await cookies();
    cookieStore.set(COOKIE_SESION, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/",
        maxAge: DURACION_SESION_SEGUNDOS,
    });
}

/**
 * Lee la cookie de sesión y confirma contra la BD que el usuario existe, sigue activo
 * y que el token no fue revocado (token_version). El rol devuelto es siempre el de la BD.
 */
export async function verificarToken(): Promise<UsuarioSesion | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_SESION)?.value;
    if (!token) return null;

    const payload = await verificarFirmaToken(token);
    if (!payload) return null;

    // Un error de BD se propaga (el handler responde 500): no debe confundirse con "sin sesión",
    // porque la UI borraría la sesión local ante un 401.
    const usuario = await db.usuarios.findUnique({
        where: { id: payload.id },
        select: { id: true, rol: true, activo: true, token_version: true },
    });

    if (!usuario || usuario.activo === false) return null;
    if (usuario.token_version !== payload.tv) return null;

    return { id: usuario.id, rol: usuario.rol ?? "CLIENTE" };
}

/** Igual que verificarToken pero exige rol ADMIN en la BD. */
export async function verificarAdmin(): Promise<UsuarioSesion | null> {
    const usuario = await verificarToken();
    if (!usuario || usuario.rol !== "ADMIN") return null;
    return usuario;
}
