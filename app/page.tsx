import Hero from "@/components/Hero";
import productService from "@/services/productService";
import { getDollarRate } from "@/lib/getDollar";

export const revalidate = 3600;

type ProductoBd = Awaited<ReturnType<typeof productService.getAllRaw>>[number];

/** Decimal de Prisma → string para el cliente, conservando el 0. */
const aTexto = (valor: { toString(): string } | null | undefined) =>
    valor === null || valor === undefined ? null : valor.toString();

function serializar(p: ProductoBd, tasaDolar: number | null) {
    const precioUsd = Number(p.precio_base_usd);
    return {
        ...p,
        precio_base_usd: p.precio_base_usd.toString(),
        // Sin cotización válida no se muestra precio en pesos ("Consultar") y no se puede comprar
        precio_ars: tasaDolar
            ? Math.round(precioUsd * tasaDolar).toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })
            : undefined,
        indice_refraccion: aTexto(p.indice_refraccion),
        esfera_desde: aTexto(p.esfera_desde),
        esfera_hasta: aTexto(p.esfera_hasta),
        cilindro_hasta: aTexto(p.cilindro_hasta),
        suma_max_pos: aTexto(p.suma_max_pos),
        suma_max_neg: aTexto(p.suma_max_neg),
    };
}

async function cargarCatalogo() {
    try {
        const [productosRaw, tasaDolar] = await Promise.all([productService.getAllRaw(), getDollarRate()]);
        return productosRaw.map(p => serializar(p, tasaDolar));
    } catch (error) {
        console.error("Error crítico al cargar el catálogo:", error);
        return null;
    }
}

export default async function Home() {
    const productos = await cargarCatalogo();

    if (!productos) {
        return <main className="pt-32 text-center text-gray-500">No pudimos cargar el catálogo. Intentá nuevamente en unos minutos.</main>;
    }

    return (
        <main className="bg-white min-h-screen selection:bg-[#00D1C1]/30">
            <Hero productos={productos} />
        </main>
    );
}
