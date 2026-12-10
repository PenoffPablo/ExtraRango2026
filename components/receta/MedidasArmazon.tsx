"use client";

import { Plus } from "lucide-react";
import { normalizar, type MedidasArmazonTexto } from "./logica";

const CAMPOS = [
    ["transversal", "A (Transv.)"],
    ["altura", "B (Altura)"],
    ["diagonal", "ED (Diag.)"],
    ["puente", "DBL (Puente)"],
] as const;

/** Medidas opcionales del armazón (A, B, ED, DBL) con interruptor para mostrarlas. */
export default function MedidasArmazon({
    visible, onAlternar, medidas, onCambiar,
}: {
    visible: boolean;
    onAlternar: () => void;
    medidas: MedidasArmazonTexto;
    onCambiar: (campo: keyof MedidasArmazonTexto, valor: string) => void;
}) {
    return (
        <div className="bg-gray-50/80 border border-gray-200 rounded-2xl p-4 mt-4">
            <button onClick={onAlternar} className="flex items-center justify-between w-full text-left">
                <div className="flex items-center gap-2">
                    <div className={`p-1.5 rounded-lg ${visible ? "bg-[#1F4E79] text-white" : "bg-gray-200 text-gray-400"}`}>
                        <Plus size={14} className={visible ? "rotate-45 transition-transform" : "transition-transform"} />
                    </div>
                    <span className="text-[11px] font-black uppercase tracking-wider text-gray-600">Medidas del Armazón (Opcional)</span>
                </div>
                <div className={`w-8 h-4 rounded-full transition-colors relative ${visible ? "bg-[#00D1C1]" : "bg-gray-300"}`}>
                    <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all ${visible ? "left-4.5" : "left-0.5"}`} />
                </div>
            </button>

            {visible && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4 animate-in fade-in slide-in-from-top-2 duration-200">
                    {CAMPOS.map(([campo, etiqueta]) => (
                        <div key={campo}>
                            <label className="text-[9px] font-bold text-gray-400 uppercase mb-1 block">{etiqueta}</label>
                            <input
                                type="text"
                                inputMode="text"
                                value={medidas[campo]}
                                onChange={(e) => onCambiar(campo, normalizar(e.target.value))}
                                placeholder="cm"
                                className="w-full bg-white border border-gray-200 rounded-xl py-2 px-2 text-xs font-bold focus:ring-2 focus:ring-[#00D1C1] outline-none"
                            />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
