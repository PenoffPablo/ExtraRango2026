// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { GET } from "@/app/api/admin/productos/route";

const mocks = vi.hoisted(() => ({
    verificarAdmin: vi.fn(),
    findMany: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ verificarAdmin: mocks.verificarAdmin }));
vi.mock("@/lib/db", () => ({ default: { productos: { findMany: mocks.findMany } } }));

const D = (n: number) => new Prisma.Decimal(n);

beforeEach(() => {
    vi.clearAllMocks();
    mocks.verificarAdmin.mockResolvedValue({ id: 1, rol: "ADMIN" });
});

describe("GET /api/admin/productos", () => {
    it("responde 401 si no es admin", async () => {
        mocks.verificarAdmin.mockResolvedValue(null);
        const res = await GET(new Request("http://localhost/api/admin/productos"));
        expect(res.status).toBe(401);
    });

    // Prisma devuelve Decimal (objeto, siempre truthy), por lo que el 0 se conserva aunque el handler use
    // un ternario por truthiness. Este test fija ese comportamiento para que una regresión (p. ej. pasar
    // a Number antes del ternario) sea detectada.
    it("conserva límites en 0 (lámina) provenientes de Prisma como Decimal", async () => {
        mocks.findMany.mockResolvedValue([{
            id: 1, nombre: "Lámina", precio_base_usd: D(10), indice_refraccion: null,
            esfera_desde: D(0), esfera_hasta: D(0), cilindro_hasta: D(0), suma_max_pos: D(0), suma_max_neg: D(0),
        }]);
        const res = await GET(new Request("http://localhost/api/admin/productos"));
        const [p] = await res.json();

        expect(p.esfera_desde).toBe(0);
        expect(p.esfera_hasta).toBe(0);
        expect(p.cilindro_hasta).toBe(0);
        expect(p.suma_max_pos).toBe(0);
        expect(p.suma_max_neg).toBe(0);
    });

    it("mantiene null para límites no definidos", async () => {
        mocks.findMany.mockResolvedValue([{
            id: 2, nombre: "Sin límites", precio_base_usd: D(10), indice_refraccion: null,
            esfera_desde: null, esfera_hasta: null, cilindro_hasta: null, suma_max_pos: null, suma_max_neg: null,
        }]);
        const res = await GET(new Request("http://localhost/api/admin/productos"));
        const [p] = await res.json();

        expect(p.esfera_desde).toBeNull();
        expect(p.suma_max_neg).toBeNull();
    });
});
