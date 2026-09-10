/**
 * Motor Óptico Unificado de ExtraRango (Core Domain Engine)
 * Contiene todas las fórmulas de prescripción, límites físicos, transposiciones
 * y matrices de compatibilidad de tratamientos compartidas entre frontend y backend.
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
    stock_actual?: number | null;
    precio_base_usd?: number | string | null;
}

export interface TratamientoItem {
    id: number;
    codigo: string;
    nombre: string;
    categoria?: string | null;
    precio_usd: number;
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

/**
 * Calcula la Potencia Meridional combinada (Esfera + Cilindro)
 */
export function calcularPotenciaMeridional(esfera: number, cilindro: number): number {
    return Math.round((Number(esfera) + Number(cilindro)) * 100) / 100;
}

export interface PrescripcionTranspuesta {
    esfera: number;
    cilindro: number;
    eje: number;
}

/**
 * Realiza la Transposición Esferocilíndrica de una receta:
 * Nueva Esfera = Esfera + Cilindro
 * Nuevo Cilindro = -Cilindro
 * Nuevo Eje = Eje ± 90° (en rango 1° a 180°)
 */
export function transponerPrescripcion(
    esfera: number,
    cilindro: number,
    eje: number = 0
): PrescripcionTranspuesta {
    const nuevaEsfera = Math.round((Number(esfera) + Number(cilindro)) * 100) / 100;
    const nuevoCilindro = Math.round(-Number(cilindro) * 100) / 100;
    
    let nuevoEje = (Number(eje) || 0) + 90;
    if (nuevoEje > 180) nuevoEje -= 180;
    if (nuevoEje <= 0) nuevoEje += 180;

    return {
        esfera: nuevaEsfera,
        cilindro: nuevoCilindro,
        eje: Math.round(nuevoEje)
    };
}

/**
 * Determina si un producto requiere obligatoriamente valor de adición (ADD)
 */
export function requiereAdicion(linea?: string | null): boolean {
    if (!linea) return false;
    const l = linea.toLowerCase();
    return l.includes("bifocal") || l.includes("multifocal") || l.includes("ocupacional");
}

/**
 * Valida si el valor de adición se encuentra en el rango estándar (+0.75 a +3.50)
 */
export function validarRangoAdicion(adicion: number): boolean {
    return adicion >= 0.75 && adicion <= 3.50;
}

/**
 * Valida la prescripción óptica completa de un ojo contra los límites físicos del cristal
 */
export function validarPrescripcionOjo(
    rx: PrescripcionOjo,
    limites: LimitesCristal
): ResultadoValidacion {
    const nombreProd = limites.nombre || "cristal";

    // 1. Validación de Esfera (SPH)
    if (rx.esfera !== null && rx.esfera !== undefined) {
        const esf = Number(rx.esfera);
        const desde = limites.esfera_desde !== null && limites.esfera_desde !== undefined ? Number(limites.esfera_desde) : null;
        const hasta = limites.esfera_hasta !== null && limites.esfera_hasta !== undefined ? Number(limites.esfera_hasta) : null;

        if (desde !== null && esf < desde) {
            return {
                valido: false,
                error: `La esfera (${esf.toFixed(2)}) para "${nombreProd}" está por debajo del límite mínimo permitido (${desde >= 0 ? '+' : ''}${desde.toFixed(2)}).`
            };
        }
        if (hasta !== null && esf > hasta) {
            return {
                valido: false,
                error: `La esfera (${esf.toFixed(2)}) para "${nombreProd}" excede el límite máximo permitido (+${hasta.toFixed(2)}).`
            };
        }
    }

    // 2. Validación de Cilindro (CYL)
    if (rx.cilindro !== null && rx.cilindro !== undefined) {
        const cil = Number(rx.cilindro);
        const maxCil = limites.cilindro_hasta !== null && limites.cilindro_hasta !== undefined ? Math.abs(Number(limites.cilindro_hasta)) : null;

        if (maxCil !== null && Math.abs(cil) > (maxCil + 0.001)) {
            return {
                valido: false,
                error: `El cilindro (${cil.toFixed(2)}) para "${nombreProd}" supera el límite físico permitido (±${maxCil.toFixed(2)}).`
            };
        }
    }

    // 3. Validación de Eje (AXIS)
    if (rx.eje !== null && rx.eje !== undefined) {
        const eje = Number(rx.eje);
        if (eje < 0 || eje > 180) {
            return {
                valido: false,
                error: `El eje (${eje}°) debe encontrarse entre 0° y 180°.`
            };
        }
    }

    // 4. Validación de Potencia Meridional (ESF + CIL)
    if (rx.esfera !== null && rx.esfera !== undefined && rx.cilindro !== null && rx.cilindro !== undefined) {
        const suma = calcularPotenciaMeridional(Number(rx.esfera), Number(rx.cilindro));
        const maxPos = limites.suma_max_pos !== null && limites.suma_max_pos !== undefined
            ? Number(limites.suma_max_pos)
            : (limites.esfera_hasta !== null && limites.esfera_hasta !== undefined ? Number(limites.esfera_hasta) : null);
        const maxNeg = limites.suma_max_neg !== null && limites.suma_max_neg !== undefined
            ? Number(limites.suma_max_neg)
            : (limites.esfera_desde !== null && limites.esfera_desde !== undefined ? Number(limites.esfera_desde) : null);

        if (maxPos !== null && suma > (maxPos + 0.001)) {
            return {
                valido: false,
                error: `La potencia combinada ESF+CIL (+${suma.toFixed(2)}) para "${nombreProd}" excede el límite máximo (+${maxPos.toFixed(2)}).`
            };
        }
        if (maxNeg !== null && suma < (maxNeg - 0.001)) {
            return {
                valido: false,
                error: `La potencia combinada ESF+CIL (${suma.toFixed(2)}) para "${nombreProd}" está por debajo del límite mínimo (${maxNeg.toFixed(2)}).`
            };
        }
    }

    // 5. Validación de Adición (ADD)
    if (requiereAdicion(limites.linea)) {
        if (rx.adicion === null || rx.adicion === undefined || isNaN(Number(rx.adicion))) {
            return {
                valido: false,
                error: `El cristal "${nombreProd}" (${limites.linea}) requiere obligatoriamente adición (ADD).`
            };
        }
        const add = Number(rx.adicion);
        if (!validarRangoAdicion(add)) {
            return {
                valido: false,
                error: `La adición (${add.toFixed(2)}) para "${nombreProd}" debe estar entre +0.75 y +3.50.`
            };
        }
    }

    return { valido: true };
}

/**
 * Matriz de compatibilidad de tratamientos según material, línea y nombre del cristal
 */
export function esTratamientoCompatible(
    producto: LimitesCristal,
    tratamiento: TratamientoItem
): boolean {
    const linea = (producto.linea || "").toLowerCase();
    const nombre = (producto.nombre || "").toLowerCase();
    const material = (producto.material || "").toLowerCase();
    const isStock = linea.includes("stock");

    // 1. Recargos de Tallado/Técnico: incompatibles con stock
    if (tratamiento.categoria === "Recargo Tallado" || tratamiento.categoria === "Recargo Técnico") {
        if (isStock) return false;
    }

    // 2. ANTIPARRAS: Solo con Poly de Laboratorio
    if (tratamiento.codigo === "REC-ANTIPARRAS") {
        if (isStock) return false;
        if (!material.includes("poly") && !material.includes("policarbonato")) return false;
    }

    // 3. Antirreflejo: Ocultar si el cristal ya lo incluye de fábrica
    if (tratamiento.categoria === "Antirreflejo") {
        if (nombre.includes("antirreflex") || nombre.includes(" ar ") || nombre.endsWith(" ar")) return false;
    }

    // 4. Blue Cut: Ocultar si el cristal ya es línea Blue
    if (tratamiento.categoria === "Protección") {
        if (nombre.includes("blue")) return false;
    }

    // 5. Color: Ocultar en lentes solares/polarizados que ya tienen color
    if (tratamiento.categoria === "Color") {
        if (linea.includes("solar") || material.includes("solar") || material.includes("polarizado")) return false;
        if (nombre.includes("gris") || nombre.includes("sepia")) return false;
    }

    // 6. Máscaras de Buceo: No mostrar en el configurador de receta
    if (tratamiento.codigo === "REC-MASCARA-BUCEO") return false;

    return true;
}

/**
 * Calcula los importes financieros unitarios y totales en USD y ARS
 */
export function calcularPreciosCristal(
    precioBaseParUsd: number,
    tratamientosParUsd: number,
    esPar: boolean,
    cotizacionDolar: number
) {
    const multiplicador = esPar ? 1 : 0.5;
    const precioBaseUnitarioUsd = precioBaseParUsd / 2;
    const tratamientosUnitarioUsd = tratamientosParUsd / 2;
    const precioUnitarioTotalUsd = precioBaseUnitarioUsd + tratamientosUnitarioUsd;

    const totalUsd = (precioBaseParUsd + tratamientosParUsd) * multiplicador;
    const totalArs = Math.round(totalUsd * cotizacionDolar * 100) / 100;

    return {
        precioUnitarioUsd: precioUnitarioTotalUsd,
        subtotalUsd: totalUsd,
        totalUsd,
        totalArs,
    };
}
