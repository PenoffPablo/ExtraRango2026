import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import db from "@/lib/db";
import { crearToken, guardarCookieSesion, verificarToken } from "@/lib/auth";
import { hashearPassword, passwordNuevaSchema, verificarPassword } from "@/lib/passwords";
import { calcularSaldoPendiente, TOLERANCIA_PAGO_ARS } from "@/lib/cuentas-bancarias";
import { leerJson, primerError, z } from "@/lib/validacion";

function sanitizeString(str: string): string {
    return str.replace(/[<>]/g, "").trim();
}

/**
 * Campo opcional de actualización parcial: si no viene (undefined) no se toca;
 * si viene vacío o null se borra; si trae texto se sanitiza.
 */
const campoTexto = (max: number) =>
    z.string().max(max).nullable().optional()
        .transform(v => (v === undefined ? undefined : v ? sanitizeString(v) || null : null));

const perfilUpdateSchema = z.object({
    nombre: z.string().min(2).max(50).optional().transform(v => (v ? sanitizeString(v) : undefined)),
    apellido: z.string().min(2).max(50).optional().transform(v => (v ? sanitizeString(v) : undefined)),
    telefono: campoTexto(25),
    cuil: z.string().max(15).nullable().optional()
        .transform(v => (v === undefined ? undefined : v ? v.replace(/\D/g, "").slice(0, 11) || null : null)),
    calle: campoTexto(100),
    numeracion: campoTexto(20),
    departamento: campoTexto(20),
    localidad: campoTexto(100),
    codigo_postal: campoTexto(10),
    provincia: campoTexto(50),
    razon_social: campoTexto(200),
    condicion_fiscal: campoTexto(50),
    password: z.union([passwordNuevaSchema, z.literal("")]).nullable().optional(),
    password_actual: z.string().max(100).nullable().optional(),
});

const seleccionPublica = {
    id: true, nombre: true, apellido: true, cuil: true, email: true, telefono: true, calle: true,
    numeracion: true, departamento: true, provincia: true, codigo_postal: true, localidad: true,
    razon_social: true, condicion_fiscal: true, rol: true, fecha_registro: true, activo: true,
} satisfies Prisma.usuariosSelect;

// ACTUALIZAR DATOS CON WHITELIST ESTRICTA
export async function PUT(req: Request) {
    try {
        const sesion = await verificarToken();
        if (!sesion) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }

        const parsed = perfilUpdateSchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }

        const { password, password_actual, ...datosPermitidos } = parsed.data;
        const dataToUpdate: Prisma.usuariosUpdateInput = {};
        for (const [key, value] of Object.entries(datosPermitidos)) {
            if (value !== undefined) (dataToUpdate as Record<string, unknown>)[key] = value;
        }

        // Cambio de contraseña: exige la contraseña actual y revoca las demás sesiones
        const cambiaPassword = typeof password === "string" && password !== "";
        if (cambiaPassword) {
            const actual = await db.usuarios.findUnique({ where: { id: sesion.id }, select: { password_hash: true } });
            const ok = await verificarPassword(password_actual ?? "", actual?.password_hash);
            if (!ok) {
                return NextResponse.json({ error: "La contraseña actual es incorrecta." }, { status: 400 });
            }
            dataToUpdate.password_hash = await hashearPassword(password);
            dataToUpdate.token_version = { increment: 1 };
        }

        const usuarioActualizado = await db.usuarios.update({
            where: { id: sesion.id },
            data: dataToUpdate,
            select: { ...seleccionPublica, token_version: true },
        });

        if (cambiaPassword) {
            // Mantener abierta la sesión actual con un token de la nueva versión
            const token = await crearToken({ id: usuarioActualizado.id, rol: usuarioActualizado.rol ?? "CLIENTE", tokenVersion: usuarioActualizado.token_version });
            await guardarCookieSesion(token);
        }

        const { token_version: _version, ...usuarioPublico } = usuarioActualizado;
        void _version;
        return NextResponse.json(usuarioPublico);
    } catch (error) {
        console.error("ERROR_PERFIL_UPDATE:", error);
        return NextResponse.json({ error: "Error al actualizar perfil" }, { status: 500 });
    }
}

export async function DELETE() {
    try {
        const sesion = await verificarToken();
        if (!sesion) {
            return NextResponse.json({ error: "No autorizado" }, { status: 401 });
        }
        const userId = sesion.id;

        // 1. Pedidos activos o en fabricación
        const pedidosActivos = await db.pedidos.count({
            where: { usuario_id: userId, estado: { in: ["PENDIENTE", "CONFIRMADO", "EN_PROCESO", "ENVIADO"] } },
        });
        if (pedidosActivos > 0) {
            return NextResponse.json({
                error: `No puedes desactivar tu cuenta porque posees ${pedidosActivos} pedido(s) activos o en proceso de fabricación.`,
            }, { status: 400 });
        }

        // 2. Saldo pendiente de pago
        const pedidosDelUsuario = await db.pedidos.findMany({
            where: { usuario_id: userId, estado: { not: "CANCELADO" } },
            select: { total_ars: true, monto_iva_ars: true, total_pagado_ars: true, descuento_anticipado: true },
        });
        const saldoDeudorTotal = pedidosDelUsuario.reduce((acc, p) => {
            const saldo = calcularSaldoPendiente(
                Number(p.total_ars) + Number(p.monto_iva_ars ?? 0),
                Number(p.total_pagado_ars ?? 0),
                Number(p.descuento_anticipado ?? 0)
            );
            return saldo > TOLERANCIA_PAGO_ARS ? acc + saldo : acc;
        }, 0);

        if (saldoDeudorTotal > TOLERANCIA_PAGO_ARS) {
            return NextResponse.json({
                error: `No puedes desactivar tu cuenta porque posees un saldo deudor pendiente de $${Math.round(saldoDeudorTotal).toLocaleString("es-AR")}. Por favor, comunícate con administración para regularizar tu cuenta.`,
            }, { status: 400 });
        }

        // 3. Desactivación (las sesiones quedan inválidas porque verificarToken exige activo)
        await db.usuarios.update({ where: { id: userId }, data: { activo: false, token_version: { increment: 1 } } });
        return NextResponse.json({ message: "Cuenta desactivada correctamente" });
    } catch (error) {
        console.error("ERROR_BAJA_USUARIO:", error);
        return NextResponse.json({ error: "No se pudo dar de baja la cuenta" }, { status: 500 });
    }
}
