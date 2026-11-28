"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { X, Eye, ShoppingCart, Plus, Check } from "lucide-react";
import {
    requiereAdicion as requiereAdicionEngine,
    validarEsfera,
    validarCilindro,
    validarEje,
    validarPotencia,
    validarAdicion,
    validarPrisma,
    validarCampoVisual,
    validarRangosConfigurados,
    validarPrescripcionOjo,
    esTratamientoCompatible,
    esTratamientoAConsultar,
    precioTratamientoUsd,
    calcularPreciosCristal,
    calcularPotenciaMeridional,
    transponerPrescripcion,
    rangoCampoVisual,
    type LimitesCristal,
    type PrescripcionOjo,
} from "@/lib/optical-engine";
import { IVA_PORCENTAJE, DESCUENTO_ANTICIPADO_PORCENTAJE } from "@/lib/cuentas-bancarias";
import { guardarCarrito, leerCarrito, type ItemCarrito } from "@/lib/carrito";
import { MAX_PRODUCTOS_PEDIDO } from "@/lib/limites";

type Producto = {
    id: number;
    nombre: string;
    material: string | null;
    linea: string | null;
    esfera_desde: string | null;
    esfera_hasta: string | null;
    cilindro_hasta: string | null;
    precio_base_usd: string;
    precio_ars?: string;
    suma_max_pos?: string | number | null;
    suma_max_neg?: string | number | null;
};

type Tratamiento = {
    id: number;
    codigo: string;
    nombre: string;
    categoria: string | null;
    precio_usd: number;
};

interface RecetaModalProps {
    producto: Producto;
    onClose: () => void;
}

const MAX_ITEMS_CARRITO = MAX_PRODUCTOS_PEDIDO;

/** Valores de un ojo tal como los escribe el usuario. */
interface CamposOjo {
    esfera: string;
    cilindro: string;
    eje: string;
    adicion: string;
    prisma: string;
    ejePrisma: string;
    campoMm: string;
}

const OJO_VACIO: CamposOjo = { esfera: "", cilindro: "", eje: "", adicion: "", prisma: "", ejePrisma: "", campoMm: "" };

/** "" → null; texto no numérico → NaN (el motor lo rechaza como no finito). */
const numeroONull = (v: string): number | null => (v.trim() === "" ? null : Number(v));

interface ErroresOjo {
    esfera: string | null;
    cilindro: string | null;
    eje: string | null;
    potencia: string | null;
    adicion: string | null;
    prisma: string | null;
    campoMm: string | null;
    completo: boolean;
}

/** Validación campo a campo con el mismo motor que usa el servidor. */
function validarOjo(campos: CamposOjo, producto: LimitesCristal, requiereAdicion: boolean, nombreProducto: string): ErroresOjo {
    const esf = numeroONull(campos.esfera);
    const cil = numeroONull(campos.cilindro);
    const noNumero = (n: number | null) => n !== null && !Number.isFinite(n) ? "Ingresá un número válido." : null;

    const esfera = noNumero(esf) ?? (esf !== null ? validarEsfera(esf, producto) : null);
    const cilindro = noNumero(cil) ?? (cil !== null ? validarCilindro(cil, producto) : null);
    const eje = noNumero(numeroONull(campos.eje)) ?? validarEje(numeroONull(campos.eje), cil !== null && Number.isFinite(cil) ? cil : null);
    const potencia = esf !== null && cil !== null && Number.isFinite(esf) && Number.isFinite(cil) ? validarPotencia(esf, cil, producto) : null;
    const adicion = requiereAdicion ? validarAdicion(numeroONull(campos.adicion), producto) : null;
    const prisma = noNumero(numeroONull(campos.prisma)) ?? noNumero(numeroONull(campos.ejePrisma)) ?? validarPrisma(numeroONull(campos.prisma), numeroONull(campos.ejePrisma));
    const campoMm = noNumero(numeroONull(campos.campoMm)) ?? validarCampoVisual(numeroONull(campos.campoMm), nombreProducto);

    const completo = esf !== null && cil !== null &&
        !esfera && !cilindro && !eje && !potencia && !adicion && !prisma && !campoMm;
    return { esfera, cilindro, eje, potencia, adicion, prisma, campoMm, completo };
}

function prescripcion(campos: CamposOjo, requiereAdicion: boolean): PrescripcionOjo {
    return {
        esfera: numeroONull(campos.esfera),
        cilindro: numeroONull(campos.cilindro),
        eje: numeroONull(campos.eje),
        adicion: requiereAdicion ? numeroONull(campos.adicion) : null,
        prisma: numeroONull(campos.prisma),
        eje_prisma: numeroONull(campos.ejePrisma),
    };
}

const formatoArs = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 0 });
const conSigno = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
const normalizar = (v: string) => v.replace(",", ".");

// Componente reutilizable para los campos de receta de un ojo - DEBE ESTAR AFUERA PARA EVITAR PÉRDIDA DE FOCO
function CamposReceta({
    label, color, valores, onCambiar, errores, producto, requiereAdicion, registrarInput, refStartIndex,
}: {
    label: string;
    color: string;
    valores: CamposOjo;
    onCambiar: (campo: keyof CamposOjo, valor: string) => void;
    errores: ErroresOjo;
    producto: Producto;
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

export default function RecetaModal({ producto, onClose }: RecetaModalProps) {
    const [ojo, setOjo] = useState<"DERECHO" | "IZQUIERDO" | "AMBOS">("AMBOS");

    // Inputs de receta registrados por índice (0-6 = OD u ojo único, 7-13 = OI)
    const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
    const registrarInput = (indice: number, el: HTMLInputElement | null) => { inputRefs.current[indice] = el; };

    const [unico, setUnico] = useState<CamposOjo>(OJO_VACIO);
    const [od, setOd] = useState<CamposOjo>(OJO_VACIO);
    const [oi, setOi] = useState<CamposOjo>(OJO_VACIO);

    const [showArmazon, setShowArmazon] = useState(false);
    const [armazon, setArmazon] = useState({ transversal: "", altura: "", diagonal: "", puente: "" });

    const [tratamientosSeleccionados, setTratamientosSeleccionados] = useState<number[]>([]);
    const [tratamientos, setTratamientos] = useState<Tratamiento[]>([]);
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
        const grouped: Record<string, Tratamiento[]> = {};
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

        // Precios guardados solo para mostrar el carrito: el servidor recalcula todo al confirmar
        const tratamientosData = tratamientosSeleccionadosData.map(t => ({ id: t.id, nombre: t.nombre, precio_usd: precioTratamientoUsd(t) / 2 }));
        const unitPriceUsd = (precioBaseUsd + totalTratamientosUsd) / 2;
        const medidas = {
            armazonTransversal: showArmazon ? numeroONull(armazon.transversal) : null,
            armazonAltura: showArmazon ? numeroONull(armazon.altura) : null,
            armazonDiagonal: showArmazon ? numeroONull(armazon.diagonal) : null,
            armazonPuente: showArmazon ? numeroONull(armazon.puente) : null,
        };
        const base = {
            cartItemId: `${producto.id}_${Date.now()}`,
            productoId: producto.id,
            nombre: producto.nombre,
            material: producto.material,
            linea: producto.linea,
            precioBaseUsd: precioBaseUsd / 2,
            ...medidas,
            tratamientos: tratamientosData,
            totalTratamientosUsd: totalTratamientosUsd / 2,
            precioUnitarioUsd: unitPriceUsd,
        };

        if (isPair) {
            const rxOd = prescripcion(od, requiereAdicion);
            const rxOi = prescripcion(oi, requiereAdicion);
            cart.push({
                ...base,
                ojo: "AMBOS",
                cantidad: 2,
                esferaOD: rxOd.esfera, cilindroOD: rxOd.cilindro, ejeOD: rxOd.eje, adicionOD: rxOd.adicion,
                prismaOD: rxOd.prisma, ejePrismaOD: rxOd.eje_prisma, campoVisualMmOD: numeroONull(od.campoMm),
                esferaOI: rxOi.esfera, cilindroOI: rxOi.cilindro, ejeOI: rxOi.eje, adicionOI: rxOi.adicion,
                prismaOI: rxOi.prisma, ejePrismaOI: rxOi.eje_prisma, campoVisualMmOI: numeroONull(oi.campoMm),
                esfera: null, cilindro: null, eje: null, adicion: null,
                totalUsd: unitPriceUsd * 2,
            });
        } else {
            const rx = prescripcion(unico, requiereAdicion);
            cart.push({
                ...base,
                ojo,
                cantidad: 1,
                esfera: rx.esfera, cilindro: rx.cilindro, eje: rx.eje, adicion: rx.adicion,
                prisma: rx.prisma, ejePrisma: rx.eje_prisma, campoVisualMm: numeroONull(unico.campoMm),
                totalUsd: unitPriceUsd,
            });
        }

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

                    {/* Sección de Armazón */}
                    <div className="bg-gray-50/80 border border-gray-200 rounded-2xl p-4 mt-4">
                        <button onClick={() => setShowArmazon(!showArmazon)} className="flex items-center justify-between w-full text-left">
                            <div className="flex items-center gap-2">
                                <div className={`p-1.5 rounded-lg ${showArmazon ? "bg-[#1F4E79] text-white" : "bg-gray-200 text-gray-400"}`}>
                                    <Plus size={14} className={showArmazon ? "rotate-45 transition-transform" : "transition-transform"} />
                                </div>
                                <span className="text-[11px] font-black uppercase tracking-wider text-gray-600">Medidas del Armazón (Opcional)</span>
                            </div>
                            <div className={`w-8 h-4 rounded-full transition-colors relative ${showArmazon ? "bg-[#00D1C1]" : "bg-gray-300"}`}>
                                <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all ${showArmazon ? "left-4.5" : "left-0.5"}`} />
                            </div>
                        </button>

                        {showArmazon && (
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4 animate-in fade-in slide-in-from-top-2 duration-200">
                                {([
                                    ["transversal", "A (Transv.)"],
                                    ["altura", "B (Altura)"],
                                    ["diagonal", "ED (Diag.)"],
                                    ["puente", "DBL (Puente)"],
                                ] as const).map(([campo, etiqueta]) => (
                                    <div key={campo}>
                                        <label className="text-[9px] font-bold text-gray-400 uppercase mb-1 block">{etiqueta}</label>
                                        <input
                                            type="text"
                                            inputMode="text"
                                            value={armazon[campo]}
                                            onChange={(e) => setArmazon(prev => ({ ...prev, [campo]: normalizar(e.target.value) }))}
                                            placeholder="cm"
                                            className="w-full bg-white border border-gray-200 rounded-xl py-2 px-2 text-xs font-bold focus:ring-2 focus:ring-[#00D1C1] outline-none"
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-3 block">
                            <Plus size={12} className="inline mr-1 -mt-0.5" />
                            Tratamientos Adicionales
                        </label>

                        {loadingTrat ? (
                            <div className="text-center py-4 text-gray-400 text-sm animate-pulse">Cargando tratamientos...</div>
                        ) : (
                            <div className="space-y-4">
                                {Object.entries(tratamientosPorCategoria).map(([categoria, items]) => (
                                    <div key={categoria}>
                                        <p className="text-[9px] font-black uppercase tracking-widest text-[#1F4E79]/40 mb-2">{categoria}</p>
                                        <div className="space-y-1.5">
                                            {items.map(t => {
                                                const isSelected = tratamientosSeleccionados.includes(t.id);
                                                const aConsultar = esTratamientoAConsultar(t);
                                                return (
                                                    <button
                                                        key={t.id}
                                                        onClick={() => toggleTratamiento(t.id)}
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
                                                            {aConsultar ? "A CONSULTAR" : `+${ars(precioTratamientoUsd(t) * multiplier)}`}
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
                </div>

                {/* Footer - Resumen de precio */}
                <div className="border-t border-gray-100 bg-gray-50/50 px-6 py-5">
                    <div className="space-y-1.5 mb-4">
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500 font-medium">{isPair ? "Cristal base (par)" : "Cristal base (unidad - 50% del par)"}</span>
                            <span className="font-bold text-gray-700">{ars(precioBaseUsd * multiplier)}</span>
                        </div>
                        {tratamientosSeleccionadosData.length > 0 && (
                            <div className="flex justify-between items-end gap-2 text-sm border-t border-gray-200 pt-2 pb-2">
                                <span className="text-gray-500 font-medium leading-tight text-xs sm:text-sm">
                                    Tratamientos ({tratamientosSeleccionadosData.length}) {isPair ? "(par)" : "(unidad)"}
                                </span>
                                <span className="font-bold text-[#00D1C1]">+{ars(totalTratamientosUsd * multiplier)}</span>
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
                        onClick={handleAgregar}
                        disabled={adding || !puedeAgregar}
                        className={`w-full py-4 rounded-2xl font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-lg active:scale-[0.98] ${!adding && puedeAgregar
                            ? "bg-[#00D1C1] text-white hover:bg-[#00b8a9] shadow-[#00D1C1]/30"
                            : "bg-gray-200 text-gray-400 cursor-not-allowed shadow-none"
                            }`}
                    >
                        <ShoppingCart size={18} />
                        {adding ? "¡AGREGADO!" : "Agregar al Pedido"}
                    </button>
                </div>
            </div>
        </div>
    );
}
