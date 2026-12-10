// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { SignJWT } from "jose";
import { _reiniciarTodo, obtenerIp } from "@/lib/rate-limit";
import { primerError, z } from "@/lib/validacion";

const mocks = vi.hoisted(() => ({
    cookieGet: vi.fn(),
    usuariosFindUnique: vi.fn(),
    usuariosCreate: vi.fn(),
    pedidosFindUnique: vi.fn(),
    pedidosUpdate: vi.fn(),
    pagosCreate: vi.fn(),
    productosFindUnique: vi.fn(),
    productosUpdate: vi.fn(),
    transaction: vi.fn(),
}));

vi.mock("next/headers", () => ({
    cookies: async () => ({ get: mocks.cookieGet, set: vi.fn() }),
}));
vi.mock("@/lib/db", () => ({
    default: {
        usuarios: { findUnique: mocks.usuariosFindUnique, create: mocks.usuariosCreate },
        pedidos: { findUnique: mocks.pedidosFindUnique, update: mocks.pedidosUpdate },
        pagos: { create: mocks.pagosCreate },
        productos: { findUnique: mocks.productosFindUnique, update: mocks.productosUpdate },
        $transaction: mocks.transaction,
    },
}));

const SECRETO_TEST = new TextEncoder().encode("extrarango_dev_fallback_secret_key_at_least_32_chars");
const json = (body: unknown, headers: Record<string, string> = {}) =>
    new Request("http://x", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

beforeEach(() => {
    vi.clearAllMocks();
    _reiniciarTodo();
    vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("verificarToken - revocación por token_version", () => {
    const conToken = async (payload: Record<string, unknown>) => {
        const token = await new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(SECRETO_TEST);
        mocks.cookieGet.mockReturnValue({ value: token });
    };

    it("acepta un token cuya versión coincide con la BD", async () => {
        const { verificarToken } = await import("@/lib/auth");
        await conToken({ id: 7, rol: "CLIENTE", tv: 2 });
        mocks.usuariosFindUnique.mockResolvedValue({ id: 7, rol: "CLIENTE", activo: true, token_version: 2 });
        expect(await verificarToken()).toEqual({ id: 7, rol: "CLIENTE" });
    });

    it("rechaza un token emitido antes de cambiar la contraseña (versión vieja)", async () => {
        const { verificarToken } = await import("@/lib/auth");
        await conToken({ id: 7, rol: "CLIENTE", tv: 1 });
        mocks.usuariosFindUnique.mockResolvedValue({ id: 7, rol: "CLIENTE", activo: true, token_version: 2 });
        expect(await verificarToken()).toBeNull();
    });

    it("un JWT anterior a la migración (sin tv) vale como versión 0", async () => {
        const { verificarToken } = await import("@/lib/auth");
        await conToken({ id: 7, rol: "CLIENTE" });
        mocks.usuariosFindUnique.mockResolvedValue({ id: 7, rol: "CLIENTE", activo: true, token_version: 0 });
        expect(await verificarToken()).toEqual({ id: 7, rol: "CLIENTE" });
    });

    it("toma el rol de la BD, no el del token", async () => {
        const { verificarAdmin } = await import("@/lib/auth");
        await conToken({ id: 7, rol: "ADMIN", tv: 0 });
        mocks.usuariosFindUnique.mockResolvedValue({ id: 7, rol: "CLIENTE", activo: true, token_version: 0 });
        expect(await verificarAdmin()).toBeNull();
    });

    it("un error de BD se propaga (no se confunde con 'sin sesión')", async () => {
        const { verificarToken } = await import("@/lib/auth");
        await conToken({ id: 7, rol: "CLIENTE", tv: 0 });
        mocks.usuariosFindUnique.mockRejectedValue(new Error("db down"));
        await expect(verificarToken()).rejects.toThrow("db down");
    });
});

describe("primerError - mensajes legibles", () => {
    it("antepone la etiqueta legible solo a los mensajes genéricos", () => {
        const r = z.object({ esferaOD: z.number().max(30) }).safeParse({ esferaOD: 99 });
        expect(primerError(r.error!)).toMatch(/^Esfera OD: /);
    });
    it("deja intactos los mensajes propios del schema", () => {
        const r = z.object({ tipo_comprobante: z.enum(["A"], { message: "Elegí Factura A o Remito." }) }).safeParse({ tipo_comprobante: "B" });
        expect(primerError(r.error!)).toBe("Elegí Factura A o Remito.");
    });
});

describe("obtenerIp", () => {
    it("prefiere x-real-ip y, si no está, el último salto de x-forwarded-for", () => {
        const req = (h: Record<string, string>) => new Request("http://x", { headers: h });
        expect(obtenerIp(req({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" }))).toBe("1.1.1.1");
        expect(obtenerIp(req({ "x-forwarded-for": "6.6.6.6, 2.2.2.2" }))).toBe("2.2.2.2");
    });
});

describe("POST /api/auth/register - el límite no se gasta en datos inválidos", () => {
    it("6 envíos con contraseña inválida responden 400 (no 429)", async () => {
        const { POST } = await import("@/app/api/auth/register/route");
        const body = { nombre: "Ana", apellido: "Pérez", email: "ana@optica.com", password: "sinnumero" };
        for (let i = 0; i < 6; i++) expect((await POST(json(body))).status).toBe(400);
        expect(mocks.usuariosCreate).not.toHaveBeenCalled();
    });
});

describe("POST /api/auth/register - aceptación de términos y privacidad", () => {
    const datos = { nombre: "Ana", apellido: "Pérez", email: "ana@optica.com", password: "Clave1234" };

    it("rechaza el registro si no se aceptaron los términos (falta o false)", async () => {
        const { POST } = await import("@/app/api/auth/register/route");
        for (const body of [datos, { ...datos, acepta_terminos: false }, { ...datos, acepta_terminos: "true" }]) {
            const res = await POST(json(body));
            expect(res.status).toBe(400);
            expect((await res.json()).error).toMatch(/términos/);
        }
        expect(mocks.usuariosCreate).not.toHaveBeenCalled();
    });

    it("con la aceptación registra la fecha en que se aceptaron", async () => {
        const { POST } = await import("@/app/api/auth/register/route");
        mocks.usuariosCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 9, token_version: 0, password_hash: "x", ...data }));
        const antes = Date.now();
        const res = await POST(json({ ...datos, acepta_terminos: true }));
        expect(res.status).toBe(201);
        const data = mocks.usuariosCreate.mock.calls[0][0].data;
        expect(data.terminos_aceptados_en).toBeInstanceOf(Date);
        expect(data.terminos_aceptados_en.getTime()).toBeGreaterThanOrEqual(antes);
        expect(data).not.toHaveProperty("acepta_terminos");
        expect(await res.json()).not.toHaveProperty("password_hash");
    });
});

describe("POST /api/admin/pagos - orden de la transacción", () => {
    beforeEach(() => {
        mocks.cookieGet.mockReturnValue(undefined);
    });

    it("actualiza el pedido (lock exclusivo) antes de insertar el pago y excluye CANCELADO", async () => {
        vi.doMock("@/lib/auth", () => ({ verificarAdmin: async () => ({ id: 1, rol: "ADMIN" }) }));
        vi.resetModules();
        const { POST } = await import("@/app/api/admin/pagos/route");
        const orden: string[] = [];
        mocks.pedidosFindUnique.mockResolvedValue({ id: 10, estado: "PENDIENTE" });
        mocks.pedidosUpdate.mockImplementation(async (args: { where: unknown; data: Record<string, unknown> }) => {
            if (args.data.total_pagado_ars) {
                orden.push("update");
                return { total_ars: 100, monto_iva_ars: 0, total_pagado_ars: 10, descuento_anticipado: 0, fecha_pedido: new Date(0), estado: "PENDIENTE" };
            }
            return {};
        });
        mocks.pagosCreate.mockImplementation(async () => { orden.push("create"); return { id: 1 }; });
        mocks.transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb({ pedidos: { update: mocks.pedidosUpdate }, pagos: { create: mocks.pagosCreate } }));

        await POST(json({ pedido_id: 10, monto_ars: 10 }));

        expect(orden).toEqual(["update", "create"]);
        expect(mocks.pedidosUpdate.mock.calls[0][0].where).toEqual({ id: 10, estado: { not: "CANCELADO" } });
        vi.doUnmock("@/lib/auth");
    });

    it("responde 409 si el pedido se canceló durante la transacción (P2025)", async () => {
        vi.doMock("@/lib/auth", () => ({ verificarAdmin: async () => ({ id: 1, rol: "ADMIN" }) }));
        vi.resetModules();
        const { POST } = await import("@/app/api/admin/pagos/route");
        mocks.pedidosFindUnique.mockResolvedValue({ id: 10, estado: "PENDIENTE" });
        mocks.transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("not found", { code: "P2025", clientVersion: "test" }));

        expect((await POST(json({ pedido_id: 10, monto_ars: 10 }))).status).toBe(409);
        vi.doUnmock("@/lib/auth");
    });
});

describe("PATCH /api/admin/productos - rango coherente al editar un solo extremo", () => {
    it("rechaza (400) una esfera mínima mayor que la máxima guardada", async () => {
        vi.doMock("@/lib/auth", () => ({ verificarAdmin: async () => ({ id: 1, rol: "ADMIN" }) }));
        vi.resetModules();
        const { PATCH } = await import("@/app/api/admin/productos/route");
        mocks.productosFindUnique.mockResolvedValue({ esfera_desde: new Prisma.Decimal(-4), esfera_hasta: new Prisma.Decimal(4) });

        const res = await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ id: 1, esfera_desde: 10 }) }));
        expect(res.status).toBe(400);
        expect(mocks.productosUpdate).not.toHaveBeenCalled();
        vi.doUnmock("@/lib/auth");
    });
});

describe("next.config.ts - cabeceras de seguridad", () => {
    it("bloquea el embebido del sitio y permite el mapa de Google del Footer", async () => {
        const { default: config } = await import("@/next.config");
        const reglas = await config.headers!();
        const csp = reglas[0].headers.find(h => h.key === "Content-Security-Policy")!.value;

        expect(csp).toContain("frame-ancestors 'none'");
        expect(csp).toContain("frame-src https://www.google.com");
        expect(reglas[0].headers.some(h => h.key === "X-Content-Type-Options" && h.value === "nosniff")).toBe(true);
    });
});
