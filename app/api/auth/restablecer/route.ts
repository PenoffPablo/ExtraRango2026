import { NextResponse } from "next/server";
import db from "@/lib/db";
import { hashearPassword, passwordNuevaSchema } from "@/lib/passwords";
import { consumirIntento, LIMITES, obtenerIp, reiniciarIntentos } from "@/lib/rate-limit";
import { hashTokenRecuperacion, TOKEN_RECUPERACION_REGEX } from "@/lib/recuperacion";
import { leerJson, primerError, z } from "@/lib/validacion";

const restablecerSchema = z.object({
    token: z.string({ message: "Falta el enlace de recuperación" }).trim(),
    password: passwordNuevaSchema,
});

const ENLACE_INVALIDO = "El enlace no es válido o ya venció. Pedí uno nuevo desde \"¿Olvidaste tu contraseña?\".";

/**
 * POST /api/auth/restablecer — Define una contraseña nueva con el token del email.
 * El token se consume con una escritura condicional (un solo uso aunque lleguen dos pedidos juntos)
 * y se incrementa token_version para cerrar todas las sesiones abiertas.
 */
export async function POST(request: Request) {
    try {
        const porIp = consumirIntento(`restablecer-ip:${obtenerIp(request)}`, LIMITES.RESTABLECER_POR_IP.max, LIMITES.RESTABLECER_POR_IP.ventanaMs);
        if (!porIp.permitido) {
            return NextResponse.json(
                { error: "Demasiados intentos. Esperá unos minutos e intentá de nuevo." },
                { status: 429, headers: { "Retry-After": String(porIp.reintentarEn) } }
            );
        }

        const parsed = restablecerSchema.safeParse(await leerJson(request));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }
        const { token, password } = parsed.data;
        if (!TOKEN_RECUPERACION_REGEX.test(token)) {
            return NextResponse.json({ error: ENLACE_INVALIDO }, { status: 400 });
        }

        const ahora = new Date();
        const registro = await db.tokens_recuperacion.findUnique({
            where: { token_hash: hashTokenRecuperacion(token) },
            select: { id: true, usuario_id: true, usado_en: true, expira_en: true, usuarios: { select: { email: true, activo: true } } },
        });
        if (!registro || registro.usado_en || registro.expira_en <= ahora || registro.usuarios.activo === false) {
            return NextResponse.json({ error: ENLACE_INVALIDO }, { status: 400 });
        }

        const passwordHash = await hashearPassword(password);
        const consumido = await db.$transaction(async (tx) => {
            const { count } = await tx.tokens_recuperacion.updateMany({
                where: { id: registro.id, usado_en: null, expira_en: { gt: ahora } },
                data: { usado_en: ahora },
            });
            if (count !== 1) return false;
            await tx.usuarios.update({
                where: { id: registro.usuario_id },
                data: { password_hash: passwordHash, token_version: { increment: 1 } },
            });
            // Cualquier otro enlace pendiente del usuario deja de servir
            await tx.tokens_recuperacion.updateMany({
                where: { usuario_id: registro.usuario_id, usado_en: null },
                data: { usado_en: ahora },
            });
            return true;
        });
        if (!consumido) {
            return NextResponse.json({ error: ENLACE_INVALIDO }, { status: 400 });
        }

        // Si el email estaba bloqueado por intentos fallidos de login, se libera
        reiniciarIntentos(`login-email:${registro.usuarios.email}`);
        return NextResponse.json({ success: true, mensaje: "Listo: tu contraseña se cambió. Ya podés ingresar con la nueva." });
    } catch (error) {
        console.error("ERROR_RESTABLECER_PASSWORD:", error);
        return NextResponse.json({ error: "Error interno. Intentá de nuevo más tarde." }, { status: 500 });
    }
}
