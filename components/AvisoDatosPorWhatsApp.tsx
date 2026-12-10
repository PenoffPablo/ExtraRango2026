import { MessageCircle } from "lucide-react";
import { WHATSAPP_EXTRARANGO_DISPLAY, WHATSAPP_EXTRARANGO_NUMERO } from "@/lib/cuentas-bancarias";

/** Se muestra en lugar de los datos bancarios mientras la cuenta no está configurada. */
export default function AvisoDatosPorWhatsApp({ pedidoId }: { pedidoId?: number | string }) {
    const texto = pedidoId ? `Hola ExtraRango, necesito los datos para transferir el pedido #${pedidoId}.` : "Hola ExtraRango, necesito los datos para transferir mi pedido.";
    return (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 leading-relaxed space-y-2">
            <p>
                Los datos para la transferencia te los pasamos por WhatsApp: escribinos al <strong>{WHATSAPP_EXTRARANGO_DISPLAY}</strong>
                {pedidoId ? <> indicando el pedido <strong>#{pedidoId}</strong></> : null}.
            </p>
            <a
                href={`https://wa.me/${WHATSAPP_EXTRARANGO_NUMERO}?text=${encodeURIComponent(texto)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-black text-emerald-700 hover:text-emerald-800"
            >
                <MessageCircle size={14} /> Pedir los datos por WhatsApp
            </a>
        </div>
    );
}
