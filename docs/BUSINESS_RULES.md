# Reglas de Negocio: ExtraRango

Este documento describe el comportamiento **actual** del código: cotización, validación óptica, tratamientos, fiscalidad, pagos y estados de pedido. El historial de correcciones está en `docs/AUDITORIA_2026-11.md`.

**Fuentes de verdad** (funciones puras, compartidas por la UI y el servidor):
- `lib/optical-engine.ts`: receta, tratamientos y precios.
- `lib/cuentas-bancarias.ts`: IVA, totales, descuento, saldo, comprobante y cuentas para transferir.
- `lib/estados-pedido.ts`: máquina de estados.
- `lib/pedidos.ts`: armado del pedido en el servidor.
- `lib/getDollar.tsx`: cotización.

**Principio:** el servidor es la única verdad. `/api/pedidos` y `/api/pedidos/cotizar` releen productos y tratamientos de la BD y revalidan todo con el motor. Ignoran cualquier precio o total que envíe el cliente.

## 1. Precios y Cotización

### 1.1 El precio de catálogo es por PAR
`productos.precio_base_usd` y `tratamientos.precio_usd` son precios por **par** de cristales.

### 1.2 Ojo único = 50%
Para un solo ojo (`DERECHO` o `IZQUIERDO`), el cristal y cada tratamiento cuestan la mitad del par.

### 1.3 Pedido `AMBOS` (desdoblado)
- El carrito guarda un ítem `AMBOS` con la receta de cada ojo. La `cantidad` son cristales y debe ser **par**.
- El servidor lo desdobla en dos `detalles_pedido` (`DERECHO` e `IZQUIERDO`), cada uno con `cantidad / 2`.
- Unitario por ojo = (base del par + tratamientos del par) / 2.

### 1.4 Importes y redondeo
```
ARS = (precio base USD + Σ tratamientos USD) × cotización
```
- **USD:** unitarios y subtotales se guardan con 4 decimales (Decimal 12,4), sin pérdida al dividir el par.
- **ARS:** cada línea, `total_ars` e IVA se redondean a 2 decimales (`calcularDetalleOjo`, `calcularTotalesPedido`).
- La cotización se congela en `pedidos.cotizacion_dolar_dia`.
- `calcularPreciosCristal` y `calcularDetalleOjo` **lanzan un error** si la cotización es 0, negativa o no numérica.

### 1.5 Cotización del dólar y corte de ventas (`lib/getDollar.tsx`)
- Caché de 60 minutos en `configuracion_sistema` (fila `id = 1`).
- Al vencer, consulta Bluelytics (timeout de 4 s), primero `oficial.value_sell` y luego `blue.value_sell`, y persiste el valor.
- Si Bluelytics falla, usa la cotización guardada **solo si tiene menos de 24 h**.
- En cualquier otro caso devuelve `null` (no hay valor por defecto):
  - `/api/pedidos` y `/api/pedidos/cotizar` responden **503** y no venden.
  - `/api/dolar` responde 503.
  - El catálogo muestra "Consultar" en lugar del precio en pesos.
  - El modal de receta no permite agregar al carrito.

### 1.6 Envío
- El cliente elige el correo: `ANDREANI`, `CORREO_ARGENTINO` u `OCA`.
- El envío **lo cobra el correo en destino**: no suma al total del pedido y no lleva IVA ni descuento.
- La web **no calcula ni estima** el costo del envío: lo informa el correo y el cliente lo paga al recibir. (El antiguo cotizador por zonas, `POST /api/envios/cotizar` y la tabla `zonas_envio`, se eliminó el 2026-12-09.)

## 2. Validaciones Ópticas

Motor: `validarPrescripcionOjo`, compuesta por validadores por campo (`validarEsfera`, `validarCilindro`, `validarEje`, `validarPotencia`, `validarAdicion` y `validarPrisma`). El modal los usa campo a campo; el servidor valida cada ojo completo.

Todos los valores numéricos deben ser finitos.

### 2.1 Rangos configurados (fail-closed)
- Un cristal sin `esfera_desde`, `esfera_hasta` o `cilindro_hasta` **no se puede vender**.
- El valor `0` es un límite válido; por ejemplo, la lámina polarizada tiene todos sus límites en 0.
- El panel admin exige esos tres campos al crear o editar un producto, y que la esfera mínima no supere a la máxima.

### 2.2 Esfera
`esfera_desde ≤ ESF ≤ esfera_hasta`, sin tolerancia.

### 2.3 Cilindro
`|CIL| ≤ |cilindro_hasta|`, con tolerancia de 0.001.

### 2.4 Eje
- **Obligatorio si el cilindro es distinto de 0.**
- Debe ser un número entero entre 0° y 180°.

### 2.5 Potencia meridional (ESF + CIL)
Se compara con `suma_max_neg` y `suma_max_pos` del producto, con tolerancia de 0.001. Si alguno es `null`, se usa el límite de esfera de ese lado.

Ejemplo (Orgánico Blanco 1.50 CR-39, `suma_max_neg = -4.25`): ESF -4.00 con CIL -1.00 da una suma de -5.00, así que se rechaza.

### 2.6 Adición (ADD)
Es obligatoria en las líneas que contienen "bifocal", "multifocal" u "ocupacional". El rango válido va de **+0.75 a +3.50**.

### 2.7 Prisma
- Opcional: de 0Δ a 20Δ, nunca negativo.
- Base / eje del prisma: un entero de 0° a 360°.
- En pedidos de ojo único se acepta `ejePrisma` o `eje_prisma`.

### 2.8 Campo visual de Baja Visión
- Se guarda en `detalles_pedido.campo_visual_mm`.
- Solo lo admiten los cristales **lenticulares** (de 20 a 24 mm) y **sajonia** (de 24 a 26 mm). En el resto, enviarlo da error.

### 2.9 Otros límites de entrada (Zod en el servidor)
| Campo | Límite |
| :--- | :--- |
| Esfera | ±30 |
| Cilindro | ±15 |
| ADD | 0 a 5 |
| Medidas del armazón | 0 a 999 |
| Cristales por ítem | Hasta 20 |
| Productos por pedido | Hasta 5 (renglones del remito; `lib/limites.ts`) |
| Tratamientos por ítem | Hasta 10 |

Los mensajes de error están en español.

## 3. Tratamientos

### 3.1 Selección (servidor y UI: `validarSeleccionTratamientos`)
- Cada tratamiento debe existir y estar activo (`estado` distinto de `false`).
- No se admiten repetidos.
- Cada tratamiento tiene que ser compatible con el cristal (3.2).
- **Exclusión mutua:** como máximo un tratamiento por categoría (`null` cuenta como la categoría "Otros"). En la UI, elegir uno reemplaza al anterior de la misma categoría.

### 3.2 Compatibilidad (`esTratamientoCompatible`)
- **Recargo Tallado / Recargo Técnico:** no se ofrecen en cristales de stock (línea "stock").
- **Antiparras** (`REC-ANTIPARRAS`): solo en policarbonato de laboratorio.
- **Antirreflejo:** se oculta si el nombre del cristal ya lo incluye (las palabras "AR", "antirreflex" o "antirreflejo", con límite de palabra). Por eso "Cristal AR-Blue" lo oculta y "Policarbonato" no.
- **Protección (Blue Cut):** se oculta si el nombre incluye "Blue", "Blue Cut" o "BlueCut" como palabra. "Blueline" no cuenta.
- **Color y Polarizado:** se ocultan en líneas o materiales solares o polarizados, y en cristales con "gris" o "sepia" en el nombre.
- **Máscaras de buceo** (`REC-MASCARA-BUCEO`): nunca se ofrecen en la receta.

### 3.3 Tratamientos "A CONSULTAR" (`esTratamientoAConsultar`)
- Sport Design (códigos `REC-SPORTDESING`, `REC-SPORTDESIGN` o `REC-SPORT-DESIGN`, o "Sport Design" en el nombre) se muestra como "A CONSULTAR".
- **Nunca suma precio**: se cotiza y valida manualmente.

## 4. Fiscal, Pagos y Descuentos

### 4.1 Comprobante e IVA
- El cliente **elige libremente** Factura A o Remito, sin depender de su condición fiscal.
- IVA de 21% (`IVA_PORCENTAJE`) **solo con Factura A**, sobre `total_ars`. Se guarda en `pedidos.monto_iva_ars`. Con Remito el IVA es 0.
- Cada tipo de comprobante tiene su propia cuenta de transferencia (`CUENTAS_BANCARIAS`).

### 4.2 Descuento anticipado del 10% (`calcularDescuentoAnticipado`)
Se evalúa al **registrar un pago** en `POST /api/admin/pagos` y se otorga una sola vez si se cumplen todas estas condiciones:
1. No se aplicó antes.
2. Cuenta lo **transferido dentro de las 24 h desde `fecha_pedido`, inclusive**, según la **fecha real de cada transferencia** (`pagos.fecha_transferencia`, que carga el admin), no la fecha en que se registra el pago (`montoPagadoEnPlazo` + `esDescuentoVigente`). Si un pago no tiene fecha de transferencia se usa `fecha_pago`. El perfil del cliente usa `esDescuentoVigente` para su cuenta regresiva.
3. Lo transferido a tiempo es **≥ 90% del total con IVA − $1** (tolerancia `TOLERANCIA_PAGO_ARS`).
4. Lo transferido a tiempo **y** el total pagado acumulado son **menores que el total con IVA**. Quien paga el 100% no recibe descuento, aunque parte de ese 100% se haya registrado antes (pagos cargados en desorden).

La fecha de la transferencia es obligatoria en el formulario del admin: arranca **vacía** para que se copie del extracto bancario (si se precargara la hora actual, un registro tardío haría perder el descuento) y se interpreta siempre en **hora de Argentina** (UTC−3, `fechaLocalArgentinaAIso`), sin importar la zona horaria de la computadora. Si un pago llega a la API sin fecha, se toma el momento del registro. La API la valida con `validarFechaTransferencia`: no puede estar en el futuro ni ser anterior al pedido (10 minutos de margen por desfase de relojes).

Cálculo:
- El IVA se aplica antes del descuento.
- Descuento = 10% del total con IVA, redondeado a 2 decimales.
- Saldo = total con IVA − pagado − descuento, nunca negativo.

### 4.3 Pagos parciales
- Cada pago se registra en `pagos` dentro de una **transacción**. `total_pagado_ars` se actualiza con un `increment` atómico, así que dos pagos simultáneos no se pisan.
- No se aceptan pagos en pedidos `CANCELADO` (409). El monto máximo por pago es de $100.000.000.
- Si el pedido queda saldado y estaba `PENDIENTE`, pasa automáticamente a `CONFIRMADO`.

### 4.4 Comprobante de transferencia
- Cada número que informa el cliente se guarda como una fila de la tabla `comprobantes_pago` (al crear el pedido o con `PATCH /api/usuario/pedidos/[id]/comprobante`). No se sobrescribe: queda el historial y el vigente es el último (`comprobanteVigente`).
- El cliente solo puede informarlo mientras el pedido está `PENDIENTE`, solo en pedidos propios y hasta **5 avisos por pedido** (409 al superar el límite).
- El número se limpia con `normalizarComprobante` (sin `< > [ ]`). Las notas del cliente son texto libre y ya no contienen el comprobante.
- El admin ve el historial en el modal del pedido; el vigente se precarga como referencia al registrar el pago.

### Cuentas para transferir

Una cuenta por comprobante (Factura A y Remito), configurada con las variables `NEXT_PUBLIC_CUENTA_*` (ver `.env.example`); en el código no hay datos bancarios. `cuentaBancaria(tipo)` es **fail-closed**: sin titular o sin un CBU de 22 dígitos devuelve `null` y, en lugar de un CBU, el checkout, la confirmación, el perfil y el email del pedido piden los datos por WhatsApp (`AvisoDatosPorWhatsApp`). CUIT, banco, alias y tipo de cuenta son opcionales y no se muestran si están vacíos.

## 5. Estados del Pedido (`lib/estados-pedido.ts`)

| Desde | Puede pasar a |
| :--- | :--- |
| `PENDIENTE` | `CONFIRMADO`, `EN_PROCESO`, `CANCELADO` |
| `CONFIRMADO` | `EN_PROCESO`, `CANCELADO` |
| `EN_PROCESO` | `ENVIADO`, `FINALIZADO`, `CANCELADO` |
| `ENVIADO` | `FINALIZADO` |
| `FINALIZADO`, `CANCELADO` | — (estados finales) |

- **Admin:** `PUT /api/admin/pedidos` responde 409 si la transición no es válida. La escritura está condicionada al estado leído, para evitar carreras. El panel muestra solo los botones válidos.
- **Cliente:** puede cancelar su pedido solo si está `PENDIENTE` y **sin pagos registrados**. Si ya hay pagos, tiene que gestionarlo con ExtraRango.
- **Automático:** `PENDIENTE` → `CONFIRMADO` al quedar saldado (4.3).

## 6. Idempotencia

- `idempotencyKey` (de 10 a 100 caracteres) se guarda único en `pedidos.idempotency_key`.
- Si la clave se repite:
  - Del mismo usuario: se devuelve el pedido original.
  - De otro usuario: responde **409** sin revelar el pedido.

## 7. Fabricación a pedido

No se maneja stock: todos los cristales se fabrican a pedido. La línea "Stock" del catálogo designa cristales terminados de fábrica, no unidades en inventario.

## 8. Registro, términos y privacidad

- El registro exige aceptar los **términos y condiciones** (`/terminos`) y la **política de privacidad** (`/privacidad`): la API pide `acepta_terminos: true` (cualquier otro valor → 400) y guarda la fecha en `usuarios.terminos_aceptados_en`.
- Las páginas legales toman el IVA, el descuento anticipado y su plazo de `lib/cuentas-bancarias.ts`, así que no hay que editarlas si cambian esas constantes. Domicilio y teléfono están en `CONTACTO_LEGAL` (`components/DocumentoLegal.tsx`).
- El texto es un **borrador**: falta que lo revise un abogado y completar la razón social y el CUIT del responsable. Si se cambia el contenido, actualizar `ACTUALIZACION_LEGAL`.
