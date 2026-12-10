"use client";
import { useState } from "react";
import Link from "next/link";
import { guardarUsuarioLocal } from "@/lib/carrito";

export default function RestablecerForm({ token }: { token: string }) {
    const [password, setPassword] = useState("");
    const [confirmacion, setConfirmacion] = useState("");
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        if (password !== confirmacion) {
            setError("Las contraseñas no coinciden.");
            return;
        }
        setLoading(true);
        try {
            const res = await fetch("/api/auth/restablecer", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, password }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || "No se pudo cambiar la contraseña.");
            } else {
                // Las sesiones abiertas quedaron invalidadas: limpiar el usuario guardado en el navegador
                guardarUsuarioLocal(null);
                setMensaje(data.mensaje);
            }
        } catch {
            setError("Error de conexión");
        } finally {
            setLoading(false);
        }
    };

    const claseInput = "w-full bg-gray-50 border border-gray-200 p-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00D1C1] transition-all";

    return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 pt-20">
            <div className="bg-white p-8 rounded-2xl shadow-xl w-[400px] max-w-sm border border-gray-100">
                <div className="text-center mb-8">
                    <h2 className="text-2xl font-black text-[#1F4E79] tracking-tighter uppercase">Nueva contraseña</h2>
                    <p className="text-gray-400 text-xs font-medium mt-1">Mínimo 8 caracteres, con al menos una letra y un número</p>
                </div>

                {mensaje ? (
                    <div className="space-y-6 text-center">
                        <div className="bg-emerald-50 text-emerald-700 text-sm font-medium p-4 rounded-xl border border-emerald-100" role="status">{mensaje}</div>
                        <Link href="/login" className="inline-block bg-[#1F4E79] text-white font-bold py-2 px-6 rounded-xl hover:bg-[#163A5C]">INGRESAR</Link>
                    </div>
                ) : !token ? (
                    <div className="space-y-6 text-center">
                        <div className="bg-red-50 text-red-500 text-xs font-bold p-3 rounded-lg border border-red-100">
                            El enlace está incompleto. Abrilo de nuevo desde el email o pedí uno nuevo.
                        </div>
                        <Link href="/recuperar" className="text-[#00D1C1] font-bold text-sm hover:underline uppercase tracking-wide">Pedir un enlace nuevo</Link>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        {error && (
                            <div className="bg-red-50 text-red-500 text-xs font-bold p-3 rounded-lg border border-red-100 text-center">
                                {error}
                                {error.includes("Pedí uno nuevo") && (
                                    <div className="mt-2"><Link href="/recuperar" className="underline">Pedir un enlace nuevo</Link></div>
                                )}
                            </div>
                        )}
                        <div>
                            <label htmlFor="password" className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Contraseña nueva</label>
                            <input id="password" type="password" required minLength={8} autoComplete="new-password"
                                value={password} onChange={(e) => setPassword(e.target.value)} className={claseInput} />
                        </div>
                        <div>
                            <label htmlFor="confirmacion" className="text-[10px] font-bold text-gray-400 uppercase tracking-widest ml-1">Repetir contraseña</label>
                            <input id="confirmacion" type="password" required minLength={8} autoComplete="new-password"
                                value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} className={claseInput} />
                        </div>
                        <button
                            disabled={loading}
                            className="w-full bg-[#1F4E79] text-white font-bold py-2 rounded-xl hover:bg-[#163A5C] transition-colors disabled:opacity-50 mt-2 shadow-lg shadow-[#1F4E79]/20"
                        >
                            {loading ? "Guardando..." : "GUARDAR CONTRASEÑA"}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
}
