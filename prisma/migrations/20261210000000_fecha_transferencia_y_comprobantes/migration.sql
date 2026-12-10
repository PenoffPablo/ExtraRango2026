-- AlterTable
ALTER TABLE `pagos` ADD COLUMN `fecha_transferencia` DATETIME(0) NULL;

-- CreateTable
CREATE TABLE `comprobantes_pago` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `pedido_id` INTEGER NOT NULL,
    `usuario_id` INTEGER NOT NULL,
    `numero` VARCHAR(100) NOT NULL,
    `fecha_informado` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_comprobantes_pedido_fecha`(`pedido_id`, `fecha_informado`),
    INDEX `idx_comprobantes_usuario`(`usuario_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `comprobantes_pago` ADD CONSTRAINT `comprobantes_pago_pedido_id_fkey` FOREIGN KEY (`pedido_id`) REFERENCES `pedidos`(`id`) ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `comprobantes_pago` ADD CONSTRAINT `comprobantes_pago_usuario_id_fkey` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

