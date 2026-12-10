// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { _reiniciarTodo } from "@/lib/rate-limit";
import { emailRecuperacion, hashTokenRecuperacion } from "@/lib/recuperacion";

const mocks = vi.hoisted(() => ({
    usuariosFindUnique: vi.fn(),
    usuariosUpdate: vi.fn(),
    tokensCreate: vi.fn(),
    tokensUpdateMany: vi.fn(),
    tokensFindUnique: vi.fn(),
    enviarCorreo: vi.fn(),
}));

vi.mock("next/server", async (original) => ({
    ...(await original<typeof import("next/server")>()),
    after: (fn: () => unknown) => { void fn(); },
}));
vi.mock("@/lib/email", async (original) => ({
    ...(await original<typeof import("@/lib/email")>()),
    enviarCorreo: mocks.enviarCorreo,
}));
vi.mock("@/lib/db", () => {
    const tx = {
        usuarios: { update: mocks.usuariosUpdate },
        tokens_recuperacion: { updateMany: mocks.tokensUpdateMany, create: mocks.tokensCreate },
    };
    return {
        default: {
            usuarios: { findUnique: mocks.usuariosFindUnique, update: mocks.usuariosUpdate },
            tokens_recuperacion: { create: mocks.tokensCreate, updateMany: mocks.tokensUpdateMany, findUnique: mocks.tokensFindUnique },
            $transaction: async (arg: unknown) =>
                typeof arg === "function" ? (arg as (t: typeof tx) => unknown)(tx) : Promise.all(arg as Promise<unknown>[]),
        },
    };
});

const post = (url: string, body: unknown, ip = "10.0.0.1") =>
    new Request(url, { method: "POST", headers: { "Content-Type": "application/json", "x-real-ip": ip }, body: JSON.stringify(body) });

const USUARIO = { id: 7, nombre: "Ana", email: "ana@optica.com", activo: true };
const TOKEN = "a".repeat(64);

beforeEach(() => {
    vi.clearAllMocks();
    _reiniciarTodo();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("APP_URL", "https://extrarango.com/");
    mocks.tokensUpdateMany.mockResolvedValue({ count: 1 });
    mocks.tokensCreate.mockResolvedValue({ id: 1 });
    mocks.usuariosUpdate.mockResolvedValue({});
    mocks.enviarCorreo.mockResolvedValue(true);
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe("POST /api/auth/recuperar", () => {
    it("con una cuenta existente guarda solo el hash del token, invalida los enlaces anteriores y envía el email", async () => {
        mocks.usuariosFindUnique.mockResolvedValue(USUARIO);
        const { POST } = await import("@/app/api/auth/recuperar/route");
        const res = await POST(post("http://x/api/auth/recuperar", { email: " ANA@optica.com " }));

        expect(res.status).toBe(200);
        expect(mocks.usuariosFindUnique.mock.calls[0][0].where).toEqual({ email: "ana@optica.com" });
        expect(mocks.tokensUpdateMany).toHaveBeenCalledWith({ where: { usuario_id: 7, usado_en: null }, data: { usado_en: expect.any(Date) } });

        const correo = mocks.enviarCorreo.mock.calls[0][0];
        expect(correo.para).toBe("ana@optica.com");
        const token = correo.texto.match(/token=([0-9a-f]{64})/)[1];
        expect(correo.texto).toContain(`https://extrarango.com/restablecer?token=${token}`);

        const guardado = mocks.tokensCreate.mock.calls[0][0].data;
        expect(guardado.token_hash).toBe(hashTokenRecuperacion(token));
        expect(guardado.token_hash).not.toBe(token);
        const minutos = (guardado.expira_en.getTime() - Date.now()) / 60_000;
        expect(minutos).toBeGreaterThan(29);
        expect(minutos).toBeLessThanOrEqual(30);
    });

    it("responde lo mismo si la cuenta no existe o está dada de baja, sin crear tokens ni enviar emails", async () => {
        const { POST } = await import("@/app/api/auth/recuperar/route");
        mocks.usuariosFindUnique.mockResolvedValue(USUARIO);
        const existente = await (await POST(post("http://x", { email: "ana@optica.com" }))).json();
        vi.clearAllMocks();

        for (const usuario of [null, { ...USUARIO, activo: false }]) {
            mocks.usuariosFindUnique.mockResolvedValue(usuario);
            const res = await POST(post("http://x", { email: "otro@optica.com" }, "10.0.0.2"));
            expect(res.status).toBe(200);
            expect(await res.json()).toEqual(existente);
        }
        expect(mocks.tokensCreate).not.toHaveBeenCalled();
        expect(mocks.enviarCorreo).not.toHaveBeenCalled();
    });

    it("rechaza (400) un email inválido", async () => {
        const { POST } = await import("@/app/api/auth/recuperar/route");
        expect((await POST(post("http://x", { email: "no-es-email" }))).status).toBe(400);
    });

    it("más de 3 pedidos por hora para el mismo email no envían más emails (y no lo revela con un 429)", async () => {
        mocks.usuariosFindUnique.mockResolvedValue(USUARIO);
        const { POST } = await import("@/app/api/auth/recuperar/route");
        for (let i = 0; i < 5; i++) {
            const res = await POST(post("http://x", { email: "ana@optica.com" }, `10.0.1.${i}`));
            expect(res.status).toBe(200);
        }
        expect(mocks.enviarCorreo).toHaveBeenCalledTimes(3);
    });

    it("limita los pedidos por IP (429)", async () => {
        mocks.usuariosFindUnique.mockResolvedValue(null);
        const { POST } = await import("@/app/api/auth/recuperar/route");
        for (let i = 0; i < 10; i++) await POST(post("http://x", { email: `u${i}@x.com` }));
        expect((await POST(post("http://x", { email: "u99@x.com" }))).status).toBe(429);
    });

    it("sin APP_URL en producción no envía un enlace roto", async () => {
        vi.stubEnv("APP_URL", "");
        vi.stubEnv("NODE_ENV", "production");
        mocks.usuariosFindUnique.mockResolvedValue(USUARIO);
        const { POST } = await import("@/app/api/auth/recuperar/route");
        expect((await POST(post("http://x", { email: "ana@optica.com" }))).status).toBe(200);
        expect(mocks.enviarCorreo).not.toHaveBeenCalled();
    });
});

describe("POST /api/auth/restablecer", () => {
    const vigente = () => ({
        id: 3, usuario_id: 7, usado_en: null, expira_en: new Date(Date.now() + 10 * 60_000),
        usuarios: { email: "ana@optica.com", activo: true },
    });

    it("cambia la contraseña, consume el token una sola vez y cierra las sesiones abiertas", async () => {
        mocks.tokensFindUnique.mockResolvedValue(vigente());
        const { POST } = await import("@/app/api/auth/restablecer/route");
        const res = await POST(post("http://x", { token: TOKEN, password: "NuevaClave123" }));

        expect(res.status).toBe(200);
        expect(mocks.tokensFindUnique.mock.calls[0][0].where).toEqual({ token_hash: hashTokenRecuperacion(TOKEN) });
        expect(mocks.tokensUpdateMany.mock.calls[0][0].where).toMatchObject({ id: 3, usado_en: null });
        const data = mocks.usuariosUpdate.mock.calls[0][0].data;
        expect(data.token_version).toEqual({ increment: 1 });
        expect(await bcrypt.compare("NuevaClave123", data.password_hash)).toBe(true);
    });

    it("rechaza (400) tokens inexistentes, usados, vencidos, de cuentas dadas de baja o con formato inválido", async () => {
        const { POST } = await import("@/app/api/auth/restablecer/route");
        const casos = [
            null,
            { ...vigente(), usado_en: new Date() },
            { ...vigente(), expira_en: new Date(Date.now() - 1000) },
            { ...vigente(), usuarios: { email: "ana@optica.com", activo: false } },
        ];
        for (const caso of casos) {
            mocks.tokensFindUnique.mockResolvedValue(caso);
            expect((await POST(post("http://x", { token: TOKEN, password: "NuevaClave123" }))).status).toBe(400);
        }
        expect((await POST(post("http://x", { token: "corto", password: "NuevaClave123" }))).status).toBe(400);
        expect(mocks.usuariosUpdate).not.toHaveBeenCalled();
    });

    it("si dos pedidos usan el mismo enlace a la vez, solo uno cambia la contraseña", async () => {
        mocks.tokensFindUnique.mockResolvedValue(vigente());
        mocks.tokensUpdateMany.mockResolvedValueOnce({ count: 0 });
        const { POST } = await import("@/app/api/auth/restablecer/route");
        expect((await POST(post("http://x", { token: TOKEN, password: "NuevaClave123" }))).status).toBe(400);
        expect(mocks.usuariosUpdate).not.toHaveBeenCalled();
    });

    it("aplica la política de contraseñas (400)", async () => {
        mocks.tokensFindUnique.mockResolvedValue(vigente());
        const { POST } = await import("@/app/api/auth/restablecer/route");
        expect((await POST(post("http://x", { token: TOKEN, password: "corta" }))).status).toBe(400);
        expect((await POST(post("http://x", { token: TOKEN, password: "solamenteletras" }))).status).toBe(400);
        expect(mocks.tokensFindUnique).not.toHaveBeenCalled();
    });

    it("limita los intentos por IP (429)", async () => {
        mocks.tokensFindUnique.mockResolvedValue(null);
        const { POST } = await import("@/app/api/auth/restablecer/route");
        for (let i = 0; i < 10; i++) await POST(post("http://x", { token: TOKEN, password: "NuevaClave123" }));
        expect((await POST(post("http://x", { token: TOKEN, password: "NuevaClave123" }))).status).toBe(429);
    });
});

describe("Email de recuperación", () => {
    it("escapa el nombre del usuario en el HTML", () => {
        const correo = emailRecuperacion({ para: "a@b.com", nombre: "<script>x</script>", enlace: "https://extrarango.com/restablecer?token=1" });
        expect(correo.html).not.toContain("<script>");
        expect(correo.html).toContain("&lt;script&gt;");
    });
});
