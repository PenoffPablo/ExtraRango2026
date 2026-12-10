import nodemailer, { type Transporter } from "nodemailer";

/**
 * Envío de emails por SMTP (por ejemplo, la casilla del dominio en Hostinger).
 *
 * Variables de entorno (ver .env.example):
 * - SMTP_HOST, SMTP_PORT (465 = SSL, 587 = STARTTLS), SMTP_USER, SMTP_PASS
 * - EMAIL_FROM (opcional; por defecto SMTP_USER)
 * - APP_URL: URL pública de la web, para armar los enlaces de los emails.
 *
 * Sin SMTP configurado no se envía nada: en development/test el email se muestra en la consola
 * (útil para probar la recuperación de contraseña) y en producción se registra un error.
 * Nunca lanza: un email que no sale no debe romper la operación que lo disparó.
 */

export interface Correo {
    para: string;
    asunto: string;
    texto: string;
    html: string;
}

let transporte: Transporter | null = null;

function configSmtp() {
    const host = process.env.SMTP_HOST?.trim();
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS;
    if (!host || !user || !pass) return null;
    const port = Number(process.env.SMTP_PORT || 465);
    return { host, port, secure: port === 465, auth: { user, pass } };
}

export function emailConfigurado(): boolean {
    return configSmtp() !== null;
}

/** URL pública de la web sin barra final. Nunca se arma con cabeceras del request (evita host header injection). */
export function urlApp(): string | null {
    const url = process.env.APP_URL?.trim().replace(/\/+$/, "");
    if (url) return url;
    return process.env.NODE_ENV === "production" ? null : "http://localhost:3000";
}

export async function enviarCorreo(correo: Correo): Promise<boolean> {
    const config = configSmtp();
    if (!config) {
        if (process.env.NODE_ENV === "production") {
            console.error("EMAIL_NO_CONFIGURADO: faltan SMTP_HOST/SMTP_USER/SMTP_PASS; no se envió:", correo.asunto);
        } else {
            console.info(`[email de desarrollo] Para: ${correo.para}\nAsunto: ${correo.asunto}\n\n${correo.texto}`);
        }
        return false;
    }
    try {
        transporte ??= nodemailer.createTransport(config);
        await transporte.sendMail({
            from: process.env.EMAIL_FROM?.trim() || `ExtraRango <${config.auth.user}>`,
            to: correo.para,
            subject: correo.asunto,
            text: correo.texto,
            html: correo.html,
        });
        return true;
    } catch (error) {
        console.error("ERROR_ENVIO_EMAIL:", correo.asunto, error instanceof Error ? error.message : error);
        return false;
    }
}

/** Escapa texto para insertarlo en el HTML de un email (nombres, notas, etc.). */
export function escaparHtml(texto: string): string {
    return texto
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/** Plantilla HTML común (simple, compatible con clientes de correo). `cuerpoHtml` debe venir ya escapado. */
export function plantillaHtml(titulo: string, cuerpoHtml: string): string {
    return `<!DOCTYPE html>
<html lang="es"><body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#1F4E79;padding:20px 24px;color:#ffffff;font-size:20px;font-weight:bold">ExtraRango</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 16px;font-size:18px;color:#1F4E79">${escaparHtml(titulo)}</h1>
${cuerpoHtml}
</td></tr>
<tr><td style="padding:16px 24px;background:#f9fafb;font-size:11px;color:#6b7280">Este es un mensaje automático de ExtraRango. No respondas a este email.</td></tr>
</table></body></html>`;
}

/** Botón de enlace para la plantilla. */
export function botonHtml(url: string, texto: string): string {
    return `<p style="margin:24px 0"><a href="${escaparHtml(url)}" style="background:#00D1C1;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block">${escaparHtml(texto)}</a></p>`;
}
