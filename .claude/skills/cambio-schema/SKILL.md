---
name: cambio-schema
description: Flujo seguro para modificar prisma/schema.prisma en ExtraRango (MySQL): añadir/cambiar modelos, columnas, enums o índices, regenerar el cliente y adaptar el código afectado sin romper datos existentes.
---

# Cambio de schema Prisma

Cambio solicitado: $ARGUMENTS

## 1. Diseño
- Lee `prisma/schema.prisma` completo y busca usos del modelo: `Grep "db\.<modelo>"` en `app/`, `lib/`, `services/`.
- Respeta convenciones: `snake_case` en español, dinero en `Decimal` (nunca `Float`), `@db.VarChar(n)` con longitud explícita, `@@index` con `map:` nombrado como los existentes.
- Columnas nuevas: **nullable o con `@default`** para no romper filas existentes.
- Si el cambio es no trivial (renombres, borrados, cambios de tipo, enums que pierden valores), consulta al subagente `prisma-db-specialist` y presenta el plan al usuario antes de seguir.

## 2. Aplicar
1. Editar `prisma/schema.prisma`.
2. `npx prisma format` y `npx prisma validate`.
3. `npx prisma generate`.
4. **Pide confirmación al usuario** antes de tocar la BD:
   - Desarrollo: `npx prisma db push`
   - Cambios que van a producción: `npx prisma migrate dev --name <descripcion>` y revisar el SQL generado.

## 3. Adaptar código
- Actualizar `select`/`include` y tipos en los endpoints y servicios afectados.
- Si el campo viene del cliente: añadirlo al schema Zod del endpoint con límites.
- Si el campo es de catálogo y se usa en pedidos, considerar guardar un **snapshot** en `detalles_pedido`.
- Ajustar mocks de `@/lib/db` en tests.

## 4. Cerrar
- Actualizar `docs/DATABASE_SCHEMA.md` (incluido el diagrama Mermaid).
- Ejecutar la skill `verificar`.
- Pasar el subagente `code-reviewer`.
