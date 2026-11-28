---
name: nuevo-endpoint
description: Crea o refactoriza un route handler de Next.js 16 en app/api de ExtraRango siguiendo las convenciones de seguridad del proyecto (Zod en español, verificarToken/verificarAdmin, chequeo de propiedad, rate limiting, escrituras condicionales, transacciones, errores en español).
---

# Nuevo endpoint API

Endpoint solicitado: $ARGUMENTS

## Antes de escribir
- Usa como referencia un endpoint similar: `app/api/usuario/pedidos/[id]/cancelar/route.ts` (propiedad + escritura condicional), `app/api/admin/pagos/route.ts` (transacción) o `app/api/reclamos/route.ts` (rate limit).
- Si dudas de la API de Next 16, consulta `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`.
- Decide el acceso: ¿público, cliente autenticado o solo ADMIN? ¿Sobre qué recurso se comprueba la propiedad?

## Plantilla
```ts
import { NextResponse } from "next/server";
import db from "@/lib/db";
import { verificarToken } from "@/lib/auth"; // o verificarAdmin para /api/admin/*
import { consumirIntento, LIMITES } from "@/lib/rate-limit";
import { leerJson, parsearId, primerError, z } from "@/lib/validacion"; // z con mensajes en español

const bodySchema = z.object({
    // tipos estrictos: .int(), .positive(), .max(), z.enum([...]), z.string().trim().max()
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const usuario = await verificarToken();
        if (!usuario) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

        const recursoId = parsearId((await params).id);
        if (!recursoId) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

        const parsed = bodySchema.safeParse(await leerJson(req));
        if (!parsed.success) {
            return NextResponse.json({ error: primerError(parsed.error) }, { status: 400 });
        }

        // Endpoints sensibles o costosos: límite de frecuencia
        // const limite = consumirIntento(`clave:${usuario.id}`, LIMITES.X.max, LIMITES.X.ventanaMs);
        // if (!limite.permitido) return NextResponse.json({ error: "..." }, { status: 429 });

        const recurso = await db.pedidos.findUnique({ where: { id: recursoId }, select: { id: true, usuario_id: true, estado: true } });
        if (!recurso) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
        if (usuario.rol !== "ADMIN" && recurso.usuario_id !== usuario.id) {
            return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
        }

        // Cambios de estado: escritura condicional para evitar carreras
        // const r = await db.pedidos.updateMany({ where: { id: recursoId, estado: recurso.estado }, data: {...} });
        // if (r.count === 0) return NextResponse.json({ error: "..." }, { status: 409 });
        // Escrituras multi-tabla → db.$transaction(async (tx) => { ... })
        // Precios/totales SIEMPRE recalculados en servidor (lib/optical-engine.ts, lib/pedidos.ts)

        return NextResponse.json({ ok: true });
    } catch (error) {
        console.error("Error en <endpoint>:", error);
        return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 }); // nunca error.message
    }
}
```

## Checklist
- [ ] Autenticación y rol correctos; `/api/admin/*` usa `verificarAdmin()`.
- [ ] Propiedad comprobada (anti-IDOR).
- [ ] Zod estricto con límites. Nada del body va directo a Prisma: evitar mass assignment de `rol`, `activo`, `token_version` o precios.
- [ ] `select`/`omit` explícito. Nunca devolver `password_hash`, `token_version` ni, a clientes, `notas_admin`.
- [ ] `params` con `await` y validado con `parsearId`.
- [ ] Si hay riesgo de carrera, escritura condicional o `$transaction` con `increment`.
- [ ] Test en `components/__tests__/` con casos 400/401/403/404/409 y éxito (subagente `test-engineer`). Llamar a `_reiniciarTodo()` de `lib/rate-limit` en `beforeEach` si el endpoint tiene límite.
- [ ] Ejecutar la skill `verificar` y pasar el subagente `security-auditor` o `code-reviewer`.
