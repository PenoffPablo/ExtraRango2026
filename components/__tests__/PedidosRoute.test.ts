// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { POST } from "@/app/api/pedidos/route";
import { _reiniciarTodo } from "@/lib/rate-limit";

const mocks = vi.hoisted(() => ({
    verificarToken: vi.fn(),
    getDollarRate: vi.fn(),
    productosFindMany: vi.fn(),
    tratamientosFindMany: vi.fn(),
    usuariosFindUnique: vi.fn(),
    pedidosFindUnique: vi.fn(),
    pedidosCreate: vi.fn(),
    transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ verificarToken: mocks.verificarToken }));
vi.mock("@/lib/getDollar", () => ({ getDollarRate: mocks.getDollarRate }));
vi.mock("@/lib/db", () => ({
    default: {
        productos: { findMany: mocks.productosFindMany },
        tratamientos: { findMany: mocks.tratamientosFindMany },
        usuarios: { findUnique: mocks.usuariosFindUnique },
        pedidos: {
            findUnique: mocks.pedidosFindUnique,
            create: mocks.pedidosCreate,
        },
        $transaction: mocks.transaction,
    },
}));

type TransactionClient = {
    pedidos: { create: typeof mocks.pedidosCreate };
};
type TransactionCallback = (tx: TransactionClient) => Promise<unknown>;
type DetalleCreado = { cantidad: number; ojo: string; subtotal_usd: number };
type CreateArgument = {
    data: {
        total_usd: number;
        detalles_pedido: { create: DetalleCreado[] };
    };
};

const parValido = {
    id: 1,
    cantidad: 2,
    ojo: "AMBOS",
    esferaOD: 0,
    cilindroOD: -1,
    ejeOD: 90,
    esferaOI: 0.5,
    cilindroOI: -0.75,
    ejeOI: 80,
    tratamientos: [],
};

function requestConItem(item: Record<string, unknown>) {
    return new Request("http://localhost/api/pedidos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            idempotencyKey: "clave-de-prueba-0001",
            tipo_comprobante: "REMITO",
            metodo_envio: "ANDREANI",
            items: [item],
        }),
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    _reiniciarTodo();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.verificarToken.mockResolvedValue({ id: 7, rol: "CLIENTE" });
    mocks.getDollarRate.mockResolvedValue(1000);
    mocks.productosFindMany.mockResolvedValue([{
        id: 1,
        nombre: "Cristal de prueba",
        precio_base_usd: 100,
        linea: "Monofocal Laboratorio",
        material: "ORGANICO",
        esfera_desde: -6,
        esfera_hasta: 6,
        cilindro_hasta: -4,
        suma_max_pos: 6,
        suma_max_neg: -6,
    }]);
    mocks.tratamientosFindMany.mockResolvedValue([]);
    mocks.usuariosFindUnique.mockResolvedValue({
        nombre: "Ana",
        apellido: "Óptica",
        email: "ana@optica.com",
        razon_social: null,
        calle: null,
        numeracion: null,
        departamento: null,
        localidad: null,
        codigo_postal: null,
        provincia: null,
    });
    mocks.pedidosCreate.mockResolvedValue({ id: 456, detalles_pedido: [] });
    mocks.transaction.mockImplementation(async (callback: TransactionCallback) => {
        return callback({ pedidos: { create: mocks.pedidosCreate } });
    });
});

describe("POST /api/pedidos - validación y tarificación por ojo", () => {
    it("rechaza AMBOS con una receta genérica en lugar de cobrarlo como un ojo", async () => {
        const response = await POST(requestConItem({
            id: 1,
            cantidad: 1,
            ojo: "AMBOS",
            esfera: 0,
            cilindro: 0,
            tratamientos: [],
        }));

        expect(response.status).toBe(400);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("rechaza una cantidad impar para AMBOS aunque la receta esté completa", async () => {
        const response = await POST(requestConItem({ ...parValido, cantidad: 3 }));

        expect(response.status).toBe(400);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("desdobla un par en dos ojos y cobra el 100% del precio base", async () => {
        const response = await POST(requestConItem(parValido));
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body).toMatchObject({ success: true, pedidoId: 456, total_ars: 100000 });

        const createArg = mocks.pedidosCreate.mock.calls[0][0] as CreateArgument;
        expect(createArg.data.total_usd).toBe(100);
        expect(createArg.data.detalles_pedido.create).toHaveLength(2);
        expect(createArg.data.detalles_pedido.create).toEqual([
            expect.objectContaining({ ojo: "DERECHO", cantidad: 1, subtotal_usd: 50 }),
            expect.objectContaining({ ojo: "IZQUIERDO", cantidad: 1, subtotal_usd: 50 }),
        ]);
    });

    it("mantiene el precio correcto al comprar más de un par", async () => {
        const response = await POST(requestConItem({ ...parValido, cantidad: 4 }));
        const createArg = mocks.pedidosCreate.mock.calls[0][0] as CreateArgument;

        expect(response.status).toBe(200);
        expect(createArg.data.total_usd).toBe(200);
        expect(createArg.data.detalles_pedido.create).toEqual([
            expect.objectContaining({ cantidad: 2, subtotal_usd: 100 }),
            expect.objectContaining({ cantidad: 2, subtotal_usd: 100 }),
        ]);
    });

    it("rechaza un ojo único sin esfera o cilindro", async () => {
        const response = await POST(requestConItem({
            id: 1,
            cantidad: 1,
            ojo: "DERECHO",
            esfera: null,
            cilindro: 0,
            tratamientos: [],
        }));

        expect(response.status).toBe(400);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("conserva el 50% del precio base para un ojo único válido", async () => {
        const response = await POST(requestConItem({
            id: 1,
            cantidad: 1,
            ojo: "DERECHO",
            esfera: 0,
            cilindro: -1,
            eje: 90,
            tratamientos: [],
        }));
        const createArg = mocks.pedidosCreate.mock.calls[0][0] as CreateArgument;

        expect(response.status).toBe(200);
        expect(createArg.data.total_usd).toBe(50);
        expect(createArg.data.detalles_pedido.create).toHaveLength(1);
    });
});


function requestCompleto(overrides: Record<string, unknown>, item: Record<string, unknown> = parValido) {
    return new Request("http://localhost/api/pedidos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            idempotencyKey: "clave-de-prueba-0001",
            tipo_comprobante: "REMITO",
            metodo_envio: "ANDREANI",
            items: [item],
            ...overrides,
        }),
    });
}

type DataCreada = Record<string, unknown> & { total_usd: number; total_ars: number; monto_iva_ars: number; detalles_pedido: { create: unknown[] } };
function dataCreada() {
    return (mocks.pedidosCreate.mock.calls[0][0] as { data: DataCreada }).data;
}

describe("POST /api/pedidos - autenticación y kill switch cambiario", () => {
    it("responde 401 sin token", async () => {
        mocks.verificarToken.mockResolvedValue(null);
        const response = await POST(requestConItem(parValido));

        expect(response.status).toBe(401);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("responde 400 si falta la clave de idempotencia", async () => {
        const response = await POST(requestCompleto({ idempotencyKey: "corta" }));

        expect(response.status).toBe(400);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("responde 400 si el producto no existe en el catálogo", async () => {
        mocks.productosFindMany.mockResolvedValue([]);
        const response = await POST(requestConItem(parValido));

        expect(response.status).toBe(400);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("responde 503 y no vende si la cotización es null", async () => {
        mocks.getDollarRate.mockResolvedValue(null);
        const response = await POST(requestConItem(parValido));

        expect(response.status).toBe(503);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("responde 503 y no vende si la cotización es 0", async () => {
        mocks.getDollarRate.mockResolvedValue(0);
        const response = await POST(requestConItem(parValido));

        expect(response.status).toBe(503);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("congela la cotización del día en el pedido", async () => {
        mocks.getDollarRate.mockResolvedValue(1234);
        await POST(requestConItem(parValido));

        expect(dataCreada().cotizacion_dolar_dia).toBe(1234);
    });
});

describe("POST /api/pedidos - IVA según tipo de comprobante", () => {
    it("aplica IVA 21% solo en FACTURA_A", async () => {
        const response = await POST(requestCompleto({ tipo_comprobante: "FACTURA_A" }));
        const body = await response.json();

        expect(response.status).toBe(200);
        // 100 USD * 1000 = 100000 ARS base
        expect(body.total_ars).toBe(100000);
        expect(body.monto_iva_ars).toBeCloseTo(21000, 2);
        expect(dataCreada().monto_iva_ars).toBeCloseTo(21000, 2);
        expect(dataCreada().tipo_comprobante).toBe("FACTURA_A");
    });

    it("no aplica IVA en REMITO", async () => {
        const response = await POST(requestCompleto({ tipo_comprobante: "REMITO" }));
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.total_ars).toBe(100000);
        expect(body.monto_iva_ars).toBe(0);
        expect(dataCreada().monto_iva_ars).toBe(0);
    });

    it("rechaza un tipo de comprobante desconocido", async () => {
        const response = await POST(requestCompleto({ tipo_comprobante: "FACTURA_B" }));
        expect(response.status).toBe(400);
    });
});

describe("POST /api/pedidos - el servidor ignora precios del cliente", () => {
    it("ignora precio_base_usd, precios unitarios y totales enviados en el item", async () => {
        const response = await POST(requestConItem({
            ...parValido,
            precio_base_usd: 1,
            precio_unitario_usd: 0.01,
            precio_unitario_ars: 1,
            subtotal_usd: 1,
            total_ars: 5,
        }));

        expect(response.status).toBe(200);
        expect(dataCreada().total_usd).toBe(100);
        expect(dataCreada().total_ars).toBe(100000);
    });

    it("ignora precios de tratamientos enviados y usa el precio de la BD", async () => {
        mocks.tratamientosFindMany.mockResolvedValue([{ id: 5, precio_usd: 20 }]);
        const response = await POST(requestConItem({
            ...parValido,
            tratamientos: [{ id: 5, precio_usd: 0, precio_ars: 0 }],
        }));

        expect(response.status).toBe(200);
        // 100 base + 20 tratamiento (por par)
        expect(dataCreada().total_usd).toBe(120);
        const detalles = dataCreada().detalles_pedido.create as Array<{ subtotal_usd: number }>;
        expect(detalles.map(d => d.subtotal_usd)).toEqual([60, 60]);
    });

    it("rechaza (400) tratamientos inexistentes en BD", async () => {
        mocks.tratamientosFindMany.mockResolvedValue([]);
        const response = await POST(requestConItem({ ...parValido, tratamientos: [{ id: 999 }] }));

        expect(response.status).toBe(400);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });
});

describe("POST /api/pedidos - receta y tratamientos (validación del servidor)", () => {
    it("ojo único conserva ejePrisma enviado por el cliente", async () => {
        const response = await POST(requestConItem({
            id: 1, cantidad: 1, ojo: "DERECHO",
            esfera: 0, cilindro: -1, eje: 90, prisma: 2, ejePrisma: 45, tratamientos: [],
        }));
        const detalles = dataCreada().detalles_pedido.create as Array<{ eje_prisma: number | null }>;

        expect(response.status).toBe(200);
        expect(detalles[0].eje_prisma).toBe(45);
    });

    it("rechaza (400) una receta con cilindro y sin eje", async () => {
        const response = await POST(requestConItem({ ...parValido, ejeOD: null }));
        const body = await response.json();

        expect(response.status).toBe(400);
        expect(body.error).toContain("eje es obligatorio");
    });

    it("rechaza (400) un tratamiento incompatible con el cristal (Antiparras en orgánico)", async () => {
        mocks.tratamientosFindMany.mockResolvedValue([
            { id: 8, codigo: "REC-ANTIPARRAS", nombre: "Antiparras", categoria: "Técnico", precio_usd: 15, estado: true },
        ]);
        const response = await POST(requestConItem({ ...parValido, tratamientos: [{ id: 8 }] }));
        expect(response.status).toBe(400);
    });

    it("rechaza (400) dos tratamientos de la misma categoría exclusiva", async () => {
        mocks.tratamientosFindMany.mockResolvedValue([
            { id: 1, codigo: "AR-1", nombre: "AR 1", categoria: "Antirreflejo", precio_usd: 10, estado: true },
            { id: 2, codigo: "AR-2", nombre: "AR 2", categoria: "Antirreflejo", precio_usd: 12, estado: true },
        ]);
        const response = await POST(requestConItem({ ...parValido, tratamientos: [{ id: 1 }, { id: 2 }] }));
        expect(response.status).toBe(400);
    });

    it("rechaza (400) un tratamiento inactivo", async () => {
        mocks.tratamientosFindMany.mockResolvedValue([
            { id: 3, codigo: "OLD", nombre: "Viejo", categoria: "Otro", precio_usd: 10, estado: false },
        ]);
        const response = await POST(requestConItem({ ...parValido, tratamientos: [{ id: 3 }] }));
        expect(response.status).toBe(400);
    });

    it("rechaza (400) IDs de tratamiento duplicados", async () => {
        mocks.tratamientosFindMany.mockResolvedValue([{ id: 5, codigo: "X", nombre: "X", categoria: "Otro", precio_usd: 20 }]);
        const response = await POST(requestConItem({ ...parValido, tratamientos: [{ id: 5 }, { id: 5 }] }));
        expect(response.status).toBe(400);
    });

    it("Sport Design (A CONSULTAR) no se cobra", async () => {
        mocks.tratamientosFindMany.mockResolvedValue([
            { id: 6, codigo: "REC-SPORTDESING", nombre: "Sport Design", categoria: "Técnico", precio_usd: 40 },
        ]);
        const response = await POST(requestConItem({ ...parValido, tratamientos: [{ id: 6 }] }));

        expect(response.status).toBe(200);
        expect(dataCreada().total_usd).toBe(100);
    });

    it("rechaza (400) un producto sin rangos configurados", async () => {
        mocks.productosFindMany.mockResolvedValue([{
            id: 1, nombre: "Sin rango", precio_base_usd: 100, linea: "Monofocal", material: "ORGANICO",
            esfera_desde: null, esfera_hasta: null, cilindro_hasta: null, suma_max_pos: null, suma_max_neg: null,
        }]);
        const response = await POST(requestConItem(parValido));
        expect(response.status).toBe(400);
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("guarda el nombre del producto como snapshot y el campo visual de Baja Visión", async () => {
        mocks.productosFindMany.mockResolvedValue([{
            id: 1, nombre: "Lenticular Baja Visión", precio_base_usd: 100, linea: "Baja Visión", material: "ORGANICO",
            esfera_desde: -20, esfera_hasta: 20, cilindro_hasta: -4, suma_max_pos: 20, suma_max_neg: -20,
        }]);
        const response = await POST(requestConItem({ ...parValido, campoVisualMmOD: 22, campoVisualMmOI: 23 }));
        const detalles = dataCreada().detalles_pedido.create as Array<{ nombre_snapshot: string; campo_visual_mm: number | null }>;

        expect(response.status).toBe(200);
        expect(detalles.map(d => d.nombre_snapshot)).toEqual(["Lenticular Baja Visión", "Lenticular Baja Visión"]);
        expect(detalles.map(d => d.campo_visual_mm)).toEqual([22, 23]);
    });

    it("rechaza (400) un campo visual fuera de rango", async () => {
        mocks.productosFindMany.mockResolvedValue([{
            id: 1, nombre: "Lenticular", precio_base_usd: 100, linea: "Baja Visión", material: "ORGANICO",
            esfera_desde: -20, esfera_hasta: 20, cilindro_hasta: -4, suma_max_pos: 20, suma_max_neg: -20,
        }]);
        const response = await POST(requestConItem({ ...parValido, campoVisualMmOD: 40 }));
        expect(response.status).toBe(400);
    });
});

describe("POST /api/pedidos - importes, entrada y respuestas", () => {
    it("total_ars y monto_iva_ars se redondean a 2 decimales", async () => {
        mocks.getDollarRate.mockResolvedValue(1234.5678);
        mocks.productosFindMany.mockResolvedValue([{
            id: 1, nombre: "Cristal", precio_base_usd: 33.33, linea: "Monofocal Laboratorio", material: "ORGANICO",
            esfera_desde: -6, esfera_hasta: 6, cilindro_hasta: -4, suma_max_pos: 6, suma_max_neg: -6,
        }]);
        await POST(requestCompleto({ tipo_comprobante: "FACTURA_A" }));
        const redondea = (n: number) => Math.round(n * 100) / 100;

        expect(dataCreada().total_ars).toBe(redondea(dataCreada().total_ars));
        expect(dataCreada().monto_iva_ars).toBe(redondea(dataCreada().monto_iva_ars));
    });

    it("rechaza (400) un método de envío desconocido", async () => {
        const response = await POST(requestCompleto({ metodo_envio: "DRON" }));
        expect(response.status).toBe(400);
    });

    it("rechaza (400) medidas de armazón absurdas que desbordarían la columna", async () => {
        const response = await POST(requestConItem({ ...parValido, armazonTransversal: 1e9 }));
        expect(response.status).toBe(400);
    });

    it("guarda el comprobante en su propia tabla y deja las notas del cliente intactas", async () => {
        await POST(requestCompleto({ notas_cliente: "entregar tarde", comprobante_transferencia: " <TRF-77> " }));
        expect(dataCreada().notas_cliente).toBe("entregar tarde");
        expect(dataCreada().comprobantes_pago).toEqual({ create: { usuario_id: 7, numero: "TRF-77" } });
    });

    it("sin comprobante no crea filas en comprobantes_pago", async () => {
        await POST(requestCompleto({ notas_cliente: "entregar tarde" }));
        expect(dataCreada().comprobantes_pago).toBeUndefined();
    });

    it("no expone mensajes internos en un error 500", async () => {
        mocks.transaction.mockRejectedValue(new Error("Connection refused at 10.0.0.5:3306"));
        const response = await POST(requestConItem(parValido));
        const body = await response.json();

        expect(response.status).toBe(500);
        expect(body.error).not.toContain("10.0.0.5");
    });

    it("responde 429 al superar el límite de pedidos por hora", async () => {
        for (let i = 0; i < 10; i++) await POST(requestConItem(parValido));
        const response = await POST(requestConItem(parValido));
        expect(response.status).toBe(429);
    });
});

describe("POST /api/pedidos - idempotencia", () => {
    const duplicado = () => new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });

    it("devuelve el pedido original si la clave ya fue usada por el mismo usuario", async () => {
        mocks.transaction.mockRejectedValue(duplicado());
        mocks.pedidosFindUnique.mockResolvedValue({ id: 321, usuario_id: 7, total_ars: 100000, monto_iva_ars: 0, tipo_comprobante: "REMITO" });
        const response = await POST(requestConItem(parValido));
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.pedidoId).toBe(321);
    });

    it("los reintentos con la misma clave no consumen el límite de pedidos por hora", async () => {
        mocks.pedidosFindUnique.mockResolvedValue({ id: 321, usuario_id: 7, total_ars: 100000, monto_iva_ars: 0, tipo_comprobante: "REMITO" });
        for (let i = 0; i < 15; i++) {
            expect((await POST(requestConItem(parValido))).status).toBe(200);
        }
        expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("los pedidos rechazados (400) no consumen el límite", async () => {
        for (let i = 0; i < 12; i++) await POST(requestConItem({ ...parValido, ejeOD: null }));
        expect((await POST(requestConItem(parValido))).status).toBe(200);
    });

    it("responde 409 y no revela el pedido si la clave pertenece a otro usuario", async () => {
        mocks.transaction.mockRejectedValue(duplicado());
        mocks.pedidosFindUnique.mockResolvedValue({ id: 321, usuario_id: 99, total_ars: 1, monto_iva_ars: 0, tipo_comprobante: "REMITO" });
        const response = await POST(requestConItem(parValido));
        const body = await response.json();

        expect(response.status).toBe(409);
        expect(body.pedidoId).toBeUndefined();
    });
});
