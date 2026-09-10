"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
    Save, ArrowLeft, Package, DollarSign, Search, Plus, Edit2,
    Check, X, RefreshCw, AlertCircle, Eye, Layers, TrendingUp
} from "lucide-react";
import Link from "next/link";

interface ProductoAdmin {
    id: number;
    codigo_sku: string | null;
    nombre: string;
    descripcion: string | null;
    material: string | null;
    linea: string | null;
    indice_refraccion: number | null;
    rango_dioptrias: string | null;
    esfera_desde: number | null;
    esfera_hasta: number | null;
    cilindro_hasta: number | null;
    precio_base_usd: number;
    stock_actual: number | null;
    suma_max_pos: number | null;
    suma_max_neg: number | null;
}

export default function GestorProductosPage() {
    const router = useRouter();
    const [productos, setProductos] = useState<ProductoAdmin[]>([]);
    const [loading, setLoading] = useState(true);
    const [busqueda, setBusqueda] = useState("");
    const [filtroLinea, setFiltroLinea] = useState("TODAS");
    const [cotizacion, setCotizacion] = useState<number>(1480);

    // Estado para edición inline de precio
    const [editingPrecioId, setEditingPrecioId] = useState<number | null>(null);
    const [precioTemp, setPrecioTemp] = useState<string>("");
    const [guardandoPrecio, setGuardandoPrecio] = useState(false);

    // Estado para edición inline de stock
    const [editingStockId, setEditingStockId] = useState<number | null>(null);
    const [stockTemp, setStockTemp] = useState<string>("");
    const [guardandoStock, setGuardandoStock] = useState(false);

    // Modal de creación / edición completa
    const [modalAbierto, setModalAbierto] = useState(false);
    const [productoEditando, setProductoEditando] = useState<ProductoAdmin | null>(null);
    const [guardandoModal, setGuardandoModal] = useState(false);
    const [modalError, setModalError] = useState("");

    const [formModal, setFormModal] = useState({
        nombre: "",
        codigo_sku: "",
        descripcion: "",
        material: "",
        linea: "",
        precio_base_usd: "",
        stock_actual: "0",
        esfera_desde: "",
        esfera_hasta: "",
        cilindro_hasta: "",
        suma_max_pos: "",
        suma_max_neg: "",
    });

    const [mensajeExito, setMensajeExito] = useState("");

    // Cargar productos y cotización
    const cargarDatos = async () => {
        setLoading(true);
        try {
            const [resProd, resDolar] = await Promise.all([
                fetch("/api/admin/productos"),
                fetch("/api/dolar")
            ]);

            if (resProd.status === 401) {
                router.replace("/");
                return;
            }

            if (resProd.ok) {
                const dataProd = await resProd.json();
                setProductos(dataProd);
            }

            if (resDolar.ok) {
                const dataDolar = await resDolar.json();
                if (dataDolar.valor) setCotizacion(dataDolar.valor);
            }
        } catch (error) {
            console.error("Error al cargar datos:", error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const user = JSON.parse(localStorage.getItem("usuario_extrarango") || "{}");
        if (user.rol !== "ADMIN") {
            router.replace("/");
            return;
        }
        cargarDatos();
    }, [router]);

    // Líneas únicas para el selector de filtro
    const lineasDisponibles = useMemo(() => {
        const setLineas = new Set<string>();
        productos.forEach(p => {
            if (p.linea) setLineas.add(p.linea);
        });
        return Array.from(setLineas).sort();
    }, [productos]);

    // Filtrado de productos en memoria
    const productosFiltrados = useMemo(() => {
        return productos.filter(p => {
            const matchesBusqueda =
                !busqueda ||
                p.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
                (p.codigo_sku && p.codigo_sku.toLowerCase().includes(busqueda.toLowerCase())) ||
                (p.material && p.material.toLowerCase().includes(busqueda.toLowerCase())) ||
                (p.linea && p.linea.toLowerCase().includes(busqueda.toLowerCase()));

            const matchesLinea = filtroLinea === "TODAS" || p.linea === filtroLinea;

            return matchesBusqueda && matchesLinea;
        });
    }, [productos, busqueda, filtroLinea]);

    const mostrarNotificacion = (msg: string) => {
        setMensajeExito(msg);
        setTimeout(() => setMensajeExito(""), 4000);
    };

    // Guardar precio inline
    const handleGuardarPrecio = async (id: number) => {
        const valorNum = parseFloat(precioTemp);
        if (isNaN(valorNum) || valorNum < 0) {
            alert("Ingrese un precio válido en USD");
            return;
        }

        setGuardandoPrecio(true);
        try {
            const res = await fetch("/api/admin/productos", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id, precio_base_usd: valorNum })
            });

            if (res.ok) {
                setProductos(prev => prev.map(p => p.id === id ? { ...p, precio_base_usd: valorNum } : p));
                setEditingPrecioId(null);
                mostrarNotificacion("✅ Precio actualizado exitosamente");
            } else {
                const err = await res.json();
                alert(`Error: ${err.error || "No se pudo actualizar el precio"}`);
            }
        } catch {
            alert("Error de conexión");
        } finally {
            setGuardandoPrecio(false);
        }
    };

    // Guardar stock inline
    const handleGuardarStock = async (id: number, nuevoStock?: number) => {
        const valorNum = nuevoStock !== undefined ? nuevoStock : parseInt(stockTemp, 10);
        if (isNaN(valorNum) || valorNum < 0) {
            alert("Ingrese un stock válido");
            return;
        }

        setGuardandoStock(true);
        try {
            const res = await fetch("/api/admin/productos", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id, stock_actual: valorNum })
            });

            if (res.ok) {
                setProductos(prev => prev.map(p => p.id === id ? { ...p, stock_actual: valorNum } : p));
                setEditingStockId(null);
                mostrarNotificacion("✅ Stock actualizado exitosamente");
            } else {
                const err = await res.json();
                alert(`Error: ${err.error || "No se pudo actualizar el stock"}`);
            }
        } catch {
            alert("Error de conexión");
        } finally {
            setGuardandoStock(false);
        }
    };

    // Abrir modal de nuevo producto
    const abrirModalNuevo = () => {
        setProductoEditando(null);
        setFormModal({
            nombre: "",
            codigo_sku: "",
            descripcion: "",
            material: "ORGANICO",
            linea: "Monofocal Laboratorio",
            precio_base_usd: "",
            stock_actual: "0",
            esfera_desde: "-6.00",
            esfera_hasta: "4.00",
            cilindro_hasta: "-2.00",
            suma_max_pos: "4.00",
            suma_max_neg: "-6.00",
        });
        setModalError("");
        setModalAbierto(true);
    };

    // Abrir modal de edición completa
    const abrirModalEdicion = (p: ProductoAdmin) => {
        setProductoEditando(p);
        setFormModal({
            nombre: p.nombre,
            codigo_sku: p.codigo_sku || "",
            descripcion: p.descripcion || "",
            material: p.material || "",
            linea: p.linea || "",
            precio_base_usd: p.precio_base_usd.toString(),
            stock_actual: (p.stock_actual ?? 0).toString(),
            esfera_desde: p.esfera_desde !== null ? p.esfera_desde.toString() : "",
            esfera_hasta: p.esfera_hasta !== null ? p.esfera_hasta.toString() : "",
            cilindro_hasta: p.cilindro_hasta !== null ? p.cilindro_hasta.toString() : "",
            suma_max_pos: p.suma_max_pos !== null ? p.suma_max_pos.toString() : "",
            suma_max_neg: p.suma_max_neg !== null ? p.suma_max_neg.toString() : "",
        });
        setModalError("");
        setModalAbierto(true);
    };

    // Enviar modal (Crear o Actualizar)
    const handleGuardarModal = async (e: React.FormEvent) => {
        e.preventDefault();
        setGuardandoModal(true);
        setModalError("");

        const payload: any = {
            nombre: formModal.nombre,
            codigo_sku: formModal.codigo_sku || null,
            descripcion: formModal.descripcion || null,
            material: formModal.material || null,
            linea: formModal.linea || null,
            precio_base_usd: parseFloat(formModal.precio_base_usd),
            stock_actual: parseInt(formModal.stock_actual, 10) || 0,
            esfera_desde: formModal.esfera_desde !== "" ? parseFloat(formModal.esfera_desde) : null,
            esfera_hasta: formModal.esfera_hasta !== "" ? parseFloat(formModal.esfera_hasta) : null,
            cilindro_hasta: formModal.cilindro_hasta !== "" ? parseFloat(formModal.cilindro_hasta) : null,
            suma_max_pos: formModal.suma_max_pos !== "" ? parseFloat(formModal.suma_max_pos) : null,
            suma_max_neg: formModal.suma_max_neg !== "" ? parseFloat(formModal.suma_max_neg) : null,
        };

        try {
            const esEdicion = !!productoEditando;
            const method = esEdicion ? "PATCH" : "POST";
            if (esEdicion) {
                payload.id = productoEditando.id;
            }

            const res = await fetch("/api/admin/productos", {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            const data = await res.json();
            if (res.ok) {
                mostrarNotificacion(esEdicion ? "✅ Producto modificado exitosamente" : "✅ Producto creado exitosamente");
                setModalAbierto(false);
                cargarDatos();
            } else {
                setModalError(data.error || "Ocurrió un error al procesar el producto");
            }
        } catch {
            setModalError("Error de conexión al servidor");
        } finally {
            setGuardandoModal(false);
        }
    };

    return (
        <div className="min-h-screen bg-gray-50 pt-28 pb-16 px-4 md:px-10">
            <div className="max-w-7xl mx-auto space-y-6">

                {/* Notificación flotante */}
                {mensajeExito && (
                    <div className="fixed top-24 right-6 z-50 bg-[#00D1C1] text-white px-5 py-3 rounded-2xl shadow-xl font-bold flex items-center gap-2 animate-bounce">
                        <Check size={20} />
                        {mensajeExito}
                    </div>
                )}

                {/* Header y Acciones */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-200/80 shadow-sm">
                    <div className="flex items-center gap-4">
                        <Link
                            href="/admin/pedidos"
                            className="p-3 bg-gray-100 text-gray-600 rounded-xl hover:bg-[#1F4E79] hover:text-white transition-all shadow-sm"
                            title="Volver a Pedidos"
                        >
                            <ArrowLeft size={20} />
                        </Link>
                        <div>
                            <div className="flex items-center gap-2">
                                <Package className="text-[#00D1C1]" size={26} />
                                <h1 className="text-2xl md:text-3xl font-black text-[#1F4E79] tracking-tight uppercase">
                                    Catálogo de Cristales y Stock
                                </h1>
                            </div>
                            <p className="text-gray-500 text-xs md:text-sm mt-0.5">
                                Administrá precios base en USD, niveles de inventario y rangos dioptricos en tiempo real.
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 w-full md:w-auto">
                        <button
                            onClick={cargarDatos}
                            className="p-3 bg-gray-100 text-gray-600 rounded-xl hover:bg-gray-200 transition-colors"
                            title="Recargar catálogo"
                        >
                            <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
                        </button>
                        <button
                            onClick={abrirModalNuevo}
                            className="flex-1 md:flex-initial bg-[#00D1C1] text-white px-5 py-3 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-[#00b8a9] transition-all shadow-lg shadow-[#00D1C1]/20"
                        >
                            <Plus size={18} />
                            Nuevo Producto
                        </button>
                    </div>
                </div>

                {/* Métricas Rápidas */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">Total Catálogo</span>
                        <span className="text-2xl font-black text-[#1F4E79]">{productos.length}</span>
                        <span className="text-xs text-gray-400 block mt-0.5">Artículos registrados</span>
                    </div>

                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">Filtrados</span>
                        <span className="text-2xl font-black text-[#00D1C1]">{productosFiltrados.length}</span>
                        <span className="text-xs text-gray-400 block mt-0.5">Visibles en tabla</span>
                    </div>

                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block">Líneas de Producto</span>
                        <span className="text-2xl font-black text-indigo-600">{lineasDisponibles.length}</span>
                        <span className="text-xs text-gray-400 block mt-0.5">Familias ópticas</span>
                    </div>

                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block flex items-center gap-1">
                            <TrendingUp size={12} className="text-emerald-500" /> Dólar Vigente
                        </span>
                        <span className="text-2xl font-black text-emerald-600">${cotizacion}</span>
                        <span className="text-xs text-gray-400 block mt-0.5">Bluelytics Cache 1h</span>
                    </div>
                </div>

                {/* Barra de Búsqueda y Filtros */}
                <div className="bg-white p-4 rounded-2xl border border-gray-200/80 shadow-sm flex flex-col sm:flex-row gap-3">
                    <div className="flex-1 bg-gray-50 px-4 py-2.5 rounded-xl border border-gray-200 flex items-center gap-2">
                        <Search size={18} className="text-gray-400 shrink-0" />
                        <input
                            type="text"
                            placeholder="Buscar por nombre, SKU, material o línea..."
                            value={busqueda}
                            onChange={(e) => setBusqueda(e.target.value)}
                            className="bg-transparent outline-none text-sm w-full font-medium text-gray-700"
                        />
                        {busqueda && (
                            <button onClick={() => setBusqueda("")} className="text-gray-400 hover:text-gray-600">
                                <X size={16} />
                            </button>
                        )}
                    </div>

                    <div className="sm:w-64">
                        <select
                            value={filtroLinea}
                            onChange={(e) => setFiltroLinea(e.target.value)}
                            className="w-full bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 focus:outline-none focus:border-[#00D1C1]"
                        >
                            <option value="TODAS">📁 Todas las líneas ({productos.length})</option>
                            {lineasDisponibles.map(linea => (
                                <option key={linea} value={linea}>
                                    {linea}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Tabla de Productos */}
                <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden">
                    {loading ? (
                        <div className="py-20 text-center font-bold text-[#1F4E79] flex flex-col items-center gap-3">
                            <RefreshCw size={28} className="animate-spin text-[#00D1C1]" />
                            <span>Cargando catálogo completo de cristales...</span>
                        </div>
                    ) : productosFiltrados.length === 0 ? (
                        <div className="py-16 text-center text-gray-400 font-medium">
                            No se encontraron productos coincidentes con los filtros actuales.
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-gray-50/80 text-[10px] font-black text-gray-400 uppercase tracking-wider border-b border-gray-200">
                                        <th className="py-3.5 px-4">SKU / Producto</th>
                                        <th className="py-3.5 px-4">Línea & Material</th>
                                        <th className="py-3.5 px-4 text-center">Rangos Ópticos</th>
                                        <th className="py-3.5 px-4 text-center">Precio Base USD (Par)</th>
                                        <th className="py-3.5 px-4 text-center">Stock</th>
                                        <th className="py-3.5 px-4 text-right">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-sm">
                                    {productosFiltrados.map((p) => {
                                        const isStockLinea = (p.linea || "").toLowerCase().includes("stock");
                                        const precioArs = Math.round(p.precio_base_usd * cotizacion);

                                        return (
                                            <tr key={p.id} className="hover:bg-gray-50/60 transition-colors">
                                                {/* SKU & Nombre */}
                                                <td className="py-3 px-4">
                                                    <div className="flex flex-col">
                                                        <span className="font-mono text-[10px] font-bold text-gray-400">
                                                            {p.codigo_sku || `#${p.id}`}
                                                        </span>
                                                        <span className="font-bold text-[#1F4E79] leading-tight">
                                                            {p.nombre}
                                                        </span>
                                                    </div>
                                                </td>

                                                {/* Línea & Material */}
                                                <td className="py-3 px-4">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                                            isStockLinea
                                                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                                : "bg-blue-50 text-blue-700 border border-blue-200"
                                                        }`}>
                                                            {p.linea || "Sin Línea"}
                                                        </span>
                                                        {p.material && (
                                                            <span className="text-[10px] font-medium text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md">
                                                                {p.material}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>

                                                {/* Rangos Ópticos */}
                                                <td className="py-3 px-4 text-center">
                                                    <div className="text-[11px] font-mono text-gray-600 flex flex-col items-center">
                                                        <span>
                                                            SPH: {p.esfera_desde !== null ? `${p.esfera_desde >= 0 ? '+' : ''}${p.esfera_desde.toFixed(2)}` : "—"} a {p.esfera_hasta !== null ? `${p.esfera_hasta >= 0 ? '+' : ''}${p.esfera_hasta.toFixed(2)}` : "—"}
                                                        </span>
                                                        <span className="text-gray-400 text-[10px]">
                                                            CYL: {p.cilindro_hasta !== null ? `±${Math.abs(p.cilindro_hasta).toFixed(2)}` : "—"}
                                                            {p.suma_max_pos !== null && ` | Σ+:${p.suma_max_pos.toFixed(2)}`}
                                                            {p.suma_max_neg !== null && ` | Σ-:${p.suma_max_neg.toFixed(2)}`}
                                                        </span>
                                                    </div>
                                                </td>

                                                {/* Precio Base USD - Inline editable */}
                                                <td className="py-3 px-4 text-center">
                                                    {editingPrecioId === p.id ? (
                                                        <div className="flex items-center justify-center gap-1">
                                                            <input
                                                                type="number"
                                                                step="0.01"
                                                                value={precioTemp}
                                                                onChange={(e) => setPrecioTemp(e.target.value)}
                                                                onKeyDown={(e) => e.key === "Enter" && handleGuardarPrecio(p.id)}
                                                                className="w-20 bg-amber-50 border-2 border-amber-300 rounded-lg px-2 py-1 text-xs font-mono font-bold text-center focus:outline-none"
                                                                autoFocus
                                                            />
                                                            <button
                                                                onClick={() => handleGuardarPrecio(p.id)}
                                                                disabled={guardandoPrecio}
                                                                className="p-1 bg-emerald-500 text-white rounded-md hover:bg-emerald-600 disabled:opacity-50"
                                                                title="Guardar"
                                                            >
                                                                <Check size={14} />
                                                            </button>
                                                            <button
                                                                onClick={() => setEditingPrecioId(null)}
                                                                className="p-1 bg-gray-200 text-gray-600 rounded-md hover:bg-gray-300"
                                                                title="Cancelar"
                                                            >
                                                                <X size={14} />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            onClick={() => {
                                                                setEditingPrecioId(p.id);
                                                                setPrecioTemp(p.precio_base_usd.toString());
                                                            }}
                                                            className="group flex flex-col items-center justify-center mx-auto hover:bg-amber-50 px-2 py-1 rounded-lg transition-colors border border-transparent hover:border-amber-200"
                                                            title="Clic para editar precio USD"
                                                        >
                                                            <div className="flex items-center gap-1">
                                                                <span className="font-mono font-black text-sm text-[#1F4E79] group-hover:text-amber-700">
                                                                    U$D {p.precio_base_usd.toFixed(2)}
                                                                </span>
                                                                <Edit2 size={12} className="text-gray-300 group-hover:text-amber-600" />
                                                            </div>
                                                            <span className="text-[10px] text-gray-400 group-hover:text-amber-700/80 font-medium">
                                                                ~${precioArs.toLocaleString('es-AR')} ARS
                                                            </span>
                                                        </button>
                                                    )}
                                                </td>

                                                {/* Stock - Inline editable */}
                                                <td className="py-3 px-4 text-center">
                                                    {editingStockId === p.id ? (
                                                        <div className="flex items-center justify-center gap-1">
                                                            <input
                                                                type="number"
                                                                value={stockTemp}
                                                                onChange={(e) => setStockTemp(e.target.value)}
                                                                onKeyDown={(e) => e.key === "Enter" && handleGuardarStock(p.id)}
                                                                className="w-16 bg-amber-50 border-2 border-amber-300 rounded-lg px-2 py-1 text-xs font-mono font-bold text-center focus:outline-none"
                                                                autoFocus
                                                            />
                                                            <button
                                                                onClick={() => handleGuardarStock(p.id)}
                                                                disabled={guardandoStock}
                                                                className="p-1 bg-emerald-500 text-white rounded-md hover:bg-emerald-600 disabled:opacity-50"
                                                                title="Guardar"
                                                            >
                                                                <Check size={14} />
                                                            </button>
                                                            <button
                                                                onClick={() => setEditingStockId(null)}
                                                                className="p-1 bg-gray-200 text-gray-600 rounded-md hover:bg-gray-300"
                                                                title="Cancelar"
                                                            >
                                                                <X size={14} />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="flex items-center justify-center gap-1.5">
                                                            <span className={`text-xs font-mono font-bold px-2.5 py-1 rounded-full ${
                                                                (p.stock_actual ?? 0) > 10
                                                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                                    : (p.stock_actual ?? 0) > 0
                                                                    ? "bg-amber-50 text-amber-700 border border-amber-200"
                                                                    : "bg-red-50 text-red-600 border border-red-200"
                                                            }`}>
                                                                {p.stock_actual ?? 0} u.
                                                            </span>

                                                            {/* Botones rápidos +/- para stock */}
                                                            {isStockLinea && (
                                                                <div className="flex items-center gap-0.5">
                                                                    <button
                                                                        onClick={() => handleGuardarStock(p.id, Math.max(0, (p.stock_actual ?? 0) - 1))}
                                                                        className="w-5 h-5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded flex items-center justify-center text-xs font-black"
                                                                        title="Restar 1 unidad"
                                                                    >
                                                                        -
                                                                    </button>
                                                                    <button
                                                                        onClick={() => handleGuardarStock(p.id, (p.stock_actual ?? 0) + 1)}
                                                                        className="w-5 h-5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded flex items-center justify-center text-xs font-black"
                                                                        title="Sumar 1 unidad"
                                                                    >
                                                                        +
                                                                    </button>
                                                                </div>
                                                            )}

                                                            <button
                                                                onClick={() => {
                                                                    setEditingStockId(p.id);
                                                                    setStockTemp((p.stock_actual ?? 0).toString());
                                                                }}
                                                                className="text-gray-300 hover:text-gray-600 p-0.5"
                                                                title="Editar stock manual"
                                                            >
                                                                <Edit2 size={12} />
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>

                                                {/* Acciones */}
                                                <td className="py-3 px-4 text-right">
                                                    <button
                                                        onClick={() => abrirModalEdicion(p)}
                                                        className="p-2 bg-gray-100 text-gray-600 rounded-xl hover:bg-[#1F4E79] hover:text-white transition-all shadow-sm"
                                                        title="Editar detalles completos"
                                                    >
                                                        <Edit2 size={14} />
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

            </div>

            {/* Modal para Crear / Editar Producto */}
            {modalAbierto && (
                <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-100 p-6 md:p-8 space-y-6">
                        <div className="flex justify-between items-center border-b border-gray-100 pb-4">
                            <div>
                                <h2 className="text-xl font-black text-[#1F4E79] uppercase tracking-tight">
                                    {productoEditando ? "Editar Cristal / Lente" : "Nuevo Cristal / Lente"}
                                </h2>
                                <p className="text-gray-400 text-xs mt-0.5">
                                    {productoEditando ? `Modificando ID #${productoEditando.id}` : "Completá los datos técnicos del nuevo producto"}
                                </p>
                            </div>
                            <button
                                onClick={() => setModalAbierto(false)}
                                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {modalError && (
                            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-xs font-bold flex items-center gap-2">
                                <AlertCircle size={16} />
                                {modalError}
                            </div>
                        )}

                        <form onSubmit={handleGuardarModal} className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="col-span-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                                        Nombre del Producto *
                                    </label>
                                    <input
                                        required
                                        value={formModal.nombre}
                                        onChange={(e) => setFormModal({ ...formModal, nombre: e.target.value })}
                                        className="w-full bg-gray-50 p-3 rounded-xl border border-gray-200 font-bold text-[#1F4E79] focus:outline-none focus:border-[#00D1C1]"
                                        placeholder="Ej: Antirreflejo Blue Cut 1.56"
                                    />
                                </div>

                                <div>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                                        Código SKU
                                    </label>
                                    <input
                                        value={formModal.codigo_sku}
                                        onChange={(e) => setFormModal({ ...formModal, codigo_sku: e.target.value })}
                                        className="w-full bg-gray-50 p-3 rounded-xl border border-gray-200 font-mono focus:outline-none focus:border-[#00D1C1]"
                                        placeholder="Ej: LENS-BLU-01"
                                    />
                                </div>

                                <div>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                                        Precio Base USD (Par) *
                                    </label>
                                    <input
                                        required
                                        type="number"
                                        step="0.01"
                                        value={formModal.precio_base_usd}
                                        onChange={(e) => setFormModal({ ...formModal, precio_base_usd: e.target.value })}
                                        className="w-full bg-gray-50 p-3 rounded-xl border border-gray-200 font-mono font-bold focus:outline-none focus:border-[#00D1C1]"
                                        placeholder="0.00"
                                    />
                                </div>

                                <div>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                                        Línea
                                    </label>
                                    <input
                                        value={formModal.linea}
                                        onChange={(e) => setFormModal({ ...formModal, linea: e.target.value })}
                                        className="w-full bg-gray-50 p-3 rounded-xl border border-gray-200 focus:outline-none focus:border-[#00D1C1]"
                                        placeholder="Ej: Monofocal Laboratorio, Stock"
                                    />
                                </div>

                                <div>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                                        Material
                                    </label>
                                    <input
                                        value={formModal.material}
                                        onChange={(e) => setFormModal({ ...formModal, material: e.target.value })}
                                        className="w-full bg-gray-50 p-3 rounded-xl border border-gray-200 focus:outline-none focus:border-[#00D1C1]"
                                        placeholder="Ej: ORGANICO, MINERAL, POLICARBONATO"
                                    />
                                </div>

                                <div>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                                        Stock Actual
                                    </label>
                                    <input
                                        type="number"
                                        value={formModal.stock_actual}
                                        onChange={(e) => setFormModal({ ...formModal, stock_actual: e.target.value })}
                                        className="w-full bg-gray-50 p-3 rounded-xl border border-gray-200 font-mono focus:outline-none focus:border-[#00D1C1]"
                                        placeholder="0"
                                    />
                                </div>

                                <div className="col-span-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1">
                                        Descripción
                                    </label>
                                    <textarea
                                        rows={2}
                                        value={formModal.descripcion}
                                        onChange={(e) => setFormModal({ ...formModal, descripcion: e.target.value })}
                                        className="w-full bg-gray-50 p-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#00D1C1]"
                                        placeholder="Detalles ópticos, tratamientos incluidos o notas técnicas..."
                                    />
                                </div>
                            </div>

                            {/* Límites Ópticos */}
                            <div className="pt-4 border-t border-gray-100">
                                <span className="text-xs font-black text-[#1F4E79] uppercase tracking-wider block mb-3">
                                    ⚙️ Límites de Graduación y Fabricación
                                </span>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 block mb-1">Esfera Desde (Min)</label>
                                        <input
                                            type="number"
                                            step="0.25"
                                            value={formModal.esfera_desde}
                                            onChange={(e) => setFormModal({ ...formModal, esfera_desde: e.target.value })}
                                            className="w-full bg-gray-50 p-2.5 rounded-xl border border-gray-200 font-mono text-xs focus:outline-none focus:border-[#00D1C1]"
                                            placeholder="-6.00"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 block mb-1">Esfera Hasta (Max)</label>
                                        <input
                                            type="number"
                                            step="0.25"
                                            value={formModal.esfera_hasta}
                                            onChange={(e) => setFormModal({ ...formModal, esfera_hasta: e.target.value })}
                                            className="w-full bg-gray-50 p-2.5 rounded-xl border border-gray-200 font-mono text-xs focus:outline-none focus:border-[#00D1C1]"
                                            placeholder="+4.00"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 block mb-1">Cilindro Hasta</label>
                                        <input
                                            type="number"
                                            step="0.25"
                                            value={formModal.cilindro_hasta}
                                            onChange={(e) => setFormModal({ ...formModal, cilindro_hasta: e.target.value })}
                                            className="w-full bg-gray-50 p-2.5 rounded-xl border border-gray-200 font-mono text-xs focus:outline-none focus:border-[#00D1C1]"
                                            placeholder="-2.00"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 block mb-1">Suma (+) Manual</label>
                                        <input
                                            type="number"
                                            step="0.25"
                                            value={formModal.suma_max_pos}
                                            onChange={(e) => setFormModal({ ...formModal, suma_max_pos: e.target.value })}
                                            className="w-full bg-gray-50 p-2.5 rounded-xl border border-gray-200 font-mono text-xs focus:outline-none focus:border-[#00D1C1]"
                                            placeholder="+4.00"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 block mb-1">Suma (-) Manual</label>
                                        <input
                                            type="number"
                                            step="0.25"
                                            value={formModal.suma_max_neg}
                                            onChange={(e) => setFormModal({ ...formModal, suma_max_neg: e.target.value })}
                                            className="w-full bg-gray-50 p-2.5 rounded-xl border border-gray-200 font-mono text-xs focus:outline-none focus:border-[#00D1C1]"
                                            placeholder="-6.00"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="pt-4 flex justify-end gap-3 border-t border-gray-100">
                                <button
                                    type="button"
                                    onClick={() => setModalAbierto(false)}
                                    className="px-5 py-3 rounded-xl border border-gray-200 font-bold text-xs text-gray-600 hover:bg-gray-50 transition-colors uppercase tracking-wider"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={guardandoModal}
                                    className="bg-[#1F4E79] text-white px-7 py-3 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-2 hover:bg-[#163a5c] transition-all shadow-lg shadow-[#1F4E79]/20 disabled:opacity-50"
                                >
                                    <Save size={16} />
                                    {guardandoModal ? "Guardando..." : productoEditando ? "Actualizar Producto" : "Crear Producto"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}