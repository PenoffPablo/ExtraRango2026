# Esquema de Base de Datos: ExtraRango

Fuente de verdad: `prisma/schema.prisma`.

- Motor: **MySQL** (`provider = "mysql"`) mediante **Prisma 6**.
- Los nombres de modelo coinciden con los nombres de tabla (no hay `@@map`).
- Dinero en columnas `Decimal` (`@db.Decimal(p,s)`).
- Índices nombrados con `map` (`idx_*`) o nombre por defecto de Prisma; únicos en `idempotency_key`, `usuarios.email`, `productos.codigo_sku` y `tratamientos.codigo`.

## Enums

| Enum | Valores |
| :--- | :--- |
| `pedidos_estado` | PENDIENTE, CONFIRMADO, EN_PROCESO, ENVIADO, FINALIZADO, CANCELADO |
| `detalles_pedido_ojo` | DERECHO, IZQUIERDO, AMBOS |
| `usuarios_rol` | CLIENTE, ADMIN |
| `tipo_comprobante` | FACTURA_A, REMITO |
| `reclamos_tipo` | PRODUCTO_DEFECTUOSO, RECETA_INCORRECTA, DEMORA_ENVIO, FACTURACION, OTRO |
| `reclamos_estado` | ABIERTO, EN_REVISION, RESUELTO, CERRADO |

## Modelos

### `pedidos`
Cabecera del pedido. Relaciones: `usuarios`, `detalles_pedido`, `pagos`, `reclamos`.

- **Identificación**: `id`, `usuario_id` (FK a `usuarios`), `idempotency_key` (VARCHAR 100, único, nullable).
- **Fechas y estado**: `fecha_pedido` (DATETIME(0), default `now()`; es la fecha que usa el plazo de 24 h del descuento anticipado). `estado` (`pedidos_estado`, nullable en el schema, default `PENDIENTE`).
- **Importes**: `cotizacion_dolar_dia` (Decimal 10,2, cotización congelada), `total_usd` (Decimal 12,2), `total_ars` (Decimal 15,2, sin IVA).
- **Facturación**: `tipo_comprobante` (default `REMITO`), `monto_iva_ars` (Decimal 15,2, default 0; 21% sobre `total_ars` solo en `FACTURA_A`).
- **Pagos**: `total_pagado_ars` (Decimal 15,2, default 0), `descuento_anticipado` (Decimal 15,2, default 0).
- **Envío**: `direccion_envio` (255), `codigo_postal` (10), `localidad` (100), `provincia_envio` (50), `metodo_envio` (VARCHAR 50; la API solo acepta `ANDREANI`, `CORREO_ARGENTINO` u `OCA`). El envío lo cobra el correo en destino: no hay costo de envío en el pedido.
- **Notas**: `notas_cliente` (Text; puede incluir `[Comprobante Transferencia: …]`), `notas_admin` (Text).
- **Índices**: `idx_pedidos_usuario` (`usuario_id`), `idx_pedidos_fecha` (`fecha_pedido`), `idx_pedidos_usuario_estado` (`usuario_id`, `estado`), `idx_pedidos_estado_fecha` (`estado`, `fecha_pedido`).

### `detalles_pedido`
Un cristal por fila (un solo ojo). Relaciones: `pedidos` (borrado en cascada), `productos`, `detalles_pedido_tratamientos`.

- `pedido_id`, `producto_id`, `cantidad` (Int).
- `ojo` (`detalles_pedido_ojo`). En pedidos nuevos queda `DERECHO` o `IZQUIERDO`: la API desdobla `AMBOS` (ver BUSINESS_RULES).
- **Importes**: `precio_unitario_usd` (Decimal 12,4) = precio base del par / 2 + tratamientos del par / 2; `subtotal_usd` (Decimal 12,4); `precio_unitario_ars` y `subtotal_ars` (Decimal 15,2, redondeados a 2 decimales).
- **Óptico**: `esfera`, `cilindro`, `prisma` (Decimal 5,2); `adicion` (Decimal 4,2); `eje`, `eje_prisma` (Int).
- **Medidas de armazón** (Decimal 5,2): `armazon_transversal` (A), `armazon_altura` (B), `armazon_diagonal` (ED), `armazon_puente` (DBL).
- `nombre_snapshot` (VARCHAR 150): nombre del producto en la BD al momento del pedido.
- `campo_visual_mm` (Decimal 5,1, nullable): campo visual de Baja Visión (lenticular 20–24 mm, sajonia 24–26 mm).
- **Índices**: `pedido_id`, `producto_id`.

### `detalles_pedido_tratamientos`
Tratamientos aplicados a cada cristal (relación N:M entre `detalles_pedido` y `tratamientos`).

- `detalle_pedido_id` (cascada), `tratamiento_id`.
- `precio_usd` (Decimal 10,4): snapshot del precio **por ojo** (precio del tratamiento / 2).
- **Índices**: `detalle_pedido_id`, `tratamiento_id`.

### `productos`
Catálogo de cristales.

- `codigo_sku` (único, VARCHAR 50), `nombre` (150), `descripcion` (Text), `material` (50), `linea` (50), `indice_refraccion` (Decimal 4,3), `rango_dioptrias` (100, informativo).
- **Límites ópticos** (Decimal 5,2, nullables): `esfera_desde`, `esfera_hasta`, `cilindro_hasta`, `suma_max_neg`, `suma_max_pos`.
- `precio_base_usd` (Decimal 10,4): precio por **par**.
- No hay stock: todo se fabrica a pedido (la columna `stock_actual` se eliminó en noviembre 2026).
- Un producto sin `esfera_desde`, `esfera_hasta` o `cilindro_hasta` no se puede vender (el motor lo rechaza).
- **Índices**: `idx_productos_material` (`material`), `idx_productos_linea_nombre` (`linea`, `nombre`).

### `tratamientos`
Catálogo de tratamientos (AR, Blue Cut, color, recargos, etc.).

- `codigo` (único, VARCHAR 50), `nombre` (150), `categoria` (50, nullable), `precio_usd` (Decimal 10,4, precio por **par**), `porcentaje` (Int, default 0; no interviene en el cálculo de `/api/pedidos`), `estado` (Boolean, default `true`).
- `categoria` y `codigo` son las claves que usa `esTratamientoCompatible` en `lib/optical-engine.ts`.
- `/api/pedidos` rechaza tratamientos inexistentes, inactivos (`estado = false`), repetidos o incompatibles.

### `usuarios`
- `email` (único, VARCHAR 150), `password_hash` (VARCHAR 255; nunca debe devolverse al cliente), `nombre`, `apellido`, `cuil` (11), `telefono` (20).
- **Domicilio**: `calle` (100), `numeracion` (20), `departamento` (20), `provincia` (50), `codigo_postal` (10), `localidad` (100).
- **Fiscal**: `razon_social` (200), `condicion_fiscal` (50).
- `rol` (`usuarios_rol`, default `CLIENTE`), `fecha_registro` (default `now()`), `activo` (Boolean, default `true`).
- `token_version` (Int, default 0): viaja en el JWT; al incrementarla (cambio de contraseña, baja) se invalidan las sesiones emitidas antes.
- Relaciones: `pedidos`, `reclamos`, `pagos_registrados` (pagos cargados por el admin).

### `pagos`
Pagos parciales de un pedido, cargados por el admin (`/api/admin/pagos`).

- `pedido_id` (cascada), `monto_ars` (Decimal 15,2), `metodo_pago` (50), `referencia` (100), `notas` (Text).
- `fecha_pago` (DATETIME(0), default `now()`): fecha de registro del pago. No es la fecha de la transferencia.
- `registrado_por` (FK a `usuarios`, el admin que cargó el pago).
- **Índices**: `idx_pagos_pedido` (`pedido_id`), `idx_pagos_pedido_fecha` (`pedido_id`, `fecha_pago`).

### `reclamos`
- `usuario_id`, `pedido_id`, `tipo` (`reclamos_tipo`, default `OTRO`), `descripcion` (Text), `estado` (`reclamos_estado`, default `ABIERTO`), `fecha_creacion` (default `now()`), `fecha_resolucion` (nullable), `respuesta_admin` (Text, nullable).
- **Índices**: `idx_reclamos_usuario`, `idx_reclamos_pedido`, `idx_reclamos_estado_fecha` (`estado`, `fecha_creacion`).

### `zonas_envio`
Tarifas de envío por provincia y rango de código postal.

- `provincia` (100), `cp_desde` / `cp_hasta` (VARCHAR 10; `/api/envios/cotizar` compara su parte numérica).
- `costo_andreani`, `costo_correo` (Decimal 15,2); `dias_andreani`, `dias_correo` (Int, nullables).
- `activo` (Boolean, default `true`), `fecha_creacion`.
- **Índice**: `idx_zonas_cp` (`cp_desde`, `cp_hasta`).
- Estimación informativa: el envío lo cobra el correo en destino y no se incluye en el total del pedido.

### `configuracion_sistema`
Fila única (`id` = 1) que funciona como caché de la cotización del dólar.

- `dolar_oficial` (Decimal 10,2), `ultima_actualizacion` (DateTime, default `now()`).
- Lógica de refresco en `lib/getDollar.tsx` (ver BUSINESS_RULES).

## Diagrama de relaciones (Mermaid)

```mermaid
erDiagram
    usuarios ||--o{ pedidos : realiza
    usuarios ||--o{ reclamos : presenta
    usuarios ||--o{ pagos : registra
    pedidos ||--o{ detalles_pedido : contiene
    pedidos ||--o{ pagos : recibe
    pedidos ||--o{ reclamos : genera
    productos ||--o{ detalles_pedido : define
    detalles_pedido ||--o{ detalles_pedido_tratamientos : aplica
    tratamientos ||--o{ detalles_pedido_tratamientos : relaciona

    usuarios {
        int id PK
        string email UK
        string rol
        boolean activo
    }
    pedidos {
        int id PK
        int usuario_id FK
        string idempotency_key UK
        string estado
        decimal total_ars
        decimal monto_iva_ars
        decimal total_pagado_ars
        decimal descuento_anticipado
        datetime fecha_pedido
    }
    detalles_pedido {
        int id PK
        int pedido_id FK
        int producto_id FK
        string ojo
        int cantidad
        decimal precio_unitario_usd
        decimal campo_visual_mm
        decimal esfera
        decimal cilindro
        int eje
        decimal adicion
        decimal prisma
        int eje_prisma
    }
    productos {
        int id PK
        string codigo_sku UK
        decimal precio_base_usd
        decimal esfera_desde
        decimal esfera_hasta
        decimal cilindro_hasta
        decimal suma_max_pos
        decimal suma_max_neg
    }
    tratamientos {
        int id PK
        string codigo UK
        string categoria
        decimal precio_usd
        boolean estado
    }
    detalles_pedido_tratamientos {
        int id PK
        int detalle_pedido_id FK
        int tratamiento_id FK
        decimal precio_usd
    }
    pagos {
        int id PK
        int pedido_id FK
        int registrado_por FK
        decimal monto_ars
        datetime fecha_pago
    }
    reclamos {
        int id PK
        int usuario_id FK
        int pedido_id FK
        string tipo
        string estado
    }
    zonas_envio {
        int id PK
        string cp_desde
        string cp_hasta
        decimal costo_andreani
        decimal costo_correo
    }
    configuracion_sistema {
        int id PK
        decimal dolar_oficial
        datetime ultima_actualizacion
    }
```

## Notas sobre el comportamiento actual

- Los snapshots (`nombre_snapshot`, precios en `detalles_pedido` y `detalles_pedido_tratamientos`) congelan el pedido aunque cambie el catálogo.
- Pendientes de schema (ver `docs/AUDITORIA_2026-11.md`): `pagos.fecha_transferencia` (M9), tabla `comprobantes_pago` (B3) y flags `incluye_ar` / `es_blue` / `es_solar` en `productos` (M10).

## Mantenimiento

Hoy **no existe historial de migraciones** en el repositorio (no hay carpeta `prisma/migrations`): el esquema se ha sincronizado con `db push`.

> ⚠️ Los cambios de noviembre 2026 (columnas, índices y eliminación de `stock_actual`) **todavía no se aplicaron a la base**. Ver "Migración pendiente" en `docs/AUDITORIA_2026-11.md`.

- `npx prisma db push`: sincroniza la base con `schema.prisma` **sin** crear archivos de migración. Es lo que se usa hasta ahora en desarrollo.
- `npx prisma migrate dev`: crea una migración versionada en `prisma/migrations` y la aplica. Es el comando que debe usarse para cambios que llegan a producción, porque deja trazabilidad. Como no hay historial previo, la primera ejecución requiere establecer una línea base del esquema actual.
- `npx prisma generate`: regenera el cliente tras cambiar el schema (ambos comandos anteriores lo hacen automáticamente).
- `package.json` declara `prisma.seed = "npx ts-node prisma/seed.ts"`, pero `prisma/seed.ts` no está en el repositorio.
