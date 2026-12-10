# Arsenal de Testing: Guía de Mantenimiento

ExtraRango tiene dos tipos de pruebas automatizadas:
- **Unitarias y de API/componentes** con Vitest, en `components/__tests__/`.
- **E2E** con Playwright, en `e2e/`.

## Stack de Testing

- **Vitest 4**: configurado en `vitest.config.ts` con entorno `jsdom`, `globals: true` y setup en `vitest.setup.ts`.
- **React Testing Library** (`@testing-library/react`): simula interacciones de usuario en el DOM.
- **Playwright**: E2E en Chromium (`playwright.config.ts`).

## Comandos

| Comando | Uso |
| :--- | :--- |
| `npx vitest run` | Una sola pasada. Usar en verificaciones. |
| `npm test` / `npx vitest` | Modo watch (el script `test` es `vitest`). |
| `npx playwright test` | E2E. Levanta `npm run dev` en `http://localhost:3000` (reutiliza el servidor si ya está corriendo, fuera de CI). Requiere BD y `.env`. |
| `npx vitest run --coverage` | **No funciona** en el estado actual: `@vitest/coverage-v8` no está en `devDependencies`. Hay que instalarlo antes. |

## Estructura de los Tests

| Archivo | Cubre |
| :--- | :--- |
| `SecurityAndBusinessRules.test.ts` | Motor óptico (`lib/optical-engine.ts`): rangos, eje obligatorio con cilindro, fail-closed sin rangos, potencia meridional, ADD, prisma, campo visual, transposición, compatibilidad y selección de tratamientos, Sport Design, precios. Fiscal (`lib/cuentas-bancarias.ts`): totales con IVA, descuento y borde de 24 h, saldo, comprobante, cuentas bancarias configurables (fail-closed), porcentaje pagado y saldo con descuento. Contraseñas y máquina de estados. |
| `PedidosRoute.test.ts` | `POST /api/pedidos`: desdoblamiento por ojo, 401/400/429/503, IVA, precios del cliente ignorados, validación de tratamientos, snapshot y campo visual, redondeo, notas falsificadas, errores sin detalles internos, idempotencia. |
| `PagosRoute.test.ts` | `POST/GET /api/admin/pagos`: autorización, validación, descuento del 10% (bordes de 24 h), transacción, pedidos cancelados. |
| `GetDollar.test.ts` | `getDollarRate`: caché horaria, refresco, máximo de 24 h y kill switch (`null`). |
| `AdminProductosRoute.test.ts` | `GET /api/admin/productos` (límites en 0 y null). |
| `RutasSeguridad.test.ts` | Estados del pedido (admin), notas internas ocultas, cancelación, comprobante, perfil (contraseña actual, actualización parcial), límite de login, rangos obligatorios de productos, vista previa del checkout, secreto JWT. |
| `RevisionSeguridad.test.ts` | Revocación por `token_version` (incluido JWT sin `tv`), rol tomado de la BD, errores de BD propagados, mensajes `primerError`, `obtenerIp`, límite de registro, aceptación obligatoria de términos (y su fecha), orden de la transacción de pagos (UPDATE antes de INSERT, 409 si se canceló), PATCH de rango, cabeceras CSP. |
| `Notificaciones.test.ts` | Emails automáticos: contenido (totales, descuento, cuenta bancaria o pedido por WhatsApp si no está configurada), escape HTML, destinatarios de `ADMIN_EMAIL`, estados notificados y envío solo si el cambio se aplicó. |
| `RecuperacionPassword.test.ts` | Olvidé mi contraseña: respuesta genérica, hash del token, límites, vencimiento, un solo uso, carrera, política de contraseñas y escape del email. |
| `RecetaLogica.test.ts` | Lógica pura de `components/receta/logica.ts`: armado del ítem de carrito (par/unidad, precios, armazón, ADD) y validación por ojo. |
| `RecetaModal.test.tsx` | UI de configuración de receta: cálculo por ojo, exclusión mutua, potencia meridional, valores no numéricos, prisma y medidas de armazón. |
| `Cart.test.tsx` | Carrito y acción de checkout. |
| `CheckoutFlow.test.tsx` | Modal de confirmación de checkout (`CheckoutConfirmModal`), integración. |
| `e2e/checkout.spec.ts` | E2E: registro → configuración → carrito → pedido. |

Los tests de API mockean las dependencias con `vi.mock` (`@/lib/db`, `@/lib/auth`, `@/lib/getDollar`), así que no necesitan una BD real.

Estado de la última pasada registrada (2026-12-10): **262 pasan, 0 `it.fails`, 0 `it.todo`**. Confirmar con `npx vitest run`.

Los tests que usan el limitador de frecuencia llaman a `_reiniciarTodo()` de `lib/rate-limit.ts` en `beforeEach`.

## Convención para bugs conocidos

Un bug conocido se documenta en el propio test, sin que la suite falle:

1. Se escribe con `it.fails(...)` y un comentario `// BUG conocido: ver auditoría`. El test pasa mientras el bug exista.
2. Cuando se corrige el bug, el `it.fails` empieza a fallar. En ese mismo cambio se convierte en un `it` normal.
3. Los casos `it.todo("BUG: ...")` están pendientes de implementar.

## Guía para añadir tests

1. **Regla del motor óptico o de precios** (función pura en `lib/optical-engine.ts`): añadir un `it` en `SecurityAndBusinessRules.test.ts`.
2. **Regla de un route handler**: añadir un `it` en el archivo de la ruta (`PedidosRoute.test.ts`, `PagosRoute.test.ts`, `RutasSeguridad.test.ts`, etc.), usando los mocks existentes.
3. **Regla de UI**: añadir un `it` en `RecetaModal.test.tsx`.
4. Para precios, comparar valores numéricos (`Number(...)`), no texto con formato local (`toLocaleString`).
5. Toda regla nueva o bug corregido requiere test.
6. Ejecutar `npx vitest run` para confirmar.

## E2E

`e2e/checkout.spec.ts` recorre el flujo completo: registro, configuración de receta, carrito y creación de pedido. Corre en Chromium con reporte HTML (`playwright.config.ts`). Los campos de receta se seleccionan por `data-receta-index` (0 = esfera, 1 = cilindro, 2 = eje del primer ojo). El checkout llama a `/api/pedidos/cotizar`, que necesita la BD real.
