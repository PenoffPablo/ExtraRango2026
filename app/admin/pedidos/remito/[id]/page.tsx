"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Printer } from "lucide-react";
import { nombresTratamientos, type PedidoApi } from "@/lib/tipos-api";

export default function RemitoPage() {
    const params = useParams();
    const [pedido, setPedido] = useState<PedidoApi | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // Buscar los datos del pedido específico
        fetch(`/api/admin/pedidos/${params.id}`)
            .then(async res => {
                setPedido(res.ok ? ((await res.json()) as PedidoApi) : null);
                setLoading(false);
            })
            .catch(err => {
                console.error(err);
                setLoading(false);
            });
    }, [params.id]);

    if (loading) return <div className="p-10 text-center">Cargando remito...</div>;
    if (!pedido) return <div className="p-10 text-center text-red-500">Pedido no encontrado</div>;

    return (
        <div className="bg-white min-h-screen text-black pt-32 px-8 pb-8 font-sans">

            {/* Estilos específicos para impresión */}
            <style jsx global>{`
                @media print {
                    /* Ocultamos el botón de imprimir */
                    .no-print { display: none !important; }
                    
                    /* CAMBIO 2: Ocultamos el Header y Footer de la web para que no salgan en el PDF */
                    header, footer { display: none !important; }
                    
                    /* Ajustes para la hoja */
                    body { -webkit-print-color-adjust: exact; background: white; }
                    @page { margin: 0; size: A4; }
                    .remito-container { border: none; } /* Opcional: quitar borde en impresión */
                }

                /* Estilos normales (Pantalla) */
                .remito-container {
                    border: 1px solid #000;
                    position: relative;
                    padding: 20px;
                    max-width: 800px;
                    margin: 0 auto;
                    background: white;
                    box-shadow: 0 10px 30px -10px rgba(0,0,0,0.1); /* Sombrita para que destaque */
                }
                /* ... (resto de tus estilos CSS igual que antes) ... */
                .header {
                    display: flex;
                    justify-content: space-between;
                    border-bottom: 2px solid #000;
                    padding-bottom: 20px;
                    position: relative;
                    margin-bottom: 20px;
                }
                .r-box {
                    position: absolute;
                    left: 50%;
                    top: -21px;
                    transform: translateX(-50%);
                    width: 50px;
                    height: 50px;
                    background: white;
                    border: 1px solid #000;
                    border-top: none;
                    text-align: center;
                    font-size: 30px;
                    font-weight: bold;
                    line-height: 50px;
                }
                .watermark {
                    position: absolute;
                    top: 50%;
                    left: 50%;
                    transform: translate(-50%, -50%) rotate(-45deg);
                    font-size: 100px;
                    color: rgba(0,0,0,0.05);
                    pointer-events: none;
                    font-weight: bold;
                    z-index: 0;
                }
                .info-row {
                    display: flex;
                    margin-bottom: 5px;
                }
                .info-label {
                    font-weight: bold;
                    width: 100px;
                }
                .items-table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-top: 20px;
                    margin-bottom: 20px;
                }
                .items-table th {
                    border: 1px solid #000;
                    background-color: #f0f0f0;
                    padding: 8px;
                    font-size: 12px;
                    text-transform: uppercase;
                }
                .items-table td {
                    border: 1px solid #000;
                    padding: 8px;
                    font-size: 12px;
                }
            `}</style>

            {/* BOTÓN IMPRIMIR*/}
            <div className="no-print text-center mb-8">
                <button
                    onClick={() => window.print()}
                    className="bg-[#1F4E79] text-white px-8 py-4 rounded-xl font-black text-lg flex items-center gap-3 mx-auto hover:bg-[#153a5a] transition-all shadow-xl hover:scale-105 active:scale-95 cursor-pointer"
                >
                    <Printer size={24} />
                    IMPRIMIR / GUARDAR PDF
                </button>
                <p className="text-gray-400 text-sm mt-2">
                    Tip: En la ventana que se abre, selecciona &quot;Destino: Guardar como PDF&quot;
                </p>
            </div>
            <div className="remito-container">
                <div className="watermark">EXTRARANGO</div>

                <div className="header flex flex-col md:flex-row justify-between relative border-b-2 border-black pb-5 mb-5 gap-6 md:gap-0 mt-8 md:mt-0">
                    <div className="r-box">R</div>
                    <div className="w-full md:w-1/2 md:pr-8 md:border-r border-gray-300 text-center md:text-left">
                        <h1 className="text-3xl font-black tracking-tighter mb-4">EXTRARANGO</h1>
                        <div className="text-xs leading-relaxed">
                            <p><strong>Domicilio:</strong> Córdoba 270, Mendoza</p>
                            <p><strong>Teléfono:</strong> 2615542045</p>
                            <p><strong>Código Postal:</strong> 5500</p>
                            <p className="mt-2 text-gray-500">AP CALIBRADOS</p>
                        </div>
                    </div>
                    <div className="w-full md:w-1/2 md:pl-8 text-center md:text-right flex flex-col justify-between">
                        <div>
                            <div className="font-bold text-lg mb-1">REMITO</div>
                            <div className="text-[10px] font-bold uppercase mb-4">&quot;Documento no válido como factura&quot;</div>
                            <div className="text-xl font-mono font-bold">
                                Nro: {String(pedido.id).padStart(4, '0')} - {String(pedido.id).padStart(8, '0')}
                            </div>
                        </div>
                        <div className="text-sm mt-4 md:mt-0">
                            <strong>FECHA:</strong> {new Date(pedido.fecha_pedido).toLocaleDateString()}
                        </div>
                    </div>
                </div>

                <div className="border border-black p-4 mb-6 text-sm bg-gray-50">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="info-row flex flex-col sm:flex-row">
                            <span className="info-label w-full sm:w-[100px] mb-1 sm:mb-0">Destinatario:</span>
                            <span className="uppercase break-words">{pedido.usuarios?.nombre} {pedido.usuarios?.apellido}</span>
                        </div>
                        <div className="info-row flex flex-col sm:flex-row">
                            <span className="info-label w-full sm:w-[100px] mb-1 sm:mb-0">CUIT/CUIL:</span>
                            <span className="break-words">{pedido.usuarios?.cuil}</span>
                        </div>
                        <div className="info-row flex flex-col sm:flex-row">
                            <span className="info-label w-full sm:w-[100px] mb-1 sm:mb-0">Email:</span>
                            <span className="break-words max-w-xs">{pedido.usuarios?.email}</span>
                        </div>
                        <div className="info-row flex flex-col sm:flex-row">
                            <span className="info-label w-full sm:w-[100px] mb-1 sm:mb-0">Dirección:</span>
                            <span className="uppercase break-words">
                                {pedido.direccion_envio || `${pedido.usuarios?.calle || '-'} ${pedido.usuarios?.numeracion || ''} ${pedido.usuarios?.departamento ? 'Dpto ' + pedido.usuarios?.departamento : ''}`.trim()}
                                {(pedido.codigo_postal || pedido.usuarios?.codigo_postal) ? ` (CP: ${pedido.codigo_postal || pedido.usuarios?.codigo_postal})` : ''}
                                {(pedido.localidad || pedido.usuarios?.localidad) ? ` - ${pedido.localidad || pedido.usuarios?.localidad}` : ''}
                                {(pedido.provincia_envio || pedido.usuarios?.provincia) ? `, ${pedido.provincia_envio || pedido.usuarios?.provincia}` : ''}
                            </span>
                        </div>
                        <div className="info-row flex flex-col sm:flex-row">
                            <span className="info-label w-full sm:w-[100px] mb-1 sm:mb-0">Teléfono:</span>
                            <span className="break-words">{pedido.usuarios?.telefono || 'No especificado'}</span>
                        </div>
                    </div>
                </div>

                <div className="w-full overflow-x-auto border border-black mb-6">
                    <table className="items-table min-w-[600px] w-full m-0 border-none">
                        <thead>
                            <tr>
                            <th className="w-[10%] text-center">Cant.</th>
                            <th className="w-[60%] text-left">Descripción</th>
                            <th className="w-[15%] text-center">Detalle</th>
                            <th className="w-[15%] text-right">Unitario (ARS)</th>
                        </tr>
                    </thead>
                    <tbody>
                        {pedido.detalles_pedido.map((item, i) => (
                            <tr key={i}>
                                <td className="text-center font-bold">{item.cantidad}</td>
                                <td>
                                    <span className="font-bold">{item.nombre_snapshot || item.productos?.nombre || "Producto Personalizado"}</span>
                                    {item.productos?.codigo_sku && <div className="text-[10px] text-gray-500 mt-1">Ref: {item.productos.codigo_sku}</div>}
                                    {nombresTratamientos(item).length > 0 && <div className="text-[10px] text-gray-700 mt-1">Tratamientos: {nombresTratamientos(item).join(" + ")}</div>}
                                </td>
                                <td className="text-center text-[10px] py-2">
                                    <div className="font-bold mb-1">{item.ojo === "AMBOS" ? "PAR" : `UNIDAD (${item.ojo})`}</div>
                                    <div className="flex flex-col items-center gap-0.5 text-[9.5px]">
                                        <div className="flex justify-center gap-2">
                                            {item.esfera !== null && item.esfera !== undefined && <span>Esf: {Number(item.esfera).toFixed(2)}</span>}
                                            {item.cilindro !== null && item.cilindro !== undefined && <span>Cil: {Number(item.cilindro).toFixed(2)}</span>}
                                            {item.eje !== null && item.eje !== undefined && <span>Eje: {item.eje}°</span>}
                                        </div>
                                        {item.adicion !== null && item.adicion !== undefined && <div className="font-bold w-full mx-auto" style={{ color: '#b45309' }}>ADD: +{Number(item.adicion).toFixed(2)}</div>}
                                        {item.prisma !== null && item.prisma !== undefined && <div className="font-bold w-full mx-auto mt-0.5" style={{ color: '#6d28d9' }}>Pri: {Number(item.prisma).toFixed(2)}Δ {item.eje_prisma != null ? `(B:${item.eje_prisma}°)` : ""}</div>}
                                        {item.armazon_transversal !== null && item.armazon_transversal !== undefined && <div className="text-gray-600 font-medium tracking-tighter w-full mx-auto mt-0.5">A:{item.armazon_transversal} B:{item.armazon_altura} ED:{item.armazon_diagonal} DBL:{item.armazon_puente}</div>}
                                        {item.campo_visual_mm !== null && item.campo_visual_mm !== undefined && <div className="font-bold w-full mx-auto mt-0.5" style={{ color: '#4338ca' }}>Campo: {Number(item.campo_visual_mm)} mm</div>}
                                    </div>
                                </td>
                                <td className="text-right font-mono text-xs font-medium">
                                    ${Number(item.precio_unitario_ars).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                </div>

                <div className="flex flex-col md:flex-row justify-between items-start md:items-end mt-8 border-t border-black pt-4 gap-6 md:gap-0">
                    <div className="text-[10px] w-full md:w-[55%] text-gray-600 text-center md:text-left space-y-1">
                        <div>Declaramos que los bienes detallados en este remito son propiedad del destinatario. Controlar mercadería antes de firmar.</div>
                        {pedido.metodo_envio && (
                            <div><strong>Transporte / Envío:</strong> {pedido.metodo_envio}</div>
                        )}
                        {pedido.notas_cliente && (
                            <div><strong>Notas del Cliente:</strong> {pedido.notas_cliente}</div>
                        )}
                    </div>

                    <div className="text-center md:text-right w-full md:w-auto space-y-1">
                        <div className="flex justify-between md:justify-end gap-6 text-xs text-gray-600">
                            <span className="font-bold uppercase">Subtotal Neto:</span>
                            <span className="font-mono font-bold">${Number(pedido.total_ars).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        {pedido.tipo_comprobante === "FACTURA_A" && (
                            <div className="flex justify-between md:justify-end gap-6 text-xs text-blue-700">
                                <span className="font-bold uppercase">IVA (21%):</span>
                                <span className="font-mono font-bold">+${Number(pedido.monto_iva_ars || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            </div>
                        )}
                        <div className="flex justify-between md:justify-end gap-6 pt-1.5 border-t border-black">
                            <span className="text-xs font-black uppercase text-[#1F4E79]">
                                {pedido.tipo_comprobante === "FACTURA_A" ? "Total Factura A (ARS):" : "Total Remito (ARS):"}
                            </span>
                            <span className="text-2xl font-black font-mono text-[#1F4E79]">
                                ${(Number(pedido.total_ars) + Number(pedido.monto_iva_ars || 0)).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex flex-col md:flex-row justify-between items-center md:items-start mt-16 px-4 md:px-8 pb-4 gap-12 md:gap-0">
                    <div className="border-t border-black w-48 text-center text-xs pt-2">Firma del Remitente</div>
                    <div className="border-t border-black w-48 text-center text-xs pt-2">Firma del Destinatario</div>
                </div>
            </div>
        </div>
    );
}