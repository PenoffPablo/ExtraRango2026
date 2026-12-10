"use client";

import { useState, useEffect } from "react";
import {
    ArrowLeft, ShieldCheck, FileText, Receipt, Copy, CheckCircle,
    Clock, Building2, Package, Eye, Layers, X
} from "lucide-react";
import {
    cuentaBancaria, type TipoComprobante,
    IVA_PORCENTAJE, DESCUENTO_ANTICIPADO_PORCENTAJE, DESCUENTO_HORAS_LIMITE
} from "@/lib/cuentas-bancarias";
import AvisoDatosPorWhatsApp from "@/components/AvisoDatosPorWhatsApp";
import { aItemPedido, leerUsuarioLocal, useCarrito, vaciarCarrito } from "@/lib/carrito";

interface CheckoutConfirmModalProps {
    tipoComprobante: TipoComprobante;
    metodoEnvio: string;
    onClose: () => void;
}

/** Totales calculados por el servidor (POST /api/pedidos/cotizar): son los que se cobran. */
interface VistaPrevia {
    total_ars: number;
    monto_iva_ars: number;
    total_con_iva: number;
    total_con_descuento: number;
    subtotales_items_ars: number[];
}

const ETIQUETA_ENVIO: Record<string, string> = { ANDREANI: "Andreani", CORREO_ARGENTINO: "Correo Argentino", OCA: "OCA" };
const pesos = (n: number) => n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function CheckoutConfirmModal({ tipoComprobante, metodoEnvio, onClose }: CheckoutConfirmModalProps) {
    const cartItems = useCarrito();
    const [isVisible, setIsVisible] = useState(false);
    const [loading, setLoading] = useState(false);
    const [vistaPrevia, setVistaPrevia] = useState<VistaPrevia | null>(null);
    const [errorVistaPrevia, setErrorVistaPrevia] = useState<string | null>(null);
    const [cbuCopied, setCbuCopied] = useState(false);
    const [aliasCopied, setAliasCopied] = useState(false);
    const [comprobanteTransferencia, setComprobanteTransferencia] = useState("");
    const [idempotencyKey] = useState(() => crypto.randomUUID());

    const cuenta = cuentaBancaria(tipoComprobante);
    const itemsPedido = cartItems.map(aItemPedido);
    const firmaItems = JSON.stringify(itemsPedido);

    useEffect(() => {
        const timer = setTimeout(() => setIsVisible(true), 10);
        return () => clearTimeout(timer);
    }, []);

    // Pedir al servidor los totales reales (mismo cálculo que al confirmar)
    useEffect(() => {
        // Tras confirmar se vacía el carrito antes de cerrar el modal: no hay nada que cotizar
        if (firmaItems === "[]") return;
        let cancelado = false;
        fetch("/api/pedidos/cotizar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tipo_comprobante: tipoComprobante, items: JSON.parse(firmaItems) }),
        })
            .then(async res => {
                const data = await res.json();
                if (cancelado) return;
                if (res.ok && typeof data?.total_ars === "number") {
                    setVistaPrevia(data);
                    setErrorVistaPrevia(null);
                } else {
                    setVistaPrevia(null);
                    setErrorVistaPrevia(data?.error || "No se pudo calcular el total del pedido.");
                }
            })
            .catch(() => { if (!cancelado) setErrorVistaPrevia("No se pudo conectar para calcular el total."); });
        return () => { cancelado = true; };
    }, [tipoComprobante, firmaItems]);

    const totalARS = vistaPrevia?.total_ars ?? 0;
    const montoIVA = vistaPrevia?.monto_iva_ars ?? 0;
    const totalFinal = vistaPrevia?.total_con_iva ?? 0;
    const totalConDescuento = vistaPrevia?.total_con_descuento ?? 0;
    const puedeConfirmar = vistaPrevia !== null && cartItems.length > 0;

    const copyToClipboard = async (text: string, type: "cbu" | "alias") => {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const textarea = document.createElement("textarea");
            textarea.value = text;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand("copy");
            document.body.removeChild(textarea);
        }
        if (type === "cbu") {
            setCbuCopied(true);
            setTimeout(() => setCbuCopied(false), 2000);
        } else {
            setAliasCopied(true);
            setTimeout(() => setAliasCopied(false), 2000);
        }
    };

    const handleConfirmar = async () => {
        setLoading(true);

        const storedUser = leerUsuarioLocal();
        const dirEnvio = storedUser?.calle ? `${storedUser.calle} ${storedUser.numeracion || ''}${storedUser.departamento ? ' Dpto ' + storedUser.departamento : ''}`.trim() : null;

        // Sin precios ni totales: el servidor los recalcula desde la BD
        const orderPayload = {
            idempotencyKey,
            tipo_comprobante: tipoComprobante,
            metodo_envio: metodoEnvio,
            direccion_envio: dirEnvio,
            codigo_postal: storedUser?.codigo_postal || null,
            localidad: storedUser?.localidad || null,
            provincia_envio: storedUser?.provincia || null,
            comprobante_transferencia: comprobanteTransferencia.trim() || undefined,
            items: itemsPedido,
        };

        try {
            const response = await fetch("/api/pedidos", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(orderPayload),
            });

            const data = await response.json();

            if (response.ok) {
                vaciarCarrito();

                const successEvent = new CustomEvent("orderSuccess", {
                    detail: {
                        pedidoId: data.pedidoId,
                        tipoComprobante,
                        totalArs: data.total_ars,
                        montoIvaArs: data.monto_iva_ars,
                        comprobanteTransferencia: comprobanteTransferencia.trim() || undefined,
                    }
                });
                window.dispatchEvent(successEvent);
                onClose();
            } else {
                throw new Error(data.error || "Error al procesar");
            }
        } catch (error) {
            console.error("Error Checkout:", error);
            alert("Hubo un error: " + (error instanceof Error ? error.message : "Error al procesar"));
        } finally {
            setLoading(false);
        }
    };

    // Helpers para renderizar prescripción
    const formatValue = (val: number | null | undefined) => {
        if (val === null || val === undefined) return null;
        const n = Number(val);
        return n >= 0 ? `+${n.toFixed(2)}` : n.toFixed(2);
    };

    return (
        <div className="fixed inset-0 z-[190] flex items-end md:items-center justify-center md:p-4">
            {/* Overlay */}
            <div
                className={`absolute inset-0 bg-[#1F4E79]/70 backdrop-blur-lg transition-opacity duration-400 ${isVisible ? 'opacity-100' : 'opacity-0'}`}
                onClick={onClose}
            />

            {/* Modal */}
            <div
                className={`relative bg-white rounded-t-[28px] md:rounded-[28px] w-full md:max-w-2xl max-h-[95vh] md:max-h-[90vh] overflow-hidden shadow-2xl transition-all duration-400 transform ${isVisible ? 'scale-100 translate-y-0 opacity-100' : 'scale-100 md:scale-95 translate-y-6 opacity-0'}`}
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="bg-gradient-to-r from-[#1F4E79] to-[#163a5a] px-4 md:px-6 py-3 md:py-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <button
                            onClick={onClose}
                            className="text-white/60 hover:text-white transition-colors p-1"
                        >
                            <ArrowLeft size={20} />
                        </button>
                        <div>
                            <h2 className="text-white font-black text-base md:text-lg tracking-tight">Confirmar Pedido</h2>
                            <p className="text-white/50 text-[10px] font-bold uppercase tracking-widest">Revisá todo antes de confirmar</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="text-white/40 hover:text-white transition-colors">
                        <X size={20} />
                    </button>
                </div>

                {/* Scrollable content */}
                <div className="overflow-y-auto max-h-[calc(95vh-140px)] md:max-h-[calc(90vh-140px)] p-4 md:p-6 space-y-4 md:space-y-5">

                    {/* ─── MÉTODO DE ENVÍO ─── */}
                    <section>
                        <div className="bg-[#1F4E79]/5 rounded-xl border border-[#1F4E79]/10 p-3 md:p-4 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-white rounded-lg shadow-sm text-[#1F4E79]">
                                    <Package size={20} />
                                </div>
                                <div>
                                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-0.5">Método de Envío</p>
                                    <p className="text-sm font-black text-[#1F4E79]">
                                        {ETIQUETA_ENVIO[metodoEnvio] ?? metodoEnvio} (Pago en Destino)
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ─── DETALLE DE PRODUCTOS ─── */}
                    <section>
                        <div className="flex items-center gap-2 mb-3">
                            <Package size={16} className="text-[#1F4E79]" />
                            <h3 className="text-sm font-black text-[#1F4E79] uppercase tracking-wide">Detalle del Pedido</h3>
                            <span className="text-[10px] font-bold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full ml-auto">{cartItems.length} {cartItems.length === 1 ? 'producto' : 'productos'}</span>
                        </div>
                        <div className="bg-gray-50 rounded-2xl border border-gray-100 overflow-hidden divide-y divide-gray-100">
                            {cartItems.map((item, idx) => {
                                const itemKey = item.cartItemId || item.id || idx;
                                const itemTotalArs = vistaPrevia?.subtotales_items_ars[idx];

                                return (
                                    <div key={itemKey} className="px-4 py-3 hover:bg-white/60 transition-colors">
                                        {/* Nombre + precio */}
                                        <div className="flex justify-between items-start gap-3">
                                            <div className="flex-1 min-w-0">
                                                <p className="font-black text-[#1F4E79] text-[13px] leading-snug">{item.nombre}</p>
                                                <div className="flex flex-wrap gap-1.5 mt-1.5">
                                                    {item.ojo && (
                                                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded ${item.ojo === "AMBOS" ? "bg-blue-100 text-blue-600" : "bg-amber-100 text-amber-700"}`}>
                                                            {item.ojo === "AMBOS" ? "PAR" : `UNIDAD (${item.ojo})`}
                                                        </span>
                                                    )}
                                                    {item.tratamientos && item.tratamientos.length > 0 && (
                                                        <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-[#00D1C1]/10 text-[#00D1C1]">
                                                            <Layers size={9} className="inline mr-0.5 -mt-px" />
                                                            {item.tratamientos.length} tratamiento{item.tratamientos.length > 1 ? 's' : ''}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-sm font-black text-[#00D1C1]">
                                                    {itemTotalArs !== undefined ? `$${pesos(itemTotalArs)}` : "…"}
                                                </p>
                                                <p className="text-[9px] text-gray-400 font-medium">sin IVA</p>
                                            </div>
                                        </div>

                                        {/* Receta */}
                                        {item.ojo === "AMBOS" && item.esferaOD !== undefined ? (
                                            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <div className="bg-blue-50/80 rounded-lg px-2.5 py-1.5 border border-blue-100">
                                                    <p className="text-[8px] font-black text-blue-500 uppercase mb-0.5">Ojo Derecho (OD)</p>
                                                    <p className="text-[10px] font-mono font-bold text-gray-600">
                                                        ESF: {formatValue(item.esferaOD)} &nbsp; CIL: {formatValue(item.cilindroOD)}
                                                        {item.ejeOD !== null && item.ejeOD !== undefined ? ` × ${item.ejeOD}°` : ''}
                                                    </p>
                                                    {item.adicionOD && <p className="text-[9px] font-bold text-amber-600 mt-0.5">ADD: +{Number(item.adicionOD).toFixed(2)}</p>}
                                                    {item.prismaOD && <p className="text-[9px] font-bold text-purple-600 mt-0.5">Prisma: {Number(item.prismaOD).toFixed(2)}Δ {item.ejePrismaOD ? `(${item.ejePrismaOD}°)` : ''}</p>}
                                                </div>
                                                <div className="bg-emerald-50/80 rounded-lg px-2.5 py-1.5 border border-emerald-100">
                                                    <p className="text-[8px] font-black text-emerald-500 uppercase mb-0.5">Ojo Izquierdo (OI)</p>
                                                    <p className="text-[10px] font-mono font-bold text-gray-600">
                                                        ESF: {formatValue(item.esferaOI)} &nbsp; CIL: {formatValue(item.cilindroOI)}
                                                        {item.ejeOI !== null && item.ejeOI !== undefined ? ` × ${item.ejeOI}°` : ''}
                                                    </p>
                                                    {item.adicionOI && <p className="text-[9px] font-bold text-amber-600 mt-0.5">ADD: +{Number(item.adicionOI).toFixed(2)}</p>}
                                                    {item.prismaOI && <p className="text-[9px] font-bold text-purple-600 mt-0.5">Prisma: {Number(item.prismaOI).toFixed(2)}Δ {item.ejePrismaOI ? `(${item.ejePrismaOI}°)` : ''}</p>}
                                                </div>
                                            </div>
                                        ) : (item.esfera !== null && item.esfera !== undefined) && (
                                            <div className="mt-2 bg-gray-100/80 rounded-lg px-2.5 py-1.5 border border-gray-200 inline-block">
                                                <p className="text-[8px] font-black text-gray-400 uppercase mb-0.5">
                                                    <Eye size={8} className="inline mr-0.5 -mt-px" /> Prescripción {item.ojo !== "AMBOS" ? `(${item.ojo})` : ''}
                                                </p>
                                                <p className="text-[10px] font-mono font-bold text-gray-600">
                                                    ESF: {formatValue(item.esfera)} &nbsp; CIL: {formatValue(item.cilindro)}
                                                    {item.eje !== null && item.eje !== undefined ? ` × ${item.eje}°` : ''}
                                                </p>
                                                {item.adicion && <p className="text-[9px] font-bold text-amber-600 mt-0.5">ADD: +{Number(item.adicion).toFixed(2)}</p>}
                                                {item.prisma && <p className="text-[9px] font-bold text-purple-600 mt-0.5">Prisma: {Number(item.prisma).toFixed(2)}Δ {item.ejePrisma ? `(${item.ejePrisma}°)` : ''}</p>}
                                            </div>
                                        )}

                                        {/* Medidas de armazón */}
                                        {item.armazonTransversal && (
                                            <div className="mt-1.5 text-[9px] font-bold text-gray-400">
                                                Armazón: {item.armazonTransversal}□{item.armazonAltura} ∅{item.armazonDiagonal} — {item.armazonPuente}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    {/* ─── RESUMEN FINANCIERO ─── */}
                    <section>
                        {errorVistaPrevia && (
                            <div className="mb-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-xs font-bold">
                                ⚠️ {errorVistaPrevia}
                            </div>
                        )}
                        {!vistaPrevia && !errorVistaPrevia && (
                            <p className="mb-3 text-xs text-gray-400 font-bold animate-pulse">Calculando el total con los precios vigentes…</p>
                        )}
                        <div className={`bg-gradient-to-br from-[#1F4E79] via-[#1F4E79] to-[#00D1C1] rounded-2xl p-4 md:p-5 text-white ${vistaPrevia ? "" : "opacity-50"}`}>
                            <div className="space-y-2">
                                <div className="flex justify-between text-sm">
                                    <span className="text-white/60">Subtotal ({cartItems.length} producto{cartItems.length !== 1 ? 's' : ''})</span>
                                    <span className="font-bold">${totalARS.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                </div>
                                {tipoComprobante === "FACTURA_A" && (
                                    <div className="flex justify-between text-sm">
                                        <span className="text-white/60">IVA {Math.round(IVA_PORCENTAJE * 100)}%</span>
                                        <span className="font-bold">+ ${montoIVA.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                    </div>
                                )}
                                <div className="border-t border-white/20 pt-2 flex justify-between items-baseline gap-2">
                                    <span className="font-black uppercase text-xs md:text-sm tracking-wide shrink-0">Total a Transferir</span>
                                    <span className="text-2xl md:text-3xl font-black tracking-tight">
                                        ${totalFinal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>
                            </div>

                            {/* Descuento 10% */}
                            <div className="mt-3 bg-white/10 rounded-xl px-3 md:px-4 py-2.5 flex items-center gap-2 md:gap-3">
                                <Clock size={18} className="text-amber-300 shrink-0" />
                                <div>
                                    <p className="text-[10px] font-black text-amber-200 uppercase tracking-wide">Pagá en {DESCUENTO_HORAS_LIMITE}hs y aboná solo</p>
                                    <p className="text-lg font-black">
                                        ${totalConDescuento.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        <span className="text-xs text-white/50 ml-1.5">(-{Math.round(DESCUENTO_ANTICIPADO_PORCENTAJE * 100)}%)</span>
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ─── DATOS BANCARIOS ─── */}
                    <section>
                        <div className="flex items-center gap-2 mb-3">
                            <Building2 size={16} className="text-[#1F4E79]" />
                            <h3 className="text-sm font-black text-[#1F4E79] uppercase tracking-wide">Datos para la Transferencia</h3>
                        </div>

                        {/* Badge tipo comprobante */}
                        <div className={`flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-black uppercase mb-3 ${
                            tipoComprobante === "FACTURA_A"
                                ? "bg-[#1F4E79]/10 text-[#1F4E79]"
                                : "bg-[#00D1C1]/10 text-[#00D1C1]"
                        }`}>
                            {tipoComprobante === "FACTURA_A" ? <FileText size={14} /> : <Receipt size={14} />}
                            {tipoComprobante === "FACTURA_A" ? `Factura A — Con IVA ${Math.round(IVA_PORCENTAJE * 100)}%` : "Remito — Sin IVA"}
                        </div>

                        {cuenta ? (
                        <div className="bg-gray-50 rounded-2xl border border-gray-100 p-3 md:p-4 space-y-3">
                            {/* Info del titular */}
                            <div className="grid grid-cols-2 gap-2 md:gap-3">
                                <div>
                                    <p className="text-[8px] font-black text-gray-400 uppercase tracking-wider">Titular</p>
                                    <p className="text-sm font-black text-gray-800">{cuenta.titular}</p>
                                </div>
                                {cuenta.cuit && (
                                <div>
                                    <p className="text-[8px] font-black text-gray-400 uppercase tracking-wider">CUIT</p>
                                    <p className="text-sm font-bold text-gray-700 font-mono">{cuenta.cuit}</p>
                                </div>
                                )}
                                {cuenta.banco && (
                                <div>
                                    <p className="text-[8px] font-black text-gray-400 uppercase tracking-wider">Banco</p>
                                    <p className="text-sm font-bold text-gray-700">{cuenta.banco}</p>
                                </div>
                                )}
                                {cuenta.tipo_cuenta && (
                                <div>
                                    <p className="text-[8px] font-black text-gray-400 uppercase tracking-wider">Tipo de Cuenta</p>
                                    <p className="text-sm font-bold text-gray-700">{cuenta.tipo_cuenta}</p>
                                </div>
                                )}
                            </div>

                            {/* CBU copiable */}
                            <div className="bg-white rounded-xl border border-gray-200 px-3 md:px-4 py-3">
                                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                                    <div className="min-w-0">
                                        <p className="text-[8px] font-black text-gray-400 uppercase tracking-wider">CBU</p>
                                        <p className="text-xs md:text-sm font-black text-[#1F4E79] font-mono tracking-wide break-all leading-relaxed">{cuenta.cbu}</p>
                                    </div>
                                    <button
                                        onClick={() => copyToClipboard(cuenta.cbu, "cbu")}
                                        className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase transition-all shrink-0 ${
                                            cbuCopied
                                                ? "bg-green-100 text-green-600"
                                                : "bg-[#1F4E79]/10 text-[#1F4E79] hover:bg-[#1F4E79]/20"
                                        }`}
                                    >
                                        {cbuCopied ? <><CheckCircle size={12} /> Copiado</> : <><Copy size={12} /> Copiar CBU</>}
                                    </button>
                                </div>
                            </div>

                            {/* Alias copiable */}
                            {cuenta.alias && (
                            <div className="bg-white rounded-xl border border-gray-200 px-3 md:px-4 py-3">
                                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                                    <div className="min-w-0">
                                        <p className="text-[8px] font-black text-gray-400 uppercase tracking-wider">Alias</p>
                                        <p className="text-sm font-black text-[#00D1C1] break-all">{cuenta.alias}</p>
                                    </div>
                                    <button
                                        onClick={() => copyToClipboard(cuenta.alias, "alias")}
                                        className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase transition-all shrink-0 ${
                                            aliasCopied
                                                ? "bg-green-100 text-green-600"
                                                : "bg-[#00D1C1]/10 text-[#00D1C1] hover:bg-[#00D1C1]/20"
                                        }`}
                                    >
                                        {aliasCopied ? <><CheckCircle size={12} /> Copiado</> : <><Copy size={12} /> Copiar Alias</>}
                                    </button>
                                </div>
                            </div>
                            )}
                        </div>
                        ) : <AvisoDatosPorWhatsApp />}

                        {/* Campo Comprobante de Transferencia */}
                        <div className="bg-white rounded-2xl border-2 border-dashed border-[#00D1C1]/60 p-4 space-y-2 mt-4 shadow-sm">
                            <div className="flex items-center gap-2">
                                <Receipt size={16} className="text-[#00D1C1]" />
                                <label className="text-xs font-black text-gray-700 uppercase tracking-wide">
                                    N° de Comprobante / Transferencia (Opcional)
                                </label>
                            </div>
                            <input
                                type="text"
                                value={comprobanteTransferencia}
                                onChange={(e) => setComprobanteTransferencia(e.target.value)}
                                placeholder="Ej: TRF-9821831, 00049102 o N° de operación..."
                                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-[#00D1C1] focus:bg-white transition-all font-mono"
                            />
                            <p className="text-[10px] text-gray-400 font-medium">
                                Si ya realizaste la transferencia bancaria, ingresá aquí el número de operación para acelerar la verificación. También podrás informarlo luego desde tu perfil.
                            </p>
                        </div>
                    </section>
                </div>

                {/* ─── FOOTER FIJO ─── */}
                <div className="border-t border-gray-100 bg-white px-4 md:px-6 py-3 md:py-4 flex flex-col-reverse md:flex-row items-stretch md:items-center gap-2 md:gap-3">
                    <button
                        onClick={onClose}
                        disabled={loading}
                        className="px-5 py-2.5 md:py-3 rounded-xl text-sm font-black text-gray-500 bg-gray-100 hover:bg-gray-200 transition-all disabled:opacity-50 text-center"
                    >
                        <ArrowLeft size={16} className="inline mr-1.5 -mt-0.5" />
                        Volver
                    </button>
                    <button
                        onClick={handleConfirmar}
                        disabled={loading || !puedeConfirmar}
                        className="flex-1 bg-gradient-to-r from-[#00D1C1] to-[#00b8a9] text-white font-black py-3 md:py-3.5 rounded-xl hover:shadow-lg hover:shadow-[#00D1C1]/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm"
                    >
                        {loading ? (
                            <>
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                PROCESANDO...
                            </>
                        ) : (
                            <>
                                <ShieldCheck size={18} />
                                CONFIRMAR PEDIDO
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}
