import { z } from "zod";

// Mensajes de error de Zod en español para todo el servidor.
z.config(z.locales.es());

export { z };

/** Nombres legibles de los campos para los mensajes genéricos de Zod. */
const ETIQUETAS: Record<string, string> = {
    esfera: "Esfera", cilindro: "Cilindro", eje: "Eje", adicion: "Adición", prisma: "Prisma",
    eje_prisma: "Base del prisma", ejePrisma: "Base del prisma", campoVisualMm: "Campo visual",
    esferaOD: "Esfera OD", cilindroOD: "Cilindro OD", ejeOD: "Eje OD", adicionOD: "Adición OD",
    prismaOD: "Prisma OD", ejePrismaOD: "Base del prisma OD", campoVisualMmOD: "Campo visual OD",
    esferaOI: "Esfera OI", cilindroOI: "Cilindro OI", ejeOI: "Eje OI", adicionOI: "Adición OI",
    prismaOI: "Prisma OI", ejePrismaOI: "Base del prisma OI", campoVisualMmOI: "Campo visual OI",
    armazonTransversal: "Medida A del armazón", armazonAltura: "Medida B del armazón",
    armazonDiagonal: "Medida ED del armazón", armazonPuente: "Medida DBL del armazón",
    cantidad: "Cantidad", items: "Productos", tratamientos: "Tratamientos", metodo_envio: "Método de envío",
    tipo_comprobante: "Comprobante", monto_ars: "Monto", email: "Email", password: "Contraseña",
    nombre: "Nombre", apellido: "Apellido", telefono: "Teléfono", descripcion: "Descripción",
    precio_base_usd: "Precio base", esfera_desde: "Esfera mínima", esfera_hasta: "Esfera máxima",
    cilindro_hasta: "Cilindro máximo", codigo_postal: "Código postal", estado: "Estado",
};

/** ¿El mensaje es el genérico del locale (sin contexto) y no uno escrito a mano en el schema? */
function esMensajeGenerico(issue: z.core.$ZodIssue): boolean {
    const generico = z.config().localeError?.(issue as Parameters<NonNullable<ReturnType<typeof z.config>["localeError"]>>[0]);
    const texto = typeof generico === "string" ? generico : generico?.message;
    return texto === issue.message;
}

/**
 * Primer mensaje de error legible de un ZodError. Los mensajes propios del schema se muestran tal cual;
 * a los genéricos del locale se les antepone el nombre legible del campo ("Esfera OD: Demasiado grande…").
 */
export function primerError(error: z.ZodError, porDefecto = "Datos inválidos"): string {
    const issue = error.issues[0];
    if (!issue) return porDefecto;
    if (!esMensajeGenerico(issue)) return issue.message;
    const campo = [...issue.path].reverse().find((p): p is string => typeof p === "string");
    return campo ? `${ETIQUETAS[campo] ?? campo}: ${issue.message}` : issue.message;
}

/** Interpreta el cuerpo JSON de la petición; devuelve undefined si no es JSON válido. */
export async function leerJson(req: Request): Promise<unknown> {
    try {
        return await req.json();
    } catch {
        return undefined;
    }
}

/** ID numérico positivo de un segmento dinámico de la URL, o null si no es válido. */
export function parsearId(valor: string | null | undefined): number | null {
    if (!valor || !/^\d+$/.test(valor)) return null;
    const id = Number(valor);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}
