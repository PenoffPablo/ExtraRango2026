import { z } from "@/lib/validacion";

/** Tamaño de página por defecto y máximo de los listados del admin. */
export const POR_PAGINA_DEFECTO = 25;
export const POR_PAGINA_MAXIMO = 100;

const paginacionSchema = z.object({
    pagina: z.coerce.number().int().min(1).max(100_000).catch(1),
    por_pagina: z.coerce.number().int().min(1).max(POR_PAGINA_MAXIMO).catch(POR_PAGINA_DEFECTO),
});

export interface Paginacion {
    pagina: number;
    porPagina: number;
    skip: number;
}

/** Lee `?pagina=` y `?por_pagina=` de la URL. Valores inválidos o fuera de rango usan los de por defecto. */
export function leerPaginacion(params: URLSearchParams): Paginacion {
    const { pagina, por_pagina } = paginacionSchema.parse({
        pagina: params.get("pagina") ?? undefined,
        por_pagina: params.get("por_pagina") ?? undefined,
    });
    return { pagina, porPagina: por_pagina, skip: (pagina - 1) * por_pagina };
}

/** Respuesta común de un listado paginado. */
export interface RespuestaPaginada<T> {
    items: T[];
    total: number;
    pagina: number;
    por_pagina: number;
    paginas: number;
}

export function respuestaPaginada<T>(items: T[], total: number, p: Paginacion): RespuestaPaginada<T> {
    return { items, total, pagina: p.pagina, por_pagina: p.porPagina, paginas: Math.max(1, Math.ceil(total / p.porPagina)) };
}

/** Texto de búsqueda (`?q=`), recortado; null si está vacío. */
export function leerBusqueda(params: URLSearchParams): string | null {
    const q = (params.get("q") ?? "").trim().slice(0, 100);
    return q === "" ? null : q;
}
