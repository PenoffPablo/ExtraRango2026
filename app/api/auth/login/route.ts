import { NextResponse } from "next/server";
import db from "@/lib/db";
import { crearToken, guardarCookieSesion } from "@/lib/auth";
import { verificarPassword } from "@/lib/passwords";
import { consumirIntento, LIMITES, obtenerIp, reiniciarIntentos } from "@/lib/rate-limit";
import { leerJson, primerError, z } from "@/lib/validacion";

const loginSchema = z.object({
    email: z.string({ message: "El email es obligatorio" })
        .trim()
        .toLowerCase()
        .pipe(z.email("Formato de correo electrónico inválido").max(150)),
    password: z.string({ message: "La contraseña es obligatoria" })
        .min(1, "Debes ingresar tu contraseña")
        .max(100, "La contraseña no puede exceder 100 caracteres"),
});

function demasiadosIntentos(segundos: number) {
    return NextResponse.json(
        { error: `Demasiados intentos de inicio de sesión. Esperá ${Math.ceil(segundos / 60)} minuto(s) e intentá de nuevo.` },
        { status: 429, headers: { "Retry-After": String(segundos) } }
    );
}

export async function POST(request: Request) {
    try {
        const ip = obtenerIp(request);
        const porIp = consumirIntento(`login-ip:${ip}`, LIMITES.LOGIN_POR_IP.max, LIMITES.LOGIN_POR_IP.ventanaMs);
        if (!porIp.permitido) return demasiadosIntentos(porIp.reintentarEn);

        const parsed = loginSchema.safeParse(await leerJson(request));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error, "Datos de acceso inválidos") }, { status: 400 });
        }
        const { email, password } = parsed.data;

        const claveEmail = `login-email:${email}`;
        const porEmail = consumirIntento(claveEmail, LIMITES.LOGIN_POR_EMAIL.max, LIMITES.LOGIN_POR_EMAIL.ventanaMs);
        if (!porEmail.permitido) return demasiadosIntentos(porEmail.reintentarEn);

        const user = await db.usuarios.findUnique({ where: { email } });
        const passwordOk = await verificarPassword(password, user?.password_hash);

        if (!user || !passwordOk) {
            return NextResponse.json({ error: "Correo o contraseña incorrectos" }, { status: 401 });
        }

        if (user.activo === false) {
            return NextResponse.json({
                error: "Esta cuenta se encuentra suspendida o dada de baja. Comunícate con el administrador."
            }, { status: 403 });
        }

        reiniciarIntentos(claveEmail);
        const token = await crearToken({ id: user.id, rol: user.rol || "CLIENTE", tokenVersion: user.token_version });
        await guardarCookieSesion(token);

        const { password_hash: _hash, token_version: _version, ...usuarioPublico } = user;
        void _hash; void _version;
        return NextResponse.json(usuarioPublico);
    } catch (error) {
        console.error("Error en login:", error);
        return NextResponse.json({ error: "Error interno al iniciar sesión" }, { status: 500 });
    }
}
