# Auditoría Técnica de Rangos - ExtraRango

Este documento detalla los rangos de esfera y límites de suma (Potencia Meridional) de una **muestra de 20 productos** del catálogo (no del catálogo completo).

| Producto | Esfera Desde | Esfera Hasta | Cilindro Hasta | Suma Máx (+) | Suma Máx (-) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Orgánico Blanco 1.50 CR-39 | -4.00 | +4.00 | 2.00 | +4.25 | -4.25 |
| Orgánico Blanco Rango Extendido | -6.00 | +6.00 | 4.00 | +6.25 | -6.25 |
| Orgánico Stock con Antirreflex | -4.00 | +4.00 | 2.00 | +4.00 | -4.00 |
| Maxifoto con Antirreflex | -4.00 | +4.00 | 2.00 | +4.00 | -4.00 |
| Maxifoto AR Rango Extendido | -6.00 | +6.00 | 4.00 | +6.00 | -6.00 |
| Policarbonato Blanco | -4.00 | +4.00 | 2.00 | +4.00 | -4.00 |
| Policarbonato con Antirreflex | -4.00 | +4.00 | 2.00 | +4.00 | -4.00 |
| Policarbonato Maxifoto | -4.00 | +4.00 | 2.00 | +4.00 | -4.00 |
| Lámina Polarizado Neutro | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| Laboratorio Digital Orgánico 1.50 | -10.00 | +10.00 | 4.00 | +10.00 | -10.00 |
| Laboratorio Digital 1.56 Blue Cut | -14.00 | +6.00 | 4.00 | +6.00 | -14.00 |
| Laboratorio Digital Policarbonato | -15.00 | +8.00 | 4.00 | +8.00 | -15.00 |
| Laboratorio Digital High Index 1.67 | -17.00 | +8.00 | 4.00 | +8.00 | -17.00 |
| Laboratorio Digital Extra High Index 1.74 | -14.00 | +6.00 | 4.00 | +6.00 | -14.00 |
| Bifocal Kriptock Digital 1.50 Blanco | -5.00 | +4.50 | 4.00 | +4.00 | -5.00 |
| Bifocal Kriptock Digital 1.50 Maxifoto | -12.00 | +10.00 | 6.00 | +10.00 | -12.00 |
| Multifocal ViXion START 1.50 | -8.00 | +6.00 | 4.00 | +6.00 | -8.00 |
| Multifocal ViXion START 1.56 Blue | -8.00 | +6.00 | 4.00 | +6.00 | -8.00 |
| Multifocal ViXion DigiLIFE 1.50 | -12.00 | +8.00 | 6.00 | +8.00 | -12.00 |
| Multifocal ViXion ID 1.50 | -7.00 | +6.00 | 6.00 | +6.00 | -7.00 |

*(Nota: la tabla es una muestra de 20 productos. El motor aplica las validaciones a cada producto según sus límites en la BD).*

## Reglas de Validación Aplicadas (`lib/optical-engine.ts`):
1. **Esfera Individual**: Si `esfera < esfera_desde` o `esfera > esfera_hasta` -> BLOQUEAR. Sin tolerancia.
2. **Cilindro Individual**: Si `abs(cilindro) > abs(cilindro_hasta) + 0.001` -> BLOQUEAR.
3. **Potencia Meridional**: Si `(esfera + cilindro) > suma_max_pos + 0.001` o `(esfera + cilindro) < suma_max_neg - 0.001` -> BLOQUEAR.
   - Si `suma_max_pos` es `null`, se usa `esfera_hasta` como límite máximo.
   - Si `suma_max_neg` es `null`, se usa `esfera_desde` como límite mínimo.

## Límites nulos

Si un límite es `null` y no hay respaldo, la validación de ese límite **no se aplica** y la receta se acepta:
- `esfera_desde` / `esfera_hasta` nulos: no se valida ese lado de la esfera.
- `cilindro_hasta` nulo: no se valida el cilindro.
- `suma_max_pos` y `esfera_hasta` nulos (o `suma_max_neg` y `esfera_desde` nulos): no se valida la suma de ese lado.

Esto es el comportamiento actual, no un bloqueo por defecto. Ver `docs/AUDITORIA_2026-11.md` (límites null aceptan cualquier receta).

---
Generado el 10/04/2026 para revisión de Pablo.
