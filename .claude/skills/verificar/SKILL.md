---
name: verificar
description: Ejecuta la verificación completa de ExtraRango (ESLint, chequeo de tipos TypeScript y tests Vitest) y resume los resultados. Usar antes de dar por terminada cualquier tarea de código o cuando el usuario pida "verificar", "chequear" o "correr los tests".
---

# Verificación completa

Ejecuta, en este orden, y sin detenerte si uno falla (para reportar todo de una vez):

1. `npm run lint`
2. `npx tsc --noEmit`
3. `npx vitest run`

Si `$ARGUMENTS` contiene `e2e`, ejecuta además `npx playwright test` (requiere BD y `.env`; si faltan, informa en lugar de fallar en silencio).

## Reporte
```
lint:  ✅ / ❌ (N errores, M warnings)
tipos: ✅ / ❌ (N errores)
tests: ✅ X pasaron / ❌ Y fallaron
```
Para cada fallo: archivo:línea y mensaje resumido. Separa los errores **introducidos por los cambios actuales** de los **preexistentes** cuando puedas distinguirlos. No corrijas nada automáticamente salvo que el usuario lo pida; propone el arreglo.
