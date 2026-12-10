"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Package, Search, Eye, X, User, Calendar, PlusCircle, Ban, CheckCircle, DollarSign, Wallet, Plus, Receipt, Truck, Play, ChevronLeft, ChevronRight } from "lucide-react";
import { ahoraArgentinaLocal, comprobanteVigente, fechaLocalArgentinaAIso, porcentajeCubierto, ZONA_HORARIA_AR } from "@/lib/cuentas-bancarias";
import { ESTADOS_PEDIDO, esEstadoPedido, etiquetaEstado, TRANSICIONES_PEDIDO, type EstadoPedido } from "@/lib/estados-pedido";
import type { RespuestaPaginada } from "@/lib/paginacion";
import { formatoPesos, mensajeError, nombresTratamientos, type PagoApi, type PedidoApi, type ResumenPagoApi } from "@/lib/tipos-api";
import Link from "next/link";

/** Botón de acción para cada estado al que se puede avanzar. */
const ACCIONES_ESTADO: Record<EstadoPedido, { texto: string; clase: string; icono: React.ReactNode } | undefined> = {
    PENDIENTE: undefined,
    CONFIRMADO: { texto: "Confirmar Pago", clase: "bg-emerald-500 text-white hover:bg-emerald-600", icono: <CheckCircle size={16} /> },
    EN_PROCESO: { texto: "Marcar en Proceso", clase: "bg-[#00D1C1] text-white hover:bg-[#00b8a9] shadow-lg shadow-[#00D1C1]/20", icono: <Play size={16} /> },
    ENVIADO: { texto: "Marcar Enviado", clase: "bg-indigo-500 text-white hover:bg-indigo-600", icono: <Truck size={16} /> },
    FINALIZADO: { texto: "Finalizar Pedido", clase: "bg-[#1F4E79] text-white hover:bg-[#163a5c] shadow-lg shadow-[#1F4E79]/20", icono: <CheckCircle size={16} /> },
    CANCELADO: { texto: "Cancelar Pedido", clase: "bg-red-100 text-red-600 hover:bg-red-200", icono: <Ban size={16} /> },
};

const POR_PAGINA = 25;

/** Formulario de pago vacío. La fecha de la transferencia arranca vacía: el admin debe cargar la del extracto (M9). */
const pagoVacio = () => ({ monto_ars: "", metodo_pago: "Transferencia", referencia: "", notas: "", fecha_transferencia: "" });

const fechaHoraAr = (fecha: string | Date) =>
    new Date(fecha).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: ZONA_HORARIA_AR });

export default function GestorPedidos() {
    const router = useRouter();
    const [pedidos, setPedidos] = useState<PedidoApi[]>([]);
    const [loading, setLoading] = useState(true);
    const [pedidoSeleccionado, setPedidoSeleccionado] = useState<PedidoApi | null>(null);
    const [procesando, setProcesando] = useState(false);
    // Pagos parciales
    const [pagos, setPagos] = useState<PagoApi[]>([]);
    const [resumenPago, setResumenPago] = useState<ResumenPagoApi | null>(null);
    const [showPagoForm, setShowPagoForm] = useState(false);
    const [pagoData, setPagoData] = useState(pagoVacio);
    // Listado paginado (B11): página, búsqueda y filtro se resuelven en el servidor
    const [pagina, setPagina] = useState(1);
    const [paginas, setPaginas] = useState(1);
    const [total, setTotal] = useState(0);
    const [busqueda, setBusqueda] = useState("");
    const [busquedaAplicada, setBusquedaAplicada] = useState("");
    const [filtroEstado, setFiltroEstado] = useState("");
    const [registrandoPago, setRegistrandoPago] = useState(false);

    // El acceso lo controlan proxy.ts y la API (rol ADMIN en BD); un 401 devuelve al inicio.
    // Solo se aplica la respuesta del último pedido de datos (al tipear rápido no pisa una vieja a una nueva)
    const ultimaCarga = useRef(0);
    const cargarPedidos = useCallback(() => {
        const carga = ++ultimaCarga.current;
        const params = new URLSearchParams({ pagina: String(pagina), por_pagina: String(POR_PAGINA) });
        if (busquedaAplicada) params.set("q", busquedaAplicada);
        if (filtroEstado) params.set("estado", filtroEstado);
        fetch(`/api/admin/pedidos?${params}`)
            .then(res => {
                if (res.status === 401) { router.replace("/"); return null; }
                return res.json() as Promise<RespuestaPaginada<PedidoApi>>;
            })
            .then(data => {
                if (carga !== ultimaCarga.current) return;
                if (data && Array.isArray(data.items)) {
                    // Si la página quedó fuera de rango (p. ej. tras confirmar el último de la página), volver a la última
                    if (data.pagina > data.paginas) { setPagina(data.paginas); return; }
                    setPedidos(data.items);
                    setTotal(data.total);
                    setPaginas(data.paginas);
                }
                setLoading(false);
            })
            .catch(err => { console.error(err); if (carga === ultimaCarga.current) setLoading(false); });
    }, [router, pagina, busquedaAplicada, filtroEstado]);

    // La búsqueda se aplica 400 ms después de dejar de escribir y vuelve a la página 1
    useEffect(() => {
        const t = setTimeout(() => {
            setBusquedaAplicada(busqueda.trim());
            setPagina(1);
        }, 400);
        return () => clearTimeout(t);
    }, [busqueda]);

    useEffect(() => {
        cargarPedidos();
    }, [cargarPedidos]);

    const abrirPedido = async (pedido: PedidoApi) => {
        setPedidoSeleccionado(pedido);
        setShowPagoForm(false);
        setPagoData({ ...pagoVacio(), referencia: comprobanteVigente(pedido.comprobantes_pago) || "" });
        try {
            const res = await fetch(`/api/admin/pagos?pedido_id=${pedido.id}`);
            const data = await res.json();
            setPagos(data.pagos || []);
            setResumenPago(data.resumen || null);
        } catch { setPagos([]); setResumenPago(null); }
    };

    const actualizarEstado = async (id: number, nuevoEstado: string) => {
        if (!confirm(`¿Confirmar cambio de estado a: ${etiquetaEstado(nuevoEstado)}?`)) return;
        setProcesando(true);
        try {
            const res = await fetch("/api/admin/pedidos", {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ id, estado: nuevoEstado }),
            });
            if (res.ok) {
                alert("✅ Estado actualizado correctamente");
                setPedidoSeleccionado(null);
                cargarPedidos();
            } else {
                alert("❌ Error: " + await mensajeError(res, "No se pudo actualizar"));
            }
        } catch (error) {
            console.error(error);
            alert("Error de conexión");
        } finally {
            setProcesando(false);
        }
    };

    if (loading) return <div className="pt-32 text-center font-bold text-[#1F4E79] animate-pulse">CARGANDO GESTOR...</div>;

    return (
        <div className="min-h-screen bg-gray-50 pt-28 px-4 md:px-12 pb-12">
            <div className="max-w-7xl mx-auto">
                {/* Header del Gestor - Optimizado para Mobile */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-8 gap-6">
                    <div className="w-full">
                        <h1 className="text-2xl md:text-3xl font-black text-[#1F4E79] tracking-tighter uppercase leading-none">Gestor de Pedidos</h1>
                        <p className="text-gray-500 font-medium text-xs md:text-sm mt-1">Panel de administración de laboratorio</p>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
                        <Link href="/admin/productos" className="w-full sm:w-auto justify-center bg-[#00D1C1] text-white px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-2 hover:bg-[#00b8a9] transition-colors shadow-lg shadow-[#00D1C1]/20">
                            <PlusCircle size={18} />
                            NUEVO PRODUCTO
                        </Link>

                        <div className="w-full sm:w-64 bg-white p-2.5 rounded-xl border border-gray-200 flex items-center gap-2 shadow-sm">
                            <Search size={18} className="text-gray-400 ml-2" />
                            <input
                                type="text"
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                placeholder="N° de pedido, cliente o email..."
                                aria-label="Buscar pedido"
                                className="outline-none text-sm w-full bg-transparent"
                            />
                        </div>

                        <select
                            value={filtroEstado}
                            onChange={(e) => { setFiltroEstado(e.target.value); setPagina(1); }}
                            aria-label="Filtrar por estado"
                            className="w-full sm:w-auto bg-white p-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-600 shadow-sm"
                        >
                            <option value="">Todos los estados</option>
                            {ESTADOS_PEDIDO.map((e) => <option key={e} value={e}>{etiquetaEstado(e)}</option>)}
                        </select>
                    </div>
                </div>

                {/* VISTA MOBILE: Tarjetas*/}
                <div className="md:hidden space-y-4">
                    {pedidos.map((pedido) => (
                        <div key={pedido.id} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm">
                            <div className="flex justify-between items-start mb-4">
                                <div className="bg-[#1F4E79] text-white text-[10px] font-black px-2 py-1 rounded">#{pedido.id}</div>
                                <span className={`px-2 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${pedido.estado === 'PENDIENTE' ? 'bg-amber-100 text-amber-600' :
                                    pedido.estado === 'CANCELADO' ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'
                                    }`}>
                                    {etiquetaEstado(pedido.estado)}
                                </span>
                            </div>

                            <div className="mb-4">
                                <div className="font-bold text-gray-800 text-base">{pedido.usuarios?.nombre} {pedido.usuarios?.apellido}</div>
                                <div className="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5">
                                    <Calendar size={12} /> {new Date(pedido.fecha_pedido).toLocaleDateString()}
                                </div>
                                {comprobanteVigente(pedido.comprobantes_pago) && (
                                    <div className="mt-2 flex items-center gap-1.5 text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg w-fit font-mono font-bold">
                                        <Receipt size={12} className="text-emerald-600" />
                                        <span>Comprobante: {comprobanteVigente(pedido.comprobantes_pago)}</span>
                                    </div>
                                )}
                            </div>

                            <div className="flex justify-between items-center pt-4 border-t border-gray-50">
                                <div className="font-black text-[#00D1C1] text-lg flex items-center">
                                    <DollarSign size={16} />{formatoPesos(pedido.total_ars)}
                                </div>
                                <button
                                    onClick={() => abrirPedido(pedido)}
                                    className="bg-[#1F4E79] text-white px-5 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 uppercase tracking-tight"
                                >
                                    <Eye size={16} /> Gestionar
                                </button>
                            </div>
                        </div>
                    ))}
                </div>

                {/* VISTA DESKTOP: Tabla (Se oculta en mobile) */}
                <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                    <table className="w-full text-left">
                        <thead className="bg-gray-50 border-b border-gray-100 text-[10px] font-bold uppercase tracking-widest text-gray-400">
                            <tr>
                                <th className="px-6 py-4">ID</th>
                                <th className="px-6 py-4">Fecha</th>
                                <th className="px-6 py-4">Cliente</th>
                                <th className="px-6 py-4">Total en ARS</th>
                                <th className="px-6 py-4">Estado</th>
                                <th className="px-6 py-4 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50 text-sm">
                            {pedidos.map((pedido) => (
                                <tr key={pedido.id} className="hover:bg-blue-50/30 transition-colors">
                                    <td className="px-6 py-4 font-mono font-bold text-[#1F4E79]">#{pedido.id}</td>
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-1.5 text-gray-600 font-medium">
                                            <Calendar size={13} className="text-[#00D1C1]" />
                                            {new Date(pedido.fecha_pedido).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="font-bold text-gray-800">{pedido.usuarios?.nombre} {pedido.usuarios?.apellido}</div>
                                        <div className="text-xs text-gray-400">{pedido.usuarios?.email}</div>
                                    </td>
                                    <td className="px-6 py-4 font-black text-[#00D1C1]">$ {formatoPesos(pedido.total_ars)}</td>
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col gap-1">
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wide w-fit ${pedido.estado === 'PENDIENTE' ? 'bg-amber-100 text-amber-600' :
                                                pedido.estado === 'CANCELADO' ? 'bg-red-100 text-red-600' :
                                                    pedido.estado === 'FINALIZADO' ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-600'
                                                }`}>
                                                {etiquetaEstado(pedido.estado)}
                                            </span>
                                            {comprobanteVigente(pedido.comprobantes_pago) && (
                                                <span className="text-[9px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-mono font-bold w-fit">
                                                    💳 Ref: {comprobanteVigente(pedido.comprobantes_pago)}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <button
                                        onClick={() => abrirPedido(pedido)}
                                        className="bg-[#1F4E79] text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-[#163a5c] transition-colors inline-flex items-center gap-2"
                                    >
                                        <Eye size={14} /> GESTIONAR
                                    </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {pedidos.length === 0 && (
                    <p className="text-center text-sm text-gray-400 font-medium py-12">No hay pedidos que coincidan con la búsqueda.</p>
                )}

                {/* Paginación */}
                <div className="flex items-center justify-between mt-6 text-xs font-bold text-gray-500">
                    <span>{total} pedido{total === 1 ? "" : "s"} · página {pagina} de {paginas}</span>
                    <div className="flex gap-2">
                        <button
                            onClick={() => setPagina((p) => Math.max(1, p - 1))}
                            disabled={pagina <= 1}
                            className="bg-white border border-gray-200 px-3 py-2 rounded-lg flex items-center gap-1 disabled:opacity-40 hover:bg-gray-50"
                        >
                            <ChevronLeft size={14} /> Anterior
                        </button>
                        <button
                            onClick={() => setPagina((p) => Math.min(paginas, p + 1))}
                            disabled={pagina >= paginas}
                            className="bg-white border border-gray-200 px-3 py-2 rounded-lg flex items-center gap-1 disabled:opacity-40 hover:bg-gray-50"
                        >
                            Siguiente <ChevronRight size={14} />
                        </button>
                    </div>
                </div>
            </div>
            {pedidoSeleccionado && (
                <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
                        {/* Cabecera Modal */}
                        <div className="bg-[#1F4E79] p-6 flex justify-between items-start text-white shrink-0">
                            <div>
                                <h3 className="text-xl font-black uppercase tracking-tight flex items-center gap-2">
                                    <Package size={20} className="text-[#00D1C1]" />
                                    Pedido #{pedidoSeleccionado.id}
                                </h3>
                                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-white/80 text-sm">
                                    <p className="flex items-center gap-1"><User size={14} /> {pedidoSeleccionado.usuarios?.nombre}</p>
                                    <p className="flex items-center gap-1"><Calendar size={14} /> {new Date(pedidoSeleccionado.fecha_pedido).toLocaleDateString()}</p>
                                </div>
                            </div>
                            <button onClick={() => setPedidoSeleccionado(null)} className="bg-white/10 p-2 rounded-full hover:bg-white/20 transition-colors">
                                <X size={20} />
                            </button>
                        </div>

                        {/* Contenido Modal */}
                        <div className="p-6 overflow-y-auto">
                            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">Detalle de Productos</h4>
                            <div className="space-y-4">
                                {pedidoSeleccionado.detalles_pedido.map((detalle, index) => (
                                    <div key={index} className="border border-gray-200 rounded-xl p-4 bg-gray-50/30">
                                        <div className="flex justify-between items-start mb-3">
                                            <p className="font-bold text-[#1F4E79] leading-tight pr-4">{detalle.nombre_snapshot || detalle.productos?.nombre}</p>
                                            <p className="font-mono font-black text-gray-700 whitespace-nowrap text-sm">$ {formatoPesos(detalle.precio_unitario_ars)}</p>
                                        </div>

                                        <div className="w-full overflow-x-auto pb-1">
                                            <div className="grid grid-cols-5 gap-px bg-gray-200 rounded-lg overflow-hidden border border-gray-200 text-center min-w-[320px]">
                                                <div className="bg-white p-2">
                                                    <span className="block text-[8px] md:text-[9px] font-bold text-gray-400 uppercase tracking-wider">Ojo</span>
                                                    <span className="font-black text-[#1F4E79] text-xs md:text-sm">{detalle.ojo}</span>
                                                </div>
                                                <div className="bg-white p-2">
                                                    <span className="block text-[8px] md:text-[9px] font-bold text-gray-400 uppercase tracking-wider">Esf.</span>
                                                    <span className="font-medium text-gray-700 text-xs md:text-sm">{detalle.esfera !== null && detalle.esfera !== undefined ? Number(detalle.esfera).toFixed(2) : "-"}</span>
                                                </div>
                                                <div className="bg-white p-2">
                                                    <span className="block text-[8px] md:text-[9px] font-bold text-gray-400 uppercase tracking-wider">Cil.</span>
                                                    <span className="font-medium text-gray-700 text-xs md:text-sm">{detalle.cilindro !== null && detalle.cilindro !== undefined ? Number(detalle.cilindro).toFixed(2) : "-"}</span>
                                                </div>
                                                <div className="bg-white p-2">
                                                    <span className="block text-[8px] md:text-[9px] font-bold text-gray-400 uppercase tracking-wider">Eje</span>
                                                    <span className="font-medium text-gray-700 text-xs md:text-sm">{detalle.eje !== null && detalle.eje !== undefined ? `${detalle.eje}°` : "-"}</span>
                                                </div>
                                                <div className="bg-white p-2">
                                                    <span className="block text-[8px] md:text-[9px] font-bold text-amber-500 uppercase tracking-wider">ADD</span>
                                                    <span className="font-medium text-amber-600 text-xs md:text-sm">{detalle.adicion !== null && detalle.adicion !== undefined ? `+${Number(detalle.adicion).toFixed(2)}` : "-"}</span>
                                                </div>
                                            </div>
                                        </div>
                                        {nombresTratamientos(detalle).length > 0 && (
                                            <div className="flex flex-wrap gap-1.5 mt-2">
                                                <span className="text-[9px] md:text-[10px] font-bold text-gray-400 uppercase tracking-wider self-center">Tratamientos:</span>
                                                {nombresTratamientos(detalle).map((nombre) => (
                                                    <span key={nombre} className="bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded text-[9px] md:text-[10px] font-bold border border-emerald-100 uppercase">{nombre}</span>
                                                ))}
                                            </div>
                                        )}
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-2 border-t border-gray-100/50 pt-2">
                                            <div className="text-[10px] font-bold text-gray-400 uppercase">
                                                Cantidad: {detalle.cantidad}
                                                {detalle.campo_visual_mm !== null && detalle.campo_visual_mm !== undefined && (
                                                    <span className="ml-2 text-indigo-600">· Campo visual: {Number(detalle.campo_visual_mm)} mm</span>
                                                )}
                                            </div>
                                            {(detalle.prisma != null || detalle.armazon_transversal != null) && (
                                                <div className="flex flex-wrap gap-2">
                                                    {detalle.prisma != null && (
                                                        <div className="bg-purple-50 text-purple-700 px-2 py-1 flex-1 sm:flex-none rounded text-[9px] md:text-[10px] font-bold border border-purple-100 flex items-center gap-1 uppercase">
                                                            <span>Prisma: {Number(detalle.prisma).toFixed(2)}Δ</span>
                                                            {detalle.eje_prisma != null && <span className="opacity-70">(Base {detalle.eje_prisma}°)</span>}
                                                        </div>
                                                    )}
                                                    {detalle.armazon_transversal != null && (
                                                        <div className="bg-blue-50 text-blue-700 px-2 flex-1 py-1 sm:flex-none rounded text-[9px] md:text-[10px] font-bold border border-blue-100 flex items-center gap-1 uppercase">
                                                            <span>Marco (cm):</span>
                                                            <span className="opacity-70">A:{Number(detalle.armazon_transversal)} <span className="text-blue-300">|</span> B:{Number(detalle.armazon_altura)} <span className="text-blue-300">|</span> ED:{Number(detalle.armazon_diagonal)} <span className="text-blue-300">|</span> DBL:{Number(detalle.armazon_puente)}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Notas del cliente */}
                            {pedidoSeleccionado.notas_cliente && (
                                <div className="mt-4 bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
                                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 uppercase tracking-wide">
                                        <Receipt size={14} className="text-amber-600" />
                                        <span>Notas del Cliente</span>
                                    </div>
                                    <p className="text-xs text-gray-700 font-medium whitespace-pre-wrap leading-relaxed">
                                        {pedidoSeleccionado.notas_cliente}
                                    </p>
                                </div>
                            )}

                            {/* Comprobantes de transferencia informados por el cliente (historial) */}
                            {(pedidoSeleccionado.comprobantes_pago?.length ?? 0) > 0 && (
                                <div className="mt-4 bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5 space-y-1.5">
                                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 uppercase tracking-wide">
                                        <Receipt size={14} className="text-emerald-600" />
                                        <span>Comprobantes informados por el cliente</span>
                                    </div>
                                    {pedidoSeleccionado.comprobantes_pago?.map((c, i) => (
                                        <div key={c.id} className="flex items-center gap-2 text-xs">
                                            <span className={`font-mono font-black px-2 py-0.5 rounded border ${i === 0 ? "bg-white text-emerald-800 border-emerald-300" : "text-gray-400 border-transparent line-through"}`}>
                                                {c.numero}
                                            </span>
                                            <span className="text-[10px] text-gray-500">
                                                {fechaHoraAr(c.fecha_informado)}
                                                {i === 0 ? " · vigente (se precarga al registrar el pago)" : " · reemplazado"}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* SECCIÓN DE PAGOS PARCIALES */}
                            <div className="mt-6 border-t border-gray-100 pt-6">
                                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                                    <Wallet size={14} className="text-[#00D1C1]" /> Pagos
                                </h4>

                                {/* Barra de progreso */}
                                {resumenPago && (
                                    <div className="mb-4">
                                        <div className="flex justify-between text-xs font-bold mb-1">
                                            <span className="text-gray-500">Pagado: ${Number(resumenPago.total_pagado_ars).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</span>
                                            <span className="text-[#1F4E79]">
                                                Total: ${Number(resumenPago.total_con_iva || resumenPago.total_ars).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                                                {resumenPago.monto_iva_ars > 0 && <span className="text-[10px] text-gray-400 ml-1">(IVA incl.)</span>}
                                            </span>
                                        </div>
                                        <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
                                            <div
                                                className="bg-gradient-to-r from-[#00D1C1] to-[#1F4E79] h-3 rounded-full transition-all duration-500"
                                                style={{ width: `${porcentajeCubierto(resumenPago.total_con_iva || resumenPago.total_ars, resumenPago.total_pagado_ars, resumenPago.descuento_anticipado)}%` }}
                                            />
                                        </div>
                                        <div className="flex justify-between text-[10px] mt-1">
                                            <span className="text-[#00D1C1] font-bold">{porcentajeCubierto(resumenPago.total_con_iva || resumenPago.total_ars, resumenPago.total_pagado_ars, resumenPago.descuento_anticipado)}% pagado</span>
                                            <span className="text-amber-600 font-bold">
                                                Saldo: ${Number(resumenPago.saldo_pendiente).toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                                                {resumenPago.descuento_anticipado > 0 && <span className="text-green-600 ml-1">(dto. -${Number(resumenPago.descuento_anticipado).toLocaleString('es-AR', { minimumFractionDigits: 2 })})</span>}
                                            </span>
                                        </div>
                                    </div>
                                )}

                                {/* Lista de pagos */}
                                {pagos.length > 0 && (
                                    <div className="space-y-2 mb-4">
                                        {pagos.map((pago) => (
                                            <div key={pago.id} className="flex justify-between items-center bg-green-50/50 border border-green-100 rounded-lg px-3 py-2">
                                                <div className="flex items-center gap-2">
                                                    <CheckCircle size={14} className="text-green-500" />
                                                    <div>
                                                        <p className="text-xs font-bold text-gray-700">${Number(pago.monto_ars).toLocaleString('es-AR', { minimumFractionDigits: 2 })}</p>
                                                        <p className="text-[9px] text-gray-400">{pago.metodo_pago} {pago.referencia ? `· Ref: ${pago.referencia}` : ''}</p>
                                                    </div>
                                                </div>
                                                <span className="text-[10px] text-gray-400 font-medium text-right" title={`Registrado el ${fechaHoraAr(pago.fecha_pago)}`}>
                                                    {pago.fecha_transferencia ? "Transferido " : ""}
                                                    {fechaHoraAr(pago.fecha_transferencia ?? pago.fecha_pago)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Botón/Formulario registrar pago */}
                                {!showPagoForm ? (
                                    <button
                                        onClick={() => setShowPagoForm(true)}
                                        className="w-full border-2 border-dashed border-[#00D1C1] text-[#00D1C1] py-2.5 rounded-xl text-xs font-black hover:bg-[#00D1C1]/5 transition-colors flex items-center justify-center gap-2 uppercase"
                                    >
                                        <Plus size={14} /> Registrar Pago
                                    </button>
                                ) : (
                                    <div className="bg-blue-50/50 border border-blue-100 rounded-xl p-4 space-y-3">
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Monto ARS *</label>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    value={pagoData.monto_ars}
                                                    onChange={(e) => setPagoData({ ...pagoData, monto_ars: e.target.value })}
                                                    placeholder="0.00"
                                                    className="w-full bg-white border border-gray-200 p-2 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#00D1C1]"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Método</label>
                                                <select
                                                    value={pagoData.metodo_pago}
                                                    onChange={(e) => setPagoData({ ...pagoData, metodo_pago: e.target.value })}
                                                    className="w-full bg-white border border-gray-200 p-2 rounded-lg text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#00D1C1] appearance-none"
                                                >
                                                    <option>Transferencia</option>
                                                    <option>Efectivo</option>
                                                    <option>MercadoPago</option>
                                                    <option>Cheque</option>
                                                    <option>Otro</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div>
                                            <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Fecha y hora real de la transferencia (hora de Argentina) *</label>
                                            <input
                                                type="datetime-local"
                                                value={pagoData.fecha_transferencia}
                                                max={ahoraArgentinaLocal()}
                                                onChange={(e) => setPagoData({ ...pagoData, fecha_transferencia: e.target.value })}
                                                className="w-full bg-white border border-gray-200 p-2 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#00D1C1]"
                                            />
                                            <p className="text-[9px] text-gray-400 mt-1">Copiala del extracto bancario. Define el descuento anticipado: cuenta si el cliente transfirió dentro de las 24 h del pedido.</p>
                                        </div>
                                        <div>
                                            <label className="text-[9px] font-bold text-gray-400 uppercase block mb-1">Referencia / Comprobante</label>
                                            <input
                                                type="text"
                                                value={pagoData.referencia}
                                                onChange={(e) => setPagoData({ ...pagoData, referencia: e.target.value })}
                                                placeholder="Nro transferencia, comprobante..."
                                                className="w-full bg-white border border-gray-200 p-2 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#00D1C1]"
                                            />
                                        </div>
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => { setShowPagoForm(false); setPagoData(pagoVacio()); }}
                                                className="flex-1 py-2 text-gray-500 text-xs font-bold hover:bg-gray-100 rounded-lg uppercase"
                                            >
                                                Cancelar
                                            </button>
                                            <button
                                                disabled={registrandoPago || !pagoData.monto_ars || !pagoData.fecha_transferencia}
                                                onClick={async () => {
                                                    const fechaIso = fechaLocalArgentinaAIso(pagoData.fecha_transferencia);
                                                    if (!fechaIso) { alert("Cargá la fecha y hora de la transferencia."); return; }
                                                    setRegistrandoPago(true);
                                                    try {
                                                        const res = await fetch("/api/admin/pagos", {
                                                            method: "POST",
                                                            headers: { "Content-Type": "application/json" },
                                                            body: JSON.stringify({
                                                                pedido_id: pedidoSeleccionado?.id,
                                                                monto_ars: Number(pagoData.monto_ars),
                                                                metodo_pago: pagoData.metodo_pago,
                                                                referencia: pagoData.referencia || undefined,
                                                                notas: pagoData.notas || undefined,
                                                                fecha_transferencia: fechaIso,
                                                            }),
                                                        });
                                                        if (res.ok && pedidoSeleccionado) {
                                                            alert("✅ Pago registrado");
                                                            setShowPagoForm(false);
                                                            setPagoData(pagoVacio());
                                                            // Recargar pagos
                                                            const pagosRes = await fetch(`/api/admin/pagos?pedido_id=${pedidoSeleccionado.id}`);
                                                            const pagosData = await pagosRes.json();
                                                            setPagos(pagosData.pagos || []);
                                                            setResumenPago(pagosData.resumen || null);
                                                            cargarPedidos();
                                                        } else {
                                                            alert("❌ " + await mensajeError(res, "Error"));
                                                        }
                                                    } catch { alert("Error de conexión"); }
                                                    finally { setRegistrandoPago(false); }
                                                }}
                                                className="flex-1 bg-[#00D1C1] text-white py-2 rounded-lg text-xs font-black hover:bg-[#00b8a9] transition-colors shadow-lg shadow-[#00D1C1]/20 uppercase disabled:opacity-50"
                                            >
                                                {registrandoPago ? "Guardando..." : "Confirmar Pago"}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Pie Modal */}
                        <div className="bg-gray-50 p-6 border-t border-gray-100 flex flex-col gap-4 shrink-0">
                            <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
                                <div className="text-xs font-black text-gray-400 uppercase">
                                    Estado Actual: <span className="text-[#1F4E79] ml-1">{etiquetaEstado(pedidoSeleccionado.estado)}</span>
                                </div>
                                <div className="flex w-full sm:w-auto gap-2">
                                    <button onClick={() => setPedidoSeleccionado(null)} className="flex-1 sm:flex-none px-4 py-2 text-gray-500 text-xs font-bold hover:bg-gray-100 rounded-lg transition-colors uppercase">Cerrar</button>
                                    <a href={`/admin/pedidos/remito/${pedidoSeleccionado.id}`} target="_blank" rel="noopener noreferrer" className="flex-1 sm:flex-none px-4 py-2 bg-gray-800 text-white rounded-lg text-xs font-bold hover:bg-gray-900 transition-colors flex items-center justify-center gap-2 uppercase">
                                        <Package size={14} /> Remito
                                    </a>
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                                {esEstadoPedido(pedidoSeleccionado.estado) && TRANSICIONES_PEDIDO[pedidoSeleccionado.estado].map((destino) => {
                                    const accion = ACCIONES_ESTADO[destino];
                                    if (!accion) return null;
                                    return (
                                        <button
                                            key={destino}
                                            disabled={procesando}
                                            onClick={() => actualizarEstado(pedidoSeleccionado.id, destino)}
                                            className={`w-full py-3 rounded-xl text-xs font-black transition-colors flex items-center justify-center gap-2 uppercase disabled:opacity-50 ${accion.clase}`}
                                        >
                                            {accion.icono} {accion.texto}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}