import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarAdmin } from "@/lib/auth";
import { z } from "zod";

const sanitizeString = (str?: string | null) => {
    if (!str) return null;
    return str.replace(/[<>]/g, "").trim();
};

const nuevoProductoSchema = z.object({
    nombre: z.string().min(2, "El nombre debe tener al menos 2 caracteres").max(150),
    codigo_sku: z.string().max(50).optional().nullable(),
    descripcion: z.string().max(1000).optional().nullable(),
    material: z.string().max(50).optional().nullable(),
    linea: z.string().max(50).optional().nullable(),
    indice_refraccion: z.coerce.number().optional().nullable(),
    rango_dioptrias: z.string().max(100).optional().nullable(),
    esfera_desde: z.coerce.number().optional().nullable(),
    esfera_hasta: z.coerce.number().optional().nullable(),
    cilindro_hasta: z.coerce.number().optional().nullable(),
    precio_base_usd: z.coerce.number().min(0, "El precio base no puede ser negativo"),
    stock_actual: z.coerce.number().int().min(0, "El stock no puede ser negativo").default(0),
    suma_max_pos: z.coerce.number().optional().nullable(),
    suma_max_neg: z.coerce.number().optional().nullable(),
});

const actualizarProductoSchema = z.object({
    id: z.coerce.number().int().positive("ID de producto inválido"),
    nombre: z.string().min(2).max(150).optional(),
    codigo_sku: z.string().max(50).optional().nullable(),
    descripcion: z.string().max(1000).optional().nullable(),
    material: z.string().max(50).optional().nullable(),
    linea: z.string().max(50).optional().nullable(),
    indice_refraccion: z.coerce.number().optional().nullable(),
    rango_dioptrias: z.string().max(100).optional().nullable(),
    esfera_desde: z.coerce.number().optional().nullable(),
    esfera_hasta: z.coerce.number().optional().nullable(),
    cilindro_hasta: z.coerce.number().optional().nullable(),
    precio_base_usd: z.coerce.number().min(0).optional(),
    stock_actual: z.coerce.number().int().min(0).optional(),
    suma_max_pos: z.coerce.number().optional().nullable(),
    suma_max_neg: z.coerce.number().optional().nullable(),
});

export async function GET(req: Request) {
    const admin = await verificarAdmin(req);
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const { searchParams } = new URL(req.url);
        const q = searchParams.get("q")?.trim();
        const linea = searchParams.get("linea")?.trim();

        const where: any = {};
        if (linea && linea !== "TODAS") {
            where.linea = linea;
        }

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

        const productosFormateados = productos.map((p) => ({
            ...p,
            precio_base_usd: p.precio_base_usd ? Number(p.precio_base_usd) : 0,
            indice_refraccion: p.indice_refraccion ? Number(p.indice_refraccion) : null,
            esfera_desde: p.esfera_desde ? Number(p.esfera_desde) : null,
            esfera_hasta: p.esfera_hasta ? Number(p.esfera_hasta) : null,
            cilindro_hasta: p.cilindro_hasta ? Number(p.cilindro_hasta) : null,
            suma_max_pos: p.suma_max_pos ? Number(p.suma_max_pos) : null,
            suma_max_neg: p.suma_max_neg ? Number(p.suma_max_neg) : null,
        }));

        return NextResponse.json(productosFormateados);
    } catch (error) {
        console.error("Error al obtener productos:", error);
        return NextResponse.json({ error: "Error interno al obtener productos" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const admin = await verificarAdmin(req);
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const body = await req.json();
        const validado = nuevoProductoSchema.safeParse(body);
        if (!validado.success) {
            const primerError = validado.error.issues[0]?.message || "Datos inválidos";
            return NextResponse.json({ error: primerError }, { status: 400 });
        }

        const {
            nombre, codigo_sku, descripcion,
            material, linea, indice_refraccion,
            rango_dioptrias, esfera_desde, esfera_hasta,
            cilindro_hasta, precio_base_usd, stock_actual,
            suma_max_pos, suma_max_neg
        } = validado.data;

        const nuevoProducto = await db.productos.create({
            data: {
                nombre: sanitizeString(nombre)!,
                codigo_sku: sanitizeString(codigo_sku),
                descripcion: sanitizeString(descripcion),
                material: sanitizeString(material),
                linea: sanitizeString(linea),
                indice_refraccion: indice_refraccion !== undefined ? indice_refraccion : null,
                rango_dioptrias: sanitizeString(rango_dioptrias),
                esfera_desde: esfera_desde !== undefined ? esfera_desde : null,
                esfera_hasta: esfera_hasta !== undefined ? esfera_hasta : null,
                cilindro_hasta: cilindro_hasta !== undefined ? cilindro_hasta : null,
                precio_base_usd,
                stock_actual: stock_actual ?? 0,
                suma_max_pos: suma_max_pos !== undefined ? suma_max_pos : null,
                suma_max_neg: suma_max_neg !== undefined ? suma_max_neg : null,
            }
        });

        return NextResponse.json({ success: true, producto: nuevoProducto });
    } catch (error: any) {
        if (error?.code === "P2002") {
            return NextResponse.json({ error: "Ya existe un producto con ese código SKU" }, { status: 409 });
        }
        console.error("Error al crear producto:", error);
        return NextResponse.json({ error: "Error interno al crear el producto" }, { status: 500 });
    }
}

export async function PATCH(req: Request) {
    const admin = await verificarAdmin(req);
    if (!admin) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    try {
        const body = await req.json();
        const validado = actualizarProductoSchema.safeParse(body);
        if (!validado.success) {
            const primerError = validado.error.issues[0]?.message || "Datos inválidos";
            return NextResponse.json({ error: primerError }, { status: 400 });
        }

        const { id, ...campos } = validado.data;

        const dataUpdate: any = {};
        if (campos.nombre !== undefined) dataUpdate.nombre = sanitizeString(campos.nombre)!;
        if (campos.codigo_sku !== undefined) dataUpdate.codigo_sku = sanitizeString(campos.codigo_sku);
        if (campos.descripcion !== undefined) dataUpdate.descripcion = sanitizeString(campos.descripcion);
        if (campos.material !== undefined) dataUpdate.material = sanitizeString(campos.material);
        if (campos.linea !== undefined) dataUpdate.linea = sanitizeString(campos.linea);
        if (campos.precio_base_usd !== undefined) dataUpdate.precio_base_usd = campos.precio_base_usd;
        if (campos.stock_actual !== undefined) dataUpdate.stock_actual = campos.stock_actual;
        if (campos.esfera_desde !== undefined) dataUpdate.esfera_desde = campos.esfera_desde;
        if (campos.esfera_hasta !== undefined) dataUpdate.esfera_hasta = campos.esfera_hasta;
        if (campos.cilindro_hasta !== undefined) dataUpdate.cilindro_hasta = campos.cilindro_hasta;
        if (campos.suma_max_pos !== undefined) dataUpdate.suma_max_pos = campos.suma_max_pos;
        if (campos.suma_max_neg !== undefined) dataUpdate.suma_max_neg = campos.suma_max_neg;

        const productoActualizado = await db.productos.update({
            where: { id },
            data: dataUpdate,
        });

        return NextResponse.json({ success: true, producto: productoActualizado });
    } catch (error: any) {
        if (error?.code === "P2025") {
            return NextResponse.json({ error: "El producto no existe" }, { status: 404 });
        }
        if (error?.code === "P2002") {
            return NextResponse.json({ error: "Ya existe un producto con ese código SKU" }, { status: 409 });
        }
        console.error("Error al actualizar producto:", error);
        return NextResponse.json({ error: "Error interno al actualizar producto" }, { status: 500 });
    }
}