import type {
  ArithmeticCheck,
  BankStatementMovement,
  ExtractedConceptItem,
  ExtractedField,
  RecognizedDocumentType,
} from '../../types/portal.ts';
import { DataNormalizer } from './DataNormalizer.ts';

export interface DataValidationReport {
  arithmeticChecks: ArithmeticCheck[];
  missingCriticalFields: string[];
  formatWarnings: string[];
}

const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class DataValidator {
  static validate(
    recognizedType: RecognizedDocumentType,
    fields: ExtractedField[],
    conceptos: ExtractedConceptItem[],
    movimientos: BankStatementMovement[]
  ): DataValidationReport {
    const getVal = (key: string) =>
      fields.find((f) => f.key.toLowerCase() === key.toLowerCase())?.value ?? null;

    const arithmeticChecks: ArithmeticCheck[] = [];
    const missingCriticalFields: string[] = [];
    const formatWarnings: string[] = [];

    const subtotal = DataNormalizer.parseAmount(getVal('subtotal'));
    const descuento = DataNormalizer.parseAmount(getVal('descuento')) ?? 0;
    const ivaTrasladado =
      DataNormalizer.parseAmount(getVal('iva_trasladado')) ??
      DataNormalizer.parseAmount(getVal('impuestos')) ??
      0;
    const otrosImpuestos = DataNormalizer.parseAmount(getVal('otros_impuestos')) ?? 0;
    const ivaRet = DataNormalizer.parseAmount(getVal('iva_retenido')) ?? 0;
    const isrRet = DataNormalizer.parseAmount(getVal('isr_retenido')) ?? 0;
    const total = DataNormalizer.parseAmount(getVal('total') ?? getVal('importe') ?? getVal('monto'));

    // 1. Subtotal + taxes - discount - retentions == total
    if (subtotal !== null && total !== null) {
      const expected = Number(
        (subtotal - descuento + ivaTrasladado + otrosImpuestos - ivaRet - isrRet).toFixed(2)
      );
      const diff = Math.abs(expected - total);
      const passed = diff <= 1.0;
      arithmeticChecks.push({
        id: 'check_subtotal_total',
        passed,
        expectedValue: expected,
        reportedValue: total,
        message: passed
          ? `Cuadre aritmético verificado: Subtotal + impuestos - retenciones coincide con el total ($${total.toFixed(2)}).`
          : `Posible inconsistencia aritmética: el cálculo esperado da $${expected.toFixed(2)}, pero el documento reporta $${total.toFixed(2)} (diferencia de $${diff.toFixed(2)}).`,
      });
    }

    // 2. Sum of concepts vs subtotal
    if (conceptos.length > 0 && subtotal !== null) {
      const sumConceptos = conceptos.reduce((acc, c) => acc + (c.importe || 0), 0);
      if (sumConceptos > 0) {
        const diff = Math.abs(sumConceptos - subtotal);
        const passed = diff <= 1.5;
        arithmeticChecks.push({
          id: 'check_conceptos_subtotal',
          passed,
          expectedValue: Number(sumConceptos.toFixed(2)),
          reportedValue: subtotal,
          message: passed
            ? `La suma de ${conceptos.length} concepto(s) coincide con el subtotal ($${subtotal.toFixed(2)}).`
            : `La suma de conceptos ($${sumConceptos.toFixed(2)}) difiere del subtotal reportado ($${subtotal.toFixed(2)}).`,
        });
      }
    }

    // 3. Bank statement balance consistency
    if (recognizedType === 'Estado de cuenta') {
      const saldoInicial = DataNormalizer.parseAmount(getVal('saldo_inicial'));
      const depositos = DataNormalizer.parseAmount(getVal('total_depositos'));
      const retiros = DataNormalizer.parseAmount(getVal('total_retiros'));
      const comisiones = DataNormalizer.parseAmount(getVal('comisiones')) ?? 0;
      const saldoFinal = DataNormalizer.parseAmount(getVal('saldo_final'));

      if (
        saldoInicial !== null &&
        depositos !== null &&
        retiros !== null &&
        saldoFinal !== null
      ) {
        const expectedFinal = Number(
          (saldoInicial + depositos - retiros - comisiones).toFixed(2)
        );
        const diff = Math.abs(expectedFinal - saldoFinal);
        const passed = diff <= 1.5;
        arithmeticChecks.push({
          id: 'check_bank_balance',
          passed,
          expectedValue: expectedFinal,
          reportedValue: saldoFinal,
          message: passed
            ? `Cuadre de estado de cuenta verificado: Saldo final ($${saldoFinal.toFixed(2)}) consistente.`
            : `Diferencia en saldo del estado de cuenta: calculado $${expectedFinal.toFixed(2)} vs reportado $${saldoFinal.toFixed(2)}.`,
        });
      }

      if (movimientos.length === 0) {
        missingCriticalFields.push('Movimientos individuales del periodo');
      }
    }

    // 4. Format checks (RFC & UUID)
    const emisorRfc = getVal('emisor_rfc') ?? getVal('rfc');
    if (emisorRfc && !RFC_REGEX.test(emisorRfc)) {
      formatWarnings.push(`El RFC "${emisorRfc}" no cumple el patrón estándar del SAT (12-13 caracteres).`);
    }

    const uuid = getVal('uuid');
    if (uuid && !UUID_REGEX.test(uuid)) {
      formatWarnings.push(`El UUID "${uuid}" no tiene estructura estándar de 36 caracteres.`);
    }

    // 5. Missing critical fields by document type
    const requireField = (keys: string[], label: string) => {
      const hasAny = keys.some((k) => {
        const v = getVal(k);
        return v !== null && v !== '';
      });
      if (!hasAny) missingCriticalFields.push(label);
    };

    if (recognizedType === 'CFDI' || recognizedType === 'Factura de compra' || recognizedType === 'Nota de crédito') {
      requireField(['emisor_rfc'], 'RFC del emisor');
      requireField(['total'], 'Importe total');
      requireField(['fecha_emision', 'fecha'], 'Fecha de emisión');
      if (recognizedType === 'CFDI') requireField(['uuid'], 'UUID fiscal');
    } else if (recognizedType === 'Ticket de compra' || recognizedType === 'Nota de venta') {
      requireField(['emisor_nombre', 'establecimiento', 'proveedor'], 'Nombre del establecimiento');
      requireField(['total', 'importe'], 'Total del ticket');
      requireField(['fecha', 'fecha_emision'], 'Fecha');
    } else if (recognizedType === 'Comprobante bancario') {
      requireField(['banco'], 'Institución bancaria');
      requireField(['importe', 'total', 'monto'], 'Importe transferido');
      requireField(['referencia', 'clave_rastreo'], 'Referencia o clave de rastreo');
      requireField(['fecha', 'fecha_emision'], 'Fecha de operación');
    } else if (recognizedType === 'Recibo de servicio') {
      requireField(['emisor_nombre', 'proveedor'], 'Proveedor del servicio');
      requireField(['numero_servicio', 'contrato', 'referencia'], 'Número de servicio / referencia');
      requireField(['total', 'importe'], 'Total a pagar');
    } else if (recognizedType === 'Recibo de pago') {
      requireField(['importe', 'monto', 'total'], 'Importe pagado');
      requireField(['fecha', 'fecha_emision'], 'Fecha de pago');
    }

    return {
      arithmeticChecks,
      missingCriticalFields,
      formatWarnings,
    };
  }
}
