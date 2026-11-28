/**
 * Motor Óptico Unificado de ExtraRango (Core Domain Engine)
 * Contiene todas las fórmulas de prescripción, límites físicos, transposiciones,
 * matrices de compatibilidad de tratamientos y cálculo de precios compartidas entre
 * frontend (UX) y backend (seguridad). Todas las funciones son puras.
 */

export interface LimitesCristal {
    id?: number;
    nombre?: string | null;
    linea?: string | null;
    material?: string | null;
    esfera_desde?: number | string | null;
    esfera_hasta?: number | string | null;
    cilindro_hasta?: number | string | null;
    suma_max_pos?: number | string | null;
    suma_max_neg?: number | string | null;
    precio_base_usd?: number | string | null;
}

export interface TratamientoItem {
    id: number;
    codigo: string;
    nombre: string;
    categoria?: string | null;
    precio_usd: number | string;
    estado?: boolean | null;
}

export interface PrescripcionOjo {
    esfera?: number | null;
    cilindro?: number | null;
    eje?: number | null;
    adicion?: number | null;
    prisma?: number | null;
    eje_prisma?: number | null;
}

export interface ResultadoValidacion {
    valido: boolean;
    error?: string;
}

/** Tolerancia para comparaciones de dioptrías (errores de coma flotante). */
const TOLERANCIA = 0.001;
export const PRISMA_MAXIMO = 20;
export const ADICION_MINIMA = 0.75;
export const ADICION_MAXIMA = 3.5;

/** Códigos de tratamiento que se cotizan a pedido (no suman precio automático). */
export const CODIGOS_A_CONSULTAR = ["REC-SPORTDESING", "REC-SPORTDESIGN", "REC-SPORT-DESIGN"] as const;

// ─────────────────────────────────────────────────────────────
// Utilidades numéricas
// ─────────────────────────────────────────────────────────────

/** Redondeo comercial a `decimales` (por defecto 2), estable frente a errores binarios. */
export function redondear(valor: number, decimales: number = 2): number {
    const factor = 10 ** decimales;
    return Math.round((valor + Number.EPSILON) * factor) / factor;
}

function aNumeroONull(valor: number | string | null | undefined): number | null {
    if (valor === null || valor === undefined || valor === "") return null;
    const n = Number(valor);
    return Number.isFinite(n) ? n : null;
}

function presente(valor: number | null | undefined): valor is number {
    return valor !== null && valor !== undefined;
}

function conSigno(n: number): string {
    return `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
}

// ─────────────────────────────────────────────────────────────
// Fórmulas ópticas
// ─────────────────────────────────────────────────────────────

/** Potencia meridional combinada (Esfera + Cilindro). */
export function calcularPotenciaMeridional(esfera: number, cilindro: number): number {
    return redondear(Number(esfera) + Number(cilindro));
}

export interface PrescripcionTranspuesta {
    esfera: number;
    cilindro: number;
    eje: number;
}

/**
 * Transposición esferocilíndrica:
 * Nueva Esfera = Esfera + Cilindro · Nuevo Cilindro = -Cilindro · Nuevo Eje = Eje ± 90° (1° a 180°)
 */
export function transponerPrescripcion(esfera: number, cilindro: number, eje: number = 0): PrescripcionTranspuesta {
    const nuevaEsfera = redondear(Number(esfera) + Number(cilindro));
    const nuevoCilindro = redondear(-Number(cilindro));

    let nuevoEje = (Number(eje) || 0) + 90;
    if (nuevoEje > 180) nuevoEje -= 180;
    if (nuevoEje <= 0) nuevoEje += 180;

    return { esfera: nuevaEsfera, cilindro: nuevoCilindro, eje: Math.round(nuevoEje) };
}

/** Las líneas Bifocal, Multifocal y Ocupacional requieren adición (ADD). */
export function requiereAdicion(linea?: string | null): boolean {
    if (!linea) return false;
    const l = linea.toLowerCase();
    return l.includes("bifocal") || l.includes("multifocal") || l.includes("ocupacional");
}

/** Rango estándar de adición: +0.75 a +3.50. */
export function validarRangoAdicion(adicion: number): boolean {
    return Number.isFinite(adicion) && adicion >= ADICION_MINIMA && adicion <= ADICION_MAXIMA;
}

/** El cilindro se considera presente (y exige eje) si es distinto de 0. */
export function cilindroRequiereEje(cilindro: number | null | undefined): boolean {
    return presente(cilindro) && Number.isFinite(Number(cilindro)) && Math.abs(Number(cilindro)) > TOLERANCIA;
}

// ─────────────────────────────────────────────────────────────
// Validadores por campo (devuelven el mensaje de error o null)
// ─────────────────────────────────────────────────────────────

/** Un cristal sin rangos configurados no se puede vender (fail-closed). */
export function validarRangosConfigurados(limites: LimitesCristal): string | null {
    const faltantes = [
        aNumeroONull(limites.esfera_desde) === null ? "esfera mínima" : null,
        aNumeroONull(limites.esfera_hasta) === null ? "esfera máxima" : null,
        aNumeroONull(limites.cilindro_hasta) === null ? "cilindro máximo" : null,
    ].filter(Boolean);
    if (faltantes.length === 0) return null;
    return `El cristal "${limites.nombre || "seleccionado"}" no tiene configurado su rango (${faltantes.join(", ")}). Consultá con ExtraRango.`;
}

export function validarEsfera(esfera: number, limites: LimitesCristal): string | null {
    const nombre = limites.nombre || "cristal";
    const desde = aNumeroONull(limites.esfera_desde);
    const hasta = aNumeroONull(limites.esfera_hasta);
    if (desde !== null && esfera < desde) {
        return `La esfera (${esfera.toFixed(2)}) para "${nombre}" está por debajo del límite mínimo permitido (${conSigno(desde)}).`;
    }
    if (hasta !== null && esfera > hasta) {
        return `La esfera (${esfera.toFixed(2)}) para "${nombre}" excede el límite máximo permitido (${conSigno(hasta)}).`;
    }
    return null;
}

export function validarCilindro(cilindro: number, limites: LimitesCristal): string | null {
    const maximo = aNumeroONull(limites.cilindro_hasta);
    if (maximo !== null && Math.abs(cilindro) > Math.abs(maximo) + TOLERANCIA) {
        return `El cilindro (${cilindro.toFixed(2)}) para "${limites.nombre || "cristal"}" supera el límite físico permitido (±${Math.abs(maximo).toFixed(2)}).`;
    }
    return null;
}

/** El eje es obligatorio cuando hay cilindro; debe ser un entero entre 0° y 180°. */
export function validarEje(eje: number | null | undefined, cilindro: number | null | undefined): string | null {
    if (!presente(eje)) {
        return cilindroRequiereEje(cilindro) ? "El eje es obligatorio cuando la receta tiene cilindro." : null;
    }
    if (!Number.isInteger(eje) || eje < 0 || eje > 180) {
        return `El eje (${eje}°) debe ser un número entero entre 0° y 180°.`;
    }
    return null;
}

/** Potencia meridional contra suma_max_*; si faltan, se usa el rango de esfera. */
export function validarPotencia(esfera: number, cilindro: number, limites: LimitesCristal): string | null {
    const nombre = limites.nombre || "cristal";
    const suma = calcularPotenciaMeridional(esfera, cilindro);
    const maxPos = aNumeroONull(limites.suma_max_pos) ?? aNumeroONull(limites.esfera_hasta);
    const maxNeg = aNumeroONull(limites.suma_max_neg) ?? aNumeroONull(limites.esfera_desde);

    if (maxPos !== null && suma > maxPos + TOLERANCIA) {
        return `La potencia combinada ESF+CIL (${conSigno(suma)}) para "${nombre}" excede el límite máximo (${conSigno(maxPos)}).`;
    }
    if (maxNeg !== null && suma < maxNeg - TOLERANCIA) {
        return `La potencia combinada ESF+CIL (${suma.toFixed(2)}) para "${nombre}" está por debajo del límite mínimo (${maxNeg.toFixed(2)}).`;
    }
    return null;
}

export function validarAdicion(adicion: number | null | undefined, limites: LimitesCristal): string | null {
    if (!requiereAdicion(limites.linea)) return null;
    const nombre = limites.nombre || "cristal";
    if (!presente(adicion) || !Number.isFinite(Number(adicion))) {
        return `El cristal "${nombre}" (${limites.linea}) requiere obligatoriamente adición (ADD).`;
    }
    if (!validarRangoAdicion(Number(adicion))) {
        return `La adición (${Number(adicion).toFixed(2)}) para "${nombre}" debe estar entre +0.75 y +3.50.`;
    }
    return null;
}

export function validarPrisma(prisma: number | null | undefined, ejePrisma: number | null | undefined): string | null {
    if (presente(prisma) && (prisma < 0 || prisma > PRISMA_MAXIMO)) {
        return `El prisma (${prisma}Δ) debe estar entre 0Δ y ${PRISMA_MAXIMO}Δ.`;
    }
    if (presente(ejePrisma) && (!Number.isInteger(ejePrisma) || ejePrisma < 0 || ejePrisma > 360)) {
        return `La base del prisma (${ejePrisma}°) debe ser un número entero entre 0° y 360°.`;
    }
    return null;
}

/**
 * Valida la prescripción óptica completa de un ojo contra los límites físicos del cristal.
 * Es la regla que aplica el servidor; la UI la usa campo a campo con los validadores de arriba.
 */
export function validarPrescripcionOjo(rx: PrescripcionOjo, limites: LimitesCristal): ResultadoValidacion {
    const camposNumericos = [
        ["esfera", "la esfera"],
        ["cilindro", "el cilindro"],
        ["eje", "el eje"],
        ["adicion", "la adición"],
        ["prisma", "el prisma"],
        ["eje_prisma", "el eje del prisma"],
    ] as const;

    for (const [campo, etiqueta] of camposNumericos) {
        const valor = rx[campo];
        if (presente(valor) && !Number.isFinite(Number(valor))) {
            return { valido: false, error: `El valor de ${etiqueta} debe ser un número finito.` };
        }
    }

    const esfera = presente(rx.esfera) ? Number(rx.esfera) : null;
    const cilindro = presente(rx.cilindro) ? Number(rx.cilindro) : null;

    const error =
        validarRangosConfigurados(limites) ??
        (esfera !== null ? validarEsfera(esfera, limites) : null) ??
        (cilindro !== null ? validarCilindro(cilindro, limites) : null) ??
        validarEje(presente(rx.eje) ? Number(rx.eje) : null, cilindro) ??
        (esfera !== null && cilindro !== null ? validarPotencia(esfera, cilindro, limites) : null) ??
        validarAdicion(rx.adicion, limites) ??
        validarPrisma(presente(rx.prisma) ? Number(rx.prisma) : null, presente(rx.eje_prisma) ? Number(rx.eje_prisma) : null);

    return error ? { valido: false, error } : { valido: true };
}

// ─────────────────────────────────────────────────────────────
// Baja Visión: campo visual (mm)
// ─────────────────────────────────────────────────────────────

export interface RangoCampoVisual {
    min: number;
    max: number;
}

/** Los cristales de Baja Visión (lenticular / sajonia) admiten campo visual en mm. */
export function rangoCampoVisual(nombreProducto?: string | null): RangoCampoVisual | null {
    const n = (nombreProducto || "").toLowerCase();
    if (n.includes("lenticular")) return { min: 20, max: 24 };
    if (n.includes("sajonia")) return { min: 24, max: 26 };
    return null;
}

export function validarCampoVisual(valor: number | null | undefined, nombreProducto?: string | null): string | null {
    if (!presente(valor)) return null;
    const rango = rangoCampoVisual(nombreProducto);
    if (!rango) return "Este cristal no admite campo visual (mm).";
    if (!Number.isFinite(valor) || valor < rango.min || valor > rango.max) {
        return `El campo visual debe estar entre ${rango.min} y ${rango.max} mm.`;
    }
    return null;
}

// ─────────────────────────────────────────────────────────────
// Tratamientos
// ─────────────────────────────────────────────────────────────

const REGEX_INCLUYE_AR = /\b(ar|antirreflex|antirreflejo)\b/i;
const REGEX_ES_BLUE = /\bblue(?:\s*-?\s*cut)?\b/i;

/** Tratamientos que se cotizan manualmente ("A CONSULTAR"): nunca suman precio automático. */
export function esTratamientoAConsultar(tratamiento: Pick<TratamientoItem, "codigo" | "nombre">): boolean {
    const codigo = (tratamiento.codigo || "").toUpperCase();
    if ((CODIGOS_A_CONSULTAR as readonly string[]).includes(codigo)) return true;
    return /sport\s*-?\s*desi(?:g|n)/i.test(tratamiento.nombre || "");
}

/** Precio por PAR del tratamiento que efectivamente se cobra (0 si es "A CONSULTAR"). */
export function precioTratamientoUsd(tratamiento: Pick<TratamientoItem, "codigo" | "nombre" | "precio_usd">): number {
    if (esTratamientoAConsultar(tratamiento)) return 0;
    const precio = Number(tratamiento.precio_usd);
    return Number.isFinite(precio) && precio > 0 ? precio : 0;
}

/** Matriz de compatibilidad de tratamientos según material, línea y nombre del cristal. */
export function esTratamientoCompatible(producto: LimitesCristal, tratamiento: TratamientoItem): boolean {
    const linea = (producto.linea || "").toLowerCase();
    const nombre = producto.nombre || "";
    const nombreLower = nombre.toLowerCase();
    const material = (producto.material || "").toLowerCase();
    const categoria = tratamiento.categoria || "";
    const isStock = linea.includes("stock");
    const esSolar = linea.includes("solar") || material.includes("solar") || material.includes("polarizado");

    // 1. Recargos de Tallado/Técnico: incompatibles con stock
    if ((categoria === "Recargo Tallado" || categoria === "Recargo Técnico") && isStock) return false;

    // 2. ANTIPARRAS: solo con Policarbonato de laboratorio
    if (tratamiento.codigo === "REC-ANTIPARRAS") {
        if (isStock) return false;
        if (!material.includes("poly") && !material.includes("policarbonato")) return false;
    }

    // 3. Antirreflejo: ocultar si el cristal ya lo incluye de fábrica
    if (categoria === "Antirreflejo" && REGEX_INCLUYE_AR.test(nombre)) return false;

    // 4. Blue Cut: ocultar si el cristal ya es línea Blue
    if (categoria === "Protección" && REGEX_ES_BLUE.test(nombre)) return false;

    // 5. Color / Polarizado: ocultar en lentes solares/polarizados o ya coloreados
    if (categoria === "Color" || categoria === "Polarizado") {
        if (esSolar) return false;
        if (nombreLower.includes("gris") || nombreLower.includes("sepia")) return false;
    }

    // 6. Máscaras de Buceo: no se ofrecen en el configurador de receta
    if (tratamiento.codigo === "REC-MASCARA-BUCEO") return false;

    return true;
}

export type ResultadoSeleccionTratamientos =
    | { valido: true; tratamientos: TratamientoItem[] }
    | { valido: false; error: string };

/**
 * Valida la selección de tratamientos de un cristal contra el catálogo:
 * sin duplicados, existentes, activos, compatibles y como máximo uno por categoría.
 */
export function validarSeleccionTratamientos(
    producto: LimitesCristal,
    idsSeleccionados: number[],
    catalogo: TratamientoItem[]
): ResultadoSeleccionTratamientos {
    if (new Set(idsSeleccionados).size !== idsSeleccionados.length) {
        return { valido: false, error: "Hay tratamientos repetidos en la selección." };
    }

    const porId = new Map(catalogo.map(t => [t.id, t]));
    const elegidos: TratamientoItem[] = [];
    const categoriasUsadas = new Map<string, string>();

    for (const id of idsSeleccionados) {
        const t = porId.get(id);
        if (!t || t.estado === false) {
            return { valido: false, error: `El tratamiento #${id} no existe o ya no está disponible.` };
        }
        if (!esTratamientoCompatible(producto, t)) {
            return { valido: false, error: `El tratamiento "${t.nombre || t.codigo}" no es compatible con "${producto.nombre || "el cristal"}".` };
        }
        const categoria = t.categoria ?? "Otros";
        const previo = categoriasUsadas.get(categoria);
        if (previo) {
            return { valido: false, error: `Solo se puede elegir un tratamiento de la categoría "${categoria}" ("${previo}" y "${t.nombre || t.codigo}").` };
        }
        categoriasUsadas.set(categoria, t.nombre || t.codigo);
        elegidos.push(t);
    }

    return { valido: true, tratamientos: elegidos };
}

// ─────────────────────────────────────────────────────────────
// Precios
// ─────────────────────────────────────────────────────────────

function exigirCotizacion(cotizacionDolar: number) {
    if (!Number.isFinite(cotizacionDolar) || cotizacionDolar <= 0) {
        throw new Error("Cotización del dólar inválida: no se pueden calcular precios.");
    }
}

/**
 * Importes de un cristal para la UI: precio por PAR de base + tratamientos; un solo ojo = 50%.
 */
export function calcularPreciosCristal(
    precioBaseParUsd: number,
    tratamientosParUsd: number,
    esPar: boolean,
    cotizacionDolar: number
) {
    exigirCotizacion(cotizacionDolar);
    const multiplicador = esPar ? 1 : 0.5;
    const precioUnitarioUsd = (precioBaseParUsd + tratamientosParUsd) / 2;
    const totalUsd = (precioBaseParUsd + tratamientosParUsd) * multiplicador;

    return {
        precioUnitarioUsd,
        subtotalUsd: totalUsd,
        totalUsd,
        totalArs: redondear(totalUsd * cotizacionDolar),
    };
}

/**
 * Importes de una línea de pedido (un ojo) para persistir: el unitario es par/2 y `cantidad`
 * son cristales. USD se guarda con 4 decimales; ARS se redondea a 2.
 */
export function calcularDetalleOjo(
    precioBaseParUsd: number,
    tratamientosParUsd: number,
    cantidad: number,
    cotizacionDolar: number
) {
    exigirCotizacion(cotizacionDolar);
    const precioUnitarioUsd = (precioBaseParUsd + tratamientosParUsd) / 2;
    const subtotalUsd = precioUnitarioUsd * cantidad;

    return {
        precioUnitarioUsd: redondear(precioUnitarioUsd, 4),
        subtotalUsd: redondear(subtotalUsd, 4),
        precioUnitarioArs: redondear(precioUnitarioUsd * cotizacionDolar),
        subtotalArs: redondear(subtotalUsd * cotizacionDolar),
    };
}
