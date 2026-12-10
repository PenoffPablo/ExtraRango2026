-- CreateTable
CREATE TABLE `detalles_pedido` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `pedido_id` INTEGER NOT NULL,
    `producto_id` INTEGER NOT NULL,
    `cantidad` INTEGER NOT NULL,
    `nombre_snapshot` VARCHAR(150) NULL,
    `precio_unitario_usd` DECIMAL(12, 4) NOT NULL,
    `precio_unitario_ars` DECIMAL(15, 2) NULL,
    `subtotal_usd` DECIMAL(12, 4) NOT NULL,
    `subtotal_ars` DECIMAL(15, 2) NULL,
    `ojo` ENUM('DERECHO', 'IZQUIERDO', 'AMBOS') NOT NULL,
    `esfera` DECIMAL(5, 2) NULL,
    `cilindro` DECIMAL(5, 2) NULL,
    `eje` INTEGER NULL,
    `adicion` DECIMAL(4, 2) NULL,
    `prisma` DECIMAL(5, 2) NULL,
    `eje_prisma` INTEGER NULL,
    `armazon_transversal` DECIMAL(5, 2) NULL,
    `armazon_altura` DECIMAL(5, 2) NULL,
    `armazon_diagonal` DECIMAL(5, 2) NULL,
    `armazon_puente` DECIMAL(5, 2) NULL,
    `campo_visual_mm` DECIMAL(5, 1) NULL,

    INDEX `pedido_id`(`pedido_id`),
    INDEX `producto_id`(`producto_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pedidos` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `usuario_id` INTEGER NOT NULL,
    `idempotency_key` VARCHAR(100) NULL,
    `fecha_pedido` DATETIME(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `estado` ENUM('PENDIENTE', 'CONFIRMADO', 'EN_PROCESO', 'ENVIADO', 'FINALIZADO', 'CANCELADO') NULL DEFAULT 'PENDIENTE',
    `cotizacion_dolar_dia` DECIMAL(10, 2) NOT NULL,
    `total_usd` DECIMAL(12, 2) NOT NULL,
    `total_ars` DECIMAL(15, 2) NOT NULL,
    `direccion_envio` VARCHAR(255) NULL,
    `codigo_postal` VARCHAR(10) NULL,
    `localidad` VARCHAR(100) NULL,
    `provincia_envio` VARCHAR(50) NULL,
    `metodo_envio` VARCHAR(50) NULL,
    `notas_cliente` TEXT NULL,
    `notas_admin` TEXT NULL,
    `tipo_comprobante` ENUM('FACTURA_A', 'REMITO') NULL DEFAULT 'REMITO',
    `monto_iva_ars` DECIMAL(15, 2) NULL DEFAULT 0,
    `total_pagado_ars` DECIMAL(15, 2) NULL DEFAULT 0,
    `descuento_anticipado` DECIMAL(15, 2) NULL DEFAULT 0,

    UNIQUE INDEX `pedidos_idempotency_key_key`(`idempotency_key`),
    INDEX `idx_pedidos_fecha`(`fecha_pedido`),
    INDEX `idx_pedidos_usuario`(`usuario_id`),
    INDEX `idx_pedidos_usuario_estado`(`usuario_id`, `estado`),
    INDEX `idx_pedidos_estado_fecha`(`estado`, `fecha_pedido`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `productos` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `codigo_sku` VARCHAR(50) NULL,
    `nombre` VARCHAR(150) NOT NULL,
    `descripcion` TEXT NULL,
    `material` VARCHAR(50) NULL,
    `linea` VARCHAR(50) NULL,
    `indice_refraccion` DECIMAL(4, 3) NULL,
    `rango_dioptrias` VARCHAR(100) NULL,
    `esfera_desde` DECIMAL(5, 2) NULL,
    `esfera_hasta` DECIMAL(5, 2) NULL,
    `cilindro_hasta` DECIMAL(5, 2) NULL,
    `precio_base_usd` DECIMAL(10, 4) NOT NULL,
    `suma_max_pos` DECIMAL(5, 2) NULL,
    `suma_max_neg` DECIMAL(5, 2) NULL,

    UNIQUE INDEX `codigo_sku`(`codigo_sku`),
    INDEX `idx_productos_material`(`material`),
    INDEX `idx_productos_linea_nombre`(`linea`, `nombre`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `usuarios` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nombre` VARCHAR(100) NOT NULL,
    `apellido` VARCHAR(100) NOT NULL,
    `cuil` VARCHAR(11) NULL,
    `email` VARCHAR(150) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `telefono` VARCHAR(20) NULL,
    `calle` VARCHAR(100) NULL,
    `numeracion` VARCHAR(20) NULL,
    `departamento` VARCHAR(20) NULL,
    `provincia` VARCHAR(50) NULL,
    `codigo_postal` VARCHAR(10) NULL,
    `localidad` VARCHAR(100) NULL,
    `razon_social` VARCHAR(200) NULL,
    `condicion_fiscal` VARCHAR(50) NULL,
    `rol` ENUM('CLIENTE', 'ADMIN') NULL DEFAULT 'CLIENTE',
    `fecha_registro` DATETIME(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `activo` BOOLEAN NULL DEFAULT true,
    `token_version` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `email`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tratamientos` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `codigo` VARCHAR(50) NOT NULL,
    `nombre` VARCHAR(150) NOT NULL,
    `categoria` VARCHAR(50) NULL,
    `precio_usd` DECIMAL(10, 4) NOT NULL,
    `porcentaje` INTEGER NULL DEFAULT 0,
    `estado` BOOLEAN NULL DEFAULT true,

    UNIQUE INDEX `codigo_tratamiento`(`codigo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `detalles_pedido_tratamientos` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `detalle_pedido_id` INTEGER NOT NULL,
    `tratamiento_id` INTEGER NOT NULL,
    `precio_usd` DECIMAL(10, 4) NOT NULL,

    INDEX `detalle_pedido_id`(`detalle_pedido_id`),
    INDEX `tratamiento_id`(`tratamiento_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `configuracion_sistema` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `dolar_oficial` DECIMAL(10, 2) NOT NULL,
    `ultima_actualizacion` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reclamos` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `usuario_id` INTEGER NOT NULL,
    `pedido_id` INTEGER NOT NULL,
    `tipo` ENUM('PRODUCTO_DEFECTUOSO', 'RECETA_INCORRECTA', 'DEMORA_ENVIO', 'FACTURACION', 'OTRO') NOT NULL DEFAULT 'OTRO',
    `descripcion` TEXT NOT NULL,
    `estado` ENUM('ABIERTO', 'EN_REVISION', 'RESUELTO', 'CERRADO') NOT NULL DEFAULT 'ABIERTO',
    `fecha_creacion` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `fecha_resolucion` DATETIME(0) NULL,
    `respuesta_admin` TEXT NULL,

    INDEX `idx_reclamos_usuario`(`usuario_id`),
    INDEX `idx_reclamos_pedido`(`pedido_id`),
    INDEX `idx_reclamos_estado_fecha`(`estado`, `fecha_creacion`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pagos` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `pedido_id` INTEGER NOT NULL,
    `monto_ars` DECIMAL(15, 2) NOT NULL,
    `metodo_pago` VARCHAR(50) NULL,
    `referencia` VARCHAR(100) NULL,
    `notas` TEXT NULL,
    `fecha_pago` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `registrado_por` INTEGER NOT NULL,

    INDEX `idx_pagos_pedido`(`pedido_id`),
    INDEX `idx_pagos_pedido_fecha`(`pedido_id`, `fecha_pago`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `detalles_pedido` ADD CONSTRAINT `detalles_pedido_ibfk_1` FOREIGN KEY (`pedido_id`) REFERENCES `pedidos`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `detalles_pedido` ADD CONSTRAINT `detalles_pedido_ibfk_2` FOREIGN KEY (`producto_id`) REFERENCES `productos`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `pedidos` ADD CONSTRAINT `pedidos_ibfk_1` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `detalles_pedido_tratamientos` ADD CONSTRAINT `detalles_pedido_tratamientos_detalle_pedido_id_fkey` FOREIGN KEY (`detalle_pedido_id`) REFERENCES `detalles_pedido`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `detalles_pedido_tratamientos` ADD CONSTRAINT `detalles_pedido_tratamientos_tratamiento_id_fkey` FOREIGN KEY (`tratamiento_id`) REFERENCES `tratamientos`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `reclamos` ADD CONSTRAINT `reclamos_usuario_id_fkey` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `reclamos` ADD CONSTRAINT `reclamos_pedido_id_fkey` FOREIGN KEY (`pedido_id`) REFERENCES `pedidos`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `pagos` ADD CONSTRAINT `pagos_pedido_id_fkey` FOREIGN KEY (`pedido_id`) REFERENCES `pedidos`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `pagos` ADD CONSTRAINT `pagos_registrado_por_fkey` FOREIGN KEY (`registrado_por`) REFERENCES `usuarios`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

