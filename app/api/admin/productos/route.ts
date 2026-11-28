import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import db from "@/lib/db";
import { verificarAdmin } from "@/lib/auth";
import { leerJson, primerError, z } from "@/lib/validacion";

const sanitizeString = (str?: string | null) => {
    if (!str) return null;
    return str.replace(/[<>]/g, "").trim();
};

const dioptria = (min: number, max: number) => z.coerce.number().min(min).max(max);

/** Campo numérico obligatorio: "" o null cuentan como ausentes (z.coerce los convertiría en 0 sin avisar). */
const numeroObligatorio = (mensajeFalta: string, min: number, max: number) => z.preprocess(
    v => (v === "" || v === null ? undefined : v),
    z.coerce.number({ message: mensajeFalta }).min(min).max(max)
);

/** Esfera y cilindro son obligatorios: un cristal sin rango no se puede vender (el motor lo rechaza). */
const camposProducto = {
    nombre: z.string().min(2, "El nombre debe tener al menos 2 caracteres").max(150),
    codigo_sku: z.string().max(50).optional().nullable(),
    descripcion: z.string().max(1000).optional().nullable(),
    material: z.string().max(50).optional().nullable(),
    linea: z.string().max(50).optional().nullable(),
    indice_refraccion: z.coerce.number().min(1).max(2).optional().nullable(),
    rango_dioptrias: z.string().max(100).optional().nullable(),
    esfera_desde: numeroObligatorio("La esfera mínima es obligatoria", -30, 30),
    esfera_hasta: numeroObligatorio("La esfera máxima es obligatoria", -30, 30),
    cilindro_hasta: numeroObligatorio("El cilindro máximo es obligatorio", -15, 15),
    precio_base_usd: z.preprocess(
        v => (v === "" || v === null ? undefined : v),
        z.coerce.number({ message: "El precio base es obligatorio" }).min(0, "El precio base no puede ser negativo").max(100_000)
    ),
    suma_max_pos: dioptria(-30, 30).optional().nullable(),
    suma_max_neg: dioptria(-30, 30).optional().nullable(),
};

const rangoCoherente = (p: { esfera_desde?: number; esfera_hasta?: number }) =>
    p.esfera_desde === undefined || p.esfera_hasta === undefined || p.esfera_desde <= p.esfera_hasta;
const MENSAJE_RANGO = { message: "La esfera mínima no puede ser mayor que la máxima.", path: ["esfera_desde"] };

const nuevoProductoSchema = z.object(camposProducto).refine(rangoCoherente, MENSAJE_RANGO);

const actualizarProductoSchema = z.object({
    id: z.coerce.number().int().positive("ID de producto inválido"),
    nombre: camposProducto.nombre.optional(),
    codigo_sku: camposProducto.codigo_sku,
    descripcion: camposProducto.descripcion,
    material: camposProducto.material,
    linea: camposProducto.linea,
    indice_refraccion: camposProducto.indice_refraccion,
    rango_dioptrias: camposProducto.rango_dioptrias,
    esfera_desde: camposProducto.esfera_desde.optional(),
    esfera_hasta: camposProducto.esfera_hasta.optional(),
    cilindro_hasta: camposProducto.cilindro_hasta.optional(),
    precio_base_usd: camposProducto.precio_base_usd.optional(),
    suma_max_pos: camposProducto.suma_max_pos,
    suma_max_neg: camposProducto.suma_max_neg,
}).refine(rangoCoherente, MENSAJE_RANGO);

/** Decimal de Prisma → number, conservando el 0 y el null. */
const aNumero = (valor: Prisma.Decimal | number | null | undefined) =>
    valor === null || valor === undefined ? null : Number(valor);

export async function GET(req: Request) {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const { searchParams } = new URL(req.url);
        const q = searchParams.get("q")?.trim().slice(0, 100);
        const linea = searchParams.get("linea")?.trim().slice(0, 50);

        const where: Prisma.productosWhereInput = {};
        if (linea && linea !== "TODAS") where.linea = linea;
        if (q) {
            where.OR = [
                { nombre: { contains: q } },
                { codigo_sku: { contains: q } },
                { material: { contains: q } },
                { linea: { contains: q } },
            ];
        }

        const productos = await db.productos.findMany({
            where,
            orderBy: [{ linea: "asc" }, { nombre: "asc" }],
        });

        return NextResponse.json(productos.map((p) => ({
            ...p,
            precio_base_usd: aNumero(p.precio_base_usd) ?? 0,
            indice_refraccion: aNumero(p.indice_refraccion),
            esfera_desde: aNumero(p.esfera_desde),
            esfera_hasta: aNumero(p.esfera_hasta),
            cilindro_hasta: aNumero(p.cilindro_hasta),
            suma_max_pos: aNumero(p.suma_max_pos),
            suma_max_neg: aNumero(p.suma_max_neg),
        })));
    } catch (error) {
        console.error("Error al obtener productos:", error);
        return NextResponse.json({ error: "Error interno al obtener productos" }, { status: 500 });
    }
}

function esErrorPrisma(error: unknown, codigo: string): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === codigo;
}

export async function POST(req: Request) {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const validado = nuevoProductoSchema.safeParse(await leerJson(req));
        if (!validado.success) {
            return NextResponse.json({ error: primerError(validado.error) }, { status: 400 });
        }
        const d = validado.data;

        const nuevoProducto = await db.productos.create({
            data: {
                nombre: sanitizeString(d.nombre)!,
                codigo_sku: sanitizeString(d.codigo_sku),
                descripcion: sanitizeString(d.descripcion),
                material: sanitizeString(d.material),
                linea: sanitizeString(d.linea),
                indice_refraccion: d.indice_refraccion ?? null,
                rango_dioptrias: sanitizeString(d.rango_dioptrias),
                esfera_desde: d.esfera_desde,
                esfera_hasta: d.esfera_hasta,
                cilindro_hasta: d.cilindro_hasta,
                precio_base_usd: d.precio_base_usd,
                suma_max_pos: d.suma_max_pos ?? null,
                suma_max_neg: d.suma_max_neg ?? null,
            },
        });

        return NextResponse.json({ success: true, producto: nuevoProducto });
    } catch (error) {
        if (esErrorPrisma(error, "P2002")) {
            return NextResponse.json({ error: "Ya existe un producto con ese código SKU" }, { status: 409 });
        }
        console.error("Error al crear producto:", error);
        return NextResponse.json({ error: "Error interno al crear el producto" }, { status: 500 });
    }
}

export async function PATCH(req: Request) {
    const admin = await verificarAdmin();
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const validado = actualizarProductoSchema.safeParse(await leerJson(req));
        if (!validado.success) {
            return NextResponse.json({ error: primerError(validado.error) }, { status: 400 });
        }
        const { id, ...campos } = validado.data;

        // Si se cambia un solo extremo del rango, comparar contra el valor guardado del otro
        if ((campos.esfera_desde === undefined) !== (campos.esfera_hasta === undefined)) {
            const actual = await db.productos.findUnique({ where: { id }, select: { esfera_desde: true, esfera_hasta: true } });
            if (!actual) {
                return NextResponse.json({ error: "El producto no existe" }, { status: 404 });
            }
            const desde = campos.esfera_desde ?? aNumero(actual.esfera_desde);
            const hasta = campos.esfera_hasta ?? aNumero(actual.esfera_hasta);
            if (desde !== null && hasta !== null && desde > hasta) {
                return NextResponse.json({ error: "La esfera mínima no puede ser mayor que la máxima." }, { status: 400 });
            }
        }

        const dataUpdate: Prisma.productosUpdateInput = {};
        if (campos.nombre !== undefined) dataUpdate.nombre = sanitizeString(campos.nombre)!;
        if (campos.codigo_sku !== undefined) dataUpdate.codigo_sku = sanitizeString(campos.codigo_sku);
        if (campos.descripcion !== undefined) dataUpdate.descripcion = sanitizeString(campos.descripcion);
        if (campos.material !== undefined) dataUpdate.material = sanitizeString(campos.material);
        if (campos.linea !== undefined) dataUpdate.linea = sanitizeString(campos.linea);
        if (campos.indice_refraccion !== undefined) dataUpdate.indice_refraccion = campos.indice_refraccion;
        if (campos.rango_dioptrias !== undefined) dataUpdate.rango_dioptrias = sanitizeString(campos.rango_dioptrias);
        if (campos.precio_base_usd !== undefined) dataUpdate.precio_base_usd = campos.precio_base_usd;
        if (campos.esfera_desde !== undefined) dataUpdate.esfera_desde = campos.esfera_desde;
        if (campos.esfera_hasta !== undefined) dataUpdate.esfera_hasta = campos.esfera_hasta;
        if (campos.cilindro_hasta !== undefined) dataUpdate.cilindro_hasta = campos.cilindro_hasta;
        if (campos.suma_max_pos !== undefined) dataUpdate.suma_max_pos = campos.suma_max_pos;
        if (campos.suma_max_neg !== undefined) dataUpdate.suma_max_neg = campos.suma_max_neg;

        const productoActualizado = await db.productos.update({ where: { id }, data: dataUpdate });
        return NextResponse.json({ success: true, producto: productoActualizado });
    } catch (error) {
        if (esErrorPrisma(error, "P2025")) {
            return NextResponse.json({ error: "El producto no existe" }, { status: 404 });
        }
        if (esErrorPrisma(error, "P2002")) {
            return NextResponse.json({ error: "Ya existe un producto con ese código SKU" }, { status: 409 });
        }
        console.error("Error al actualizar producto:", error);
        return NextResponse.json({ error: "Error interno al actualizar producto" }, { status: 500 });
    }
}
