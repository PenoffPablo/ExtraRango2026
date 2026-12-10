import Link from "next/link";

// Contenedor común de las páginas legales (/terminos y /privacidad)
export const ACTUALIZACION_LEGAL = "10 de diciembre de 2026";

export const CONTACTO_LEGAL = {
    domicilio: "Córdoba 270, Ciudad de Mendoza (M5500), Mendoza, Argentina",
    telefono: "+54 261 5542045",
};

export function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
    return (
        <section className="space-y-3">
            <h2 className="text-lg font-black text-[#1F4E79] tracking-tight">{titulo}</h2>
            <div className="space-y-3 text-sm text-gray-700 leading-relaxed">{children}</div>
        </section>
    );
}

export default function DocumentoLegal({ titulo, children }: { titulo: string; children: React.ReactNode }) {
    return (
        <main className="min-h-screen bg-gray-50 pt-28 pb-16 px-4">
            <article className="mx-auto max-w-3xl bg-white rounded-3xl shadow-xl border border-gray-100 p-6 md:p-10 space-y-8">
                <header className="space-y-2 border-b border-gray-100 pb-6">
                    <h1 className="text-3xl font-black text-[#1F4E79] tracking-tighter uppercase">{titulo}</h1>
                    <p className="text-xs text-gray-400 font-medium">Última actualización: {ACTUALIZACION_LEGAL}</p>
                </header>
                {children}
                <footer className="border-t border-gray-100 pt-6 text-xs text-gray-500 flex flex-wrap gap-4">
                    <Link href="/terminos" className="hover:text-[#1F4E79] underline">Términos y condiciones</Link>
                    <Link href="/privacidad" className="hover:text-[#1F4E79] underline">Política de privacidad</Link>
                    <Link href="/" className="hover:text-[#1F4E79] underline">Volver al catálogo</Link>
                </footer>
            </article>
        </main>
    );
}
