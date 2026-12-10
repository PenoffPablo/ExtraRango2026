// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _reiniciarTodo } from "@/lib/rate-limit";

const mocks = vi.hoisted(() => ({
    verificarToken: vi.fn(),
    verificarAdmin: vi.fn(),
    crearToken: vi.fn(),
    guardarCookieSesion: vi.fn(),
    getDollarRate: vi.fn(),
    pedidos: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    usuarios: { findUnique: vi.fn(), update: vi.fn() },
    productos: { findMany: vi.fn(), create: vi.fn() },
    tratamientos: { findMany: vi.fn() },
    comprobantes_pago: { create: vi.fn() },
    reclamos: { findMany: vi.fn(), count: vi.fn() },
}));

vi.mock("@/lib/auth", () => ({
    verificarToken: mocks.verificarToken,
    verificarAdmin: mocks.verificarAdmin,
    crearToken: mocks.crearToken,
    guardarCookieSesion: mocks.guardarCookieSesion,
}));
vi.mock("@/lib/getDollar", () => ({ getDollarRate: mocks.getDollarRate }));
vi.mock("@/lib/db", () => ({
    default: {
        pedidos: mocks.pedidos,
        usuarios: mocks.usuarios,
        productos: mocks.productos,
        tratamientos: mocks.tratamientos,
        comprobantes_pago: mocks.comprobantes_pago,
        reclamos: mocks.reclamos,
    },
}));

const json = (url: string, body: unknown, method = "POST") =>
    new Request(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
    vi.clearAllMocks();
    _reiniciarTodo();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.verificarToken.mockResolvedValue({ id: 7, rol: "CLIENTE" });
    mocks.verificarAdmin.mockResolvedValue({ id: 1, rol: "ADMIN" });
    mocks.crearToken.mockResolvedValue("token");
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("PUT /api/admin/pedidos - máquina de estados", () => {
    it("rechaza (400) un estado inexistente", async () => {
        const { PUT } = await import("@/app/api/admin/pedidos/route");
        const res = await PUT(json("http://x/api/admin/pedidos", { id: 1, estado: "VOLANDO" }, "PUT"));
        expect(res.status).toBe(400);
    });

    it("rechaza (409) revivir un pedido cancelado", async () => {
        const { PUT } = await import("@/app/api/admin/pedidos/route");
        mocks.pedidos.findUnique.mockResolvedValue({ estado: "CANCELADO" });
        const res = await PUT(json("http://x/api/admin/pedidos", { id: 1, estado: "PENDIENTE" }, "PUT"));
        expect(res.status).toBe(409);
        expect(mocks.pedidos.updateMany).not.toHaveBeenCalled();
    });

    it("permite CONFIRMADO → EN_PROCESO con actualización condicional", async () => {
        const { PUT } = await import("@/app/api/admin/pedidos/route");
        mocks.pedidos.findUnique.mockResolvedValue({ estado: "CONFIRMADO", usuarios: { email: "ana@optica.com", nombre: "Ana", apellido: "Óptica", razon_social: null } });
        mocks.pedidos.updateMany.mockResolvedValue({ count: 1 });
        const res = await PUT(json("http://x/api/admin/pedidos", { id: 1, estado: "EN_PROCESO" }, "PUT"));

        expect(res.status).toBe(200);
        expect(mocks.pedidos.updateMany).toHaveBeenCalledWith({ where: { id: 1, estado: "CONFIRMADO" }, data: { estado: "EN_PROCESO" } });
    });

    it("responde 409 si otro proceso cambió el estado mientras tanto", async () => {
        const { PUT } = await import("@/app/api/admin/pedidos/route");
        mocks.pedidos.findUnique.mockResolvedValue({ estado: "PENDIENTE", usuarios: { email: "ana@optica.com", nombre: "Ana", apellido: "Óptica", razon_social: null } });
        mocks.pedidos.updateMany.mockResolvedValue({ count: 0 });
        const res = await PUT(json("http://x/api/admin/pedidos", { id: 1, estado: "EN_PROCESO" }, "PUT"));
        expect(res.status).toBe(409);
    });

    it("responde 401 si no es admin", async () => {
        const { PUT } = await import("@/app/api/admin/pedidos/route");
        mocks.verificarAdmin.mockResolvedValue(null);
        const res = await PUT(json("http://x/api/admin/pedidos", { id: 1, estado: "EN_PROCESO" }, "PUT"));
        expect(res.status).toBe(401);
    });
});

describe("GET /api/admin/pedidos/[id] - notas internas", () => {
    const pedido = { id: 5, usuario_id: 7, notas_admin: "cliente moroso", notas_cliente: "hola", detalles_pedido: [] };

    it("oculta notas_admin al dueño del pedido", async () => {
        const { GET } = await import("@/app/api/admin/pedidos/[id]/route");
        mocks.pedidos.findUnique.mockResolvedValue(pedido);
        const body = await (await GET(new Request("http://x"), params("5"))).json();

        expect(body.notas_admin).toBeUndefined();
        expect(body.notas_cliente).toBe("hola");
    });

    it("muestra notas_admin al ADMIN y bloquea (403) a otro cliente", async () => {
        const { GET } = await import("@/app/api/admin/pedidos/[id]/route");
        mocks.pedidos.findUnique.mockResolvedValue(pedido);

        mocks.verificarToken.mockResolvedValue({ id: 1, rol: "ADMIN" });
        expect((await (await GET(new Request("http://x"), params("5"))).json()).notas_admin).toBe("cliente moroso");

        mocks.verificarToken.mockResolvedValue({ id: 99, rol: "CLIENTE" });
        expect((await GET(new Request("http://x"), params("5"))).status).toBe(403);
    });

    it("rechaza (400) IDs no numéricos", async () => {
        const { GET } = await import("@/app/api/admin/pedidos/[id]/route");
        expect((await GET(new Request("http://x"), params("5abc"))).status).toBe(400);
    });
});

describe("GET /api/usuario/pedidos", () => {
    it("excluye notas_admin del historial del cliente", async () => {
        const { GET } = await import("@/app/api/usuario/pedidos/route");
        mocks.pedidos.findMany.mockResolvedValue([]);
        await GET();
        expect(mocks.pedidos.findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: { usuario_id: 7 },
            omit: expect.objectContaining({ notas_admin: true }),
        }));
    });
});

describe("PATCH /api/usuario/pedidos/[id]/cancelar", () => {
    it("cancela con actualización condicional al estado PENDIENTE", async () => {
        const { PATCH } = await import("@/app/api/usuario/pedidos/[id]/cancelar/route");
        mocks.pedidos.findUnique.mockResolvedValue({ id: 3, usuario_id: 7, estado: "PENDIENTE", total_pagado_ars: 0, usuarios: { email: "ana@optica.com", nombre: "Ana", apellido: "Óptica", razon_social: null } });
        mocks.pedidos.updateMany.mockResolvedValue({ count: 1 });
        const res = await PATCH(new Request("http://x", { method: "PATCH" }), params("3"));

        expect(res.status).toBe(200);
        expect(mocks.pedidos.updateMany).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ id: 3, estado: "PENDIENTE", usuario_id: 7 }),
        }));
    });

    it("no permite al cliente cancelar si ya hay pagos registrados (409)", async () => {
        const { PATCH } = await import("@/app/api/usuario/pedidos/[id]/cancelar/route");
        mocks.pedidos.findUnique.mockResolvedValue({ id: 3, usuario_id: 7, estado: "PENDIENTE", total_pagado_ars: 5000 });
        const res = await PATCH(new Request("http://x", { method: "PATCH" }), params("3"));

        expect(res.status).toBe(409);
        expect(mocks.pedidos.updateMany).not.toHaveBeenCalled();
    });

    it("responde 409 si el estado cambió entre la lectura y la escritura", async () => {
        const { PATCH } = await import("@/app/api/usuario/pedidos/[id]/cancelar/route");
        mocks.pedidos.findUnique.mockResolvedValue({ id: 3, usuario_id: 7, estado: "PENDIENTE", total_pagado_ars: 0, usuarios: { email: "ana@optica.com", nombre: "Ana", apellido: "Óptica", razon_social: null } });
        mocks.pedidos.updateMany.mockResolvedValue({ count: 0 });
        expect((await PATCH(new Request("http://x", { method: "PATCH" }), params("3"))).status).toBe(409);
    });

    it("bloquea (403) pedidos de otro usuario", async () => {
        const { PATCH } = await import("@/app/api/usuario/pedidos/[id]/cancelar/route");
        mocks.pedidos.findUnique.mockResolvedValue({ id: 3, usuario_id: 99, estado: "PENDIENTE", total_pagado_ars: 0 });
        expect((await PATCH(new Request("http://x", { method: "PATCH" }), params("3"))).status).toBe(403);
    });
});

describe("PATCH /api/usuario/pedidos/[id]/comprobante", () => {
    it("solo acepta comprobantes en pedidos PENDIENTE (409 en otro estado)", async () => {
        const { PATCH } = await import("@/app/api/usuario/pedidos/[id]/comprobante/route");
        mocks.pedidos.findUnique.mockResolvedValue({ id: 3, usuario_id: 7, estado: "CONFIRMADO", notas_cliente: null });
        const res = await PATCH(json("http://x", { comprobante: "TRF-1" }, "PATCH"), params("3"));
        expect(res.status).toBe(409);
    });

    it("guarda cada aviso como una fila nueva y no toca las notas del cliente", async () => {
        const { PATCH } = await import("@/app/api/usuario/pedidos/[id]/comprobante/route");
        mocks.pedidos.findUnique.mockResolvedValue({ id: 3, usuario_id: 7, estado: "PENDIENTE", _count: { comprobantes_pago: 1 }, usuarios: { email: "ana@optica.com", nombre: "Ana", apellido: "Óptica", razon_social: null } });
        mocks.comprobantes_pago.create.mockResolvedValue({ id: 2, numero: "TRF-2", fecha_informado: new Date() });
        const res = await PATCH(json("http://x", { comprobante: " [TRF-2] " }, "PATCH"), params("3"));

        expect(res.status).toBe(200);
        expect(mocks.comprobantes_pago.create.mock.calls[0][0].data).toEqual({ pedido_id: 3, usuario_id: 7, numero: "TRF-2" });
        expect(mocks.pedidos.update).not.toHaveBeenCalled();
    });

    it("no permite informar comprobantes en pedidos ajenos (403)", async () => {
        const { PATCH } = await import("@/app/api/usuario/pedidos/[id]/comprobante/route");
        mocks.pedidos.findUnique.mockResolvedValue({ id: 3, usuario_id: 99, estado: "PENDIENTE", _count: { comprobantes_pago: 0 } });
        const res = await PATCH(json("http://x", { comprobante: "TRF-2" }, "PATCH"), params("3"));
        expect(res.status).toBe(403);
        expect(mocks.comprobantes_pago.create).not.toHaveBeenCalled();
    });

    it("limita a 5 avisos por pedido (409)", async () => {
        const { PATCH } = await import("@/app/api/usuario/pedidos/[id]/comprobante/route");
        mocks.pedidos.findUnique.mockResolvedValue({ id: 3, usuario_id: 7, estado: "PENDIENTE", _count: { comprobantes_pago: 5 } });
        const res = await PATCH(json("http://x", { comprobante: "TRF-6" }, "PATCH"), params("3"));
        expect(res.status).toBe(409);
        expect(mocks.comprobantes_pago.create).not.toHaveBeenCalled();
    });
});

describe("PUT /api/usuario/perfil", () => {
    it("exige la contraseña actual para cambiarla", async () => {
        const { PUT } = await import("@/app/api/usuario/perfil/route");
        mocks.usuarios.findUnique.mockResolvedValue({ password_hash: "$2a$12$hashquenocoincide" });
        const res = await PUT(json("http://x", { password: "NuevaClave123", password_actual: "incorrecta1" }, "PUT"));

        expect(res.status).toBe(400);
        expect(mocks.usuarios.update).not.toHaveBeenCalled();
    });

    it("una actualización parcial no borra los campos que no se enviaron", async () => {
        const { PUT } = await import("@/app/api/usuario/perfil/route");
        mocks.usuarios.update.mockResolvedValue({ id: 7, rol: "CLIENTE", token_version: 0 });
        await PUT(json("http://x", { telefono: "2615551234" }, "PUT"));

        const data = mocks.usuarios.update.mock.calls[0][0].data;
        expect(data).toEqual({ telefono: "2615551234" });
    });

    it("permite vaciar un campo enviándolo explícitamente vacío", async () => {
        const { PUT } = await import("@/app/api/usuario/perfil/route");
        mocks.usuarios.update.mockResolvedValue({ id: 7, rol: "CLIENTE", token_version: 0 });
        await PUT(json("http://x", { telefono: "" }, "PUT"));
        expect(mocks.usuarios.update.mock.calls[0][0].data).toEqual({ telefono: null });
    });
});

describe("POST /api/auth/login - límite de intentos", () => {
    it("bloquea (429) tras 5 intentos fallidos para el mismo email", async () => {
        const { POST } = await import("@/app/api/auth/login/route");
        mocks.usuarios.findUnique.mockResolvedValue(null);
        const intento = () => POST(json("http://x", { email: "admin@optica.com", password: "x" }));

        for (let i = 0; i < 5; i++) expect((await intento()).status).toBe(401);
        expect((await intento()).status).toBe(429);
    }, 30_000);
});

describe("POST /api/admin/productos - rangos obligatorios", () => {
    it("rechaza (400) un cristal sin esfera o cilindro configurados", async () => {
        const { POST } = await import("@/app/api/admin/productos/route");
        const res = await POST(json("http://x", { nombre: "Cristal", precio_base_usd: 10, esfera_desde: -4, esfera_hasta: null, cilindro_hasta: -2 }));
        expect(res.status).toBe(400);
        expect(mocks.productos.create).not.toHaveBeenCalled();
    });

    it("rechaza (400) una esfera mínima mayor que la máxima", async () => {
        const { POST } = await import("@/app/api/admin/productos/route");
        const res = await POST(json("http://x", { nombre: "Cristal", precio_base_usd: 10, esfera_desde: 4, esfera_hasta: -4, cilindro_hasta: -2 }));
        expect(res.status).toBe(400);
    });
});

describe("POST /api/pedidos/cotizar - vista previa del checkout", () => {
    it("devuelve los totales calculados por el servidor (con IVA y descuento)", async () => {
        const { POST } = await import("@/app/api/pedidos/cotizar/route");
        mocks.getDollarRate.mockResolvedValue(1000);
        mocks.productos.findMany.mockResolvedValue([{
            id: 1, nombre: "Cristal", precio_base_usd: 100, linea: "Monofocal", material: "ORGANICO",
            esfera_desde: -6, esfera_hasta: 6, cilindro_hasta: -4, suma_max_pos: 6, suma_max_neg: -6,
        }]);
        const res = await POST(json("http://x", {
            tipo_comprobante: "FACTURA_A",
            items: [{ id: 1, cantidad: 2, ojo: "AMBOS", esferaOD: 0, cilindroOD: 0, esferaOI: 0, cilindroOI: 0 }],
        }));
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(body).toMatchObject({ total_ars: 100000, monto_iva_ars: 21000, total_con_iva: 121000, total_con_descuento: 108900, subtotales_items_ars: [100000] });
    });

    it("responde 503 sin cotización", async () => {
        const { POST } = await import("@/app/api/pedidos/cotizar/route");
        mocks.getDollarRate.mockResolvedValue(null);
        const res = await POST(json("http://x", { tipo_comprobante: "REMITO", items: [{ id: 1, cantidad: 1, ojo: "DERECHO", esfera: 0, cilindro: 0 }] }));
        expect(res.status).toBe(503);
    });
});

describe("lib/jwt - secreto obligatorio fuera de desarrollo", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.resetModules();
    });

    it("falla en producción si falta JWT_SECRET o es corto", async () => {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("JWT_SECRET", "corto");
        vi.resetModules();
        const { obtenerSecretoJwt } = await import("@/lib/jwt");
        expect(() => obtenerSecretoJwt()).toThrow(/JWT_SECRET/);
    });

    it("rechaza tokens firmados con otro secreto", async () => {
        vi.stubEnv("NODE_ENV", "test");
        vi.stubEnv("JWT_SECRET", "a".repeat(40));
        vi.resetModules();
        const { firmarToken } = await import("@/lib/jwt");
        const token = await firmarToken({ id: 1, rol: "ADMIN", tv: 0 });

        vi.stubEnv("JWT_SECRET", "b".repeat(40));
        vi.resetModules();
        const { verificarFirmaToken } = await import("@/lib/jwt");
        expect(await verificarFirmaToken(token)).toBeNull();
    });
});

describe("Listados de pedidos - tratamientos de cada renglón", () => {
    const incluyeTratamientos = (args: { include?: { detalles_pedido?: { include?: Record<string, unknown> } } }) =>
        args.include?.detalles_pedido?.include?.detalles_pedido_tratamientos;

    it("GET /api/admin/pedidos incluye los tratamientos (el modal de gestión los muestra)", async () => {
        mocks.pedidos.findMany.mockResolvedValue([]);
        mocks.pedidos.count.mockResolvedValue(0);
        const { GET } = await import("@/app/api/admin/pedidos/route");
        const res = await GET(new Request("http://x/api/admin/pedidos"));
        expect(res.status).toBe(200);
        expect(incluyeTratamientos(mocks.pedidos.findMany.mock.calls[0][0])).toBeTruthy();
    });

    it("GET /api/usuario/pedidos incluye los tratamientos y solo pide los pedidos del usuario", async () => {
        mocks.pedidos.findMany.mockResolvedValue([]);
        const { GET } = await import("@/app/api/usuario/pedidos/route");
        const res = await GET();
        expect(res.status).toBe(200);
        const args = mocks.pedidos.findMany.mock.calls[0][0];
        expect(args.where).toEqual({ usuario_id: 7 });
        expect(incluyeTratamientos(args)).toBeTruthy();
    });

    it("nombresTratamientos devuelve los nombres e ignora renglones sin tratamiento", async () => {
        const { nombresTratamientos } = await import("@/lib/tipos-api");
        expect(nombresTratamientos({ detalles_pedido_tratamientos: [
            { tratamientos: { id: 1, codigo: "AR", nombre: "Antirreflex Clariflex" } },
            { tratamientos: null },
            { tratamientos: { id: 2, codigo: "UVX", nombre: "UVX" } },
        ] })).toEqual(["Antirreflex Clariflex", "UVX"]);
        expect(nombresTratamientos({})).toEqual([]);
    });
});

describe("Listados admin paginados (B11)", () => {
    it("GET /api/admin/pedidos pagina, filtra por estado y busca por N° o cliente", async () => {
        mocks.pedidos.findMany.mockResolvedValue([{ id: 40 }]);
        mocks.pedidos.count.mockResolvedValue(51);
        const { GET } = await import("@/app/api/admin/pedidos/route");
        const res = await GET(new Request("http://x/api/admin/pedidos?pagina=3&por_pagina=25&estado=PENDIENTE&q=%2340"));
        const body = await res.json();

        expect(body).toEqual({ items: [{ id: 40 }], total: 51, pagina: 3, por_pagina: 25, paginas: 3 });
        const args = mocks.pedidos.findMany.mock.calls[0][0];
        expect(args.skip).toBe(50);
        expect(args.take).toBe(25);
        expect(args.where.estado).toBe("PENDIENTE");
        expect(args.where.OR).toContainEqual({ id: 40 });
        expect(mocks.pedidos.count).toHaveBeenCalledWith({ where: args.where });
    });

    it("ignora parámetros inválidos: estado desconocido, página negativa y tamaño excesivo", async () => {
        mocks.pedidos.findMany.mockResolvedValue([]);
        mocks.pedidos.count.mockResolvedValue(0);
        const { GET } = await import("@/app/api/admin/pedidos/route");
        await GET(new Request("http://x/api/admin/pedidos?pagina=-4&por_pagina=99999&estado=HACKEADO"));
        const args = mocks.pedidos.findMany.mock.calls[0][0];
        expect(args.skip).toBe(0);
        expect(args.take).toBe(25);
        expect(args.where).toEqual({});
    });

    it("la búsqueda por texto no se confunde con un N° de pedido", async () => {
        mocks.pedidos.findMany.mockResolvedValue([]);
        mocks.pedidos.count.mockResolvedValue(0);
        const { GET } = await import("@/app/api/admin/pedidos/route");
        await GET(new Request("http://x/api/admin/pedidos?q=optica"));
        const or = mocks.pedidos.findMany.mock.calls[0][0].where.OR;
        expect(or).toContainEqual({ usuarios: { email: { contains: "optica" } } });
        expect(or.some((c: Record<string, unknown>) => "id" in c)).toBe(false);
    });

    it("GET /api/admin/reclamos pagina y filtra por estado válido", async () => {
        mocks.reclamos.findMany.mockResolvedValue([]);
        mocks.reclamos.count.mockResolvedValue(30);
        const { GET } = await import("@/app/api/admin/reclamos/route");
        const res = await GET(new Request("http://x/api/admin/reclamos?pagina=2&estado=ABIERTO"));
        const body = await res.json();
        expect(body.paginas).toBe(2);
        const args = mocks.reclamos.findMany.mock.calls[0][0];
        expect(args.where).toEqual({ estado: "ABIERTO" });
        expect(args.skip).toBe(25);
    });

    it("los listados paginados exigen admin (401)", async () => {
        mocks.verificarAdmin.mockResolvedValue(null);
        const pedidos = await import("@/app/api/admin/pedidos/route");
        const reclamos = await import("@/app/api/admin/reclamos/route");
        expect((await pedidos.GET(new Request("http://x/api/admin/pedidos"))).status).toBe(401);
        expect((await reclamos.GET(new Request("http://x/api/admin/reclamos"))).status).toBe(401);
        expect(mocks.pedidos.findMany).not.toHaveBeenCalled();
    });
});
