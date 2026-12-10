# Auditoría de Noviembre 2026: Hallazgos Consolidados

**Fecha de referencia:** 2026-11-27 · **Última actualización:** 2026-11-27 (corrección de hallazgos).
**Rutas:** relativas a la raíz del proyecto.

Cada hallazgo resuelto tiene un test que lo cubre. Para reportar bugs nuevos, ver la convención `it.fails` en `docs/TESTING.md`.

> ✅ **Base de datos sincronizada el 2026-11-28** (`npx prisma db push`, base de Hostinger). Ver la sección [Migración aplicada](#migración-aplicada).

## Resumen

| Prioridad | Total | Resueltos | Parciales | Pendientes | Descartados |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Crítico | 5 | 5 | 0 | 0 | 0 |
| Alto | 7 | 7 | 0 | 0 | 0 |
| Medio | 16 | 14 | 0 | 1 | 1 |
| Bajo | 12 | 8 | 3 | 1 | 0 |

## Críticos

| # | Hallazgo | Estado | Corrección |
| :-: | :--- | :--- | :--- |
| C1 | `getDollarRate()` nunca devolvía `null` (fallback 1480): el 503 era inalcanzable. | ✅ Resuelto | Devuelve `null` sin cotización o con una de 24 h o más. Se quitó el 1480 de `/api/dolar`, `app/page.tsx` y la UI (`GetDollar.test.ts`). |
| C2 | `/api/pedidos` no validaba compatibilidad, exclusión, estado ni duplicados de tratamientos. | ✅ Resuelto | `validarSeleccionTratamientos()` en el motor, usada por la API (`PedidosRoute.test.ts`). |
| C3 | Sport Design ("A CONSULTAR") se cobraba. | ✅ Resuelto | `esTratamientoAConsultar()` / `precioTratamientoUsd()` reconocen `REC-SPORTDESING`, `REC-SPORTDESIGN`, `REC-SPORT-DESIGN` y el nombre "Sport Design". |
| C4 | `eje_prisma` se perdía en pedidos de ojo único. | ✅ Resuelto | `lib/pedidos.ts` acepta `ejePrisma` y `eje_prisma`. |
| C5 | El campo visual (mm) se perdía y `nombre_snapshot` quedaba `null`. | ✅ Resuelto | Nueva columna `detalles_pedido.campo_visual_mm`, con rango validado (lenticular 20–24, sajonia 24–26). El snapshot toma el nombre del producto de la BD. |

## Altos

| # | Hallazgo | Estado | Corrección |
| :-: | :--- | :--- | :--- |
| A1 | Sin rate limiting. | ✅ Resuelto | `lib/rate-limit.ts` en login (por IP y email), registro, pedidos, reclamos y cotizar envío. **Limitación:** el límite es por instancia; para varias instancias, usar Redis/Upstash. |
| A2 | Montos ARS/IVA sin redondeo. | ✅ Resuelto | `calcularDetalleOjo()` y `calcularTotalesPedido()`: USD con 4 decimales, ARS e IVA con 2. |
| A3 | Zod laxo en `/api/pedidos`. | ✅ Resuelto | Rangos en receta y armazón, máximo de ítems y tratamientos, `metodo_envio` como enum y `idempotencyKey` con máximo. Los mensajes de Zod salen en español. |
| A4 | El 500 exponía `error.message`. | ✅ Resuelto | Mensaje genérico; el detalle solo va al log. |
| A5 | Pagos sin transacción; se aceptaban pagos en `CANCELADO`. | ✅ Resuelto | Todo va en una `$transaction` con `increment` atómico, que bloquea la fila. Un pedido cancelado responde 409; el monto tiene máximo. |
| A6 | Cambio de contraseña sin pedir la actual. | ✅ Resuelto | Se exige `password_actual`; además se revocan las otras sesiones. |
| A7 | El total del checkout salía de `localStorage`. | ✅ Resuelto | Nuevo `POST /api/pedidos/cotizar` (mismo cálculo que el pedido); el checkout muestra esos totales y ya no envía precios. |

## Medios

| # | Hallazgo | Estado | Corrección |
| :-: | :--- | :--- | :--- |
| M1 | `notas_admin` se exponía al cliente. | ✅ Resuelto | Se usa `omit` en el historial y se quita el campo en el detalle cuando el usuario no es ADMIN. |
| M2 | Sin cabeceras de seguridad. | ✅ Resuelto | `next.config.ts`: CSP (`frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` y HSTS en producción. |
| M3 | JWT no revocable. | ✅ Resuelto | `usuarios.token_version` va en el JWT y se compara en cada request. Se incrementa al cambiar la contraseña o dar de baja la cuenta. |
| M4 | Fallback de `JWT_SECRET` y `jwtVerify` sin `algorithms`. | ✅ Resuelto | `lib/jwt.ts` es único: solo `development`/`test` usan el secreto de desarrollo y se exige `HS256`. |
| M5 | La idempotencia devolvía un pedido ajeno. | ✅ Resuelto | Si la clave es de otro usuario, responde 409 sin revelar el pedido. |
| M6 | PUT admin de pedidos/reclamos sin Zod ni máquina de estados. | ✅ Resuelto | `lib/estados-pedido.ts` con transiciones válidas (409 si no corresponde) y `updateMany` condicional. |
| M7 | Race condition en la cancelación. | ✅ Resuelto | `updateMany` condicionado a `PENDIENTE`. El cliente no puede cancelar si ya hay pagos registrados. |
| M8 | Borde de 24 h inconsistente. | ✅ Resuelto | `esDescuentoVigente()` / `msRestantesDescuento()` son comunes al admin y al perfil, y la oferta vale hasta las 24 h inclusive. |
| M9 | El descuento se mide al registrar el pago, no a la fecha de la transferencia. | ✅ Resuelto (2026-12-10) | El admin carga la fecha real (`pagos.fecha_transferencia`, validada) y el descuento suma solo lo transferido dentro de las 24 h (`montoPagadoEnPlazo`). |
| M10 | Las heurísticas por nombre fallaban ("AR-Blue", "Blueline", polarizado). | ✅ Resuelto | Regex con límites de palabra y la categoría Polarizado. *Mejora futura:* flags `incluye_ar`/`es_blue`/`es_solar` en `productos`. |
| M11 | Límites `null` aceptaban cualquier receta. | ✅ Resuelto | El motor rechaza esos productos (fail-closed) y el admin exige esfera y cilindro al crear o editar. |
| M12 | `eje_prisma` 0–360 y prisma negativo sin validar. | ✅ Resuelto | `validarPrisma()`: prisma de 0 a 20Δ y base entera de 0° a 360°. |
| M13 | `calcularPreciosCristal` no fallaba con cotización 0 o NaN. | ✅ Resuelto | Lanza un error. |
| M14 | CP comparado como texto. | ✅ Resuelto | Comparación numérica en `envios/cotizar`. *(Endpoint eliminado el 2026-12-09: el envío se paga en destino.)* |
| M15 | El envío no se persistía ni cobraba. | ➖ Descartado | Decisión de negocio: el envío lo cobra el correo en destino. La cotización de envío es solo informativa. |
| M16 | `precio_unitario_usd` Decimal(10,2) contra base (10,4). | ✅ Resuelto | `precio_unitario_usd` y `subtotal_usd` pasan a Decimal(12,4). |

## Bajos

| # | Hallazgo | Estado | Corrección |
| :-: | :--- | :--- | :--- |
| B1 | Enumeración de usuarios. | ✅ Resuelto | El login compara contra un hash ficticio. El registro responde con un mensaje genérico (409). |
| B2 | bcrypt coste 10; contraseñas de más de 72 bytes. | ✅ Resuelto | `lib/passwords.ts`: coste 12 y máximo de 72 bytes. |
| B3 | El comprobante es reescribible y vive en `notas_cliente`. | ✅ Resuelto (2026-12-10) | Tabla `comprobantes_pago` con historial (no se sobrescribe), solo en `PENDIENTE`, solo pedidos propios y máximo 5 avisos por pedido. No había etiquetas en producción para migrar. |
| B4 | `envios/cotizar` sin Zod. | ✅ Resuelto | Zod, formato CP/CPA y límite de frecuencia. |
| B5 | El PUT de perfil borraba campos omitidos. | ✅ Resuelto | Lo omitido no se toca; lo vacío se borra. |
| B6 | Factor `*1.21` hardcodeado. | ✅ Resuelto | Se usa `IVA_PORCENTAJE`. |
| B7 | El % pagado no contemplaba IVA. | ✅ Resuelto | Se calcula sobre el total con IVA. |
| B8 | 68 errores de lint. | ✅ Resuelto | `npm run lint`: 0 errores y 0 warnings. |
| B9 | `RecetaModal.tsx` de 1006 líneas. | ✅ Resuelto (2026-12-10) | 278 líneas. Subcomponentes en `components/receta/` (`CamposReceta`, `MedidasArmazon`, `SelectorTratamientos`, `ResumenPrecio`) y lógica pura testeada en `logica.ts`. |
| B10 | `middleware.ts` deprecado. | ✅ Resuelto | Migrado a `proxy.ts`. |
| B11 | Sin paginación en listados admin. | ✅ Resuelto (2026-12-10) | Pedidos y reclamos paginados en el servidor (`?pagina=&por_pagina=`, 25 por defecto, máx. 100) con filtro por estado y búsqueda de pedidos por N°, cliente o email (`lib/paginacion.ts`). |
| B12 | Índices faltantes. | ✅ Resuelto | Pedidos (usuario+estado, estado+fecha), reclamos (estado+fecha), pagos (pedido+fecha) y productos (línea+nombre). |

### Encontrados durante la corrección

- **Pedidos `CONFIRMADO` trabados:** el panel admin no tenía botón para pasarlos a `EN_PROCESO`. ✅ Ahora los botones salen de la máquina de estados.
- **E2E desactualizado:** `e2e/checkout.spec.ts` buscaba `input[type="number"]`, que no existe. ✅ Se cambió por `data-receta-index`.

### Revisión posterior (code-reviewer)

Todos se corrigieron y tienen tests en `RevisionSeguridad.test.ts` y `PedidosRoute.test.ts`.

| Hallazgo | Corrección |
| :--- | :--- |
| La CSP bloqueaba el mapa de Google Maps del Footer. | Se agregó `frame-src https://www.google.com`. |
| Los errores de validación consumían el límite de registro. | El intento se cuenta después de validar. |
| Los reintentos con la misma clave y los pedidos rechazados consumían el límite de pedidos. | Primero se busca la clave de idempotencia y el intento solo se cuenta antes de crear el pedido. |
| Posible deadlock en pagos simultáneos: el INSERT iba antes que el UPDATE. | Ahora va primero el UPDATE condicionado a `estado ≠ CANCELADO`. Si el pedido se canceló entre medio, responde 409 (P2025). |
| Un error de BD se mostraba como 401, y la UI borraba la sesión. | `verificarToken` propaga el error y el handler responde 500. |
| Mensajes técnicos con el nombre interno del campo. | `primerError` usa etiquetas legibles y deja intactos los mensajes propios. Se corrigió la concordancia de "obligatoria/o". |
| PATCH de productos con un solo extremo del rango podía invertirlo. | Se compara contra el valor guardado. El precio en `null` ya no se guarda como 0. |
| Límite del carrito duplicado (5 en UI, 10 en API). | Constante única `MAX_PRODUCTOS_PEDIDO = 5` en `lib/limites.ts`. |
| La IP para el límite se tomaba del primer valor de `x-forwarded-for`, que controla el cliente. | Se prefiere `x-real-ip` y, si no está, el último salto. |

**Riesgo aceptado:** el límite de login por email permite que un tercero bloquee 15 minutos el acceso de un email conocido. Es el costo de frenar la fuerza bruta. Si molesta, se puede pasar a demoras progresivas o CAPTCHA.

## Decisiones de Negocio (respondidas el 2026-11-27)

1. **Tipo de comprobante:** el cliente elige libremente Factura A o Remito, sin depender de su condición fiscal.
2. **Eje:** es **obligatorio** cuando la receta tiene cilindro distinto de 0.
3. **Descuento anticipado:** se mantiene la regla vigente (≥ 90% pagado dentro de las 24 h y sin llegar al 100%).
4. **Envío:** lo cobra el correo en destino; no forma parte del total ni lleva IVA ni descuento.
5. **Stock:** todo se fabrica a pedido; se eliminó `productos.stock_actual` y su gestión en el admin.

## Migración aplicada

**Aplicada el 2026-11-28** con `npx prisma db push --accept-data-loss` sobre la base de producción (Hostinger). Antes se exportó un backup JSON de todas las tablas, con su DDL, en `../ExtraRango-backups/backup_pre_migracion_2026-11-28.json` (incluye los 11 valores de `stock_actual` distintos de 0). Verificado después: el schema quedó en sync, no se perdieron filas y la suma de `subtotal_usd` coincide.

- La tabla `zonas_envio` no existía en producción: se creó vacía. **El 2026-12-09 se eliminó** junto con el cotizador, porque el costo del envío lo informa el correo y se paga en destino.
- **2026-12-10:** se creó el historial en `prisma/migrations` con la línea base `0_init` (marcada como aplicada) y se aplicó con `migrate deploy` la migración `20261210000000_fecha_transferencia_y_comprobantes` (M9 y B3), con backup previo en `../ExtraRango-backups/backup_2026-12-10_pre_migraciones.json`. Flujo de cambios en `docs/DATABASE_SCHEMA.md` → Mantenimiento.

Comando original de referencia:

```bash
npx prisma migrate dev --name correcciones_auditoria_2026_11   # o `npx prisma db push` en desarrollo
```

Cambios del schema:
- `detalles_pedido.campo_visual_mm` Decimal(5,1) (nueva, nullable).
- `detalles_pedido.precio_unitario_usd` y `subtotal_usd`: Decimal(10,2) → Decimal(12,4). Es una ampliación y no pierde datos.
- `usuarios.token_version` Int con default 0 (nueva). Las sesiones existentes siguen siendo válidas, porque el token sin versión equivale a 0.
- `productos.stock_actual`: **eliminada**. Se pierden los valores guardados, que ya no se usan.
- Índices nuevos: `idx_pedidos_usuario_estado`, `idx_pedidos_estado_fecha`, `idx_productos_linea_nombre`, `idx_reclamos_estado_fecha`, `idx_pagos_pedido_fecha`.

Además, conviene revisar que ningún producto tenga `esfera_desde`, `esfera_hasta` o `cilindro_hasta` en NULL, porque ahora no se pueden vender:

```sql
SELECT id, nombre FROM productos WHERE esfera_desde IS NULL OR esfera_hasta IS NULL OR cilindro_hasta IS NULL;
```

Actualizar `prisma/seed.ts` (local, fuera de git) si todavía carga `stock_actual`.
