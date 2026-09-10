import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const JWT_SECRET_VAR = process.env.JWT_SECRET || "extrarango_dev_fallback_secret_key_at_least_32_chars";
const SECRET = new TextEncoder().encode(JWT_SECRET_VAR);

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    const token = request.cookies.get("auth_token")?.value;

    // Rutas protegidas
    const isAdminRoute = pathname.startsWith("/admin");
    const isProfileRoute = pathname.startsWith("/perfil");

    if (isAdminRoute || isProfileRoute) {
        if (!token) {
            const loginUrl = new URL("/login", request.url);
            loginUrl.searchParams.set("from", pathname);
            return NextResponse.redirect(loginUrl);
        }

        try {
            const { payload } = await jwtVerify(token, SECRET);
            const rol = (payload as { rol?: string }).rol;

            // Si es ruta de administrador pero el usuario no es ADMIN
            if (isAdminRoute && rol !== "ADMIN") {
                return NextResponse.redirect(new URL("/", request.url));
            }

            return NextResponse.next();
        } catch {
            // Token inválido o expirado
            const loginUrl = new URL("/login", request.url);
            loginUrl.searchParams.set("from", pathname);
            const response = NextResponse.redirect(loginUrl);
            response.cookies.delete("auth_token");
            return response;
        }
    }

    return NextResponse.next();
}

export const config = {
    matcher: [
        "/admin/:path*",
        "/perfil/:path*",
    ],
};
