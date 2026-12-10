"use client";
import { useState } from "react";
import Link from "next/link";

export default function RecuperarPage() {
    const [email, setEmail] = useState("");
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setLoading(true);
        try {
            const res = await fetch("/api/auth/recuperar", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            });
            const data = await res.json();
            if (!res.ok) setError(data.error || "No se pudo procesar el pedido.");
            else setMensaje(data.mensaje);
        } catch {
            setError("Error de conexión");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 pt-20">
            <div className="bg-white p-8 rounded-2xl shadow-xl w-[400px] max-w-sm border border-gray-100">
                <div className="text-center mb-8">
                    <h2 className="text-2xl font-black text-[#1F4E79] tracking-tighter uppercase">Recuperar contraseña</h2>
                    <p className="text-gray-400 text-xs font-medium mt-1">Te enviamos un enlace a tu email para elegir una nueva</p>
                </div>

                {mensaje ? (
                    <div className="bg-emerald-50 text-emerald-700 text-sm font-medium p-4 rounded-xl border border-emerald-100 text-center" role="status">
                        {mensaje}
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        {error && (
                            <div className="bg-red-50 text-red-500 text-xs font-bold p-3 rounded-lg border border-red-100 text-center">{error}</div>
                        )}
                        <div>
                            <label htmlFor="email" className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Email de tu cuenta</label>
                            <input
                                id="email"
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="w-full bg-gray-50 border border-gray-200 p-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00D1C1] transition-all"
                            />
                        </div>
                        <button
                            disabled={loading}
                            className="w-full bg-[#1F4E79] text-white font-bold py-2 rounded-xl hover:bg-[#163A5C] transition-colors disabled:opacity-50 mt-2 shadow-lg shadow-[#1F4E79]/20"
                        >
                            {loading ? "Enviando..." : "ENVIAR ENLACE"}
                        </button>
                    </form>
                )}

                <div className="mt-8 text-center border-t border-gray-100 pt-6">
                    <Link href="/login" className="text-[#00D1C1] font-bold text-sm hover:underline uppercase tracking-wide">
                        Volver a ingresar
                    </Link>
                </div>
            </div>
        </div>
    );
}
