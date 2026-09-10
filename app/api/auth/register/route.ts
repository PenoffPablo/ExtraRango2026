import { NextResponse } from "next/server";
import db from "@/lib/db";
import bcrypt from "bcryptjs";
import { crearToken } from "@/lib/auth";
import { cookies } from "next/headers";
import { z } from "zod";

// Sanitizador simple para prevenir inyecciones XSS / HTML en strings
function sanitizeString(str: string): string {
    return str.replace(/[<>]/g, "").trim();
}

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
        .email("El formato del correo electrónico es inválido")
        .max(150, "El email no puede superar los 150 caracteres")
        .transform(val => val.trim().toLowerCase()),
    password: z.string({ message: "La contraseña es obligatoria" })
        .min(8, "La contraseña debe tener al menos 8 caracteres")
        .max(100, "La contraseña no puede superar los 100 caracteres")
        .refine(val => /[a-zA-Z]/.test(val), { message: "La contraseña debe contener al menos una letra" })
        .refine(val => /[0-9]/.test(val), { message: "La contraseña debe contener al menos un número" }),
    telefono: z.string().max(25, "El teléfono es demasiado largo").optional().nullable().transform(val => val ? sanitizeString(val) : null),
    cuil: z.string().max(15, "El CUIL es demasiado largo").optional().nullable().transform(val => val ? val.replace(/\D/g, "").slice(0, 11) : null),
    calle: z.string().max(100).optional().nullable().transform(val => val ? sanitizeString(val) : null),
    numeracion: z.string().max(20).optional().nullable().transform(val => val ? sanitizeString(val) : null),
    departamento: z.string().max(20).optional().nullable().transform(val => val ? sanitizeString(val) : null),
    localidad: z.string().max(100).optional().nullable().transform(val => val ? sanitizeString(val) : null),
    codigo_postal: z.string().max(10).optional().nullable().transform(val => val ? sanitizeString(val) : null),
    provincia: z.string().max(50).optional().nullable().transform(val => val ? sanitizeString(val) : null),
    razon_social: z.string().max(200).optional().nullable().transform(val => val ? sanitizeString(val) : null),
    condicion_fiscal: z.string().max(50).optional().nullable().transform(val => val ? sanitizeString(val) : null),
});

export async function POST(req: Request) {
    try {
        const body = await req.json();

        // 1. Validación estricta del esquema
        const parsed = registroSchema.safeParse(body);
        if (!parsed.success) {
            const firstError = parsed.error.issues[0]?.message || "Datos de registro inválidos";
            return NextResponse.json({ error: firstError, detalles: parsed.error.format() }, { status: 400 });
        }

        const data = parsed.data;

        // 2. Comprobar existencia previa de email
        const usuarioExistente = await db.usuarios.findUnique({
            where: { email: data.email }
        });

        if (usuarioExistente) {
            return NextResponse.json({ error: "El email ya está registrado" }, { status: 400 });
        }

        // 3. Hash seguro con bcryptjs
        const hashedPassword = await bcrypt.hash(data.password, 10);

        // 4. Inserción con asignación estricta (rol siempre CLIENTE, activo siempre true)
        const nuevoUsuario = await db.usuarios.create({
            data: {
                nombre: data.nombre,
                apellido: data.apellido,
                email: data.email,
                password_hash: hashedPassword,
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
                activo: true
            }
        });

        // 5. Generar JWT de sesión
        const token = await crearToken({ id: nuevoUsuario.id, rol: "CLIENTE" });
        
        // 6. Guardar token en cookie HttpOnly
        const cookieStore = await cookies();
        cookieStore.set("auth_token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            path: "/",
            maxAge: 60 * 60 * 24 * 7 // 7 días
        });

        const { password_hash, ...usuarioSinPassword } = nuevoUsuario;

        return NextResponse.json(usuarioSinPassword, { status: 201 });

    } catch (error) {
        console.error("ERROR_REGISTRO:", error);
        return NextResponse.json({ error: "Error interno del servidor al procesar el registro" }, { status: 500 });
    }
}