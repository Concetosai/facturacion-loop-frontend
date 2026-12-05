import type { ExtractedField } from '../../types/portal.ts';

export class DataNormalizer {
  static maskSensitiveDigits(val: string | null): string | null {
    if (!val) return null;
    const maskedCards = val.replace(
      /\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b/g,
      '•••• •••• •••• $4'
    );
    const maskedClabe = maskedCards.replace(
      /\b\d{14}(\d{4})\b/g,
      '••••••••••••••$1'
    );
    return maskedClabe.replace(/\b(NIP|PIN|CVV|CVC)\s*[:=]?\s*\d{3,6}\b/gi, '$1 •••');
  }

  static normalizeNumericString(val: string | null): string | null {
    if (!val) return null;
    const cleaned = val.replace(/[$,\sMXNUSD]/gi, '').trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    if (Number.isNaN(num)) return val.trim();
    return num.toFixed(2);
  }

  static parseAmount(val: string | null | undefined): number | null {
    if (val === null || val === undefined) return null;
    const cleaned = String(val).replace(/[$,\sA-Za-z]/g, '').trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }

  static normalizeRfc(val: string | null): string | null {
    if (!val) return null;
    const cleaned = val.toUpperCase().replace(/[^A-ZÑ&0-9]/g, '');
    return cleaned || null;
  }

  static normalizeDate(val: string | null): string | null {
    if (!val) return null;
    const trimmed = val.trim();
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}:\d{2}))?/);
    if (isoMatch) {
      return isoMatch[4] ? `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]} ${isoMatch[4]}` : `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
    const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{2}:\d{2}))?/);
    if (dmyMatch) {
      const dd = dmyMatch[1].padStart(2, '0');
      const mm = dmyMatch[2].padStart(2, '0');
      const yyyy = dmyMatch[3];
      return dmyMatch[4] ? `${yyyy}-${mm}-${dd} ${dmyMatch[4]}` : `${yyyy}-${mm}-${dd}`;
    }
    return trimmed;
  }

  static normalizeFields(fields: ExtractedField[]): ExtractedField[] {
    return fields.map((f) => {
      let val = this.maskSensitiveDigits(f.value);
      const k = f.key.toLowerCase();

      if (val !== null) {
        if (k.includes('rfc')) {
          val = this.normalizeRfc(val);
        } else if (
          k.includes('subtotal') ||
          k.includes('total') ||
          k.includes('iva') ||
          k.includes('ieps') ||
          k.includes('isr') ||
          k.includes('impuesto') ||
          k.includes('descuento') ||
          k.includes('propina') ||
          k.includes('cambio') ||
          k.includes('pagado') ||
          k.includes('saldo') ||
          k.includes('deposito') ||
          k.includes('retiro') ||
          k.includes('comision') ||
          k === 'importe' ||
          k === 'monto'
        ) {
          val = this.normalizeNumericString(val);
        } else if (k.includes('fecha') && !k.includes('periodo')) {
          val = this.normalizeDate(val);
        } else if (k === 'moneda') {
          const upper = val.toUpperCase();
          if (upper === 'PESOS' || upper === 'MXP' || upper === '$') val = 'MXN';
          else val = upper;
        } else if (k === 'ultimos_4_tarjeta') {
          const digits = val.replace(/\D/g, '').slice(-4);
          val = digits.length === 4 ? `•••• ${digits}` : val;
        }
      }

      return {
        ...f,
        value: val,
        originalOcrValue: f.originalOcrValue ?? val,
      };
    });
  }
}
