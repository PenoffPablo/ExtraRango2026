# Arquitectura del Sistema: ExtraRango

Este documento describe la estructura técnica y el flujo de datos del ecommerce óptico B2B ExtraRango.

## Stack Tecnológico

Fuente de verdad: `package.json`.

- **Framework**: Next.js 16.4.6 (App Router) con React 19.2.
- **Lenguaje**: TypeScript 5 (`strict`), alias `@/*` apuntando a la raíz.
- **Base de datos**: MySQL con Prisma 6 (`prisma/schema.prisma`). Singleton en `lib/db.ts`.
- **Validación**: Zod 4 en todos los route handlers, con mensajes en español (`lib/validacion.ts`).
- **Autenticación**: JWT HS256 con `jose` (cookie HttpOnly `auth_token`, 7 días), bcryptjs (coste 12) y revocación por `token_version`.
- **Estilos**: Tailwind CSS 4 (`@tailwindcss/postcss`).
- **Iconos**: lucide-react.
- **Cotización**: dólar oficial desde Bluelytics, con caché en la tabla `configuracion_sistema`.
- **Tests**: Vitest 4, React Testing Library y jsdom (unitarios y de API); Playwright (E2E).

## Seguridad

- **`lib/jwt.ts`**: módulo único para firmar y verificar el JWT.
    - Exige `HS256`.
    - Sin `JWT_SECRET` de al menos 32 caracteres, falla en cualquier entorno salvo `development` y `test`.
- **`lib/auth.ts`**:
    - `crearToken`: firma `id`, `rol` y `tv` (versión de credenciales).
    - `verificarToken`: lee la cookie y confirma en la BD que el usuario existe, está activo y tiene la misma `token_version`. El rol que devuelve es siempre el de la BD.
    - `verificarAdmin`: además exige rol `ADMIN`.
- **Recuperación de contraseña** (`lib/recuperacion.ts`, `/api/auth/recuperar` y `/api/auth/restablecer`, pantallas `/recuperar` y `/restablecer`):
    - El enlace lleva un token aleatorio de 32 bytes; en `tokens_recuperacion` se guarda solo su SHA-256. Vence a los 30 minutos y es de un solo uso (consumo con `updateMany` condicional).
    - Pedir un enlace responde siempre lo mismo, exista o no la cuenta, y el email se envía con `after()` para que el tiempo de respuesta tampoco lo revele. Límites: 10 pedidos por hora por IP y 3 por hora por email (este último sin 429, para no revelar la cuenta).
    - Al restablecer se aplica `passwordNuevaSchema`, se incrementa `token_version` (cierra todas las sesiones), se anulan los demás enlaces pendientes y se libera el bloqueo de login por email.
    - Los enlaces usan `APP_URL`, nunca la cabecera `Host`. La página `/restablecer` es `noindex` y `Referrer-Policy` evita que el token salga hacia otros dominios.
- **Emails** (`lib/email.ts`): SMTP con nodemailer. `enviarCorreo` nunca lanza; sin configuración SMTP, en desarrollo imprime el email en la consola y en producción registra un error.
- **Notificaciones** (`lib/notificaciones.ts`): las funciones `email*` arman cada correo (puras y testeadas) y `programarEnvio` los manda con `after()`, después de responder, así un email lento o fallido no afecta la operación. Se envían solo cuando la escritura se aplicó.

| Evento | Cliente | Equipo (`ADMIN_EMAIL`) |
| :--- | :--- | :--- |
| Pedido creado (`POST /api/pedidos`) | Confirmación con total, monto con descuento y datos de transferencia | Pedido nuevo |
| Cambio de estado (`PUT /api/admin/pedidos`) | Confirmado, en fabricación, despachado, finalizado o cancelado | — |
| Pago registrado (`POST /api/admin/pagos`) | Monto, total pagado, descuento, saldo y si quedó confirmado | — |
| Comprobante informado | — | N° de comprobante a verificar |
| Cancelación por el cliente | — | Pedido cancelado |
| Reclamo nuevo / respondido | Estado y respuesta del admin | Reclamo nuevo |
- **`proxy.ts`** (antes `middleware.ts`): chequeo optimista de `/admin` y `/perfil`.
    - Sin token o con token inválido, redirige a `/login`.
    - Si un usuario que no es ADMIN entra a `/admin`, lo envía a `/`.
    - La autorización real la hace cada API.
- **`lib/rate-limit.ts`**: límite de intentos en memoria en login (por IP y por email), registro, pedidos, reclamos y cotización de envío. Es por instancia; con varias instancias, migrar a Redis/Upstash.
- **`next.config.ts`**: cabeceras de seguridad.
    - CSP con `frame-ancestors 'none'`.
    - `X-Frame-Options`, `nosniff`, `Referrer-Policy` y `Permissions-Policy`.
    - HSTS en producción.
- **`localStorage`** (`cart_extrarango`, `usuario_extrarango`): es solo para la interfaz. Se lee con `useSyncExternalStore` desde `lib/carrito.ts`.

## Flujo de Datos del Pedido

1.  **Configuración (`RecetaModal`)**:
    - El usuario carga la receta por ojo.
    - Cada campo se valida con los mismos validadores del motor que usa el servidor:
        - rangos y potencia meridional;
        - eje, obligatorio si hay cilindro;
        - ADD, prisma y campo visual.
    - Los tratamientos se filtran por compatibilidad, con uno por categoría.
    - Sin cotización válida no se puede agregar al carrito.
2.  **Carrito (`localStorage`)**:
    - Ítems de ojo único (`DERECHO` / `IZQUIERDO`) o `AMBOS`, con la receta de cada ojo.
    - Los precios guardados son solo de referencia.
3.  **Vista previa (`POST /api/pedidos/cotizar`)**: el checkout pide al servidor los totales reales (con IVA y descuento anticipado) y los muestra antes de confirmar.
4.  **Creación (`POST /api/pedidos`)**: los pasos 2 y 3 comparten `lib/pedidos.ts` con la vista previa.
    1. Sesión (401) y validación Zod (400).
    2. Límite de pedidos por hora (429).
    3. Cotización: sin cotización válida se responde 503.
    4. Se releen productos y tratamientos de la BD. Se valida la selección de tratamientos y la receta de cada ojo, y se recalculan los importes.
    5. Se desdobla `AMBOS` en `DERECHO` + `IZQUIERDO`. IVA 21% solo con Factura A.
    6. Pedido y detalles se crean en una transacción. La `idempotency_key` evita duplicados (409 si es de otro usuario).
5.  **Pagos (`POST /api/admin/pagos`)**:
    - Se registran en una transacción con `increment` atómico.
    - Ahí se aplica el descuento anticipado y, si el pedido queda saldado, pasa de `PENDIENTE` a `CONFIRMADO`.
6.  **Estados (`lib/estados-pedido.ts`)**: el admin avanza el pedido solo por transiciones válidas, y el panel muestra solo esos botones.

## Endpoints

Las rutas están en `app/api/**/route.ts`:
- `auth/*`
- `pedidos` y `pedidos/cotizar`
- `usuario/*` (perfil, pedidos, cancelación, comprobante)
- `admin/*` (pedidos, productos, pagos, reclamos)
- `dolar`, `tratamientos` y `reclamos`

## Estructura de Directorios

- `/app`: páginas (catálogo, login, registro, perfil, reclamos, admin) y route handlers de `/app/api`.
- `/components`: componentes de UI (`RecetaModal`, `Cart`, `CheckoutConfirmModal`, `Header`, `Hero`, etc.).
- `/components/__tests__`: tests Vitest.
- `/lib`:
    - Motor óptico: `optical-engine.ts`.
    - Pedidos: `pedidos.ts` (servidor) y `estados-pedido.ts`.
    - Fiscal y pagos: `cuentas-bancarias.ts`.
    - Autenticación: `auth.ts`, `jwt.ts` y `passwords.ts`.
    - Infraestructura: `rate-limit.ts`, `validacion.ts`, `getDollar.tsx` y `db.ts`.
    - Cliente: `carrito.ts` (estado local) y `tipos-api.ts` (tipos de las respuestas).
- `/services`: servicios de dominio (`productService.ts`).
- `/prisma`: `schema.prisma`. `seed.ts` (no presente en el repo), `catalogo.json` y `tratamientos.json` están en `.gitignore`.
- `/e2e`: tests Playwright (`checkout.spec.ts`).
- `/docs`: documentación técnica (este directorio).
- `/.claude`: agentes y skills para asistencia de desarrollo.
- `proxy.ts`: protección optimista de `/admin` y `/perfil`.
