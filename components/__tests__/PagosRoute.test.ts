// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/pagos/route";
import { esDescuentoVigente } from "@/lib/cuentas-bancarias";

const mocks = vi.hoisted(() => ({
    verificarAdmin: vi.fn(),
    pedidosFindUnique: vi.fn(),
    pedidosUpdate: vi.fn(),
    pagosCreate: vi.fn(),
    pagosFindMany: vi.fn(),
    transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ verificarAdmin: mocks.verificarAdmin }));
vi.mock("@/lib/db", () => ({
    default: {
        pedidos: { findUnique: mocks.pedidosFindUnique, update: mocks.pedidosUpdate },
        pagos: { create: mocks.pagosCreate, findMany: mocks.pagosFindMany },
        $transaction: mocks.transaction,
    },
}));

const T0 = new Date("2026-03-10T12:00:00.000Z");
const HORA = 60 * 60 * 1000;

interface PedidoMock {
    total_ars: number;
    monto_iva_ars?: number;
    descuento_anticipado?: number;
    estado?: string;
}

/**
 * Configura el pedido en BD. El `update` con increment devuelve la fila ya actualizada con el
 * total pagado acumulado (incluido el pago que se está registrando), como hace Prisma.
 */
interface PagoGuardado { monto_ars: number; fecha_transferencia: Date | null; fecha_pago: Date }
/** Pagos del pedido en BD: los previos de cada test más los que crea la ruta. */
let pagosEnBd: PagoGuardado[] = [];

function prepararPedido(pedido: PedidoMock, totalPagadoAcumulado: number, pagosPrevios: PagoGuardado[] = []) {
    pagosEnBd = [...pagosPrevios];
    mocks.pedidosFindUnique.mockResolvedValue({
        id: 10, estado: pedido.estado ?? "PENDIENTE", fecha_pedido: T0,
        usuarios: { email: "ana@optica.com", nombre: "Ana" },
    });
    mocks.pedidosUpdate.mockImplementation(async (args: { data: Record<string, unknown> }) => {
        if (args.data.total_pagado_ars) {
            return {
                total_ars: pedido.total_ars,
                monto_iva_ars: pedido.monto_iva_ars ?? 0,
                descuento_anticipado: pedido.descuento_anticipado ?? 0,
                total_pagado_ars: totalPagadoAcumulado,
                fecha_pedido: T0,
                estado: pedido.estado ?? "PENDIENTE",
            };
        }
        return {};
    });
}

function req(body: unknown) {
    return new Request("http://localhost/api/admin/pagos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
}

/** Registra un pago "horas" después de la creación del pedido. */
async function pagarA(horasDespues: number, monto: number) {
    vi.setSystemTime(new Date(T0.getTime() + horasDespues * HORA));
    const res = await POST(req({ pedido_id: 10, monto_ars: monto }));
    return { res, body: await res.json() };
}

function descuentoPersistido(): number | undefined {
    const llamada = mocks.pedidosUpdate.mock.calls.find(
        ([arg]) => arg.data && "descuento_anticipado" in arg.data
    );
    return llamada?.[0].data.descuento_anticipado;
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => {});
    mocks.verificarAdmin.mockResolvedValue({ id: 1, rol: "ADMIN" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    pagosEnBd = [];
    mocks.pagosCreate.mockImplementation(async ({ data }: { data: { monto_ars: number; fecha_transferencia: Date } }) => {
        pagosEnBd.push({ monto_ars: data.monto_ars, fecha_transferencia: data.fecha_transferencia, fecha_pago: new Date() });
        return { id: 99 };
    });
    mocks.pedidosUpdate.mockResolvedValue({});
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
            pagos: { create: mocks.pagosCreate, findMany: async () => pagosEnBd },
            pedidos: { update: mocks.pedidosUpdate },
        })
    );
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("POST /api/admin/pagos - autorización y validación", () => {
    it("debe responder 401 si no es admin", async () => {
        mocks.verificarAdmin.mockResolvedValue(null);
        const res = await POST(req({ pedido_id: 10, monto_ars: 100 }));
        expect(res.status).toBe(401);
        expect(mocks.pagosCreate).not.toHaveBeenCalled();
    });

    it("debe responder 400 con monto negativo o cero", async () => {
        expect((await POST(req({ pedido_id: 10, monto_ars: -5 }))).status).toBe(400);
        expect((await POST(req({ pedido_id: 10, monto_ars: 0 }))).status).toBe(400);
        expect(mocks.pagosCreate).not.toHaveBeenCalled();
    });

    it("debe responder 404 si el pedido no existe", async () => {
        mocks.pedidosFindUnique.mockResolvedValue(null);
        const res = await POST(req({ pedido_id: 10, monto_ars: 100 }));
        expect(res.status).toBe(404);
        expect(mocks.pagosCreate).not.toHaveBeenCalled();
    });
});

describe("POST /api/admin/pagos - descuento anticipado del 10% en 24 h", () => {
    it("debe aplicar el descuento y saldar el pedido si paga el 90% a las 12 h", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        const { res, body } = await pagarA(12, 90000);

        expect(res.status).toBe(200);
        expect(body.descuento_anticipado).toBe(10000);
        expect(body.saldo_pendiente).toBe(0);
        expect(descuentoPersistido()).toBe(10000);
    });

    it("debe pasar el pedido de PENDIENTE a CONFIRMADO al quedar saldado", async () => {
        prepararPedido({ total_ars: 100000, estado: "PENDIENTE" }, 90000);
        await pagarA(1, 90000);

        expect(mocks.pedidosUpdate).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: 10 }, data: expect.objectContaining({ estado: "CONFIRMADO" }) })
        );
    });

    it("no debe cambiar el estado si el pedido no estaba PENDIENTE", async () => {
        prepararPedido({ total_ars: 100000, estado: "EN_PRODUCCION" }, 90000);
        await pagarA(1, 90000);

        expect(mocks.pedidosUpdate).not.toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ estado: "CONFIRMADO" }) })
        );
    });

    it("no debe aplicar el descuento a las 26 h y debe dejar la deuda de 10000", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        const { body } = await pagarA(26, 90000);

        expect(body.descuento_anticipado).toBe(0);
        expect(body.saldo_pendiente).toBe(10000);
        expect(descuentoPersistido()).toBeUndefined();
    });

    it("debe aplicar el descuento 1 ms antes de cumplirse las 24 h", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        vi.setSystemTime(new Date(T0.getTime() + 24 * HORA - 1));
        const body = await (await POST(req({ pedido_id: 10, monto_ars: 90000 }))).json();

        expect(body.descuento_anticipado).toBe(10000);
    });

    it("no debe aplicar el descuento 1 ms después de cumplirse las 24 h", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        vi.setSystemTime(new Date(T0.getTime() + 24 * HORA + 1));
        const body = await (await POST(req({ pedido_id: 10, monto_ars: 90000 }))).json();

        expect(body.descuento_anticipado).toBe(0);
        expect(body.saldo_pendiente).toBe(10000);
    });

    it("debe tolerar 1 peso de diferencia (89999.00 aplica)", async () => {
        prepararPedido({ total_ars: 100000 }, 89999);
        const { body } = await pagarA(2, 89999);
        expect(body.descuento_anticipado).toBe(10000);
    });

    it("no debe aplicar descuento si falta más de 1 peso (89998.99)", async () => {
        prepararPedido({ total_ars: 100000 }, 89998.99);
        const { body } = await pagarA(2, 89998.99);
        expect(body.descuento_anticipado).toBe(0);
    });

    it("no debe aplicar descuento si paga el 100% (ya no hay saldo que bonificar)", async () => {
        prepararPedido({ total_ars: 100000 }, 100000);
        const { body } = await pagarA(2, 100000);

        expect(body.descuento_anticipado).toBe(0);
        expect(body.saldo_pendiente).toBe(0);
    });

    it("no debe reaplicar un descuento ya otorgado", async () => {
        prepararPedido({ total_ars: 100000, descuento_anticipado: 10000 }, 90000);
        const { body } = await pagarA(2, 90000);

        expect(body.descuento_anticipado).toBe(10000);
        expect(descuentoPersistido()).toBeUndefined();
    });

    it("debe calcular el 10% sobre el total con IVA (Factura A)", async () => {
        // 100000 + 21000 = 121000 -> 90% = 108900
        prepararPedido({ total_ars: 100000, monto_iva_ars: 21000 }, 108900);
        const { body } = await pagarA(3, 108900);

        expect(body.descuento_anticipado).toBe(12100);
        expect(body.saldo_pendiente).toBe(0);
    });

    it("el saldo pendiente nunca debe ser negativo", async () => {
        prepararPedido({ total_ars: 100000 }, 150000);
        const { body } = await pagarA(2, 150000);
        expect(body.saldo_pendiente).toBe(0);
    });

    it("a las 24 h exactas el descuento aplica, igual que la cuenta regresiva del perfil (función común)", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        const { body } = await pagarA(24, 90000);

        expect(body.descuento_anticipado).toBe(10000);
        expect(esDescuentoVigente(T0, new Date(T0.getTime() + 24 * HORA))).toBe(true);
    });
});

describe("POST /api/admin/pagos - estado del pedido y validación", () => {
    it("rechaza (409) pagos sobre un pedido cancelado", async () => {
        prepararPedido({ total_ars: 100000, estado: "CANCELADO" }, 0);
        const res = await POST(req({ pedido_id: 10, monto_ars: 1000 }));

        expect(res.status).toBe(409);
        expect(mocks.pagosCreate).not.toHaveBeenCalled();
    });

    it("rechaza (400) montos desproporcionados", async () => {
        const res = await POST(req({ pedido_id: 10, monto_ars: 1e12 }));
        expect(res.status).toBe(400);
    });

    it("registra el pago y actualiza el total dentro de una única transacción", async () => {
        prepararPedido({ total_ars: 100000 }, 30000);
        await pagarA(30, 30000);

        expect(mocks.transaction).toHaveBeenCalledTimes(1);
        expect(mocks.pedidosUpdate).toHaveBeenCalledWith(
            expect.objectContaining({ data: { total_pagado_ars: { increment: 30000 } } })
        );
    });
});

describe("GET /api/admin/pagos", () => {
    it("responde 400 con pedido_id no numérico", async () => {
        const res = await GET(new Request("http://localhost/api/admin/pagos?pedido_id=abc"));
        expect(res.status).toBe(400);
    });
});

describe("POST /api/admin/pagos - fecha real de la transferencia (M9)", () => {
    /** Registra el pago `horasRegistro` después del pedido, informando que se transfirió a las `horasTransferencia`. */
    async function registrar(horasRegistro: number, horasTransferencia: number, monto: number) {
        vi.setSystemTime(new Date(T0.getTime() + horasRegistro * HORA));
        const fecha = new Date(T0.getTime() + horasTransferencia * HORA).toISOString();
        const res = await POST(req({ pedido_id: 10, monto_ars: monto, fecha_transferencia: fecha }));
        return { res, body: await res.json() };
    }

    it("otorga el descuento si se transfirió a las 12 h aunque el admin lo registre a las 30 h", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        const { res, body } = await registrar(30, 12, 90000);
        expect(res.status).toBe(200);
        expect(body.descuento_anticipado).toBe(10000);
        expect(body.saldo_pendiente).toBe(0);
        expect(mocks.pagosCreate.mock.calls[0][0].data.fecha_transferencia).toEqual(new Date(T0.getTime() + 12 * HORA));
    });

    it("no otorga el descuento si se transfirió a las 26 h aunque se registre enseguida", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        const { body } = await registrar(27, 26, 90000);
        expect(body.descuento_anticipado).toBe(0);
        expect(body.saldo_pendiente).toBe(10000);
    });

    it("suma solo lo transferido dentro del plazo: 50% a tiempo + 40% tarde no alcanza", async () => {
        prepararPedido({ total_ars: 100000 }, 90000, [
            { monto_ars: 50000, fecha_transferencia: new Date(T0.getTime() + 2 * HORA), fecha_pago: new Date(T0.getTime() + 3 * HORA) },
        ]);
        const { body } = await registrar(30, 29, 40000);
        expect(body.descuento_anticipado).toBe(0);
    });

    it("suma dos transferencias a tiempo aunque la primera se haya registrado tarde", async () => {
        prepararPedido({ total_ars: 100000 }, 90000, [
            { monto_ars: 50000, fecha_transferencia: new Date(T0.getTime() + 1 * HORA), fecha_pago: new Date(T0.getTime() + 40 * HORA) },
        ]);
        const { body } = await registrar(41, 20, 40000);
        expect(body.descuento_anticipado).toBe(10000);
    });

    it("no otorga el descuento si con el pago a tiempo el total ya llega al 100% (pagos registrados en desorden)", async () => {
        prepararPedido({ total_ars: 100000 }, 100000, [
            { monto_ars: 10000, fecha_transferencia: new Date(T0.getTime() + 30 * HORA), fecha_pago: new Date(T0.getTime() + 30 * HORA) },
        ]);
        const { body } = await registrar(31, 5, 90000);
        expect(body.descuento_anticipado).toBe(0);
        expect(body.saldo_pendiente).toBe(0);
    });

    it("rechaza (400) una transferencia con fecha futura", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        const { res } = await registrar(5, 7, 90000);
        expect(res.status).toBe(400);
        expect(mocks.pagosCreate).not.toHaveBeenCalled();
    });

    it("rechaza (400) una transferencia anterior al pedido", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        const { res } = await registrar(5, -2, 90000);
        expect(res.status).toBe(400);
        expect(mocks.pagosCreate).not.toHaveBeenCalled();
    });

    it("rechaza (400) una fecha con formato inválido", async () => {
        prepararPedido({ total_ars: 100000 }, 90000);
        const res = await POST(req({ pedido_id: 10, monto_ars: 1000, fecha_transferencia: "ayer" }));
        expect(res.status).toBe(400);
    });

    it("sin fecha informada toma el momento del registro", async () => {
        prepararPedido({ total_ars: 100000 }, 30000);
        vi.setSystemTime(new Date(T0.getTime() + 5 * HORA));
        await POST(req({ pedido_id: 10, monto_ars: 30000 }));
        expect(mocks.pagosCreate.mock.calls[0][0].data.fecha_transferencia).toEqual(new Date(T0.getTime() + 5 * HORA));
    });
});
