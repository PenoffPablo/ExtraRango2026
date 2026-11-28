---
name: nueva-regla-negocio
description: Flujo completo para añadir o modificar una regla óptica o comercial en ExtraRango (rangos de receta, ADD, prisma, compatibilidad de tratamientos, precios, IVA, descuentos, envíos). Garantiza que la regla viva en el motor, se aplique en UI y API, tenga tests y quede documentada.
---

# Nueva regla de negocio

Regla a implementar: $ARGUMENTS

## 1. Entender
- Lee `docs/BUSINESS_RULES.md` y la sección relevante de `lib/optical-engine.ts` / `lib/cuentas-bancarias.ts`.
- Reformula la regla con **ejemplos numéricos concretos** (caso válido, caso límite exacto, caso inválido). Si algo es ambiguo (¿límite inclusivo? ¿aplica a un ojo o al par? ¿antes o después de IVA?), pregunta al usuario antes de codificar.

## 2. Implementar en el motor (única fuente de verdad)
- Función **pura** y tipada en `lib/optical-engine.ts` (reglas ópticas/precio) o constante/función en `lib/cuentas-bancarias.ts` (fiscal/pagos).
- Sin acceso a BD, `window` ni fecha real implícita (recibir `now` como parámetro si depende del tiempo).
- Mensajes de error en español, orientados al usuario.

## 3. Aplicar en ambos lados
- **UI**: `components/RecetaModal.tsx` (y `Cart`/`CheckoutConfirmModal` si afecta totales) para feedback inmediato.
- **API**: `app/api/pedidos/route.ts` (y endpoints admin/usuario afectados) — obligatorio; el frontend es evitable.
- Si la regla necesita datos nuevos del producto → usar la skill `cambio-schema`.

## 4. Tests
- Casos unitarios en `components/__tests__/SecurityAndBusinessRules.test.ts` (válido, borde exacto, justo fuera, null/NaN).
- Caso de API en `PedidosRoute.test.ts` que demuestre que el servidor rechaza/recalcula aunque el cliente envíe datos manipulados.
- Ajustar `RecetaModal.test.tsx` si cambia la UI.

## 5. Documentar y revisar
- Actualizar `docs/BUSINESS_RULES.md` (y `CLAUDE.md` si es una regla crítica).
- Ejecutar la skill `verificar`.
- Lanzar los subagentes `business-rules-guardian` y `code-reviewer` sobre los archivos modificados y resolver los hallazgos críticos.
