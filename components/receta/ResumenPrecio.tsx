"use client";

import { ShoppingCart } from "lucide-react";
import { IVA_PORCENTAJE, DESCUENTO_ANTICIPADO_PORCENTAJE } from "@/lib/cuentas-bancarias";
import { formatoArs } from "./logica";

/** Pie del modal: desglose del precio, error y botón para agregar al pedido. */
export default function ResumenPrecio({
    esPar, baseArs, cantidadTratamientos, tratamientosArs, totalArs, errorMsg, agregando, puedeAgregar, onAgregar,
}: {
    esPar: boolean;
    baseArs: string;
    cantidadTratamientos: number;
    tratamientosArs: string;
    totalArs: number | null;
    errorMsg: string;
    agregando: boolean;
    puedeAgregar: boolean;
    onAgregar: () => void;
}) {
    return (
        <div className="border-t border-gray-100 bg-gray-50/50 px-6 py-5">
            <div className="space-y-1.5 mb-4">
                <div className="flex justify-between text-sm">
                    <span className="text-gray-500 font-medium">{esPar ? "Cristal base (par)" : "Cristal base (unidad - 50% del par)"}</span>
                    <span className="font-bold text-gray-700">{baseArs}</span>
                </div>
                {cantidadTratamientos > 0 && (
                    <div className="flex justify-between items-end gap-2 text-sm border-t border-gray-200 pt-2 pb-2">
                        <span className="text-gray-500 font-medium leading-tight text-xs sm:text-sm">
                            Tratamientos ({cantidadTratamientos}) {esPar ? "(par)" : "(unidad)"}
                        </span>
                        <span className="font-bold text-[#00D1C1]">+{tratamientosArs}</span>
                    </div>
                )}
                <div className="border-t border-gray-200 pt-2 flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-1">
                    <span className="text-[10px] sm:text-xs font-black text-gray-400 uppercase tracking-widest">Total Estimado</span>
                    <div className="flex flex-col items-end">
                        <span className="text-2xl font-black text-[#1F4E79]">{totalArs !== null ? `$${formatoArs(totalArs)}` : "—"}</span>
                        {totalArs !== null && (
                            <span className="text-[10px] text-gray-400 font-medium">Con Factura A (IVA {Math.round(IVA_PORCENTAJE * 100)}%): ${formatoArs(totalArs * (1 + IVA_PORCENTAJE))}</span>
                        )}
                    </div>
                </div>
                <p className="text-[9px] text-gray-400 font-medium mt-1">
                    * Precios sin impuestos. Pago anticipado: {Math.round(DESCUENTO_ANTICIPADO_PORCENTAJE * 100)}% de descuento. El envío se abona al correo al recibir.
                </p>
            </div>

            {errorMsg && (
                <div className="mb-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-xs font-bold">⚠️ {errorMsg}</div>
            )}

            <button
                onClick={onAgregar}
                disabled={agregando || !puedeAgregar}
                className={`w-full py-4 rounded-2xl font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-lg active:scale-[0.98] ${!agregando && puedeAgregar
                    ? "bg-[#00D1C1] text-white hover:bg-[#00b8a9] shadow-[#00D1C1]/30"
                    : "bg-gray-200 text-gray-400 cursor-not-allowed shadow-none"
                    }`}
            >
                <ShoppingCart size={18} />
                {agregando ? "¡AGREGADO!" : "Agregar al Pedido"}
            </button>
        </div>
    );
}
