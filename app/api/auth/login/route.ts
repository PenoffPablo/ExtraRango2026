import { NextResponse } from "next/server";
import db from "@/lib/db";
import bcrypt from "bcryptjs";
import { crearToken } from "@/lib/auth";
import { cookies } from "next/headers";
import { z } from "zod";

const loginSchema = z.object({
    email: z.string({ message: "El email es obligatorio" })
        .email("Formato de correo electrónico inválido")
        .max(150)
        .transform(val => val.trim().toLowerCase()),
    password: z.string({ message: "La contraseña es obligatoria" })
        .min(1, "Debes ingresar tu contraseña")
        .max(100, "La contraseña no puede exceder 100 caracteres")
});

export async function POST(request: Request) {
    try {
        const body = await request.json();

        // 1. Validación de esquema
        const parsed = loginSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ 
                error: parsed.error.issues[0]?.message || "Datos de acceso inválidos" 
            }, { status: 400 });
        }

        const { email, password } = parsed.data;

        // 2. Buscar si el email existe
        const user = await db.usuarios.findUnique({
            where: { email }
        });

        // 3. Mitigación de enumeración de usuarios y comprobación de contraseña
        const passwordMatch = user ? await bcrypt.compare(password, user.password_hash) : false;

        if (!user || !passwordMatch) {
            return NextResponse.json({ error: "Correo o contraseña incorrectos" }, { status: 401 });
        }

        // 4. Comprobar que la cuenta no esté desactivada
        if (user.activo === false) {
            return NextResponse.json({ 
                error: "Esta cuenta se encuentra suspendida o dada de baja. Comunícate con el administrador." 
            }, { status: 403 });
        }

        // 5. Generar JWT
        const token = await crearToken({ id: user.id, rol: user.rol || "CLIENTE" });
        
        // 6. Guardar token en cookie HttpOnly
        const cookieStore = await cookies();
        cookieStore.set("auth_token", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            path: "/",
            maxAge: 60 * 60 * 24 * 7 // 7 días
        });

        const { password_hash: _, ...userWithoutPass } = user;

        return NextResponse.json(userWithoutPass);

    } catch (error) {
        console.error("Error en login:", error);
        return NextResponse.json({ error: "Error interno al iniciar sesión" }, { status: 500 });
    }
}