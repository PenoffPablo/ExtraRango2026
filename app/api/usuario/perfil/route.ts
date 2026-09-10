import { NextResponse } from "next/server";
import db from "@/lib/db";
import bcrypt from "bcryptjs";
import { verificarToken } from "@/lib/auth";
import { z } from "zod";

function sanitizeString(str: string): string {
    return str.replace(/[<>]/g, "").trim();
}

const perfilUpdateSchema = z.object({
    nombre: z.string().min(2).max(50).optional().transform(v => v ? sanitizeString(v) : undefined),
    apellido: z.string().min(2).max(50).optional().transform(v => v ? sanitizeString(v) : undefined),
    telefono: z.string().max(25).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    cuil: z.string().max(15).optional().nullable().transform(v => v ? v.replace(/\D/g, "").slice(0, 11) : null),
    calle: z.string().max(100).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    numeracion: z.string().max(20).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    departamento: z.string().max(20).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    localidad: z.string().max(100).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    codigo_postal: z.string().max(10).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    provincia: z.string().max(50).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    razon_social: z.string().max(200).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    condicion_fiscal: z.string().max(50).optional().nullable().transform(v => v ? sanitizeString(v) : null),
    password: z.string().max(100).optional().nullable()
});

// ACTUALIZAR DATOS CON WHITELIST ESTRICTA
export async function PUT(req: Request) {
    try {
        const tokenPayload = await verificarToken();
        if (!tokenPayload) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const body = await req.json();

        // 1. Validación de esquema
        const parsed = perfilUpdateSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ 
                error: parsed.error.issues[0]?.message || "Datos inválidos", 
                detalles: parsed.error.format() 
            }, { status: 400 });
        }

        const { password, ...datosPermitidos } = parsed.data;
        const userId = tokenPayload.id;

        // 2. Construir objeto de actualización sólo con campos permitidos (Whitelist blindada)
        const dataToUpdate: any = {};
        for (const [key, value] of Object.entries(datosPermitidos)) {
            if (value !== undefined) {
                dataToUpdate[key] = value;
            }
        }

        // 3. Manejo de actualización de contraseña segura
        if (password && password.trim() !== "") {
            if (password.length < 8) {
                return NextResponse.json({ error: "La nueva contraseña debe tener al menos 8 caracteres" }, { status: 400 });
            }
            if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
                return NextResponse.json({ error: "La nueva contraseña debe contener al menos una letra y un número" }, { status: 400 });
            }
            dataToUpdate.password_hash = await bcrypt.hash(password, 10);
        }

        const usuarioActualizado = await db.usuarios.update({
            where: { id: userId },
            data: dataToUpdate,
        });

        const { password_hash, ...usuarioLimpio } = usuarioActualizado;

        return NextResponse.json(usuarioLimpio);

    } catch (error) {
        console.error("ERROR_PERFIL_UPDATE:", error);
        return NextResponse.json({ error: "Error al actualizar perfil" }, { status: 500 });
    }
}

export async function DELETE(req: Request) {
    try {
        const tokenPayload = await verificarToken();
        if (!tokenPayload) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const userId = tokenPayload.id;

        // 1. Verificar si tiene pedidos activos en taller o pendientes
        const pedidosActivos = await db.pedidos.count({
            where: {
                usuario_id: userId,
                estado: { in: ["PENDIENTE", "CONFIRMADO", "EN_PROCESO", "ENVIADO"] }
            }
        });

        if (pedidosActivos > 0) {
            return NextResponse.json({
                error: `No puedes desactivar tu cuenta porque posees ${pedidosActivos} pedido(s) activos o en proceso de fabricación.`
            }, { status: 400 });
        }

        // 2. Verificar si tiene saldo pendiente de pago en sus pedidos
        const pedidosDelUsuario = await db.pedidos.findMany({
            where: {
                usuario_id: userId,
                estado: { not: "CANCELADO" }
            },
            select: { total_ars: true, monto_iva_ars: true, total_pagado_ars: true, descuento_anticipado: true }
        });

        let saldoDeudorTotal = 0;
        for (const p of pedidosDelUsuario) {
            const totalConIva = Number(p.total_ars) + Number(p.monto_iva_ars || 0);
            const totalPagado = Number(p.total_pagado_ars || 0);
            const descuento = Number(p.descuento_anticipado || 0);
            const saldo = totalConIva - totalPagado - descuento;
            if (saldo > 1.0) {
                saldoDeudorTotal += saldo;
            }
        }

        if (saldoDeudorTotal > 1.0) {
            return NextResponse.json({
                error: `No puedes desactivar tu cuenta porque posees un saldo deudor pendiente de $${Math.round(saldoDeudorTotal).toLocaleString('es-AR')}. Por favor, comunícate con administración para regularizar tu cuenta.`
            }, { status: 400 });
        }

        // 3. Desactivación segura si todo está al día
        await db.usuarios.update({
            where: { id: userId },
            data: { activo: false }
        });

        return NextResponse.json({ message: "Cuenta desactivada correctamente" });

    } catch (error) {
        console.error("ERROR_BAJA_USUARIO:", error);
        return NextResponse.json({ error: "No se pudo dar de baja la cuenta" }, { status: 500 });
    }
}