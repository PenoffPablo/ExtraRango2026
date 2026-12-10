import { after, NextResponse } from "next/server";
import db from "@/lib/db";
import { enviarCorreo, urlApp } from "@/lib/email";
import { consumirIntento, LIMITES, obtenerIp } from "@/lib/rate-limit";
import { emailRecuperacion, generarTokenRecuperacion } from "@/lib/recuperacion";
import { leerJson, primerError, z } from "@/lib/validacion";

const recuperarSchema = z.object({
    email: z.string({ message: "El email es obligatorio" })
        .trim()
        .toLowerCase()
        .pipe(z.email("Formato de correo electrónico inválido").max(150)),
});

/** Misma respuesta exista o no la cuenta: no revela qué emails están registrados. */
const RESPUESTA_GENERICA = {
    success: true,
    mensaje: "Si el email corresponde a una cuenta, te enviamos un enlace para restablecer la contraseña. Revisá también la carpeta de spam.",
};

/**
 * POST /api/auth/recuperar — Pide un enlace de "olvidé mi contraseña".
 * Invalida los enlaces anteriores del usuario y envía uno nuevo (30 min, un solo uso).
 */
export async function POST(request: Request) {
    try {
        const porIp = consumirIntento(`recuperar-ip:${obtenerIp(request)}`, LIMITES.RECUPERAR_POR_IP.max, LIMITES.RECUPERAR_POR_IP.ventanaMs);
        if (!porIp.permitido) {
            return NextResponse.json(
                { error: "Demasiados pedidos. Esperá un rato e intentá de nuevo." },
                { status: 429, headers: { "Retry-After": String(porIp.reintentarEn) } }
            );
        }

        const parsed = recuperarSchema.safeParse(await leerJson(request));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }
        const { email } = parsed.data;

        // Por email el límite no se informa: responder 429 revelaría que la cuenta existe y recibió enlaces.
        const porEmail = consumirIntento(`recuperar-email:${email}`, LIMITES.RECUPERAR_POR_EMAIL.max, LIMITES.RECUPERAR_POR_EMAIL.ventanaMs);
        if (!porEmail.permitido) return NextResponse.json(RESPUESTA_GENERICA);

        const usuario = await db.usuarios.findUnique({
            where: { email },
            select: { id: true, nombre: true, email: true, activo: true },
        });
        const base = urlApp();
        if (!usuario || usuario.activo === false) return NextResponse.json(RESPUESTA_GENERICA);
        if (!base) {
            console.error("APP_URL_NO_CONFIGURADA: no se puede armar el enlace de recuperación");
            return NextResponse.json(RESPUESTA_GENERICA);
        }

        const { token, hash, expira } = generarTokenRecuperacion();
        const ahora = new Date();
        await db.$transaction([
            db.tokens_recuperacion.updateMany({ where: { usuario_id: usuario.id, usado_en: null }, data: { usado_en: ahora } }),
            db.tokens_recuperacion.create({ data: { usuario_id: usuario.id, token_hash: hash, expira_en: expira } }),
        ]);

        // Después de responder: el tiempo de respuesta no depende de si la cuenta existe (enviarCorreo nunca lanza)
        const correo = emailRecuperacion({ para: usuario.email, nombre: usuario.nombre, enlace: `${base}/restablecer?token=${token}` });
        after(() => enviarCorreo(correo));

        return NextResponse.json(RESPUESTA_GENERICA);
    } catch (error) {
        console.error("ERROR_RECUPERAR_PASSWORD:", error);
        return NextResponse.json({ error: "Error interno. Intentá de nuevo más tarde." }, { status: 500 });
    }
}
