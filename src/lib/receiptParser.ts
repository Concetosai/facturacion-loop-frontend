import type {
  ExpenseCategory,
  ExtractedConceptItem,
  ExtractedField,
  FieldConfidence,
} from '../types/portal';
import { DocumentClassifier } from '../services/intelligence/DocumentClassifier';

/**
 * Parser determinista de comprobantes (tickets/recibos) a partir del texto crudo
 * que devuelve un motor OCR (Tesseract, Gemini, etc.).
 *
 * Reglas de integridad:
 *  - Nunca inventa datos: si un dato no es legible, se devuelve cadena vacía.
 *  - Soporta punto y coma decimal, separadores de miles y símbolos de moneda.
 *  - Normaliza fechas a `YYYY-MM-DD` sin usar `new Date(iso)` para evitar
 *    desplazamientos de día por zona horaria.
 */

export interface ParsedReceipt {
  establecimiento: string;
  razonSocial: string;
  rfc: string;
  monto: string;
  subtotal: string;
  iva: string;
  ieps: string;
  descuento: string;
  propina: string;
  cambio: string;
  montoPagado: string;
  fecha: string;
  hora: string;
  folio: string;
  concepto: string;
  descripcionDetallada: string;
  conceptos: ExtractedConceptItem[];
  categoria: ExpenseCategory['name'];
  moneda: string;
  formaPago: string;
  textoNormalizado: string;
}

const EMPTY_PARSED: ParsedReceipt = {
  establecimiento: '',
  razonSocial: '',
  rfc: '',
  monto: '',
  subtotal: '',
  iva: '',
  ieps: '',
  descuento: '',
  propina: '',
  cambio: '',
  montoPagado: '',
  fecha: '',
  hora: '',
  folio: '',
  concepto: '',
  descripcionDetallada: '',
  conceptos: [],
  categoria: 'Otros',
  moneda: 'MXN',
  formaPago: '',
  textoNormalizado: '',
};

export function normalizeOcrText(raw: string): string {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function capitalizeWords(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b([a-záéíóúñü])/g, (m) => m.toUpperCase());
}

/**
 * Convierte un monto en texto a número, tolerando:
 *  - "1,250.50" / "1.250,50" / "$1,250.50" / "37,75" / "1250.50" / "1,250"
 */
export function parseAmountValue(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).replace(/[^\d.,-]/g, '');
  if (!s) return null;
  const negative = s.trim().startsWith('-');
  s = s.replace(/-/g, '');
  if (!s) return null;

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  let normalized = s;

  if (lastComma !== -1 && lastDot !== -1) {
    const decimalSep = lastComma > lastDot ? ',' : '.';
    const thousandsSep = decimalSep === ',' ? '.' : ',';
    normalized = s.split(thousandsSep).join('');
    if (decimalSep === ',') normalized = normalized.replace(',', '.');
  } else if (lastComma !== -1) {
    const parts = s.split(',');
    if (parts.length > 2) {
      normalized = parts.join('');
    } else {
      const decimals = parts[1] ?? '';
      normalized = decimals.length === 3 ? parts.join('') : `${parts[0]}.${decimals}`;
    }
  } else if (lastDot !== -1) {
    const parts = s.split('.');
    if (parts.length > 2) {
      const decimals = parts[parts.length - 1];
      normalized =
        decimals.length === 3
          ? parts.join('')
          : `${parts.slice(0, -1).join('')}.${decimals}`;
    } else {
      const decimals = parts[1] ?? '';
      normalized = decimals.length === 3 ? parts.join('') : s;
    }
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

function formatAmountValue(num: number | null): string {
  return num !== null && Number.isFinite(num) ? num.toFixed(2) : '';
}

const SPANISH_MONTHS: Record<string, number> = (() => {
  const names: Record<number, string[]> = {
    1: ['enero', 'ene'],
    2: ['febrero', 'feb'],
    3: ['marzo', 'mar'],
    4: ['abril', 'abr'],
    5: ['mayo', 'may'],
    6: ['junio', 'jun'],
    7: ['julio', 'jul'],
    8: ['agosto', 'ago'],
    9: ['septiembre', 'setiembre', 'sept', 'sep'],
    10: ['octubre', 'oct'],
    11: ['noviembre', 'nov'],
    12: ['diciembre', 'dic'],
  };
  const map: Record<string, number> = {};
  for (const [month, aliases] of Object.entries(names)) {
    for (const alias of aliases) map[alias] = Number(month);
  }
  return map;
})();

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildIsoDate(day: number, month: number, year: number): string {
  if (!Number.isFinite(day) || !Number.isFinite(month) || !Number.isFinite(year)) return '';
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  const fullYear = year < 100 ? (year <= 69 ? 2000 + year : 1900 + year) : year;
  const check = new Date(Date.UTC(fullYear, month - 1, day));
  if (
    check.getUTCFullYear() !== fullYear ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return '';
  }
  return `${fullYear}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Normaliza cualquier fecha legible (numérica o con mes en texto) a `YYYY-MM-DD`.
 * No usa `new Date(string)` para no desplazar el día por zona horaria.
 */
export function normalizeDateToIso(raw: string | null | undefined): string {
  if (!raw) return '';
  const value = String(raw).trim();
  if (!value) return '';

  const isoMatch = value.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (isoMatch) {
    const iso = buildIsoDate(Number(isoMatch[3]), Number(isoMatch[2]), Number(isoMatch[1]));
    if (iso) return iso;
  }

  const numericMatch = value.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (numericMatch) {
    const iso = buildIsoDate(
      Number(numericMatch[1]),
      Number(numericMatch[2]),
      Number(numericMatch[3])
    );
    if (iso) return iso;
  }

  const normalized = stripAccents(value).toLowerCase();
  const textualRegex =
    /\b(\d{1,2})\s*(?:de\s+)?[-/. ]?\s*([a-z]{3,10})\s*(?:de\s+)?[-/. ]?\s*(\d{2,4})\b/gi;
  let textualMatch: RegExpExecArray | null;
  while ((textualMatch = textualRegex.exec(normalized)) !== null) {
    const month = SPANISH_MONTHS[textualMatch[2]];
    if (!month) continue;
    const iso = buildIsoDate(
      Number(textualMatch[1]),
      month,
      Number(textualMatch[3])
    );
    if (iso) return iso;
  }

  return '';
}

export function extractTime(raw: string): string {
  const match = String(raw || '').match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/);
  if (!match) return '';
  return `${pad2(Number(match[1]))}:${match[2]}`;
}

const RFC_REGEX = /\b[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}\b/;
const NIF_REGEX = /\b(?:\d{7,8}[A-Z]|[A-Z]\d{7}[A-Z0-9])\b/;
const RFC_LABEL_REGEX =
  /\b(?:R\.?[ \t]*F\.?[ \t]*C\.?|RFC|N\.?[ \t]*I\.?[ \t]*F\.?|NIF|C\.?[ \t]*I\.?[ \t]*F\.?|CIF|TAX[ \t]*ID|ID[ \t]*FISCAL)\b[ \t]*[:#]?[ \t]*([A-Z0-9Ñ& \t.\-]{6,30})/i;

export function extractFiscalId(raw: string): string {
  const text = String(raw || '').toUpperCase();
  if (!text.trim()) return '';

  const labeled = text.match(RFC_LABEL_REGEX);
  if (labeled) {
    const candidate = labeled[1].replace(/[^A-ZÑ&0-9]/g, '');
    const leadingRfc = candidate.match(/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}/);
    if (leadingRfc) return leadingRfc[0];
  }

  const rfcMatch = text.match(RFC_REGEX);
  if (rfcMatch) return rfcMatch[0];

  const nifMatch = text.replace(/[^A-Z0-9]/g, ' ').match(NIF_REGEX);
  if (nifMatch) return nifMatch[0];

  return '';
}

const ESTABLISHMENT_STRONG_LABEL_REGEX =
  /\b(?:ESTABLECIMIENTO|NOMBRE[ \t]+COMERCIAL|RAZ[OÓ]N[ \t]+SOCIAL)\b[ \t]*[:#]?[ \t]*(.+)$/i;
const ESTABLISHMENT_WEAK_LABEL_REGEX =
  /\b(?:NEGOCIO|COMERCIO|TIENDA|EMPRESA|EMISOR|PROVEEDOR)\b[ \t]*[:#][ \t]*(.+)$/i;

const NOISE_WORDS = [
  'ticket',
  'factura',
  'recibo',
  'comprobante',
  'nota',
  'cfdi',
  'cotizacion',
  'cotización',
  'presupuesto',
  'fecha',
  'hora',
  'folio',
  'no',
  'numero',
  'número',
  'num',
  'caja',
  'terminal',
  'cajero',
  'atendio',
  'atendió',
  'mesa',
  'mesero',
  'tel',
  'telefono',
  'teléfono',
  'rfc',
  'r.f.c',
  'nif',
  'cif',
  'www',
  'http',
  'correo',
  'email',
  'sucursal',
  'gracias',
  'bienvenido',
  'cliente',
  'total',
  'subtotal',
  'cambio',
  'efectivo',
  'tarjeta',
  'iva',
  'importe',
  'pago',
  'pedido',
  'orden',
  'cuenta',
  'direccion',
  'dirección',
  'calle',
  'av',
  'avenida',
  'blvd',
  'boulevard',
  'colonia',
  'col',
  'cp',
  'c.p',
  'ciudad',
  'estado',
  'mexico',
  'méxico',
  'divisa',
  'moneda',
  'autorizacion',
  'autorización',
  'operacion',
  'operación',
];

function isNoiseLine(line: string): boolean {
  const normalized = stripAccents(line).toLowerCase().trim();
  if (!normalized) return true;
  if (normalized.length < 3) return true;
  if (normalized.includes('@') || /https?:|www\./.test(normalized)) return true;
  const letters = (normalized.match(/[a-zñ]/g) || []).length;
  const digits = (normalized.match(/\d/g) || []).length;
  const nonSpace = normalized.replace(/\s/g, '').length;
  if (letters < 2) return true;
  if (nonSpace > 0 && digits / nonSpace > 0.6) return true;
  if (nonSpace > 0 && letters / nonSpace < 0.4) return true;

  const firstWord = normalized.split(/\s+/)[0] || '';
  const firstWordClean = firstWord.replace(/[^a-zñ]/g, '');
  if (NOISE_WORDS.includes(firstWordClean)) return true;

  return false;
}

function cleanEstablishedName(value: string): string {
  let candidate = value.trim();
  candidate = candidate.replace(/\s{2,}/g, ' ');
  candidate = candidate.replace(/^[\s:•.\-*|]+/, '');
  candidate = candidate.replace(/[\s:•.\-*|]+$/, '');
  if (candidate.length > 60) candidate = candidate.slice(0, 60).trim();
  return candidate;
}

export function extractEstablishment(raw: string): string {
  const lines = String(raw || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines.slice(0, 25)) {
    const labeled =
      line.match(ESTABLISHMENT_STRONG_LABEL_REGEX) ||
      line.match(ESTABLISHMENT_WEAK_LABEL_REGEX);
    if (labeled) {
      const candidate = cleanEstablishedName(labeled[1]);
      if (candidate && !isNoiseLine(candidate)) return candidate;
    }
  }

  for (const line of lines.slice(0, 25)) {
    const withoutLabel = line.includes(':') ? line.split(':').slice(1).join(':').trim() : line;
    const candidate = cleanEstablishedName(withoutLabel);
    if (!candidate) continue;
    if (isNoiseLine(candidate)) continue;
    return candidate;
  }

  return '';
}

const TOTAL_KEYWORD = /(GRAN\s+TOTAL|TOTAL\s+A\s+PAGAR|TOTAL\s+PAGADO|IMPORTE\s+TOTAL|MONTO\s+TOTAL|CANTIDAD\s+PAGADA|MONTO\s+PAGADO|TOTAL\s+COMPRA|PAGO\s+TOTAL|NETO\s+A\s+PAGAR|TOTAL|IMPORTE|PAGAR|PAGO)/i;
const NON_TOTAL_KEYWORD = /(SUBTOTAL|SUB\s*TOTAL|DESCUENTO|IVA|I\.V\.A|IMPUESTO|RETENCION|RETENCIÓN|PROPINA|CAMBIO|AHORRO|ARTICULOS|ARTÍCULOS|PIEZAS|UNIDADES)/i;
const DATE_LIKE = /\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/;

function findLastNumberInLine(line: string): number | null {
  const matches = line.match(/-?\d[\d.,]*/g);
  if (!matches || matches.length === 0) return null;
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const value = parseAmountValue(matches[i]);
    if (value !== null && value > 0) return value;
  }
  return null;
}

interface AmountCandidate {
  priority: number;
  value: number;
  index: number;
}

function findLabeledAmount(
  lines: string[],
  keyword: RegExp,
  exclude: RegExp | null
): number | null {
  const candidates: AmountCandidate[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (exclude && exclude.test(line)) continue;
    const match = line.match(keyword);
    if (!match || match.index === undefined) continue;
    const remainder = line.slice(match.index + match[0].length);
    if (DATE_LIKE.test(remainder)) continue;

    let value: number | null = null;
    const numbers = remainder.match(/-?\d[\d.,]*/g);
    if (numbers && numbers.length > 0) {
      for (let i = numbers.length - 1; i >= 0; i -= 1) {
        const candidate = parseAmountValue(numbers[i]);
        if (candidate !== null && candidate > 0) {
          value = candidate;
          break;
        }
      }
    }
    if (value === null) {
      for (let offset = 1; offset <= 2 && index + offset < lines.length; offset += 1) {
        const next = lines[index + offset];
        if (!/^[$]?\s*-?\d[\d.,]*\s*(?:mxn|usd|mn)?$/i.test(next.trim())) continue;
        const candidate = parseAmountValue(next);
        if (candidate !== null && candidate > 0) {
          value = candidate;
          break;
        }
      }
    }
    if (value === null) continue;

    let priority = 2;
    if (/GRAN\s+TOTAL|TOTAL\s+A\s+PAGAR|TOTAL\s+PAGADO|IMPORTE\s+TOTAL|MONTO\s+TOTAL|CANTIDAD\s+PAGADA|TOTAL\s+COMPRA|PAGO\s+TOTAL|NETO\s+A\s+PAGAR/i.test(line)) {
      priority = 0;
    } else if (/\bTOTAL\b/i.test(line)) {
      priority = 1;
    }
    candidates.push({ priority, value, index });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.index - a.index;
  });
  return candidates[0].value;
}

function findLabeledAmountSimple(lines: string[], keyword: RegExp): number | null {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    const match = line.match(keyword);
    if (!match || match.index === undefined) continue;
    const remainder = line.slice(match.index + match[0].length);
    if (DATE_LIKE.test(remainder)) continue;
    const value = findLastNumberInLine(remainder);
    if (value !== null) return value;
  }
  return null;
}

const ITEM_IGNORE = /(subtotal|total|iva|i\.v\.a|impuesto|descuento|propina|cambio|efectivo|tarjeta|pago|recibido|importe|gracias|rfc|fecha|hora|folio|ticket|telefono|teléfono|tel\.?|caja|cajero|autorizaci[oó]n|operaci[oó]n|banco|cuenta|domicilio|calle|colonia|col\.?|c\.?p|cp|sucursal|avenida|av\.?|blvd|www|http)/i;

function extractConceptItems(
  lines: string[],
  establishment: string
): ExtractedConceptItem[] {
  const items: ExtractedConceptItem[] = [];
  const normalizedEstablishment = normalizeFieldText(establishment);
  for (const line of lines) {
    if (items.length >= 8) break;

    const match = line.match(/^(.*?)[\s]+[$]?\s*(-?\d[\d.,]*)\s*(?:mxn|usd|mn)?$/i);
    if (!match) continue;
    const description = cleanEstablishedName(match[1]).replace(/^[-•*.\s]+/, '');
    if (!description) continue;
    if (ITEM_IGNORE.test(description)) continue;

    const letters = (description.match(/[a-zA-ZáéíóúñÁÉÍÓÚÑ]/g) || []).length;
    if (letters < 3) continue;
    const normalizedDescription = normalizeFieldText(description);
    if (!normalizedDescription) continue;
    if (
      normalizedEstablishment &&
      (normalizedDescription === normalizedEstablishment ||
        normalizedEstablishment.startsWith(`${normalizedDescription} `) ||
        normalizedDescription.startsWith(`${normalizedEstablishment} `))
    ) {
      continue;
    }
    if (isNoiseLine(description)) continue;

    const amount = parseAmountValue(match[2]);
    if (amount === null || amount <= 0) continue;
    items.push({
      descripcion: description,
      cantidad: null,
      precioUnitario: null,
      importe: amount,
    });
  }
  return items;
}

function normalizeFieldText(value: string): string {
  return stripAccents(String(value || ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const FOLIO_LABEL =
  /\b(?:FOLIO|TICKET|NO\.?\s*(?:DE\s+)?TICKET|TRANSACCI[OÓ]N|TRANSACCION|AUT\.?|AUTORIZACI[OÓ]N|AUTORIZACION|OPERACI[OÓ]N|OPERACION|REFERENCIA|REF\.?)\b\s*[:#]?\s*([A-Z0-9-]{3,})/i;

function extractFolio(raw: string): string {
  const match = String(raw || '').match(FOLIO_LABEL);
  if (!match) return '';
  const value = match[1].trim().replace(/[^A-Z0-9-]/gi, '');
  if (!value || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(value)) return '';
  return value;
}

const PAYMENT_FORM_PATTERNS: Array<[RegExp, string]> = [
  [/\b(efectivo|cash|contado)\b/i, 'Efectivo'],
  [/\b(d[eé]bito|debit)\b/i, 'Tarjeta de débito'],
  [/\b(cr[eé]dito|credit)\b/i, 'Tarjeta de crédito'],
  [/\b(tarjeta|card)\b/i, 'Tarjeta corporativa'],
  [/\b(transferencia|spei)\b/i, 'Transferencia SPEI'],
  [/\b(domiciliad)\b/i, 'Cargo domiciliado'],
];

function extractFormaPago(raw: string): string {
  for (const [pattern, value] of PAYMENT_FORM_PATTERNS) {
    if (pattern.test(raw)) return value;
  }
  return '';
}

function extractMoneda(raw: string): string {
  if (/\b(usd|us\$|d[oó]lares|dolares)\b/i.test(raw)) return 'USD';
  if (/\b(eur|€|euros)\b/i.test(raw)) return 'EUR';
  if (/\b(mxn|mn|pesos|mexicanos)\b/i.test(raw) || /\$/.test(raw)) return 'MXN';
  return 'MXN';
}

function buildConceptText(
  items: ExtractedConceptItem[],
  establishment: string
): { concepto: string; description: string } {
  const descriptions = items
    .map((item) => item.descripcion.trim())
    .filter((value) => value.length > 0);
  const description = descriptions.join(' · ');
  if (descriptions.length > 0) {
    const summary = descriptions.slice(0, 2).join(', ');
    return { concepto: summary, description };
  }
  if (establishment) {
    return { concepto: `Gasto en ${capitalizeWords(establishment)}`, description: '' };
  }
  return { concepto: '', description: '' };
}

export function parseReceiptText(rawText: string): ParsedReceipt {
  const normalizedText = normalizeOcrText(rawText);
  const lines = normalizedText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { ...EMPTY_PARSED };
  }

  const establishment = extractEstablishment(normalizedText);
  const rfc = extractFiscalId(normalizedText);

  const total = findLabeledAmount(lines, TOTAL_KEYWORD, NON_TOTAL_KEYWORD);
  const subtotal = findLabeledAmountSimple(lines, /\bSUB\s*-?\s*TOTAL\b/i);
  const iva = findLabeledAmountSimple(lines, /\bI\.?\s*V\.?\s*A\.?\b/i);
  const ieps = findLabeledAmountSimple(lines, /\bI\.?\s*E\.?\s*P\.?\s*S\.?\b/i);
  const descuento = findLabeledAmountSimple(lines, /\bDESCUENTO\b/i);
  const propina = findLabeledAmountSimple(lines, /\bPROPINA\b/i);
  const cambio = findLabeledAmountSimple(lines, /\bCAMBIO\b/i);
  const montoPagado = findLabeledAmountSimple(lines, /\b(?:MONTO\s+PAGADO|PAGADO\s+CON|RECIBIDO)\b/i);

  const dateLabeledLine =
    lines.find((line) => /\bFECHA\b/i.test(line) && normalizeDateToIso(line)) || '';
  const fecha =
    normalizeDateToIso(dateLabeledLine) ||
    lines.map((line) => normalizeDateToIso(line)).find((value) => Boolean(value)) ||
    '';

  const hora = extractTime(normalizedText);
  const folio = extractFolio(normalizedText);
  const conceptItems = extractConceptItems(lines, establishment);
  const { concepto, description } = buildConceptText(conceptItems, establishment);
  const categoria =
    DocumentClassifier.suggestExpenseCategory(
      'Ticket de compra',
      buildFieldsForClassification(rfc, total, fecha, establishment),
      conceptItems,
      normalizedText
    ) || 'Otros';

  return {
    establecimiento: establishment,
    razonSocial: establishment,
    rfc,
    monto: formatAmountValue(total),
    subtotal: formatAmountValue(subtotal),
    iva: formatAmountValue(iva),
    ieps: formatAmountValue(ieps),
    descuento: formatAmountValue(descuento),
    propina: formatAmountValue(propina),
    cambio: formatAmountValue(cambio),
    montoPagado: formatAmountValue(montoPagado),
    fecha,
    hora,
    folio,
    concepto,
    descripcionDetallada: description,
    conceptos: conceptItems,
    categoria,
    moneda: extractMoneda(normalizedText),
    formaPago: extractFormaPago(normalizedText),
    textoNormalizado: normalizedText,
  };
}

function buildFieldsForClassification(
  rfc: string,
  total: number | null,
  fecha: string,
  establishment: string
): ExtractedField[] {
  const fields: ExtractedField[] = [];
  if (rfc) {
    fields.push({
      key: 'emisor_rfc',
      label: 'RFC emisor',
      value: rfc,
      confidence: 'media',
      section: 'emisor_receptor',
    });
  }
  if (total !== null) {
    fields.push({
      key: 'total',
      label: 'Total',
      value: total.toFixed(2),
      confidence: 'media',
      section: 'importes',
    });
  }
  if (fecha) {
    fields.push({
      key: 'fecha',
      label: 'Fecha',
      value: fecha,
      confidence: 'media',
      section: 'identificacion',
    });
  }
  if (establishment) {
    fields.push({
      key: 'establecimiento',
      label: 'Establecimiento',
      value: establishment,
      confidence: 'media',
      section: 'emisor_receptor',
    });
  }
  return fields;
}

/**
 * Construye la lista de `ExtractedField` a partir del parser, reutilizable por
 * los adaptadores que necesitan el formato de `DocumentExtractionResult`.
 */
export function parsedToExtractedFields(parsed: ParsedReceipt): ExtractedField[] {
  const fields: ExtractedField[] = [];
  const push = (
    key: string,
    label: string,
    value: string,
    section: ExtractedField['section'],
    confidence: FieldConfidence = 'media'
  ) => {
    if (!value) return;
    fields.push({
      key,
      label,
      value,
      confidence,
      confidenceScore: confidence === 'alta' ? 0.9 : confidence === 'media' ? 0.7 : 0.45,
      section,
      originalOcrValue: value,
    });
  };

  push('establecimiento', 'Establecimiento', parsed.establecimiento, 'emisor_receptor');
  push('emisor_nombre', 'Razón social', parsed.razonSocial, 'emisor_receptor');
  push('emisor_rfc', 'RFC emisor', parsed.rfc, 'emisor_receptor', 'alta');
  push('fecha', 'Fecha de emisión', parsed.fecha, 'identificacion');
  push('hora', 'Hora', parsed.hora, 'identificacion');
  push('numero_ticket', 'Folio', parsed.folio, 'identificacion');
  push('concepto', 'Concepto', parsed.concepto, 'identificacion');
  push('descripcion_detallada', 'Descripción', parsed.descripcionDetallada, 'identificacion');
  push('subtotal', 'Subtotal', parsed.subtotal, 'importes');
  push('iva_trasladado', 'IVA', parsed.iva, 'importes');
  push('ieps', 'IEPS', parsed.ieps, 'importes');
  push('descuento', 'Descuento', parsed.descuento, 'importes');
  push('propina', 'Propina', parsed.propina, 'importes');
  push('total', 'Total', parsed.monto, 'importes', 'alta');
  push('monto_pagado', 'Monto pagado', parsed.montoPagado, 'importes');
  push('cambio', 'Cambio', parsed.cambio, 'importes');
  push('moneda', 'Moneda', parsed.moneda, 'importes');
  push('forma_pago', 'Forma de pago', parsed.formaPago, 'adicional');
  return fields;
}

export function logOcrDebug(label: string, payload: unknown): void {
  try {
    const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
    const force =
      typeof window !== 'undefined' &&
      window.localStorage?.getItem('facturacionloop_debug_ocr') === '1';
    if (env?.DEV || force) {
      // eslint-disable-next-line no-console
      console.log(`[OCR] ${label}`, payload);
    }
  } catch {
    // Depuración opcional: nunca debe romper el flujo.
  }
}
