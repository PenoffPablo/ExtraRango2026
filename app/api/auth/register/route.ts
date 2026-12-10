import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import db from "@/lib/db";
import { crearToken, guardarCookieSesion } from "@/lib/auth";
import { hashearPassword, passwordNuevaSchema } from "@/lib/passwords";
import { consumirIntento, LIMITES, obtenerIp } from "@/lib/rate-limit";
import { leerJson, primerError, z } from "@/lib/validacion";

// Sanitizador simple para prevenir inyecciones XSS / HTML en strings
function sanitizeString(str: string): string {
    return str.replace(/[<>]/g, "").trim();
}

const textoOpcional = (max: number) =>
    z.string().max(max).optional().nullable().transform(val => val ? sanitizeString(val) : null);

const registroSchema = z.object({
    nombre: z.string({ message: "El nombre es obligatorio" })
        .min(2, "El nombre debe tener al menos 2 caracteres")
        .max(50, "El nombre no puede superar los 50 caracteres")
        .transform(sanitizeString),
    apellido: z.string({ message: "El apellido es obligatorio" })
        .min(2, "El apellido debe tener al menos 2 caracteres")
        .max(50, "El apellido no puede superar los 50 caracteres")
        .transform(sanitizeString),
    email: z.string({ message: "El correo electrónico es obligatorio" })
        .trim()
        .toLowerCase()
        .pipe(z.email("El formato del correo electrónico es inválido").max(150, "El email no puede superar los 150 caracteres")),
    password: passwordNuevaSchema,
    telefono: textoOpcional(25),
    cuil: z.string().max(15, "El CUIL es demasiado largo").optional().nullable().transform(val => val ? val.replace(/\D/g, "").slice(0, 11) : null),
    calle: textoOpcional(100),
    numeracion: textoOpcional(20),
    departamento: textoOpcional(20),
    localidad: textoOpcional(100),
    codigo_postal: textoOpcional(10),
    provincia: textoOpcional(50),
    razon_social: textoOpcional(200),
    condicion_fiscal: textoOpcional(50),
    acepta_terminos: z.literal(true, { message: "Para registrarte tenés que aceptar los términos y condiciones y la política de privacidad" }),
});

export async function POST(req: Request) {
    try {
        const parsed = registroSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error, "Datos de registro inválidos") }, { status: 400 });
        }
        const data = parsed.data;

        // Solo cuentan los intentos con datos válidos: corregir el formulario no agota el cupo
        const limite = consumirIntento(`registro-ip:${obtenerIp(req)}`, LIMITES.REGISTRO_POR_IP.max, LIMITES.REGISTRO_POR_IP.ventanaMs);
        if (!limite.permitido) {
            return NextResponse.json(
                { error: "Demasiados registros desde esta conexión. Intentá más tarde." },
                { status: 429, headers: { "Retry-After": String(limite.reintentarEn) } }
            );
        }

        // Asignación estricta: rol siempre CLIENTE y activo siempre true (nunca desde el body)
        const nuevoUsuario = await db.usuarios.create({
            data: {
                nombre: data.nombre,
                apellido: data.apellido,
                email: data.email,
                password_hash: await hashearPassword(data.password),
                telefono: data.telefono,
                cuil: data.cuil,
                calle: data.calle,
                numeracion: data.numeracion,
                departamento: data.departamento,
                localidad: data.localidad,
                codigo_postal: data.codigo_postal,
                provincia: data.provincia,
                razon_social: data.razon_social,
                condicion_fiscal: data.condicion_fiscal,
                rol: "CLIENTE",
                activo: true,
                terminos_aceptados_en: new Date(),
            },
        });

        const token = await crearToken({ id: nuevoUsuario.id, rol: "CLIENTE", tokenVersion: nuevoUsuario.token_version });
        await guardarCookieSesion(token);

        const { password_hash: _hash, token_version: _version, ...usuarioPublico } = nuevoUsuario;
        void _hash; void _version;
        return NextResponse.json(usuarioPublico, { status: 201 });
    } catch (error) {
        // Email duplicado (restricción única)
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return NextResponse.json({ error: "No se pudo completar el registro con ese email. Si ya tenés cuenta, iniciá sesión." }, { status: 409 });
        }
        console.error("ERROR_REGISTRO:", error);
        return NextResponse.json({ error: "Error interno del servidor al procesar el registro" }, { status: 500 });
    }
}
