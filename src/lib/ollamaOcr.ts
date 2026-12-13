import { createEmptyExpenseDraft, type ExpenseOcrAnalysisResult } from '../services/expenseOcrProvider';
import { apiRequest } from './apiClient';
import { DataValidator } from '../services/intelligence/DataValidator';
import {
  logOcrDebug,
  normalizeDateToIso,
  parseReceiptText,
  parsedToExtractedFields,
} from './receiptParser';
import type {
  DocumentExtractionResult,
  ExpenseFieldConfidenceMeta,
  FieldConfidence,
} from '../types/portal';

interface LegacyOcrResponse {
  text?: string;
  parsed?: {
    concepto?: string;
    montoTotal?: number;
    fecha?: string;
    rfc?: string;
    categoria?: string;
  } | null;
}

function fnv1a(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * OCR para imágenes usando el endpoint `/ocr` (Tesseract en el backend).
 *
 * El backend histórico devolvía un `parsed` muy limitado (y con RFC fijo
 * "NO DISPONIBLE"). Aquí se usa el `text` crudo y el parser robusto local,
 * dejando el `parsed` del backend solo como respaldo validado.
 */
export async function analyzeReceiptWithOllama(
  base64Image: string
): Promise<ExpenseOcrAnalysisResult> {
  const data = await apiRequest<LegacyOcrResponse>('/ocr', {
    method: 'POST',
    auth: false,
    body: { image: base64Image },
  });

  const rawText = typeof data?.text === 'string' ? data.text : '';
  logOcrDebug('rawText (Tesseract /ocr)', rawText);

  if (!rawText.trim()) {
    throw new Error(
      'El motor OCR no devolvió texto legible. La imagen puede estar borrosa, rotada o el servicio OCR no está disponible.'
    );
  }

  const parsed = parseReceiptText(rawText);
  const backend = data?.parsed ?? {};

  // Respaldo validado con el parser legado del backend (solo si falta el dato).
  if (!parsed.monto) {
    const backendAmount = Number(backend.montoTotal);
    if (Number.isFinite(backendAmount) && backendAmount > 0) {
      parsed.monto = backendAmount.toFixed(2);
    }
  }
  if (!parsed.fecha) {
    const backendDate = normalizeDateToIso(String(backend.fecha ?? ''));
    if (backendDate) parsed.fecha = backendDate;
  }
  if (!parsed.rfc) {
    const backendRfc = String(backend.rfc ?? '').trim().toUpperCase();
    if (backendRfc && backendRfc !== 'NO DISPONIBLE' && /^[A-ZÑ&0-9]{8,13}$/.test(backendRfc)) {
      parsed.rfc = backendRfc;
    }
  }

  logOcrDebug('parsed (parser robusto)', parsed);

  const fields = parsedToExtractedFields(parsed);
  const validation = DataValidator.validate('Ticket de compra', fields, parsed.conceptos, []);

  const coreFound = [
    parsed.monto,
    parsed.fecha,
    parsed.establecimiento,
    parsed.rfc,
    parsed.concepto,
  ].filter((value) => Boolean(value && value.trim())).length;
  const overallConfidence: FieldConfidence =
    coreFound >= 4 ? 'alta' : coreFound >= 2 ? 'media' : coreFound >= 1 ? 'baja' : 'no_identificado';
  const overallConfidenceScore = Number((coreFound / 5).toFixed(2));

  const draft = {
    ...createEmptyExpenseDraft(),
    concepto: parsed.concepto,
    descripcionDetallada: parsed.descripcionDetallada,
    monto: parsed.monto,
    fecha: parsed.fecha,
    hora: parsed.hora,
    folioTicket: parsed.folio,
    proveedor: parsed.establecimiento,
    razonSocialEmisor: parsed.razonSocial,
    rfcEmisor: parsed.rfc,
    subtotal: parsed.subtotal,
    iva: parsed.iva,
    ieps: parsed.ieps,
    descuento: parsed.descuento,
    propina: parsed.propina,
    cambio: parsed.cambio,
    montoPagado: parsed.montoPagado,
    moneda: parsed.moneda || 'MXN',
    formaPago: parsed.formaPago || 'Por definir',
    categoria: parsed.categoria,
    categoriaSugeridaOcr: parsed.categoria,
    conceptosDetalle: parsed.conceptos,
  };

  const fieldConfidences: Record<string, ExpenseFieldConfidenceMeta> = {};
  const setConfidence = (
    key: string,
    value: string,
    confidence: FieldConfidence,
    score: number
  ) => {
    if (!value || !value.trim()) return;
    fieldConfidences[key] = { confidence, score, originalValue: value };
  };
  setConfidence('concepto', parsed.concepto, 'media', 0.7);
  setConfidence('descripcionDetallada', parsed.descripcionDetallada, 'media', 0.65);
  setConfidence('monto', parsed.monto, parsed.monto ? 'alta' : 'no_identificado', 0.9);
  setConfidence('fecha', parsed.fecha, 'media', 0.7);
  setConfidence('hora', parsed.hora, 'media', 0.6);
  setConfidence('folioTicket', parsed.folio, 'media', 0.6);
  setConfidence('proveedor', parsed.establecimiento, 'media', 0.65);
  setConfidence('razonSocialEmisor', parsed.razonSocial, 'media', 0.6);
  setConfidence('rfcEmisor', parsed.rfc, 'alta', 0.9);
  setConfidence('subtotal', parsed.subtotal, 'media', 0.7);
  setConfidence('iva', parsed.iva, 'media', 0.7);
  setConfidence('ieps', parsed.ieps, 'baja', 0.5);
  setConfidence('descuento', parsed.descuento, 'media', 0.6);
  setConfidence('propina', parsed.propina, 'media', 0.6);
  setConfidence('cambio', parsed.cambio, 'media', 0.6);
  setConfidence('montoPagado', parsed.montoPagado, 'media', 0.6);
  setConfidence('moneda', parsed.moneda, 'media', 0.6);
  setConfidence('formaPago', parsed.formaPago, 'media', 0.6);

  const warnings = new Set<string>();
  warnings.add(
    'Datos extraídos con OCR (Tesseract). Verifica el monto, la fecha y el RFC contra el comprobante original.'
  );
  if (!parsed.monto) warnings.add('No se detectó un monto total legible en el comprobante.');
  if (!parsed.fecha) warnings.add('No se detectó una fecha de emisión legible en el comprobante.');
  if (!parsed.rfc) warnings.add('No se detectó un RFC/NIF legible en el comprobante.');
  for (const warning of validation.formatWarnings) warnings.add(warning);
  for (const missing of validation.missingCriticalFields) {
    warnings.add(`Falta detectar: ${missing}.`);
  }

  const fileHash = `tesseract-${fnv1a(rawText)}`;

  const extraction: DocumentExtractionResult = {
    engine: 'tesseract-ocr',
    recognizedType: 'Ticket de compra',
    suggestedPortalCategory: 'Tickets de compra',
    categoryMismatch: false,
    overallConfidence,
    overallConfidenceScore,
    fileHash,
    textoOcrCompleto: rawText,
    fields,
    conceptos: parsed.conceptos,
    movimientosBancarios: [],
    fiscalIntelligence: {
      esCfdi: false,
      estadoValidacionSat: 'No aplica (no es CFDI)',
      notaFiscal:
        'Texto extraído con OCR local (Tesseract). Un ticket no sustituye a un CFDI timbrado para deducción fiscal.',
      advertencias: Array.from(warnings),
    },
    processedAt: new Date().toISOString(),
  };

  return {
    draft,
    fieldConfidences,
    overallConfidence,
    overallConfidenceScore,
    arithmeticChecks: validation.arithmeticChecks,
    warnings: Array.from(warnings),
    fileHash,
    extraction,
  };
}
