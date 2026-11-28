import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_SESION } from "@/lib/jwt";

/**
 * Cierra la sesión de este navegador. Para invalidar todas las sesiones (p. ej. tras un robo de
 * credenciales) se cambia la contraseña, que incrementa usuarios.token_version.
 */
export async function POST() {
    try {
        const cookieStore = await cookies();
        cookieStore.set(COOKIE_SESION, "", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            path: "/",
            maxAge: 0,
        });
        return NextResponse.json({ success: true, message: "Sesión cerrada correctamente" });
    } catch (error) {
        console.error("ERROR_LOGOUT:", error);
        return NextResponse.json({ error: "Error al cerrar sesión" }, { status: 500 });
    }
}
