import { describe, expect, it } from "vitest";
import { armarItemCarrito, OJO_VACIO, validarOjo, type ProductoReceta } from "@/components/receta/logica";

const producto: ProductoReceta = {
    id: 5, nombre: "Monofocal Orgánico", material: "Orgánico", linea: "Monofocal Laboratorio",
    esfera_desde: "-6", esfera_hasta: "6", cilindro_hasta: "-2", precio_base_usd: "40",
};
const tratamientos = [{ id: 1, codigo: "AR", nombre: "Antirreflex", categoria: "AR", precio_usd: 10 }];
const od = { ...OJO_VACIO, esfera: "-2", cilindro: "-1", eje: "90" };
const oi = { ...OJO_VACIO, esfera: "-1.5", cilindro: "0" };

describe("armarItemCarrito (receta → carrito)", () => {
    it("un par lleva las dos recetas, cantidad 2 y el precio por cristal a la mitad del par", () => {
        const item = armarItemCarrito({ producto, ojo: "AMBOS", unico: OJO_VACIO, od, oi, requiereAdicion: false, armazon: null, tratamientos, idUnico: "x" });
        expect(item).toMatchObject({
            cartItemId: "5_x", ojo: "AMBOS", cantidad: 2,
            esferaOD: -2, cilindroOD: -1, ejeOD: 90, esferaOI: -1.5, cilindroOI: 0, ejeOI: null,
            precioBaseUsd: 20, totalTratamientosUsd: 5, precioUnitarioUsd: 25, totalUsd: 50,
            armazonTransversal: null,
        });
        expect(item.tratamientos).toEqual([{ id: 1, nombre: "Antirreflex", precio_usd: 5 }]);
    });

    it("un solo ojo cuesta la mitad, guarda las medidas del armazón y omite la ADD si la línea no la usa", () => {
        const item = armarItemCarrito({
            producto, ojo: "DERECHO", unico: { ...od, adicion: "2" }, od: OJO_VACIO, oi: OJO_VACIO, requiereAdicion: false,
            armazon: { transversal: "5.2", altura: "3.1", diagonal: "", puente: "1.8" }, tratamientos: [], idUnico: "y",
        });
        expect(item).toMatchObject({
            ojo: "DERECHO", cantidad: 1, esfera: -2, adicion: null, totalUsd: 20,
            armazonTransversal: 5.2, armazonAltura: 3.1, armazonDiagonal: null, armazonPuente: 1.8,
        });
    });
});

describe("validarOjo (UX del modal, mismo motor que el servidor)", () => {
    it("marca la receta completa solo con esfera y cilindro válidos y eje si hay cilindro", () => {
        expect(validarOjo(od, producto, false, producto.nombre).completo).toBe(true);
        expect(validarOjo({ ...od, eje: "" }, producto, false, producto.nombre).completo).toBe(false);
        expect(validarOjo({ ...od, esfera: "abc" }, producto, false, producto.nombre).esfera).toMatch(/número válido/);
    });
});
