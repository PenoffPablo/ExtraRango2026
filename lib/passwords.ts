import bcrypt from "bcryptjs";
import { z } from "@/lib/validacion";

export const BCRYPT_COSTE = 12;

/** bcrypt solo usa los primeros 72 bytes: se rechazan contraseñas más largas en vez de truncarlas en silencio. */
export const passwordNuevaSchema = z.string({ message: "La contraseña es obligatoria" })
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .refine(val => new TextEncoder().encode(val).length <= 72, { message: "La contraseña no puede superar los 72 caracteres" })
    .refine(val => /[a-zA-Z]/.test(val), { message: "La contraseña debe contener al menos una letra" })
    .refine(val => /[0-9]/.test(val), { message: "La contraseña debe contener al menos un número" });

export function hashearPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_COSTE);
}

let hashFicticio: Promise<string> | null = null;

/**
 * Compara la contraseña contra el hash del usuario; si el usuario no existe compara contra un
 * hash ficticio para que el tiempo de respuesta no revele qué emails están registrados.
 */
export async function verificarPassword(password: string, hash: string | null | undefined): Promise<boolean> {
    if (hash) return bcrypt.compare(password, hash);
    hashFicticio ??= bcrypt.hash("extrarango-usuario-inexistente", BCRYPT_COSTE);
    await bcrypt.compare(password, await hashFicticio);
    return false;
}
