import { describe, it, expect, vi } from 'vitest';
import {
    DESCUENTO_ANTICIPADO_PORCENTAJE, DESCUENTO_HORAS_LIMITE, IVA_PORCENTAJE,
    generarLinkWhatsAppPedido, comprobanteVigente, normalizarComprobante, WHATSAPP_EXTRARANGO_NUMERO,
    calcularTotalesPedido, calcularDescuentoAnticipado, calcularSaldoPendiente,
    esDescuentoVigente, msRestantesDescuento, montoPagadoEnPlazo, validarFechaTransferencia, fechaLocalArgentinaAIso, ahoraArgentinaLocal,
} from '@/lib/cuentas-bancarias';
import {
    requiereAdicion,
    validarRangoAdicion,
    calcularPotenciaMeridional,
    validarPrescripcionOjo,
    esTratamientoCompatible,
    esTratamientoAConsultar,
    precioTratamientoUsd,
    validarSeleccionTratamientos,
    calcularPreciosCristal,
    calcularDetalleOjo,
    transponerPrescripcion,
    validarCampoVisual,
    rangoCampoVisual,
    redondear,
    type LimitesCristal,
    type PrescripcionOjo,
    type TratamientoItem,
} from '@/lib/optical-engine';
import { passwordNuevaSchema } from '@/lib/passwords';
import { puedeTransicionar } from '@/lib/estados-pedido';

describe('Seguridad y Reglas de Negocio - Tests Unitarios', () => {

    describe('Política de contraseñas (lib/passwords)', () => {
        const ok = (pass: string) => passwordNuevaSchema.safeParse(pass).success;

        it('debe rechazar contraseñas cortas (< 8 caracteres)', () => {
            expect(ok('1234567')).toBe(false);
            expect(ok('pass1')).toBe(false);
        });
        it('debe rechazar contraseñas sin números', () => expect(ok('passwordSinNumero')).toBe(false));
        it('debe rechazar contraseñas sin letras', () => expect(ok('1234567890')).toBe(false));
        it('debe rechazar contraseñas de más de 72 bytes (límite de bcrypt)', () => {
            expect(ok('a1'.repeat(36))).toBe(true); // 72 bytes
            expect(ok('a1'.repeat(36) + 'x')).toBe(false); // 73 bytes
            expect(ok('ñ1'.repeat(25))).toBe(false); // 75 bytes (ñ ocupa 2)
        });
        it('debe aceptar contraseñas válidas que cumplen la política', () => {
            expect(ok('password123')).toBe(true);
            expect(ok('OpticaSegura2026')).toBe(true);
        });
    });

    describe('Constantes fiscales y de descuento (lib/cuentas-bancarias)', () => {
        it('debe exponer el descuento anticipado en 10%', () => expect(DESCUENTO_ANTICIPADO_PORCENTAJE).toBe(0.10));
        it('debe exponer la ventana de descuento en 24 horas', () => expect(DESCUENTO_HORAS_LIMITE).toBe(24));
        it('debe exponer el IVA en 21%', () => expect(IVA_PORCENTAJE).toBe(0.21));
    });

    describe('Totales del pedido (calcularTotalesPedido)', () => {
        it('suma IVA 21% solo con Factura A', () => {
            expect(calcularTotalesPedido(100000, 'FACTURA_A')).toEqual({
                totalArs: 100000, montoIvaArs: 21000, totalConIva: 121000, totalConDescuentoAnticipado: 108900,
            });
            expect(calcularTotalesPedido(100000, 'REMITO')).toEqual({
                totalArs: 100000, montoIvaArs: 0, totalConIva: 100000, totalConDescuentoAnticipado: 90000,
            });
        });
        it('redondea base e IVA a 2 decimales', () => {
            const t = calcularTotalesPedido(41144.987, 'FACTURA_A');
            expect(t.totalArs).toBe(41144.99);
            expect(t.montoIvaArs).toBe(redondear(41144.99 * 0.21));
        });
    });

    describe('Descuento anticipado (borde de 24 h único para admin y perfil)', () => {
        const T0 = new Date('2026-03-10T12:00:00.000Z');
        const HORA = 3600_000;
        const en = (ms: number) => new Date(T0.getTime() + ms);

        it('sigue vigente a las 24 h exactas y vence 1 ms después', () => {
            expect(esDescuentoVigente(T0, en(24 * HORA))).toBe(true);
            expect(msRestantesDescuento(T0, en(24 * HORA))).toBe(0);
            expect(esDescuentoVigente(T0, en(24 * HORA + 1))).toBe(false);
        });
        it('otorga el 10% si se transfirió el 90% dentro del plazo', () => {
            expect(calcularDescuentoAnticipado({ totalConIva: 100000, pagadoEnPlazo: 90000, totalPagado: 90000, descuentoYaAplicado: 0 })).toBe(10000);
        });
        it('no lo otorga si se pagó el 100%, si ya estaba aplicado o si lo transferido a tiempo no alcanza', () => {
            expect(calcularDescuentoAnticipado({ totalConIva: 100000, pagadoEnPlazo: 100000, totalPagado: 100000, descuentoYaAplicado: 0 })).toBe(0);
            expect(calcularDescuentoAnticipado({ totalConIva: 100000, pagadoEnPlazo: 90000, totalPagado: 90000, descuentoYaAplicado: 10000 })).toBe(0);
            expect(calcularDescuentoAnticipado({ totalConIva: 100000, pagadoEnPlazo: 89998.99, totalPagado: 89998.99, descuentoYaAplicado: 0 })).toBe(0);
            // 90% a tiempo + 10% tarde = 100% pagado: no hay saldo que bonificar
            expect(calcularDescuentoAnticipado({ totalConIva: 100000, pagadoEnPlazo: 90000, totalPagado: 100000, descuentoYaAplicado: 0 })).toBe(0);
        });
        it('cuenta como "a tiempo" la fecha real de la transferencia (o la del registro si falta), hasta las 24 h inclusive', () => {
            const pagos = [
                { monto_ars: '50000.00', fecha_transferencia: en(2 * HORA), fecha_pago: en(40 * HORA) },
                { monto_ars: 30000, fecha_transferencia: null, fecha_pago: en(24 * HORA) },
                { monto_ars: 10000, fecha_transferencia: en(24 * HORA + 1), fecha_pago: en(25 * HORA) },
            ];
            expect(montoPagadoEnPlazo(pagos, T0)).toBe(80000);
        });
        it('la fecha que carga el admin se interpreta siempre en hora de Argentina (UTC−3)', () => {
            expect(fechaLocalArgentinaAIso('2026-03-10T09:00')).toBe('2026-03-10T12:00:00.000Z');
            expect(fechaLocalArgentinaAIso('2026-03-10T23:30')).toBe('2026-03-11T02:30:00.000Z');
            expect(fechaLocalArgentinaAIso('')).toBeNull();
            expect(fechaLocalArgentinaAIso('10/03/2026 09:00')).toBeNull();
            expect(ahoraArgentinaLocal(new Date('2026-03-10T12:00:00.000Z'))).toBe('2026-03-10T09:00');
        });
        it('valida la fecha de la transferencia: ni futura ni anterior al pedido (10 min de margen)', () => {
            const ahora = en(5 * HORA);
            expect(validarFechaTransferencia(en(3 * HORA), T0, ahora)).toBeNull();
            expect(validarFechaTransferencia(en(5 * HORA + 5 * 60_000), T0, ahora)).toBeNull();
            expect(validarFechaTransferencia(en(6 * HORA), T0, ahora)).toMatch(/futuro/);
            expect(validarFechaTransferencia(en(-HORA), T0, ahora)).toMatch(/anterior/);
            expect(validarFechaTransferencia(new Date('x'), T0, ahora)).toMatch(/válida/);
        });
        it('el saldo pendiente nunca es negativo', () => {
            expect(calcularSaldoPendiente(100000, 150000, 0)).toBe(0);
            expect(calcularSaldoPendiente(100000, 90000, 10000)).toBe(0);
            expect(calcularSaldoPendiente(100000, 50000, 0)).toBe(50000);
        });
    });

    describe('Validación de Potencia Meridional Server-Side (validarPrescripcionOjo)', () => {
        const cr39 = {
            nombre: 'CR-39', esfera_desde: -6.00, esfera_hasta: 6.00, cilindro_hasta: -4.00,
            suma_max_pos: 4.00, suma_max_neg: -4.00,
        };

        it('debe bloquear receta si la suma ESF+CIL excede el límite negativo del cristal', () => {
            const resultado = validarPrescripcionOjo({ esfera: -4.00, cilindro: -1.00, eje: 90 }, cr39);
            expect(resultado.valido).toBe(false);
            expect(resultado.error).toContain('potencia combinada ESF+CIL');
            expect(resultado.error).toContain('límite mínimo');
        });
        it('debe bloquear receta si la suma ESF+CIL excede el límite positivo del cristal', () => {
            const resultado = validarPrescripcionOjo({ esfera: 4.00, cilindro: 1.00, eje: 90 }, cr39);
            expect(resultado.valido).toBe(false);
            expect(resultado.error).toContain('límite máximo');
        });
        it('debe permitir receta dentro del límite físico', () => {
            expect(validarPrescripcionOjo({ esfera: -2.00, cilindro: -1.50, eje: 90 }, cr39).valido).toBe(true);
        });
    });

    describe('Motor Óptico Unificado (lib/optical-engine)', () => {
        it('identifica correctamente qué líneas ópticas requieren adición (ADD)', () => {
            expect(requiereAdicion('Multifocal Digital FreeForm')).toBe(true);
            expect(requiereAdicion('Bifocal Invisible')).toBe(true);
            expect(requiereAdicion('Ocupacional Oficina')).toBe(true);
            expect(requiereAdicion('Monofocal Stock')).toBe(false);
            expect(requiereAdicion(null)).toBe(false);
        });

        it('valida el rango estándar de adición (+0.75 a +3.50)', () => {
            expect(validarRangoAdicion(0.50)).toBe(false);
            expect(validarRangoAdicion(0.75)).toBe(true);
            expect(validarRangoAdicion(2.00)).toBe(true);
            expect(validarRangoAdicion(3.50)).toBe(true);
            expect(validarRangoAdicion(4.00)).toBe(false);
        });

        it('calcula la potencia meridional combinada con precisión de dos decimales', () => {
            expect(calcularPotenciaMeridional(-2.25, -1.50)).toBe(-3.75);
            expect(calcularPotenciaMeridional(3.00, -0.75)).toBe(2.25);
        });

        it('valida prescripción óptica contra límites de esfera, cilindro y potencia meridional', () => {
            const limites = {
                nombre: 'Orgánico Monofocal', esfera_desde: -6.00, esfera_hasta: 4.00, cilindro_hasta: -2.00,
                suma_max_pos: 4.00, suma_max_neg: -6.00,
            };

            expect(validarPrescripcionOjo({ esfera: -2.00, cilindro: -1.00, eje: 90 }, limites).valido).toBe(true);

            const resEsfera = validarPrescripcionOjo({ esfera: 5.00, cilindro: -1.00, eje: 90 }, limites);
            expect(resEsfera.valido).toBe(false);
            expect(resEsfera.error).toContain('límite máximo');

            const resCil = validarPrescripcionOjo({ esfera: 0, cilindro: -3.00, eje: 90 }, limites);
            expect(resCil.valido).toBe(false);
            expect(resCil.error).toContain('supera el límite físico');

            const resSuma = validarPrescripcionOjo({ esfera: -5.50, cilindro: -1.50, eje: 90 }, limites);
            expect(resSuma.valido).toBe(false);
            expect(resSuma.error).toContain('potencia combinada ESF+CIL');
        });

        it('rechaza valores no finitos en cualquier campo de la prescripción', () => {
            const limites = { nombre: 'Orgánico Monofocal', esfera_desde: -6, esfera_hasta: 4, cilindro_hasta: -2 };
            expect(validarPrescripcionOjo({ esfera: NaN, cilindro: 0 }, limites).valido).toBe(false);
            expect(validarPrescripcionOjo({ esfera: Infinity, cilindro: 0 }, limites).valido).toBe(false);
            expect(validarPrescripcionOjo({ esfera: 0, cilindro: NaN }, limites).valido).toBe(false);
            expect(validarPrescripcionOjo({ esfera: 0, cilindro: 0, prisma: NaN }, limites).valido).toBe(false);
        });

        it('exige el eje cuando la receta tiene cilindro', () => {
            const limites = { nombre: 'Orgánico', esfera_desde: -6, esfera_hasta: 6, cilindro_hasta: -4 };
            const sinEje = validarPrescripcionOjo({ esfera: -1, cilindro: -0.5 }, limites);
            expect(sinEje.valido).toBe(false);
            expect(sinEje.error).toContain('eje es obligatorio');
            // Sin cilindro el eje no es necesario
            expect(validarPrescripcionOjo({ esfera: -1, cilindro: 0 }, limites).valido).toBe(true);
            // El eje debe ser entero
            expect(validarPrescripcionOjo({ esfera: -1, cilindro: -0.5, eje: 90.5 }, limites).valido).toBe(false);
        });

        it('rechaza (fail-closed) un cristal sin rangos configurados', () => {
            const sinRango = validarPrescripcionOjo({ esfera: -30, cilindro: 0 }, { nombre: 'Sin rango' });
            expect(sinRango.valido).toBe(false);
            expect(sinRango.error).toContain('no tiene configurado su rango');
            // El 0 es un límite válido (lámina), no "sin rango"
            expect(validarPrescripcionOjo({ esfera: 0, cilindro: 0 }, { esfera_desde: 0, esfera_hasta: 0, cilindro_hasta: 0 }).valido).toBe(true);
        });

        it('aplica matriz de compatibilidad de tratamientos según material y tipo', () => {
            const prodStock = { linea: 'Monofocal Stock', material: 'ORGANICO', nombre: 'CR-39 Stock' };
            const prodLabPoly = { linea: 'Monofocal Laboratorio', material: 'POLICARBONATO', nombre: 'Poly Lab' };
            const tratTallado = { id: 1, codigo: 'REC-TALLADO', nombre: 'Recargo Talla', categoria: 'Recargo Tallado', precio_usd: 10 };
            const tratAntiparra = { id: 2, codigo: 'REC-ANTIPARRAS', nombre: 'Bisel Antiparra', categoria: 'Técnico', precio_usd: 15 };

            expect(esTratamientoCompatible(prodStock, tratTallado)).toBe(false);
            expect(esTratamientoCompatible(prodLabPoly, tratTallado)).toBe(true);
            expect(esTratamientoCompatible(prodStock, tratAntiparra)).toBe(false);
            expect(esTratamientoCompatible(prodLabPoly, tratAntiparra)).toBe(true);
        });

        it('calcula precios financieros en USD y ARS según ojo único vs par', () => {
            const resPar = calcularPreciosCristal(50, 20, true, 1400);
            expect(resPar.totalUsd).toBe(70);
            expect(resPar.totalArs).toBe(98000);

            const resUnidad = calcularPreciosCristal(50, 20, false, 1400);
            expect(resUnidad.totalUsd).toBe(35);
            expect(resUnidad.totalArs).toBe(49000);
        });

        it('calcularPreciosCristal falla con cotización 0, negativa o NaN', () => {
            expect(() => calcularPreciosCristal(50, 20, true, 0)).toThrow();
            expect(() => calcularPreciosCristal(50, 20, true, -1)).toThrow();
            expect(() => calcularPreciosCristal(50, 20, true, NaN)).toThrow();
        });

        it('calcularDetalleOjo: unitario = par/2 con 4 decimales y ARS a 2 decimales', () => {
            const d = calcularDetalleOjo(33.33, 0, 1, 1234.5678);
            expect(d.precioUnitarioUsd).toBe(16.665);
            expect(d.subtotalArs).toBe(redondear(16.665 * 1234.5678));
            expect(Number.isInteger(d.subtotalArs * 100)).toBe(true);
        });

        it('transpone correctamente prescripciones de cilindro positivo a negativo', () => {
            expect(transponerPrescripcion(1.00, 1.00, 90)).toEqual({ esfera: 2, cilindro: -1, eje: 180 });
            expect(transponerPrescripcion(2.50, 1.50, 45)).toEqual({ esfera: 4, cilindro: -1.5, eje: 135 });
            expect(transponerPrescripcion(-1.00, 2.00, 170)).toEqual({ esfera: 1, cilindro: -2, eje: 80 });
        });
    });

    describe('Notificaciones por WhatsApp y Comprobantes de Transferencia', () => {
        it('debe generar el enlace oficial de WhatsApp con el número 261 554 2045 en formato 5492615542045', () => {
            const url = generarLinkWhatsAppPedido({
                pedidoId: 1042, clienteNombre: 'Óptica Visión', totalArs: 154200.50,
                tipoComprobante: 'REMITO', comprobanteTransferencia: 'TRF-9821831',
            });
            expect(url).toContain(`https://wa.me/${WHATSAPP_EXTRARANGO_NUMERO}?text=`);
            const decoded = decodeURIComponent(url);
            expect(decoded).toContain('#1042');
            expect(decoded).toContain('Óptica Visión');
            expect(decoded).toContain('154.200,50');
            expect(decoded).toContain('Remito');
            expect(decoded).toContain('TRF-9821831');
        });

        it('debe generar el enlace correctamente incluso si no se suministra comprobante previo', () => {
            const decoded = decodeURIComponent(generarLinkWhatsAppPedido({ pedidoId: 99, totalArs: 50000, tipoComprobante: 'FACTURA_A' }));
            expect(decoded).toContain('#99');
            expect(decoded).toContain('Factura A');
            expect(decoded).not.toContain('N° de Transferencia / Comprobante');
        });

        it('el comprobante vigente es el último informado', () => {
            expect(comprobanteVigente([{ numero: 'TRF-2' }, { numero: 'TRF-1' }])).toBe('TRF-2');
            expect(comprobanteVigente([])).toBeNull();
            expect(comprobanteVigente(undefined)).toBeNull();
        });

        it('normaliza el número de comprobante (sin caracteres de marcado)', () => {
            expect(normalizarComprobante('  <TRF>-[123]  456 ')).toBe('TRF-123 456');
        });
    });

    describe('Casos límite del motor óptico (cristal ±4.00, cil máx 2, suma ±4)', () => {
        const cristal: LimitesCristal = {
            nombre: 'Cristal ±4', linea: 'Monofocal Laboratorio',
            esfera_desde: -4, esfera_hasta: 4, cilindro_hasta: 2, suma_max_pos: 4, suma_max_neg: -4,
        };
        const ok = (rx: PrescripcionOjo, l: LimitesCristal = cristal) => validarPrescripcionOjo(rx, l).valido;

        it('debe aceptar ESF -4.00 exacto', () => expect(ok({ esfera: -4, cilindro: 0 })).toBe(true));
        it('debe aceptar ESF +4.00 exacto', () => expect(ok({ esfera: 4, cilindro: 0 })).toBe(true));
        it('debe rechazar ESF -4.01', () => expect(ok({ esfera: -4.01, cilindro: 0 })).toBe(false));
        it('debe rechazar ESF +4.01', () => expect(ok({ esfera: 4.01, cilindro: 0 })).toBe(false));

        it('debe rechazar ESF -4.00 con CIL -0.25 (suma -4.25)', () => {
            const r = validarPrescripcionOjo({ esfera: -4, cilindro: -0.25, eje: 90 }, cristal);
            expect(r.valido).toBe(false);
            expect(r.error).toContain('potencia combinada');
        });
        it('debe aceptar ESF +4.00 con CIL -0.25 (suma +3.75)', () => expect(ok({ esfera: 4, cilindro: -0.25, eje: 90 })).toBe(true));

        it('debe aceptar CIL -2.00 exacto', () => expect(ok({ esfera: 0, cilindro: -2, eje: 90 })).toBe(true));
        it('debe aceptar CIL +2.00 exacto', () => expect(ok({ esfera: 0, cilindro: 2, eje: 90 })).toBe(true));
        it('debe rechazar CIL -2.01', () => {
            const r = validarPrescripcionOjo({ esfera: 0, cilindro: -2.01, eje: 90 }, cristal);
            expect(r.valido).toBe(false);
            expect(r.error).toContain('supera el límite físico');
        });

        it('si suma_max es null debe caer al rango de esfera (positivo)', () => {
            const l = { ...cristal, suma_max_pos: null, suma_max_neg: null };
            expect(ok({ esfera: 4, cilindro: 0.25, eje: 90 }, l)).toBe(false);
            expect(ok({ esfera: 3.75, cilindro: 0.25, eje: 90 }, l)).toBe(true);
        });
        it('si suma_max es null debe caer al rango de esfera (negativo)', () => {
            const l = { ...cristal, suma_max_pos: null, suma_max_neg: null };
            expect(ok({ esfera: -3, cilindro: -1.25, eje: 90 }, l)).toBe(false);
            expect(ok({ esfera: -3, cilindro: -1, eje: 90 }, l)).toBe(true);
        });

        describe('lámina con límites en 0', () => {
            const lamina: LimitesCristal = { nombre: 'Lámina', esfera_desde: 0, esfera_hasta: 0, cilindro_hasta: 0, suma_max_pos: 0, suma_max_neg: 0 };
            it('debe aceptar ESF 0 / CIL 0', () => expect(ok({ esfera: 0, cilindro: 0 }, lamina)).toBe(true));
            it('debe rechazar ESF 0.25', () => expect(ok({ esfera: 0.25, cilindro: 0 }, lamina)).toBe(false));
            it('debe rechazar ESF -0.25', () => expect(ok({ esfera: -0.25, cilindro: 0 }, lamina)).toBe(false));
            it('debe rechazar CIL 0.25', () => expect(ok({ esfera: 0, cilindro: -0.25, eje: 90 }, lamina)).toBe(false));
        });

        describe.each(['Multifocal Digital', 'Ocupacional Oficina'])('ADD en %s', (linea) => {
            const l = { ...cristal, linea };
            it('debe aceptar ADD 0.75', () => expect(ok({ esfera: 0, cilindro: 0, adicion: 0.75 }, l)).toBe(true));
            it('debe aceptar ADD 3.50', () => expect(ok({ esfera: 0, cilindro: 0, adicion: 3.5 }, l)).toBe(true));
            it('debe rechazar ADD menor a 0.75 (0.74)', () => expect(ok({ esfera: 0, cilindro: 0, adicion: 0.74 }, l)).toBe(false));
            it('debe rechazar ADD mayor a 3.50 (3.51)', () => expect(ok({ esfera: 0, cilindro: 0, adicion: 3.51 }, l)).toBe(false));
            it('debe rechazar ADD null', () => expect(ok({ esfera: 0, cilindro: 0, adicion: null }, l)).toBe(false));
            it('debe rechazar ADD ausente', () => expect(ok({ esfera: 0, cilindro: 0 }, l)).toBe(false));
        });

        it('debe aceptar ejes 0 y 180', () => {
            expect(ok({ esfera: 0, cilindro: -1, eje: 0 })).toBe(true);
            expect(ok({ esfera: 0, cilindro: -1, eje: 180 })).toBe(true);
        });
        it('debe rechazar ejes -1 y 181', () => {
            expect(ok({ esfera: 0, cilindro: -1, eje: -1 })).toBe(false);
            expect(ok({ esfera: 0, cilindro: -1, eje: 181 })).toBe(false);
        });

        it('debe rechazar eje_prisma fuera de 0-360', () => {
            expect(ok({ esfera: 0, cilindro: 0, prisma: 1, eje_prisma: 361 })).toBe(false);
            expect(ok({ esfera: 0, cilindro: 0, prisma: 1, eje_prisma: -1 })).toBe(false);
            expect(ok({ esfera: 0, cilindro: 0, prisma: 1, eje_prisma: 270 })).toBe(true);
        });
        it('debe rechazar prisma negativo', () => expect(ok({ esfera: 0, cilindro: 0, prisma: -2 })).toBe(false));
    });

    describe('Transposición - casos adicionales', () => {
        it('transpone (-1, +2, 170) a (+1, -2, 80)', () => expect(transponerPrescripcion(-1, 2, 170)).toEqual({ esfera: 1, cilindro: -2, eje: 80 }));
        it('eje 90 pasa a 180', () => expect(transponerPrescripcion(0, 1, 90).eje).toBe(180));
        it('eje 180 pasa a 90', () => expect(transponerPrescripcion(0, 1, 180).eje).toBe(90));
    });

    describe('Compatibilidad de tratamientos', () => {
        const trat = (codigo: string, categoria: string): TratamientoItem => ({ id: 1, codigo, nombre: codigo, categoria, precio_usd: 10 });
        const base = { linea: 'Monofocal Laboratorio', material: 'ORGANICO', nombre: 'CR-39 Orgánico' };

        it('debe ofrecer AR en un cristal sin AR', () => expect(esTratamientoCompatible(base, trat('AR-1', 'Antirreflejo'))).toBe(true));
        it.each(['Cristal Antirreflex', 'Cristal AR Premium', 'Cristal AR', 'Cristal AR-Blue'])('debe ocultar AR en "%s"', (nombre) => {
            expect(esTratamientoCompatible({ ...base, nombre }, trat('AR-1', 'Antirreflejo'))).toBe(false);
        });
        it('no confunde "Policarbonato" con un cristal con AR', () => {
            expect(esTratamientoCompatible({ ...base, nombre: 'Policarbonato Blanco' }, trat('AR-1', 'Antirreflejo'))).toBe(true);
        });
        it('debe ocultar Blue Cut si el cristal ya es Blue', () => {
            expect(esTratamientoCompatible({ ...base, nombre: 'Cristal Blue Cut' }, trat('BC', 'Protección'))).toBe(false);
            expect(esTratamientoCompatible({ ...base, nombre: 'Digital 1.56 BlueCut' }, trat('BC', 'Protección'))).toBe(false);
        });
        it('no oculta Blue Cut en "Blueline" (no es protección azul)', () => {
            expect(esTratamientoCompatible({ ...base, nombre: 'Blueline Monofocal' }, trat('BC', 'Protección'))).toBe(true);
        });
        it('debe ofrecer Blue Cut en un cristal común', () => expect(esTratamientoCompatible(base, trat('BC', 'Protección'))).toBe(true));
        it('debe ocultar Color y Polarizado en líneas solares o material polarizado', () => {
            expect(esTratamientoCompatible({ ...base, linea: 'Solar Monofocal' }, trat('COL', 'Color'))).toBe(false);
            expect(esTratamientoCompatible({ ...base, material: 'POLARIZADO' }, trat('COL', 'Color'))).toBe(false);
            expect(esTratamientoCompatible({ linea: 'Solar Monofocal', material: 'SOLAR', nombre: 'Solar' }, trat('POL', 'Polarizado'))).toBe(false);
        });
        it('debe ofrecer Color en un cristal incoloro', () => expect(esTratamientoCompatible(base, trat('COL', 'Color'))).toBe(true));
        it('Antiparras debe aceptar solo Poly de laboratorio', () => {
            const anti = trat('REC-ANTIPARRAS', 'Técnico');
            expect(esTratamientoCompatible({ ...base, material: 'POLICARBONATO' }, anti)).toBe(true);
            expect(esTratamientoCompatible(base, anti)).toBe(false);
            expect(esTratamientoCompatible({ linea: 'Monofocal Stock', material: 'POLICARBONATO', nombre: 'Poly' }, anti)).toBe(false);
        });

        it('Sport Design es "A CONSULTAR" y no suma precio', () => {
            const sport = trat('REC-SPORTDESING', 'Recargo Técnico');
            expect(esTratamientoAConsultar(sport)).toBe(true);
            expect(esTratamientoAConsultar({ codigo: 'OTRO', nombre: 'Recargo Sport Design' })).toBe(true);
            expect(precioTratamientoUsd({ ...sport, precio_usd: 40 })).toBe(0);
            expect(precioTratamientoUsd(trat('AR-1', 'Antirreflejo'))).toBe(10);
        });
    });

    describe('Selección de tratamientos (validarSeleccionTratamientos)', () => {
        const producto = { nombre: 'CR-39', linea: 'Monofocal Laboratorio', material: 'ORGANICO' };
        const catalogo: TratamientoItem[] = [
            { id: 1, codigo: 'AR-1', nombre: 'AR Verde', categoria: 'Antirreflejo', precio_usd: 10, estado: true },
            { id: 2, codigo: 'AR-2', nombre: 'AR Azul', categoria: 'Antirreflejo', precio_usd: 12, estado: true },
            { id: 3, codigo: 'COL', nombre: 'Gris', categoria: 'Color', precio_usd: 5, estado: true },
            { id: 4, codigo: 'OLD', nombre: 'Viejo', categoria: 'Otro', precio_usd: 5, estado: false },
            { id: 5, codigo: 'REC-ANTIPARRAS', nombre: 'Antiparras', categoria: 'Técnico', precio_usd: 15, estado: true },
        ];
        const validar = (ids: number[]) => validarSeleccionTratamientos(producto, ids, catalogo);

        it('acepta una selección válida de categorías distintas', () => {
            const r = validar([1, 3]);
            expect(r.valido).toBe(true);
            if (r.valido) expect(r.tratamientos.map(t => t.id)).toEqual([1, 3]);
        });
        it('rechaza duplicados', () => expect(validar([1, 1]).valido).toBe(false));
        it('rechaza dos de la misma categoría', () => expect(validar([1, 2]).valido).toBe(false));
        it('rechaza inexistentes e inactivos', () => {
            expect(validar([99]).valido).toBe(false);
            expect(validar([4]).valido).toBe(false);
        });
        it('rechaza incompatibles con el cristal', () => expect(validar([5]).valido).toBe(false));
        it('acepta selección vacía', () => expect(validar([]).valido).toBe(true));
    });

    describe('Campo visual de Baja Visión', () => {
        it('define rangos solo para lenticular y sajonia', () => {
            expect(rangoCampoVisual('Lenticular Baja Visión')).toEqual({ min: 20, max: 24 });
            expect(rangoCampoVisual('Sajonia')).toEqual({ min: 24, max: 26 });
            expect(rangoCampoVisual('CR-39')).toBeNull();
        });
        it('valida el rango y rechaza el campo en cristales que no lo admiten', () => {
            expect(validarCampoVisual(22, 'Lenticular')).toBeNull();
            expect(validarCampoVisual(19, 'Lenticular')).not.toBeNull();
            expect(validarCampoVisual(25, 'CR-39')).not.toBeNull();
            expect(validarCampoVisual(null, 'CR-39')).toBeNull();
        });
    });

    describe('Máquina de estados de pedidos', () => {
        it('permite el flujo normal y la cancelación antes del envío', () => {
            expect(puedeTransicionar('PENDIENTE', 'EN_PROCESO')).toBe(true);
            expect(puedeTransicionar('CONFIRMADO', 'EN_PROCESO')).toBe(true);
            expect(puedeTransicionar('EN_PROCESO', 'FINALIZADO')).toBe(true);
            expect(puedeTransicionar('PENDIENTE', 'CANCELADO')).toBe(true);
        });
        it('no permite revivir un cancelado ni reabrir un finalizado', () => {
            expect(puedeTransicionar('CANCELADO', 'PENDIENTE')).toBe(false);
            expect(puedeTransicionar('FINALIZADO', 'EN_PROCESO')).toBe(false);
            expect(puedeTransicionar('ENVIADO', 'CANCELADO')).toBe(false);
            expect(puedeTransicionar(null, 'PENDIENTE')).toBe(false);
        });
    });
});

describe("Cuentas bancarias configurables (fail-closed)", () => {
    it("sin titular o sin un CBU de 22 dígitos la cuenta no se muestra", async () => {
        const { armarCuentaBancaria } = await import("@/lib/cuentas-bancarias");
        expect(armarCuentaBancaria({})).toBeNull();
        expect(armarCuentaBancaria({ titular: "Óptica SRL" })).toBeNull();
        expect(armarCuentaBancaria({ titular: "  ", cbu: "0000003100012345678901" })).toBeNull();
        expect(armarCuentaBancaria({ titular: "Óptica SRL", cbu: "123" })).toBeNull();
        expect(armarCuentaBancaria({ titular: "Óptica SRL", cbu: "00000031000123456789012" })).toBeNull();
        expect(armarCuentaBancaria({ titular: "Óptica SRL", cbu: "000000310001234567890A" })).toBeNull();
    });

    it("con titular y CBU válido la arma (quita espacios y guiones del CBU) y deja vacíos los opcionales", async () => {
        const { armarCuentaBancaria, filasCuentaBancaria } = await import("@/lib/cuentas-bancarias");
        const cuenta = armarCuentaBancaria({ titular: " Óptica SRL ", cbu: "0000003-1000 12345678901", alias: "OPTICA.SRL" });
        expect(cuenta).toEqual({ titular: "Óptica SRL", cbu: "0000003100012345678901", cuit: "", banco: "", alias: "OPTICA.SRL", tipo_cuenta: "" });
        expect(filasCuentaBancaria(cuenta!).map(([k]) => k)).toEqual(["Titular", "CBU", "Alias"]);
    });

    it("cuentaBancaria lee cada comprobante de sus propias variables", async () => {
        vi.stubEnv("NEXT_PUBLIC_CUENTA_FACTURA_A_TITULAR", "Óptica SRL");
        vi.stubEnv("NEXT_PUBLIC_CUENTA_FACTURA_A_CBU", "0000003100012345678901");
        vi.stubEnv("NEXT_PUBLIC_CUENTA_REMITO_TITULAR", "");
        vi.stubEnv("NEXT_PUBLIC_CUENTA_REMITO_CBU", "");
        const { cuentaBancaria } = await import("@/lib/cuentas-bancarias");
        expect(cuentaBancaria("FACTURA_A")?.titular).toBe("Óptica SRL");
        expect(cuentaBancaria("REMITO")).toBeNull();
        vi.unstubAllEnvs();
    });
});

describe("Estado de pago mostrado al cliente (el descuento cuenta como pagado)", () => {
    it("un pedido pagado al 90% en plazo, con el 10% de descuento, figura saldado y al 100%", async () => {
        const { estaSaldado, porcentajeCubierto, calcularSaldoPendiente } = await import("@/lib/cuentas-bancarias");
        expect(calcularSaldoPendiente(1451.01, 1305.91, 145.1)).toBe(0);
        expect(estaSaldado(1451.01, 1305.91, 145.1)).toBe(true);
        expect(porcentajeCubierto(1451.01, 1305.91, 145.1)).toBe(100);
    });

    it("con saldo pendiente nunca muestra 100% y redondea hacia abajo", async () => {
        const { estaSaldado, porcentajeCubierto } = await import("@/lib/cuentas-bancarias");
        expect(estaSaldado(100000, 99990, 0)).toBe(false);
        expect(porcentajeCubierto(100000, 99990, 0)).toBe(99);
        expect(porcentajeCubierto(1000, 455, 0)).toBe(45);
        expect(porcentajeCubierto(1000, 0, 0)).toBe(0);
        expect(porcentajeCubierto(0, 0, 0)).toBe(0);
    });

    it("lo que falta para el descuento descuenta lo ya pagado", async () => {
        const { faltanteParaDescuento } = await import("@/lib/cuentas-bancarias");
        expect(faltanteParaDescuento(1000, 0)).toBe(900);
        expect(faltanteParaDescuento(1000, 400)).toBe(500);
        expect(faltanteParaDescuento(1000, 950)).toBe(0);
    });
});
