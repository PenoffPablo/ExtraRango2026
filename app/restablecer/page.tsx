import type { Metadata } from "next";
import RestablecerForm from "./RestablecerForm";

export const metadata: Metadata = { title: "Nueva contraseña | ExtraRango", robots: { index: false, follow: false } };

/** El token llega en ?token=… desde el email; el formulario lo envía a /api/auth/restablecer. */
export default async function RestablecerPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
    const { token } = await searchParams;
    return <RestablecerForm token={typeof token === "string" ? token : ""} />;
}
