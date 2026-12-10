"use client";

import { calcularPotenciaMeridional, rangoCampoVisual, transponerPrescripcion } from "@/lib/optical-engine";
import { conSigno, normalizar, numeroONull, type CamposOjo, type ErroresOjo, type ProductoReceta } from "./logica";

// Debe ser un componente de módulo (no definido dentro de RecetaModal) para no perder el foco al tipear.
export default function CamposReceta({
    label, color, valores, onCambiar, errores, producto, requiereAdicion, registrarInput, refStartIndex,
}: {
    label: string;
    color: string;
    valores: CamposOjo;
    onCambiar: (campo: keyof CamposOjo, valor: string) => void;
    errores: ErroresOjo;
    producto: ProductoReceta;
    requiereAdicion: boolean;
    registrarInput: (indice: number, el: HTMLInputElement | null) => void;
    refStartIndex: number;
}) {
    const esferaDesde = producto.esfera_desde !== null ? Number(producto.esfera_desde) : null;
    const esferaHasta = producto.esfera_hasta !== null ? Number(producto.esfera_hasta) : null;
    const cilindroHasta = producto.cilindro_hasta !== null ? Math.abs(Number(producto.cilindro_hasta)) : null;
    const rangoCampo = rangoCampoVisual(producto.nombre);
    const esStock = (producto.linea || "").toLowerCase().includes("stock");

    const esf = numeroONull(valores.esfera);
    const cil = numeroONull(valores.cilindro);
    const sumaEsfCil = esf !== null && cil !== null && Number.isFinite(esf) && Number.isFinite(cil)
        ? calcularPotenciaMeridional(esf, cil) : null;

    // Tab-through: avanzar al siguiente campo con Enter
    const enterAvanza = (indice: number) => (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
            e.preventDefault();
            const siguiente = document.querySelector<HTMLInputElement>(`[data-receta-index="${indice + 1}"]`);
            siguiente?.focus();
        }
    };

    const input = (campo: keyof CamposOjo, local: number, placeholder: string, error: string | null, clase: string) => (
        <input
            ref={(el) => registrarInput(refStartIndex + local, el)}
            data-receta-index={refStartIndex + local}
            type="text"
            inputMode="text"
            value={valores[campo]}
            onChange={(e) => onCambiar(campo, normalizar(e.target.value))}
            onKeyDown={enterAvanza(refStartIndex + local)}
            placeholder={placeholder}
            aria-invalid={valores[campo] !== "" && !!error}
            className={`${clase} ${valores[campo] !== "" && error ? "border-red-500 bg-red-50 ring-2 ring-red-200" : ""}`}
        />
    );

    const claseBase = "w-full bg-gray-50 border border-gray-200 rounded-xl py-2.5 px-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#00D1C1] focus:border-transparent";
    const ayuda = (error: string | null, valor: string, texto: string, textoError: string) => (
        <p className={`text-[9px] mt-1 ml-1 font-bold ${valor !== "" && error ? "text-red-500 animate-pulse" : "text-gray-400"}`}>
            {valor !== "" && error ? textoError : texto}
        </p>
    );

    return (
        <div>
            <div className="flex items-center gap-2 mb-2 px-1">
                <div className={`w-2.5 h-2.5 rounded-full ${color}`} />
                <span className="text-[11px] font-black uppercase tracking-wider text-gray-500">{label}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                <div>
                    <label className="text-[10px] font-bold text-gray-500 mb-1 block ml-1">Esfera (SPH)</label>
                    {input("esfera", 0, `Ej: ${(esferaDesde ?? 0).toFixed(2)}`, errores.esfera, claseBase)}
                    {ayuda(errores.esfera, valores.esfera,
                        esferaDesde !== null && esferaHasta !== null ? `Rango: ${conSigno(esferaDesde)} a ${conSigno(esferaHasta)}` : "Sin rango configurado",
                        "⚠ FUERA DE RANGO")}
                </div>

                <div>
                    <label className="text-[10px] font-bold text-gray-500 mb-1 block ml-1">Cilindro (CYL)</label>
                    {input("cilindro", 1, "Ej: -1.00", errores.cilindro, claseBase)}
                    {ayuda(errores.cilindro, valores.cilindro, cilindroHasta !== null ? `Límite: ±${cilindroHasta.toFixed(2)}` : "Sin límite configurado", "⚠ FUERA DE RANGO")}
                    {cil !== null && cil > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                const trans = transponerPrescripcion(esf ?? 0, cil, numeroONull(valores.eje) ?? 0);
                                onCambiar("esfera", conSigno(trans.esfera));
                                onCambiar("cilindro", conSigno(trans.cilindro));
                                onCambiar("eje", trans.eje.toString());
                            }}
                            className="mt-1 text-[9px] font-black text-indigo-600 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-1 rounded-lg flex items-center gap-1 transition-all shadow-xs cursor-pointer"
                            title="Transposición esferocilíndrica estándar a cilindro negativo"
                        >
                            🔄 Transponer a Cil (-)
                        </button>
                    )}
                </div>

                <div>
                    <label className="text-[10px] font-bold text-gray-500 mb-1 block ml-1">
                        Eje (AXIS){cil !== null && cil !== 0 ? " *" : ""}
                    </label>
                    {input("eje", 2, "0-180°", errores.eje, claseBase)}
                    <p className={`text-[9px] mt-1 ml-1 font-bold ${errores.eje && (valores.eje !== "" || valores.cilindro !== "") ? "text-red-500" : "text-gray-400"}`}>
                        {errores.eje && valores.eje !== "" ? "⚠ GRADOS INVÁLIDOS" : errores.eje && valores.cilindro !== "" ? "⚠ OBLIGATORIO CON CILINDRO" : "0° a 180°"}
                    </p>
                </div>
            </div>

            {/* Prisma (opcional) - solo para lentes que no son de stock */}
            {!esStock && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 mt-3 px-1 py-3 border-y border-gray-100 bg-gray-50/30 rounded-xl">
                    <div>
                        <label className="text-[10px] font-bold text-purple-600 mb-1 block ml-1">Prisma (Δ)</label>
                        {input("prisma", 3, "Opcional", errores.prisma, "w-full bg-white border border-purple-100 rounded-xl py-2.5 px-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent")}
                    </div>
                    <div>
                        <label className="text-[10px] font-bold text-purple-600 mb-1 block ml-1">Base / Eje Prisma</label>
                        {input("ejePrisma", 4, "0-360°", errores.prisma, "w-full bg-white border border-purple-100 rounded-xl py-2.5 px-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-purple-400 focus:border-transparent")}
                    </div>
                    {errores.prisma && (valores.prisma !== "" || valores.ejePrisma !== "") && (
                        <p className="sm:col-span-2 text-[9px] text-red-500 font-bold ml-1">⚠ {errores.prisma}</p>
                    )}
                </div>
            )}

            {/* Campo visual en mm (solo Baja Visión) */}
            {rangoCampo && (
                <div className="mt-3 bg-indigo-50/50 border border-indigo-100 rounded-xl p-3">
                    <label className="text-[10px] font-bold text-indigo-600 mb-1 block ml-1">Campo Visual (mm)</label>
                    {input("campoMm", 6, `Ej: ${rangoCampo.min + 1} (De ${rangoCampo.min} a ${rangoCampo.max})`, errores.campoMm, "w-full bg-white border border-indigo-200 rounded-xl py-2.5 px-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:border-transparent")}
                    {errores.campoMm && valores.campoMm !== "" && <p className="text-[9px] text-red-500 font-bold mt-1 ml-1">⚠ {errores.campoMm}</p>}
                </div>
            )}

            {/* ADD - Adición (solo bifocales/multifocales/ocupacionales) */}
            {requiereAdicion && (
                <div className="mt-3">
                    <label className="text-[10px] font-bold text-amber-600 mb-1 block ml-1">🔶 Adición (ADD)</label>
                    {input("adicion", 5, "Ej: +2.00", errores.adicion, "w-full max-w-[200px] bg-amber-50/50 border border-amber-200 rounded-xl py-2.5 px-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent")}
                    <p className="text-[9px] text-amber-500 mt-1 ml-1">Rango: +0.75 a +3.50 (pasos de 0.25)</p>
                </div>
            )}

            {/* Indicador de potencia combinada ESF+CIL */}
            {sumaEsfCil !== null && (
                <div className={`mt-2 px-2 py-2 rounded-lg text-[10px] font-bold flex flex-col gap-1 ${errores.potencia ? "bg-red-50 border border-red-200 text-red-600" : "bg-gray-50 border border-gray-100 text-gray-500"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        <div className="flex items-center gap-2">
                            <span>Suma (ESF+CIL):</span>
                            <span className={`font-black ${errores.potencia ? "text-amber-700" : "text-[#1F4E79]"}`}>{conSigno(sumaEsfCil)}</span>
                        </div>
                        {errores.potencia && !errores.esfera && (
                            <span className="text-amber-500 font-black animate-pulse uppercase">⚠ Ajustar Cilindro</span>
                        )}
                    </div>
                    {errores.esfera && <p className="text-[9px] text-red-500 font-bold leading-tight mt-1">⚠️ ESFERA FUERA DE RANGO: {errores.esfera}</p>}
                    {errores.cilindro && <p className="text-[9px] text-red-500 font-bold leading-tight mt-1">⚠️ CILINDRO FUERA DE RANGO: {errores.cilindro}</p>}
                    {errores.potencia && !errores.esfera && !errores.cilindro && (
                        <p className="text-[9px] text-amber-600 font-bold leading-tight mt-1 bg-amber-50 p-1.5 rounded border border-amber-200">
                            ⚠️ POTENCIA COMBINADA (ESF+CIL): {errores.potencia}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
