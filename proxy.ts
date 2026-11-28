import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { COOKIE_SESION, verificarFirmaToken } from "@/lib/jwt";

/**
 * Proxy (Next.js 16, antes middleware): chequeo optimista de sesión para las páginas protegidas.
 * Solo verifica firma, algoritmo y expiración del JWT; la autorización real (usuario activo,
 * rol en BD y revocación por token_version) la hace cada route handler con lib/auth.ts.
 */
export async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const token = request.cookies.get(COOKIE_SESION)?.value;
    const isAdminRoute = pathname.startsWith("/admin");

    const redirigirALogin = (borrarCookie: boolean) => {
        const loginUrl = new URL("/login", request.url);
        loginUrl.searchParams.set("from", pathname);
        const response = NextResponse.redirect(loginUrl);
        if (borrarCookie) response.cookies.delete(COOKIE_SESION);
        return response;
    };

    if (!token) return redirigirALogin(false);

    const payload = await verificarFirmaToken(token);
    if (!payload) return redirigirALogin(true);

    if (isAdminRoute && payload.rol !== "ADMIN") {
        return NextResponse.redirect(new URL("/", request.url));
    }

    return NextResponse.next();
}

export const config = {
    matcher: ["/admin/:path*", "/perfil/:path*"],
};
