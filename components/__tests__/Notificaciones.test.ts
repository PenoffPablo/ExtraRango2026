// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    emailCambioEstadoCliente, emailPagoRegistradoCliente, emailPedidoCreadoCliente, emailPedidoNuevoAdmin,
    emailReclamoActualizadoCliente, emailsAdmin, programarEnvio,
} from "@/lib/notificaciones";
import { CUENTAS_BANCARIAS } from "@/lib/cuentas-bancarias";

const mocks = vi.hoisted(() => ({
    enviarCorreo: vi.fn(),
    verificarAdmin: vi.fn(),
    pedidos: { findUnique: vi.fn(), updateMany: vi.fn() },
}));
vi.mock("@/lib/email", async (original) => ({
    ...(await original<typeof import("@/lib/email")>()),
    enviarCorreo: mocks.enviarCorreo,
}));
vi.mock("@/lib/auth", () => ({ verificarAdmin: mocks.verificarAdmin }));
vi.mock("@/lib/db", () => ({ default: { pedidos: mocks.pedidos } }));

const esperarEnvios = () => new Promise(r => setTimeout(r, 0));

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("APP_URL", "https://extrarango.com");
    vi.stubEnv("ADMIN_EMAIL", "ventas@extrarango.com, laboratorio@extrarango.com, no-es-email");
    mocks.enviarCorreo.mockResolvedValue(true);
    mocks.verificarAdmin.mockResolvedValue({ id: 1, rol: "ADMIN" });
});
afterEach(() => vi.unstubAllEnvs());

describe("Emails de pedidos", () => {
    it("la confirmación al cliente trae el total, el monto con descuento y los datos de la cuenta del comprobante elegido", () => {
        const c = emailPedidoCreadoCliente({ para: "ana@optica.com", nombre: "Ana", pedidoId: 40, cantidadItems: 2, totalConIva: 121000, tipoComprobante: "FACTURA_A" });
        expect(c.asunto).toBe("Recibimos tu pedido #40");
        expect(c.texto).toContain("$121.000,00");
        expect(c.texto).toContain("$108.900,00");
        expect(c.texto).toContain(CUENTAS_BANCARIAS.FACTURA_A.cbu);
        expect(c.texto).not.toContain(CUENTAS_BANCARIAS.REMITO.cbu);
        expect(c.texto).toContain("https://extrarango.com/perfil");
    });

    it("escapa los datos del cliente en el HTML", () => {
        const c = emailPedidoCreadoCliente({ para: "a@b.com", nombre: "<img src=x>", pedidoId: 1, cantidadItems: 1, totalConIva: 1, tipoComprobante: "REMITO" });
        expect(c.html).not.toContain("<img src=x>");
        const r = emailReclamoActualizadoCliente({ para: "a@b.com", nombre: "Ana", reclamoId: 1, pedidoId: 2, estado: "RESUELTO", respuesta: "<b>ok</b>" });
        expect(r.html).toContain("&lt;b&gt;ok&lt;/b&gt;");
    });

    it("el aviso interno va a cada dirección válida de ADMIN_EMAIL y a ninguna si no está configurado", () => {
        expect(emailsAdmin()).toEqual(["ventas@extrarango.com", "laboratorio@extrarango.com"]);
        expect(emailPedidoNuevoAdmin({ pedidoId: 40, cliente: "Óptica Sur", totalConIva: 1000, tipoComprobante: "REMITO" }).map(c => c.para))
            .toEqual(["ventas@extrarango.com", "laboratorio@extrarango.com"]);
        vi.stubEnv("ADMIN_EMAIL", "");
        expect(emailPedidoNuevoAdmin({ pedidoId: 40, cliente: "Óptica Sur", totalConIva: 1000, tipoComprobante: "REMITO" })).toEqual([]);
    });

    it("avisa al cliente los cambios de estado relevantes y no el paso a PENDIENTE", () => {
        expect(emailCambioEstadoCliente({ para: "a@b.com", nombre: "Ana", pedidoId: 5, estado: "PENDIENTE" })).toBeNull();
        expect(emailCambioEstadoCliente({ para: "a@b.com", nombre: "Ana", pedidoId: 5, estado: "ENVIADO" })?.texto).toMatch(/despachado/);
    });

    it("el aviso de pago informa saldo, descuento y confirmación", () => {
        const c = emailPagoRegistradoCliente({ para: "a@b.com", nombre: "Ana", pedidoId: 5, monto: 90000, totalPagado: 90000, descuento: 10000, saldo: 0, confirmado: true });
        expect(c.texto).toContain("Descuento por pago anticipado: $10.000,00");
        expect(c.texto).toContain("saldado");
        expect(c.texto).toContain("confirmado");
    });
});

describe("programarEnvio", () => {
    it("envía todos los correos e ignora los null", async () => {
        programarEnvio(null, [{ para: "a@b.com", asunto: "1", texto: "", html: "" }], { para: "c@d.com", asunto: "2", texto: "", html: "" });
        await esperarEnvios();
        expect(mocks.enviarCorreo.mock.calls.map(([c]) => c.para)).toEqual(["a@b.com", "c@d.com"]);
    });
});

describe("PUT /api/admin/pedidos avisa al cliente", () => {
    it("envía el email del nuevo estado solo si el cambio se aplicó", async () => {
        const { PUT } = await import("@/app/api/admin/pedidos/route");
        const req = () => new Request("http://x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: 5, estado: "EN_PROCESO" }) });
        mocks.pedidos.findUnique.mockResolvedValue({ estado: "CONFIRMADO", usuarios: { email: "ana@optica.com", nombre: "Ana" } });

        mocks.pedidos.updateMany.mockResolvedValueOnce({ count: 0 });
        expect((await PUT(req())).status).toBe(409);
        await esperarEnvios();
        expect(mocks.enviarCorreo).not.toHaveBeenCalled();

        mocks.pedidos.updateMany.mockResolvedValueOnce({ count: 1 });
        expect((await PUT(req())).status).toBe(200);
        await esperarEnvios();
        expect(mocks.enviarCorreo).toHaveBeenCalledTimes(1);
        expect(mocks.enviarCorreo.mock.calls[0][0]).toMatchObject({ para: "ana@optica.com", asunto: "Pedido #5: en fabricación" });
    });
});
