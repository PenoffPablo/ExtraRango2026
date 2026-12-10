/**
 * Lógica pura de la configuración de receta (sin React): tipos, validación campo a campo con el
 * motor óptico y armado del ítem de carrito. La usan RecetaModal y sus subcomponentes.
 */
import {
    validarEsfera,
    validarCilindro,
    validarEje,
    validarPotencia,
    validarAdicion,
    validarPrisma,
    validarCampoVisual,
    precioTratamientoUsd,
    type LimitesCristal,
    type PrescripcionOjo,
} from "@/lib/optical-engine";
import type { ItemCarrito } from "@/lib/carrito";

export type ProductoReceta = {
    id: number;
    nombre: string;
    material: string | null;
    linea: string | null;
    esfera_desde: string | null;
    esfera_hasta: string | null;
    cilindro_hasta: string | null;
    precio_base_usd: string;
    precio_ars?: string;
    suma_max_pos?: string | number | null;
    suma_max_neg?: string | number | null;
};

export type TratamientoReceta = {
    id: number;
    codigo: string;
    nombre: string;
    categoria: string | null;
    precio_usd: number;
};

export type OjoSeleccion = "DERECHO" | "IZQUIERDO" | "AMBOS";

/** Valores de un ojo tal como los escribe el usuario. */
export interface CamposOjo {
    esfera: string;
    cilindro: string;
    eje: string;
    adicion: string;
    prisma: string;
    ejePrisma: string;
    campoMm: string;
}

export const OJO_VACIO: CamposOjo = { esfera: "", cilindro: "", eje: "", adicion: "", prisma: "", ejePrisma: "", campoMm: "" };

export interface MedidasArmazonTexto {
    transversal: string;
    altura: string;
    diagonal: string;
    puente: string;
}

export const ARMAZON_VACIO: MedidasArmazonTexto = { transversal: "", altura: "", diagonal: "", puente: "" };

/** "" → null; texto no numérico → NaN (el motor lo rechaza como no finito). */
export const numeroONull = (v: string): number | null => (v.trim() === "" ? null : Number(v));

export const formatoArs = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 0 });
export const conSigno = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
/** Acepta coma decimal: "1,25" → "1.25". */
export const normalizar = (v: string) => v.replace(",", ".");

export interface ErroresOjo {
    esfera: string | null;
    cilindro: string | null;
    eje: string | null;
    potencia: string | null;
    adicion: string | null;
    prisma: string | null;
    campoMm: string | null;
    completo: boolean;
}

/** Validación campo a campo con el mismo motor que usa el servidor. */
export function validarOjo(campos: CamposOjo, producto: LimitesCristal, requiereAdicion: boolean, nombreProducto: string): ErroresOjo {
    const esf = numeroONull(campos.esfera);
    const cil = numeroONull(campos.cilindro);
    const noNumero = (n: number | null) => n !== null && !Number.isFinite(n) ? "Ingresá un número válido." : null;

    const esfera = noNumero(esf) ?? (esf !== null ? validarEsfera(esf, producto) : null);
    const cilindro = noNumero(cil) ?? (cil !== null ? validarCilindro(cil, producto) : null);
    const eje = noNumero(numeroONull(campos.eje)) ?? validarEje(numeroONull(campos.eje), cil !== null && Number.isFinite(cil) ? cil : null);
    const potencia = esf !== null && cil !== null && Number.isFinite(esf) && Number.isFinite(cil) ? validarPotencia(esf, cil, producto) : null;
    const adicion = requiereAdicion ? validarAdicion(numeroONull(campos.adicion), producto) : null;
    const prisma = noNumero(numeroONull(campos.prisma)) ?? noNumero(numeroONull(campos.ejePrisma)) ?? validarPrisma(numeroONull(campos.prisma), numeroONull(campos.ejePrisma));
    const campoMm = noNumero(numeroONull(campos.campoMm)) ?? validarCampoVisual(numeroONull(campos.campoMm), nombreProducto);

    const completo = esf !== null && cil !== null &&
        !esfera && !cilindro && !eje && !potencia && !adicion && !prisma && !campoMm;
    return { esfera, cilindro, eje, potencia, adicion, prisma, campoMm, completo };
}

export function prescripcion(campos: CamposOjo, requiereAdicion: boolean): PrescripcionOjo {
    return {
        esfera: numeroONull(campos.esfera),
        cilindro: numeroONull(campos.cilindro),
        eje: numeroONull(campos.eje),
        adicion: requiereAdicion ? numeroONull(campos.adicion) : null,
        prisma: numeroONull(campos.prisma),
        eje_prisma: numeroONull(campos.ejePrisma),
    };
}

/**
 * Arma el ítem del carrito. Los precios son solo para mostrar el carrito:
 * el servidor recalcula todo al confirmar el pedido.
 */
export function armarItemCarrito(params: {
    producto: ProductoReceta;
    ojo: OjoSeleccion;
    unico: CamposOjo;
    od: CamposOjo;
    oi: CamposOjo;
    requiereAdicion: boolean;
    armazon: MedidasArmazonTexto | null;
    tratamientos: TratamientoReceta[];
    idUnico: string;
}): ItemCarrito {
    const { producto, ojo, unico, od, oi, requiereAdicion, armazon, tratamientos, idUnico } = params;
    const precioBaseUsd = Number(producto.precio_base_usd);
    const totalTratamientosUsd = tratamientos.reduce((acc, t) => acc + precioTratamientoUsd(t), 0);
    const unitPriceUsd = (precioBaseUsd + totalTratamientosUsd) / 2;
    const base = {
        cartItemId: `${producto.id}_${idUnico}`,
        productoId: producto.id,
        nombre: producto.nombre,
        material: producto.material,
        linea: producto.linea,
        precioBaseUsd: precioBaseUsd / 2,
        armazonTransversal: armazon ? numeroONull(armazon.transversal) : null,
        armazonAltura: armazon ? numeroONull(armazon.altura) : null,
        armazonDiagonal: armazon ? numeroONull(armazon.diagonal) : null,
        armazonPuente: armazon ? numeroONull(armazon.puente) : null,
        tratamientos: tratamientos.map(t => ({ id: t.id, nombre: t.nombre, precio_usd: precioTratamientoUsd(t) / 2 })),
        totalTratamientosUsd: totalTratamientosUsd / 2,
        precioUnitarioUsd: unitPriceUsd,
    };

    if (ojo === "AMBOS") {
        const rxOd = prescripcion(od, requiereAdicion);
        const rxOi = prescripcion(oi, requiereAdicion);
        return {
            ...base,
            ojo: "AMBOS",
            cantidad: 2,
            esferaOD: rxOd.esfera, cilindroOD: rxOd.cilindro, ejeOD: rxOd.eje, adicionOD: rxOd.adicion,
            prismaOD: rxOd.prisma, ejePrismaOD: rxOd.eje_prisma, campoVisualMmOD: numeroONull(od.campoMm),
            esferaOI: rxOi.esfera, cilindroOI: rxOi.cilindro, ejeOI: rxOi.eje, adicionOI: rxOi.adicion,
            prismaOI: rxOi.prisma, ejePrismaOI: rxOi.eje_prisma, campoVisualMmOI: numeroONull(oi.campoMm),
            esfera: null, cilindro: null, eje: null, adicion: null,
            totalUsd: unitPriceUsd * 2,
        };
    }
    const rx = prescripcion(unico, requiereAdicion);
    return {
        ...base,
        ojo,
        cantidad: 1,
        esfera: rx.esfera, cilindro: rx.cilindro, eje: rx.eje, adicion: rx.adicion,
        prisma: rx.prisma, ejePrisma: rx.eje_prisma, campoVisualMm: numeroONull(unico.campoMm),
        totalUsd: unitPriceUsd,
    };
}
