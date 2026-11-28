// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDollarRate } from "@/lib/getDollar";

const mocks = vi.hoisted(() => ({
    findUnique: vi.fn(),
    upsert: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
    default: { configuracion_sistema: { findUnique: mocks.findUnique, upsert: mocks.upsert } },
}));

const AHORA = new Date("2026-05-01T12:00:00.000Z");
const MIN = 60 * 1000;

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.upsert.mockResolvedValue({});
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("getDollarRate - caché horaria", () => {
    it("devuelve la cotización de BD sin llamar a la red si tiene menos de 60 minutos", async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
        mocks.findUnique.mockResolvedValue({ dolar_oficial: "1300.50", ultima_actualizacion: new Date(AHORA.getTime() - 59 * MIN) });

        expect(await getDollarRate()).toBe(1300.5);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("refresca desde Bluelytics (mockeado) al cumplirse 60 minutos y persiste el valor", async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ oficial: { value_sell: 1500 } }),
        });
        vi.stubGlobal("fetch", fetchMock);
        mocks.findUnique.mockResolvedValue({ dolar_oficial: 1300, ultima_actualizacion: new Date(AHORA.getTime() - 60 * MIN) });

        expect(await getDollarRate()).toBe(1500);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(mocks.upsert).toHaveBeenCalled();
    });

    it("usa la última cotización de BD si Bluelytics falla", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
        mocks.findUnique.mockResolvedValue({ dolar_oficial: 1300, ultima_actualizacion: new Date(AHORA.getTime() - 300 * MIN) });

        expect(await getDollarRate()).toBe(1300);
    });
});

describe("getDollarRate - kill switch (sin cotizacion valida devuelve null)", () => {
    it("devuelve null si no hay cotizacion en BD ni red", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
        mocks.findUnique.mockResolvedValue(null);

        expect(await getDollarRate()).toBeNull();
        expect(mocks.upsert).not.toHaveBeenCalled();
    });

    it("devuelve null si la BD falla por completo", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
        mocks.findUnique.mockRejectedValue(new Error("db down"));

        expect(await getDollarRate()).toBeNull();
    });

    it("devuelve null si Bluelytics falla y la cotizacion guardada tiene 24 h o mas", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
        mocks.findUnique.mockResolvedValue({ dolar_oficial: 1300, ultima_actualizacion: new Date(AHORA.getTime() - 24 * 60 * MIN) });

        expect(await getDollarRate()).toBeNull();
    });

    it("ignora respuestas invalidas de Bluelytics", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ oficial: { value_sell: 0 } }) }));
        mocks.findUnique.mockResolvedValue(null);

        expect(await getDollarRate()).toBeNull();
    });
});
