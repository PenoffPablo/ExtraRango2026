"use client";

import { Check, Plus } from "lucide-react";
import { esTratamientoAConsultar, precioTratamientoUsd } from "@/lib/optical-engine";
import type { TratamientoReceta } from "./logica";

/** Lista de tratamientos compatibles agrupados por categoría (uno por categoría). */
export default function SelectorTratamientos({
    cargando, porCategoria, seleccionados, onAlternar, precioArs,
}: {
    cargando: boolean;
    porCategoria: Record<string, TratamientoReceta[]>;
    seleccionados: number[];
    onAlternar: (id: number) => void;
    /** Precio en ARS ya ajustado a par o unidad, como texto ("—" sin cotización). */
    precioArs: (usd: number) => string;
}) {
    return (
        <div>
            <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-3 block">
                <Plus size={12} className="inline mr-1 -mt-0.5" />
                Tratamientos Adicionales
            </label>

            {cargando ? (
                <div className="text-center py-4 text-gray-400 text-sm animate-pulse">Cargando tratamientos...</div>
            ) : (
                <div className="space-y-4">
                    {Object.entries(porCategoria).map(([categoria, items]) => (
                        <div key={categoria}>
                            <p className="text-[9px] font-black uppercase tracking-widest text-[#1F4E79]/40 mb-2">{categoria}</p>
                            <div className="space-y-1.5">
                                {items.map(t => {
                                    const isSelected = seleccionados.includes(t.id);
                                    const aConsultar = esTratamientoAConsultar(t);
                                    return (
                                        <button
                                            key={t.id}
                                            onClick={() => onAlternar(t.id)}
                                            className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 transition-all text-left ${isSelected
                                                ? "border-[#00D1C1] bg-[#00D1C1]/5"
                                                : "border-gray-100 bg-gray-50/50 hover:border-gray-200"
                                                }`}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all shrink-0 ${isSelected ? "bg-[#00D1C1] border-[#00D1C1]" : "border-gray-300"}`}>
                                                    {isSelected && <Check size={12} className="text-white" strokeWidth={3} />}
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className={`text-sm font-bold ${isSelected ? "text-[#1F4E79]" : "text-gray-600"}`}>{t.nombre}</span>
                                                    {aConsultar && <span className="text-[10px] font-black text-amber-600 uppercase">Consultar Factibilidad</span>}
                                                </div>
                                            </div>
                                            <span className={`text-sm font-black text-right min-w-[70px] ${isSelected ? "text-[#00D1C1]" : "text-gray-400"}`}>
                                                {aConsultar ? "A CONSULTAR" : `+${precioArs(precioTratamientoUsd(t))}`}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
