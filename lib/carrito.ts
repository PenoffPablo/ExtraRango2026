"use client";

import { useMemo, useSyncExternalStore } from "react";

/**
 * Estado del cliente guardado en localStorage. Es solo UX: el servidor recalcula precios y
 * autoriza con la cookie de sesión. Se lee con useSyncExternalStore para evitar diferencias
 * entre el render del servidor (sin localStorage) y el del navegador.
 */

export const CLAVE_CARRITO = "cart_extrarango";
export const CLAVE_USUARIO = "usuario_extrarango";
export const EVENTO_CARRITO = "cartUpdated";
export const EVENTO_USUARIO = "userLogin";

export interface TratamientoCarrito {
    id: number;
    nombre?: string;
    precio_usd?: number;
}

type Num = number | null | undefined;

export interface ItemCarrito {
    cartItemId?: string;
    id?: number;
    productoId?: number;
    nombre?: string;
    material?: string | null;
    linea?: string | null;
    ojo?: "DERECHO" | "IZQUIERDO" | "AMBOS";
    cantidad?: number;
    quantity?: number;
    esfera?: Num; cilindro?: Num; eje?: Num; adicion?: Num; prisma?: Num; ejePrisma?: Num; campoVisualMm?: Num;
    esferaOD?: Num; cilindroOD?: Num; ejeOD?: Num; adicionOD?: Num; prismaOD?: Num; ejePrismaOD?: Num; campoVisualMmOD?: Num;
    esferaOI?: Num; cilindroOI?: Num; ejeOI?: Num; adicionOI?: Num; prismaOI?: Num; ejePrismaOI?: Num; campoVisualMmOI?: Num;
    armazonTransversal?: Num; armazonAltura?: Num; armazonDiagonal?: Num; armazonPuente?: Num;
    tratamientos?: TratamientoCarrito[];
    totalUsd?: number;
    precio?: number;
    precioUnitarioUsd?: number;
}

export interface UsuarioLocal {
    id: number;
    nombre: string;
    apellido?: string;
    email?: string;
    rol?: string | null;
    calle?: string | null;
    numeracion?: string | null;
    departamento?: string | null;
    localidad?: string | null;
    codigo_postal?: string | null;
    provincia?: string | null;
    [clave: string]: unknown;
}

function leerJsonLocal<T>(clave: string, porDefecto: T): T {
    if (typeof window === "undefined") return porDefecto;
    try {
        const crudo = window.localStorage.getItem(clave);
        return crudo ? (JSON.parse(crudo) as T) : porDefecto;
    } catch {
        return porDefecto;
    }
}

export function leerCarrito(): ItemCarrito[] {
    const items = leerJsonLocal<unknown>(CLAVE_CARRITO, []);
    return Array.isArray(items) ? (items as ItemCarrito[]) : [];
}

export function guardarCarrito(items: ItemCarrito[]) {
    window.localStorage.setItem(CLAVE_CARRITO, JSON.stringify(items));
    window.dispatchEvent(new Event(EVENTO_CARRITO));
}

export function vaciarCarrito() {
    window.localStorage.removeItem(CLAVE_CARRITO);
    window.dispatchEvent(new Event(EVENTO_CARRITO));
}

export function leerUsuarioLocal(): UsuarioLocal | null {
    const u = leerJsonLocal<UsuarioLocal | null>(CLAVE_USUARIO, null);
    return u && typeof u === "object" && typeof u.nombre === "string" ? u : null;
}

export function guardarUsuarioLocal(usuario: UsuarioLocal | null) {
    if (usuario) window.localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
    else window.localStorage.removeItem(CLAVE_USUARIO);
    window.dispatchEvent(new Event(EVENTO_USUARIO));
}

/** Total USD estimado del ítem guardado en el carrito (referencia visual, no es el precio final). */
export function totalUsdItem(item: ItemCarrito): number {
    if (item.totalUsd) return item.totalUsd;
    return Number(item.precio || 0) * (item.quantity || 1);
}

/** Convierte un ítem del carrito al formato de /api/pedidos (sin precios: los calcula el servidor). */
export function aItemPedido(item: ItemCarrito) {
    return {
        id: item.productoId ?? item.id,
        cantidad: item.cantidad ?? item.quantity ?? 1,
        ojo: item.ojo ?? "AMBOS",
        esfera: item.esfera ?? null, cilindro: item.cilindro ?? null, eje: item.eje ?? null,
        adicion: item.adicion ?? null, prisma: item.prisma ?? null, ejePrisma: item.ejePrisma ?? null,
        campoVisualMm: item.campoVisualMm ?? null,
        esferaOD: item.esferaOD ?? null, cilindroOD: item.cilindroOD ?? null, ejeOD: item.ejeOD ?? null,
        adicionOD: item.adicionOD ?? null, prismaOD: item.prismaOD ?? null, ejePrismaOD: item.ejePrismaOD ?? null,
        campoVisualMmOD: item.campoVisualMmOD ?? null,
        esferaOI: item.esferaOI ?? null, cilindroOI: item.cilindroOI ?? null, ejeOI: item.ejeOI ?? null,
        adicionOI: item.adicionOI ?? null, prismaOI: item.prismaOI ?? null, ejePrismaOI: item.ejePrismaOI ?? null,
        campoVisualMmOI: item.campoVisualMmOI ?? null,
        armazonTransversal: item.armazonTransversal ?? null, armazonAltura: item.armazonAltura ?? null,
        armazonDiagonal: item.armazonDiagonal ?? null, armazonPuente: item.armazonPuente ?? null,
        tratamientos: (item.tratamientos ?? []).map(t => ({ id: t.id })),
    };
}

function suscribir(evento: string) {
    return (onCambio: () => void) => {
        window.addEventListener(evento, onCambio);
        window.addEventListener("storage", onCambio);
        return () => {
            window.removeEventListener(evento, onCambio);
            window.removeEventListener("storage", onCambio);
        };
    };
}

const suscribirCarrito = suscribir(EVENTO_CARRITO);
const suscribirUsuario = suscribir(EVENTO_USUARIO);
const leerCrudo = (clave: string) => () => (typeof window === "undefined" ? null : window.localStorage.getItem(clave));
const nulo = () => null;

/** Carrito reactivo: se actualiza con el evento "cartUpdated" y entre pestañas. */
export function useCarrito(): ItemCarrito[] {
    const crudo = useSyncExternalStore(suscribirCarrito, leerCrudo(CLAVE_CARRITO), nulo);
    return useMemo(() => {
        if (!crudo) return [];
        try {
            const items = JSON.parse(crudo);
            return Array.isArray(items) ? items : [];
        } catch {
            return [];
        }
    }, [crudo]);
}

/** Usuario guardado tras el login (solo para mostrar la UI; la autorización la da la cookie). */
export function useUsuarioLocal(): UsuarioLocal | null {
    const crudo = useSyncExternalStore(suscribirUsuario, leerCrudo(CLAVE_USUARIO), nulo);
    return useMemo(() => {
        if (!crudo) return null;
        try {
            const u = JSON.parse(crudo);
            return u && typeof u.nombre === "string" ? u : null;
        } catch {
            return null;
        }
    }, [crudo]);
}
