"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { X, Eye } from "lucide-react";
import {
    requiereAdicion as requiereAdicionEngine,
    validarRangosConfigurados,
    validarPrescripcionOjo,
    esTratamientoCompatible,
    precioTratamientoUsd,
    calcularPreciosCristal,
    type LimitesCristal,
} from "@/lib/optical-engine";
import { guardarCarrito, leerCarrito, type ItemCarrito } from "@/lib/carrito";
import { MAX_PRODUCTOS_PEDIDO } from "@/lib/limites";
import CamposReceta from "@/components/receta/CamposReceta";
import MedidasArmazon from "@/components/receta/MedidasArmazon";
import SelectorTratamientos from "@/components/receta/SelectorTratamientos";
import ResumenPrecio from "@/components/receta/ResumenPrecio";
import {
    ARMAZON_VACIO, OJO_VACIO, armarItemCarrito, formatoArs, prescripcion, validarOjo,
    type CamposOjo, type OjoSeleccion, type ProductoReceta, type TratamientoReceta,
} from "@/components/receta/logica";

interface RecetaModalProps {
    producto: ProductoReceta;
    onClose: () => void;
}

const MAX_ITEMS_CARRITO = MAX_PRODUCTOS_PEDIDO;

export default function RecetaModal({ producto, onClose }: RecetaModalProps) {
    const [ojo, setOjo] = useState<OjoSeleccion>("AMBOS");

    // Inputs de receta registrados por índice (0-6 = OD u ojo único, 7-13 = OI)
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
    const registrarInput = (indice: number, el: HTMLInputElement | null) => { inputRefs.current[indice] = el; };

    const [unico, setUnico] = useState<CamposOjo>(OJO_VACIO);
    const [od, setOd] = useState<CamposOjo>(OJO_VACIO);
    const [oi, setOi] = useState<CamposOjo>(OJO_VACIO);

    const [showArmazon, setShowArmazon] = useState(false);
    const [armazon, setArmazon] = useState(ARMAZON_VACIO);

    const [tratamientosSeleccionados, setTratamientosSeleccionados] = useState<number[]>([]);
    const [tratamientos, setTratamientos] = useState<TratamientoReceta[]>([]);
    const [loadingTrat, setLoadingTrat] = useState(true);
    const [adding, setAdding] = useState(false);
    const [cotizacion, setCotizacion] = useState<number | null>(null);
    const [cotizacionNoDisponible, setCotizacionNoDisponible] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string>("");

    useEffect(() => {
        fetch("/api/dolar")
            .then(res => res.json())
            .then(data => {
                const valor = Number(data?.valor);
                if (valor > 0) setCotizacion(valor);
                else setCotizacionNoDisponible(true);
            })
            .catch(() => setCotizacionNoDisponible(true));
    }, []);

    useEffect(() => {
        fetch("/api/tratamientos")
            .then(res => res.json())
            .then(data => {
                if (Array.isArray(data)) setTratamientos(data);
                setLoadingTrat(false);
            })
            .catch(() => setLoadingTrat(false));
    }, []);

    // Bloquear scroll del body
    useEffect(() => {
        document.body.style.overflow = "hidden";
        return () => { document.body.style.overflow = ""; };
    }, []);

    const limites: LimitesCristal = producto;
    const errorRangos = validarRangosConfigurados(limites);
    const requiereAdicion = requiereAdicionEngine(producto.linea);
    const precioBaseUsd = Number(producto.precio_base_usd);
    const isPair = ojo === "AMBOS";
    const multiplier = isPair ? 1 : 0.5;

    const tratamientosSeleccionadosData = useMemo(
        () => tratamientos.filter(t => tratamientosSeleccionados.includes(t.id)),
        [tratamientos, tratamientosSeleccionados]
    );
    const totalTratamientosUsd = tratamientosSeleccionadosData.reduce((acc, t) => acc + precioTratamientoUsd(t), 0);
    const totalArs = cotizacion ? calcularPreciosCristal(precioBaseUsd, totalTratamientosUsd, isPair, cotizacion).totalArs : null;

    const toggleTratamiento = (id: number) => {
        const t = tratamientos.find(x => x.id === id);
        if (!t) return;
        setTratamientosSeleccionados(prev => {
            if (prev.includes(id)) return prev.filter(x => x !== id);
            // Exclusión mutua: un solo tratamiento por categoría (misma regla que el servidor)
            const mismaCategoria = tratamientos.filter(x => (x.categoria ?? "Otros") === (t.categoria ?? "Otros")).map(x => x.id);
            return [...prev.filter(x => !mismaCategoria.includes(x)), id];
        });
    };

    const tratamientosPorCategoria = useMemo(() => {
        const grouped: Record<string, TratamientoReceta[]> = {};
        for (const t of tratamientos) {
            if (!esTratamientoCompatible(producto, t)) continue;
            const cat = t.categoria || "Otros";
            (grouped[cat] ??= []).push(t);
        }
        return grouped;
    }, [tratamientos, producto]);

    const erroresUnico = validarOjo(unico, limites, requiereAdicion, producto.nombre);
    const erroresOd = validarOjo(od, limites, requiereAdicion, producto.nombre);
    const erroresOi = validarOjo(oi, limites, requiereAdicion, producto.nombre);

    const recetaCompleta = isPair ? erroresOd.completo && erroresOi.completo : erroresUnico.completo;
    const puedeAgregar = !errorRangos && cotizacion !== null && recetaCompleta;

    const cambiar = (setter: React.Dispatch<React.SetStateAction<CamposOjo>>) => (campo: keyof CamposOjo, valor: string) => {
        setter(prev => ({ ...prev, [campo]: valor }));
        setErrorMsg("");
    };

    const handleAgregar = () => {
        setErrorMsg("");
        if (!puedeAgregar) {
            setErrorMsg(errorRangos || (cotizacion === null ? "La cotización del dólar no está disponible." : "Revisá la receta: hay campos incompletos o valores fuera de rango."));
            return;
        }

        // Validación final completa con el motor (misma regla que aplica el servidor)
        const ojos = isPair ? [["Ojo Derecho", od] as const, ["Ojo Izquierdo", oi] as const] : [["", unico] as const];
        for (const [etiqueta, campos] of ojos) {
            const res = validarPrescripcionOjo(prescripcion(campos, requiereAdicion), limites);
            if (!res.valido) {
                setErrorMsg(etiqueta ? `${etiqueta}: ${res.error}` : res.error || "Prescripción inválida.");
                return;
            }
        }

        const cart: ItemCarrito[] = leerCarrito();
        if (cart.length >= MAX_ITEMS_CARRITO) {
            setErrorMsg(`El remito permite un máximo de ${MAX_ITEMS_CARRITO} productos. Eliminá un producto del carrito antes de agregar otro.`);
            return;
        }

        setAdding(true);
        cart.push(armarItemCarrito({
            producto, ojo, unico, od, oi, requiereAdicion,
            armazon: showArmazon ? armazon : null,
            tratamientos: tratamientosSeleccionadosData,
            idUnico: String(Date.now()),
        }));
        guardarCarrito(cart);

        setTimeout(() => {
            setAdding(false);
            onClose();
        }, 400);
    };

    const ars = (usd: number) => (cotizacion ? `$${formatoArs(usd * cotizacion)}` : "—");

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" onClick={onClose}>
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

            <div
                className="relative bg-white rounded-3xl shadow-2xl w-[95vw] sm:w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col animate-in zoom-in-95 fade-in duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="bg-gradient-to-r from-[#1F4E79] to-[#2a6da8] px-6 py-5 text-white relative">
                    <button onClick={onClose} className="absolute top-4 right-4 p-1 hover:bg-white/20 rounded-lg transition-colors" aria-label="Cerrar">
                        <X size={20} />
                    </button>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-white/60 mb-1">Configurar Cristal</p>
                    <h2 className="text-lg sm:text-xl font-black leading-tight pr-4 sm:pr-8">{producto.nombre}</h2>
                    <div className="flex flex-wrap gap-2 mt-2">
                        {producto.material && <span className="text-[9px] font-bold bg-white/15 px-2 py-0.5 rounded uppercase">{producto.material}</span>}
                        {producto.linea && <span className="text-[9px] font-bold bg-[#00D1C1]/30 px-2 py-0.5 rounded uppercase">{producto.linea}</span>}
                    </div>
                    <div className="mt-3 flex items-baseline gap-2">
                        <span className="text-2xl font-black">{ars(precioBaseUsd)}</span>
                        <span className="text-xs text-white/50 font-medium">ARS / par</span>
                    </div>
                </div>

                {/* Body - Scrollable */}
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                    {(errorRangos || cotizacionNoDisponible) && (
                        <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-700 text-xs font-bold">
                            ⚠️ {errorRangos || "La cotización del dólar no está disponible en este momento: no se pueden tomar pedidos. Intentá más tarde."}
                        </div>
                    )}

                    {/* Selección de Ojo */}
                    <div>
                        <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-3 block">
                            <Eye size={12} className="inline mr-1 -mt-0.5" />
                            Seleccionar Ojo
                        </label>
                        <div className="flex flex-col md:flex-row gap-2 text-center">
                            {(["DERECHO", "IZQUIERDO", "AMBOS"] as const).map(opt => (
                                <button
                                    key={opt}
                                    onClick={() => setOjo(opt)}
                                    className={`flex-1 py-3 rounded-xl text-xs font-black uppercase tracking-wide transition-all border-2 ${ojo === opt
                                        ? "bg-[#1F4E79] text-white border-[#1F4E79] shadow-lg shadow-[#1F4E79]/20"
                                        : "bg-gray-50 text-gray-500 border-gray-200 hover:border-[#1F4E79]/30"
                                        }`}
                                >
                                    {opt === "AMBOS" ? "Ambos (par)" : `Ojo ${opt.charAt(0) + opt.slice(1).toLowerCase()}`}
                                </button>
                            ))}
                        </div>
                        {isPair && <p className="text-[10px] text-[#00D1C1] mt-2 font-semibold">✦ Cargá la receta de cada ojo por separado</p>}
                    </div>

                    {/* Receta */}
                    <div>
                        <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-3 block">Datos de Receta</label>
                        {isPair ? (
                            <div className="space-y-5">
                                <div className="bg-blue-50/40 border border-blue-100 rounded-2xl p-4">
                                    <CamposReceta label="Ojo Derecho (OD)" color="bg-blue-500" valores={od} onCambiar={cambiar(setOd)} errores={erroresOd}
                                        producto={producto} requiereAdicion={requiereAdicion} registrarInput={registrarInput} refStartIndex={0} />
                                </div>
                                <div className="bg-emerald-50/40 border border-emerald-100 rounded-2xl p-4">
                                    <CamposReceta label="Ojo Izquierdo (OI)" color="bg-emerald-500" valores={oi} onCambiar={cambiar(setOi)} errores={erroresOi}
                                        producto={producto} requiereAdicion={requiereAdicion} registrarInput={registrarInput} refStartIndex={7} />
                                </div>
                            </div>
                        ) : (
                            <CamposReceta
                                label={ojo === "DERECHO" ? "Ojo Derecho (OD)" : "Ojo Izquierdo (OI)"}
                                color={ojo === "DERECHO" ? "bg-blue-500" : "bg-emerald-500"}
                                valores={unico} onCambiar={cambiar(setUnico)} errores={erroresUnico}
                                producto={producto} requiereAdicion={requiereAdicion} registrarInput={registrarInput} refStartIndex={0}
                            />
                        )}
                    </div>

                    <MedidasArmazon
                        visible={showArmazon}
                        onAlternar={() => setShowArmazon(!showArmazon)}
                        medidas={armazon}
                        onCambiar={(campo, valor) => setArmazon(prev => ({ ...prev, [campo]: valor }))}
                    />

                    <SelectorTratamientos
                        cargando={loadingTrat}
                        porCategoria={tratamientosPorCategoria}
                        seleccionados={tratamientosSeleccionados}
                        onAlternar={toggleTratamiento}
                        precioArs={(usd) => ars(usd * multiplier)}
                    />
                </div>

                <ResumenPrecio
                    esPar={isPair}
                    baseArs={ars(precioBaseUsd * multiplier)}
                    cantidadTratamientos={tratamientosSeleccionadosData.length}
                    tratamientosArs={ars(totalTratamientosUsd * multiplier)}
                    totalArs={totalArs}
                    errorMsg={errorMsg}
                    agregando={adding}
                    puedeAgregar={puedeAgregar}
                    onAgregar={handleAgregar}
                />
            </div>
        </div>
    );
}
