import { describe, it, expect } from 'vitest';
import {
    DESCUENTO_ANTICIPADO_PORCENTAJE, DESCUENTO_HORAS_LIMITE,
    generarLinkWhatsAppPedido, extraerComprobante, WHATSAPP_EXTRARANGO_NUMERO
} from '@/lib/cuentas-bancarias';
import {
    requiereAdicion,
    validarRangoAdicion,
    calcularPotenciaMeridional,
    validarPrescripcionOjo,
    esTratamientoCompatible,
    calcularPreciosCristal,
    transponerPrescripcion
} from '@/lib/optical-engine';

describe('Seguridad y Reglas de Negocio - Tests Unitarios', () => {

    describe('Política de Contraseñas y Validación de Usuario', () => {
        const validarPassword = (pass: string): { ok: boolean; error?: string } => {
            if (!pass || pass.length < 8) return { ok: false, error: 'Mínimo 8 caracteres' };
            if (pass.length > 100) return { ok: false, error: 'Máximo 100 caracteres' };
            if (!/[a-zA-Z]/.test(pass)) return { ok: false, error: 'Debe contener al menos una letra' };
            if (!/[0-9]/.test(pass)) return { ok: false, error: 'Debe contener al menos un número' };
            return { ok: true };
        };

        it('debe rechazar contraseñas cortas (< 8 caracteres)', () => {
            expect(validarPassword('1234567').ok).toBe(false);
            expect(validarPassword('pass1').ok).toBe(false);
        });

        it('debe rechazar contraseñas sin números', () => {
            expect(validarPassword('passwordSinNumero').ok).toBe(false);
        });

        it('debe rechazar contraseñas sin letras', () => {
            expect(validarPassword('1234567890').ok).toBe(false);
        });

        it('debe aceptar contraseñas válidas que cumplen la política', () => {
            expect(validarPassword('password123').ok).toBe(true);
            expect(validarPassword('OpticaSegura2026').ok).toBe(true);
        });

        it('debe sanitizar strings contra inyección HTML/XSS', () => {
            const sanitizeString = (str: string) => str.replace(/[<>]/g, "").trim();
            const payload = "<script>alert('xss')</script>Juan";
            expect(sanitizeString(payload)).toBe("scriptalert('xss')/scriptJuan");
        });
    });

    describe('Lógica de Descuento por Pago Anticipado (10% en 24h)', () => {
        it('debe calcular el monto esperado con 10% de descuento correctamente', () => {
            const totalConIva = 100000;
            const esperado = totalConIva * (1 - DESCUENTO_ANTICIPADO_PORCENTAJE);
            expect(esperado).toBe(90000);
        });

        it('debe saldar el pedido si el cliente transfiere el 90% dentro de las 24 horas', () => {
            const totalConIva = 100000;
            const totalPagado = 90000;
            const horasTranscurridas = 12; // Dentro del plazo

            const totalEsperadoConDescuento = totalConIva * (1 - DESCUENTO_ANTICIPADO_PORCENTAJE);
            let descuentoAplicado = 0;

            if (horasTranscurridas <= DESCUENTO_HORAS_LIMITE) {
                if (totalPagado >= (totalEsperadoConDescuento - 1.0) && totalPagado < totalConIva) {
                    descuentoAplicado = totalConIva * DESCUENTO_ANTICIPADO_PORCENTAJE;
                }
            }

            const saldoPendiente = totalConIva - totalPagado - descuentoAplicado;

            expect(descuentoAplicado).toBe(10000);
            expect(saldoPendiente).toBe(0);
        });

        it('no debe aplicar el descuento si el pago ocurre después de las 24 horas', () => {
            const totalConIva = 100000;
            const totalPagado = 90000;
            const horasTranscurridas = 26; // Fuera del plazo

            const totalEsperadoConDescuento = totalConIva * (1 - DESCUENTO_ANTICIPADO_PORCENTAJE);
            let descuentoAplicado = 0;

            if (horasTranscurridas <= DESCUENTO_HORAS_LIMITE) {
                if (totalPagado >= (totalEsperadoConDescuento - 1.0) && totalPagado < totalConIva) {
                    descuentoAplicado = totalConIva * DESCUENTO_ANTICIPADO_PORCENTAJE;
                }
            }

            const saldoPendiente = totalConIva - totalPagado - descuentoAplicado;

            expect(descuentoAplicado).toBe(0);
            expect(saldoPendiente).toBe(10000); // Mantiene la deuda de 10.000
        });
    });

    describe('Validación de Potencia Meridional Server-Side', () => {
        const validarPotencia = (esf: number, cil: number, maxPos: number, maxNeg: number) => {
            const suma = esf + cil;
            if (suma > maxPos) return { ok: false, error: 'Excede máximo positivo' };
            if (suma < maxNeg) return { ok: false, error: 'Excede máximo negativo' };
            return { ok: true };
        };

        it('debe bloquear receta si la suma ESF+CIL excede el límite del cristal', () => {
            // Ejemplo de CR-39 con límite -4.00 a +4.00
            const resultado = validarPotencia(-4.00, -1.00, 4.00, -4.00); // Suma = -5.00
            expect(resultado.ok).toBe(false);
            expect(resultado.error).toBe('Excede máximo negativo');
        });

        it('debe permitir receta dentro del límite físico', () => {
            const resultado = validarPotencia(-2.00, -1.50, 4.00, -4.00); // Suma = -3.50
            expect(resultado.ok).toBe(true);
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
                nombre: 'Orgánico Monofocal',
                esfera_desde: -6.00,
                esfera_hasta: 4.00,
                cilindro_hasta: -2.00,
                suma_max_pos: 4.00,
                suma_max_neg: -6.00
            };

            // Válido
            expect(validarPrescripcionOjo({ esfera: -2.00, cilindro: -1.00, eje: 90 }, limites).valido).toBe(true);

            // Esfera excedida
            const resEsfera = validarPrescripcionOjo({ esfera: 5.00, cilindro: -1.00 }, limites);
            expect(resEsfera.valido).toBe(false);
            expect(resEsfera.error).toContain('límite máximo');

            // Cilindro excedido
            const resCil = validarPrescripcionOjo({ esfera: 0, cilindro: -3.00 }, limites);
            expect(resCil.valido).toBe(false);
            expect(resCil.error).toContain('supera el límite físico');

            // Suma meridional excedida
            const resSuma = validarPrescripcionOjo({ esfera: -5.50, cilindro: -1.50 }, limites); // suma = -7.00
            expect(resSuma.valido).toBe(false);
            expect(resSuma.error).toContain('potencia combinada ESF+CIL');
        });

        it('aplica matriz de compatibilidad de tratamientos según material y tipo', () => {
            const prodStock = { linea: 'Monofocal Stock', material: 'ORGANICO', nombre: 'CR-39 Stock' };
            const prodLabPoly = { linea: 'Monofocal Laboratorio', material: 'POLICARBONATO', nombre: 'Poly Lab' };

            const tratTallado = { id: 1, codigo: 'REC-TALLADO', nombre: 'Recargo Talla', categoria: 'Recargo Tallado', precio_usd: 10 };
            const tratAntiparra = { id: 2, codigo: 'REC-ANTIPARRAS', nombre: 'Bisel Antiparra', categoria: 'Técnico', precio_usd: 15 };

            // Recargo de tallado no va en stock
            expect(esTratamientoCompatible(prodStock, tratTallado)).toBe(false);
            expect(esTratamientoCompatible(prodLabPoly, tratTallado)).toBe(true);

            // Antiparra solo con Poly
            expect(esTratamientoCompatible(prodStock, tratAntiparra)).toBe(false);
            expect(esTratamientoCompatible(prodLabPoly, tratAntiparra)).toBe(true);
        });

        it('calcula precios financieros en USD y ARS según ojo único vs par', () => {
            // Par completo: base USD 50 + tratamientos 20 = 70 USD, ARS con cotización 1400 = 98.000
            const resPar = calcularPreciosCristal(50, 20, true, 1400);
            expect(resPar.totalUsd).toBe(70);
            expect(resPar.totalArs).toBe(98000);

            // Ojo único (50%): base 25 + tratamientos 10 = 35 USD, ARS = 49.000
            const resUnidad = calcularPreciosCristal(50, 20, false, 1400);
            expect(resUnidad.totalUsd).toBe(35);
            expect(resUnidad.totalArs).toBe(49000);
        });

        it('transpone correctamente prescripciones de cilindro positivo a negativo', () => {
            // Caso 1: Esf +1.00, Cil +1.00, Eje 90° -> Esf +2.00, Cil -1.00, Eje 180°
            const t1 = transponerPrescripcion(1.00, 1.00, 90);
            expect(t1.esfera).toBe(2.00);
            expect(t1.cilindro).toBe(-1.00);
            expect(t1.eje).toBe(180);

            // Caso 2: Esf +2.50, Cil +1.50, Eje 45° -> Esf +4.00, Cil -1.50, Eje 135°
            const t2 = transponerPrescripcion(2.50, 1.50, 45);
            expect(t2.esfera).toBe(4.00);
            expect(t2.cilindro).toBe(-1.50);
            expect(t2.eje).toBe(135);

            // Caso 3: Esf -1.00, Cil +2.00, Eje 170° -> Esf +1.00, Cil -2.00, Eje 80°
            const t3 = transponerPrescripcion(-1.00, 2.00, 170);
            expect(t3.esfera).toBe(1.00);
            expect(t3.cilindro).toBe(-2.00);
            expect(t3.eje).toBe(80);
        });
    });

    describe('Notificaciones por WhatsApp y Comprobantes de Transferencia', () => {
        it('debe generar el enlace oficial de WhatsApp con el número 261 554 2045 en formato 5492615542045', () => {
            const url = generarLinkWhatsAppPedido({
                pedidoId: 1042,
                clienteNombre: 'Óptica Visión',
                totalArs: 154200.50,
                tipoComprobante: 'REMITO',
                comprobanteTransferencia: 'TRF-9821831'
            });

            expect(url).toContain(`https://wa.me/${WHATSAPP_EXTRARANGO_NUMERO}?text=`);
            expect(url).toContain('5492615542045');

            const decoded = decodeURIComponent(url);
            expect(decoded).toContain('#1042');
            expect(decoded).toContain('Óptica Visión');
            expect(decoded).toContain('154.200,50');
            expect(decoded).toContain('Remito');
            expect(decoded).toContain('TRF-9821831');
        });

        it('debe generar el enlace correctamente incluso si no se suministra comprobante previo', () => {
            const url = generarLinkWhatsAppPedido({
                pedidoId: 99,
                totalArs: 50000,
                tipoComprobante: 'FACTURA_A'
            });

            const decoded = decodeURIComponent(url);
            expect(decoded).toContain('#99');
            expect(decoded).toContain('Factura A');
            expect(decoded).not.toContain('N° de Transferencia / Comprobante');
        });

        it('debe extraer el número de comprobante desde las notas del cliente', () => {
            expect(extraerComprobante('[Comprobante Transferencia: TRF-123456]')).toBe('TRF-123456');
            expect(extraerComprobante('[Comprobante Transferencia:  00491823  ]')).toBe('00491823');
            expect(extraerComprobante('[Comprobante Transferencia: 981273] Por favor entregar por la tarde')).toBe('981273');
            expect(extraerComprobante('Sin comprobante aqui')).toBeNull();
            expect(extraerComprobante(null)).toBeNull();
            expect(extraerComprobante(undefined)).toBeNull();
        });
    });
});


