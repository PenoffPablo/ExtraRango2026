# CLAUDE.md — ExtraRango

Ecommerce óptico **B2B** para ópticas y laboratorios (Argentina). Los clientes configuran cristales con su receta (OD/OI), eligen tratamientos, compran en ARS calculado desde USD, y el admin gestiona pedidos, pagos parciales, reclamos y remitos.

Idioma del proyecto: **español** (código de dominio, UI, mensajes de error, commits y docs). Identificadores técnicos genéricos pueden ir en inglés.

## Stack real (fuente de verdad: `package.json`)

| Capa | Tecnología |
|---|---|
| Framework | **Next.js 16.4.6** (App Router) + **React 19.2** |
| Lenguaje | TypeScript 5 (`strict: true`), alias `@/*` → raíz |
| BD | **MySQL** vía **Prisma 6** (`prisma/schema.prisma`) |
| Auth | JWT HS256 con `jose`, cookie HttpOnly `auth_token` (7 días), `bcryptjs` |
| Validación | **Zod 4** en todos los endpoints |
| Estilos | Tailwind CSS 4 (`@tailwindcss/postcss`) |
| Iconos | `lucide-react` |
| Tests unitarios | Vitest 4 + Testing Library + jsdom |
| Tests E2E | Playwright (`e2e/`, levanta `npm run dev`) |

### Next.js 16
Antes de escribir código de Next, consulta la documentación versionada en `node_modules/next/dist/docs/` (no te fíes de APIs memorizadas de versiones previas). Puntos clave:
- `middleware.ts` está **deprecado** en Next 16: este repo ya usa `proxy.ts` con export `proxy`.
- `cookies()`, `headers()`, `params` y `searchParams` son **async** (`await`).

## Comandos

```bash
npm run dev            # servidor local en http://localhost:3000
npm run build          # build de producción
npm run lint           # ESLint (config next core-web-vitals + typescript)
npx tsc --noEmit       # chequeo de tipos
npm test               # Vitest (modo watch)
npx vitest run         # Vitest una sola pasada (usar en verificaciones)
npx playwright test    # E2E (requiere BD y .env)
npx prisma generate    # regenerar cliente tras cambiar schema
npx prisma db push     # sincronizar schema SOLO en una base local de desarrollo
npx prisma migrate deploy # aplica migraciones pendientes (producción; ver docs/DATABASE_SCHEMA.md)
npx prisma migrate status # estado del historial de migraciones
```

Antes de dar una tarea por terminada: `npm run lint`, `npx tsc --noEmit` y `npx vitest run` deben pasar.

## Variables de entorno (`.env`, nunca commitear)

- `DATABASE_URL` — conexión MySQL.
- `JWT_SECRET` — **≥ 32 caracteres, obligatorio fuera de `development`/`test`**. Se lee solo en `lib/jwt.ts` (compartido por `lib/auth.ts` y `proxy.ts`), que falla si falta. Ver `.env.example`.
- `APP_URL` — URL pública (sin barra final) para los enlaces de los emails. Obligatoria en producción; nunca armar URLs con cabeceras del request.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` — envío de emails (`lib/email.ts`). Sin ellas no se envía nada: en desarrollo el email se imprime en la consola.
- `ADMIN_EMAIL` — destinatarios (separados por coma) de los avisos internos de `lib/notificaciones.ts`.
- `NEXT_PUBLIC_CUENTA_{FACTURA_A,REMITO}_{TITULAR,CUIT,BANCO,CBU,ALIAS,TIPO}` — cuentas para las transferencias (públicas, se incrustan al compilar: redesplegar tras cambiarlas). Sin titular o sin CBU de 22 dígitos la cuenta no se muestra y se piden los datos por WhatsApp. Nunca poner datos bancarios en el código.

## Estructura

```
app/
  page.tsx                 # catálogo (server component, revalidate 3600)
  login/ registro/ perfil/ reclamos/ recuperar/ restablecer/
  terminos/ privacidad/    # páginas legales (borrador a revisar por un abogado)
  admin/{pedidos,productos,reclamos}/   # panel admin (+ remito/[id])
  api/
    auth/{login,logout,me,register,recuperar,restablecer}
    pedidos/               # creación de pedido (núcleo de negocio) + pedidos/cotizar (vista previa)
    usuario/{perfil,pedidos,pedidos/[id]/cancelar,pedidos/[id]/comprobante}
    admin/{pedidos,pedidos/[id],productos,pagos,reclamos}
    dolar/ tratamientos/ reclamos/
components/                # UI cliente (RecetaModal, Cart, CheckoutConfirmModal, Header, Hero...)
  receta/                  # subcomponentes de RecetaModal + logica.ts (validación y armado del ítem de carrito)
  __tests__/               # tests Vitest
lib/
  optical-engine.ts        # ★ motor de reglas ópticas, tratamientos y precios (funciones puras)
  cuentas-bancarias.ts     # ★ IVA, totales, descuento anticipado, saldo, comprobante, WhatsApp, cuentaBancaria()
  pedidos.ts               # ★ armado del pedido en servidor (Zod + recálculo desde BD)
  estados-pedido.ts        # máquina de estados de pedidos y estados de reclamo
  auth.ts                  # crearToken / verificarToken / verificarAdmin (BD + token_version)
  jwt.ts                   # firma/verificación JWT y secreto (único punto)
  passwords.ts             # política de contraseñas y bcrypt (coste 12)
  recuperacion.ts          # tokens de "olvidé mi contraseña" (SHA-256, 30 min, un solo uso) + email
  email.ts                 # envío SMTP (nodemailer), plantilla HTML y escape
  notificaciones.ts        # emails automáticos de pedidos, pagos, comprobantes y reclamos (con after())
  rate-limit.ts            # límite de intentos en memoria
  validacion.ts            # Zod en español, primerError, leerJson, parsearId
  paginacion.ts            # ?pagina=&por_pagina=&q= de los listados admin
  getDollar.tsx            # cotización USD→ARS (caché 60 min, máx. 24 h, null = sin ventas)
  carrito.ts               # (cliente) carrito/usuario en localStorage con useSyncExternalStore
  tipos-api.ts             # (cliente) tipos de las respuestas JSON de la API
  db.ts                    # singleton PrismaClient
services/productService.ts
prisma/schema.prisma       # seed.ts / catalogo.json / tratamientos.json están en .gitignore
proxy.ts                   # chequeo optimista de /admin (rol ADMIN) y /perfil
next.config.ts             # cabeceras de seguridad (CSP, frame-ancestors, HSTS...)
docs/                      # reglas de negocio, esquema, testing, auditoría de rangos
e2e/                       # Playwright
```

## Reglas de negocio críticas (detalle en `docs/BUSINESS_RULES.md`)

1. **El precio de catálogo es por PAR.** Un solo ojo = 50% del cristal y 50% de cada tratamiento.
2. **Pedido `AMBOS` se desdobla** en backend en dos `detalles_pedido` (OD y OI) con precio unitario = par / 2.
3. **ARS = (USD base + Σ tratamientos USD) × cotización**, redondeado a 2 decimales (USD se guarda con 4). La cotización se congela en `pedidos.cotizacion_dolar_dia`.
4. **Kill switch cambiario:** `getDollarRate()` devuelve `null` si no hay cotización o la guardada tiene ≥ 24 h; entonces `/api/pedidos` responde **503** y no vende. No hay cotización por defecto.
5. **Validación óptica** (`lib/optical-engine.ts`):
   - `esfera_desde ≤ ESF ≤ esfera_hasta`
   - `|CIL| ≤ |cilindro_hasta|`
   - Potencia meridional `ESF + CIL` dentro de `[suma_max_neg, suma_max_pos]`
   - ADD obligatoria en líneas Bifocal/Multifocal/Ocupacional, rango **+0.75 a +3.50**
   - **Eje obligatorio si CIL ≠ 0**, entero 0–180; prisma 0–20Δ y base entera 0–360; valores finitos.
   - **Fail-closed:** sin `esfera_desde`/`esfera_hasta`/`cilindro_hasta` el cristal no se vende (el 0 es válido).
   - Campo visual (mm) solo en Baja Visión: lenticular 20–24, sajonia 24–26.
6. **Tratamientos** (`validarSeleccionTratamientos`, aplicada en servidor): existentes, activos, sin duplicados, compatibles (Antiparras solo Poly de laboratorio; sin AR si el cristal ya trae AR; sin Blue Cut si ya es Blue; sin color/polarizado en solares) y **uno por categoría**. Sport Design = "A CONSULTAR" (nunca suma precio).
7. **Fiscal/pagos** (`lib/cuentas-bancarias.ts`): el cliente elige libremente Factura A o Remito; IVA 21% solo en `FACTURA_A`; descuento anticipado 10% si dentro de 24 h (inclusive) pagó ≥ 90% (−$1) sin llegar al 100%; pagos en transacción.
8. **Envío:** lo cobra el correo en destino; no forma parte del total y la web no lo calcula (no hay cotizador).
9. **Fabricación a pedido:** no hay stock (se eliminó `stock_actual`).
10. **Estados** (`lib/estados-pedido.ts`): solo transiciones válidas; el cliente cancela solo `PENDIENTE` sin pagos.
11. **Idempotencia:** `idempotency_key` único; si la clave es de otro usuario, 409.

## Convenciones de código

- **El servidor es la única verdad.** Nunca confiar en precios, rangos ni totales enviados por el cliente: `/api/pedidos` relee productos/tratamientos de la BD y revalida con `optical-engine`. Toda regla nueva va en `lib/optical-engine.ts` (función pura) y se usa **tanto** en `RecetaModal` (UX) **como** en la API (seguridad).
- **Cada route handler**: `try/catch` con 500 genérico (nunca `error.message`), Zod desde `@/lib/validacion` (`leerJson` + `safeParse` + `primerError` → 400), `verificarToken()` / `verificarAdmin()` (sin argumentos), chequeo de **propiedad** (`usuario_id === token.id` o rol ADMIN), IDs de URL con `parsearId`, límite de frecuencia en endpoints sensibles (`lib/rate-limit.ts`) y escrituras condicionales (`updateMany` + `count`) cuando hay carreras posibles.
- Nunca devolver `password_hash` ni datos de otros usuarios.
- Operaciones multi-tabla → `db.$transaction`.
- **Dinero:** columnas `Decimal` de Prisma. Convertir con `Number()` solo para cálculo y redondear explícitamente; serializar a string hacia el cliente (ver `app/page.tsx`). Formato visible `toLocaleString('es-AR')`.
- Importar Prisma siempre desde `@/lib/db` (singleton), nunca `new PrismaClient()`.
- Componentes interactivos con `"use client"`; páginas de datos como server components cuando sea posible.
- Estado del cliente en `localStorage`: `cart_extrarango`, `usuario_extrarango` (solo UX, nunca fuente de autorización). Leerlo con `useCarrito()` / `useUsuarioLocal()` de `lib/carrito.ts` (no con `setState` dentro de `useEffect`).
- Sin `any` (el lint lo prohíbe): tipar con interfaces de `optical-engine.ts`, `lib/tipos-api.ts` o `z.infer`.
- Nombres de modelos/columnas en `snake_case` español (estilo existente del schema).

## Testing

- Tests unitarios y de API/UI en `components/__tests__/` (Vitest). E2E en `e2e/` (Playwright).
- Archivos de test: `SecurityAndBusinessRules.test.ts` (motor óptico y reglas fiscales), `PedidosRoute.test.ts` (`/api/pedidos`), `PagosRoute.test.ts` (`/api/admin/pagos`), `RutasSeguridad.test.ts` y `RevisionSeguridad.test.ts` (estados, cancelación, comprobante, perfil, login, productos, vista previa, JWT), `GetDollar.test.ts` (cotización), `AdminProductosRoute.test.ts`, `RecetaModal.test.tsx` (UI de configuración), `RecetaLogica.test.ts` (lógica pura de la receta), `RecuperacionPassword.test.ts` (olvidé mi contraseña), `Notificaciones.test.ts` (emails automáticos), `Cart.test.tsx` y `CheckoutFlow.test.tsx`.
- Verificación: `npx vitest run` (una pasada). Estado de la última pasada registrada (2026-12-10): 259 pasan, 0 `it.fails`, 0 `it.todo`. Lint y `tsc` sin errores ni warnings.
- **Bugs conocidos**: se registran con `it.fails(...)` y el comentario `// BUG conocido: ver auditoría`. Al corregir el bug, el `it.fails` se convierte en un `it` normal en el mismo cambio.
- Toda regla de negocio nueva o bug corregido **requiere test**. Para precios, comparar valores numéricos (`Number(...)`), no texto con formato local.
- E2E en `e2e/checkout.spec.ts` (registro → configuración → carrito → pedido).

## Deuda técnica conocida

- Migraciones versionadas en `prisma/migrations` desde 2026-12-10 (`0_init` + siguientes). Hostinger no permite la shadow database de `migrate dev`: el SQL se genera con `migrate diff` y se aplica con `migrate deploy` (flujo en `docs/DATABASE_SCHEMA.md`). Aplicar la migración **antes** de desplegar el código que la usa. Despliegue: app Node.js en Hostinger (`extrarango.com`, build con Webpack), con la BD asignada al mismo sitio y `DATABASE_URL` apuntando a `127.0.0.1`.
- Auditoría de noviembre 2026 cerrada (M9, B3, B9 y B11 resueltos el 2026-12-10). Mejora opcional pendiente: flags `incluye_ar`/`es_blue`/`es_solar` en `productos` (M10).
- El rate limiting es en memoria (por instancia); con varias instancias migrar a Redis/Upstash.
- Repositorio: `github.com/PenoffPablo/ExtraRango2026` (rama principal `main`).

## Agentes y skills del proyecto

**Subagentes** (`.claude/agents/`):
- `code-reviewer` — revisión de calidad y corrección de cambios. **Usar después de cualquier cambio significativo.**
- `security-auditor` — auth, autorización, IDOR, inyección, secretos, manipulación de precios.
- `business-rules-guardian` — coherencia de reglas ópticas/precios entre frontend, API, docs y tests.
- `test-engineer` — escribe y repara tests Vitest/Playwright.
- `prisma-db-specialist` — schema, migraciones, queries e índices MySQL.
- `docs-keeper` — mantiene `docs/` y este archivo sincronizados con el código.

**Skills** (`.claude/skills/`):
- `/verificar` — lint + tipos + tests en una pasada.
- `/nueva-regla-negocio` — flujo completo para añadir/modificar una regla óptica o de precio.
- `/nuevo-endpoint` — plantilla y checklist para un route handler seguro.
- `/cambio-schema` — flujo seguro para modificar `schema.prisma`.
