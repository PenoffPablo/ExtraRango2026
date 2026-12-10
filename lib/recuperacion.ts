import { createHash, randomBytes } from "node:crypto";
import { botonHtml, escaparHtml, plantillaHtml, type Correo } from "@/lib/email";

/** Vigencia del enlace de "olvidé mi contraseña". */
export const RECUPERACION_VIGENCIA_MINUTOS = 30;

/** Token de 32 bytes aleatorios en hexadecimal (64 caracteres). */
export const TOKEN_RECUPERACION_REGEX = /^[0-9a-f]{64}$/;

/** En la BD se guarda solo el SHA-256 del token: una filtración de la tabla no permite usar los enlaces. */
export function hashTokenRecuperacion(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

export function generarTokenRecuperacion(ahora: Date = new Date()): { token: string; hash: string; expira: Date } {
    const token = randomBytes(32).toString("hex");
    return {
        token,
        hash: hashTokenRecuperacion(token),
        expira: new Date(ahora.getTime() + RECUPERACION_VIGENCIA_MINUTOS * 60_000),
    };
}

export function emailRecuperacion(params: { para: string; nombre: string; enlace: string }): Correo {
    const { para, nombre, enlace } = params;
    const texto = [
        `Hola ${nombre}:`,
        "",
        "Recibimos un pedido para restablecer la contraseña de tu cuenta de ExtraRango.",
        `Entrá a este enlace para elegir una nueva (vence en ${RECUPERACION_VIGENCIA_MINUTOS} minutos y se puede usar una sola vez):`,
        "",
        enlace,
        "",
        "Si no lo pediste, ignorá este email: tu contraseña no cambia.",
    ].join("\n");
    const html = plantillaHtml("Restablecer tu contraseña", `
<p>Hola ${escaparHtml(nombre)}:</p>
<p>Recibimos un pedido para restablecer la contraseña de tu cuenta de ExtraRango.</p>
${botonHtml(enlace, "Elegir una contraseña nueva")}
<p style="font-size:13px;color:#4b5563">El enlace vence en ${RECUPERACION_VIGENCIA_MINUTOS} minutos y se puede usar una sola vez.</p>
<p style="font-size:13px;color:#4b5563">Si no lo pediste, ignorá este email: tu contraseña no cambia.</p>`);
    return { para, asunto: "Restablecer tu contraseña de ExtraRango", texto, html };
}
