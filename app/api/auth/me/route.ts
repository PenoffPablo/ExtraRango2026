import { NextResponse } from "next/server";
import { verificarToken } from "@/lib/auth";
import db from "@/lib/db";

export async function GET(req: Request) {
    try {
        const payload = await verificarToken(req);
        if (!payload) {
            return NextResponse.json({ authenticated: false }, { status: 401 });
        }

        const usuario = await db.usuarios.findUnique({
            where: { id: payload.id },
            select: {
                id: true,
                nombre: true,
                apellido: true,
                email: true,
                rol: true,
                activo: true,
                cuil: true,
                razon_social: true,
                telefono: true
            }
        });

        if (!usuario || usuario.activo === false) {
            return NextResponse.json({ authenticated: false }, { status: 401 });
        }

        return NextResponse.json({
            authenticated: true,
            user: usuario
        });
    } catch {
        return NextResponse.json({ authenticated: false }, { status: 401 });
    }
}
