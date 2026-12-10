import { redirect } from "next/navigation";

/** /admin no tiene contenido propio: lleva al listado de pedidos (el proxy ya exige rol ADMIN). */
export default function AdminInicio() {
    redirect("/admin/pedidos");
}
