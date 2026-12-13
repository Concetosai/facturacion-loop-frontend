import type {
  ArithmeticCheck,
  DocumentExtractionResult,
  ExpenseCategory,
  ExpenseFieldConfidenceMeta,
  ExpenseRecord,
  ExtractedConceptItem,
  ExtractedField,
  FieldConfidence,
} from '../types/portal';
import { portalApi } from '../lib/api';
import { logOcrDebug, parseAmountValue, parseReceiptText } from '../lib/receiptParser';
import { DocumentClassifier } from './intelligence/DocumentClassifier';

export const EXPENSE_OCR_STAGES = [
  'Analizando comprobante...',
  'Identificando establecimiento...',
  'Leyendo folio y fecha...',
  'Extrayendo conceptos...',
  'Calculando importes...',
  'Identificando forma de pago...',
  'Clasificando gasto...',
  'Preparando formulario...',
] as const;

export interface ExpenseAutoFillDraft {
  tipoComprobante: string;
  concepto: string;
  descripcionDetallada: string;
  tipoOperacion: string;
  folioTicket: string;
  numeroOperacion: string;
  numeroAutorizacion: string;
  referenciaPago: string;
  cajaTerminal: string;
  proveedor: string;
  razonSocialEmisor: string;
  rfcEmisor: string;
  sucursal: string;
  domicilio: string;
  calle: string;
  colonia: string;
  ciudad: string;
  municipio: string;
  estado: string;
  codigoPostal: string;
  telefonoEmisor: string;
  fecha: string;
  hora: string;
  fechaPago: string;
  fechaVencimiento: string;
  moneda: string;
  formaPago: string;
  metodoPago: string;
  bancoInstitucion: string;
  ultimos4Tarjeta: string;
  subtotal: string;
  iva: string;
  ieps: string;
  otrosImpuestos: string;
  retenciones: string;
  impuestosIdentificados: string;
  descuento: string;
  propina: string;
  monto: string;
  montoPagado: string;
  cambio: string;
  esCfdi: boolean;
  uuid: string;
  serie: string;
  folioFiscal: string;
  emisorRegimen: string;
  receptorRfc: string;
  receptorNombre: string;
  usoCfdi: string;
  empleadoCajero: string;
  mesa: string;
  referenciasComerciales: string;
  observacionesImpresas: string;
  categoria: ExpenseCategory['name'];
  categoriaSugeridaOcr: ExpenseCategory['name'];
  conceptosDetalle: ExtractedConceptItem[];
}

export interface ExpenseOcrAnalysisResult {
  draft: ExpenseAutoFillDraft;
  fieldConfidences: Record<string, ExpenseFieldConfidenceMeta>;
  overallConfidence: FieldConfidence;
  overallConfidenceScore?: number;
  arithmeticChecks: ArithmeticCheck[];
  warnings: string[];
  fileHash?: string;
  extraction: DocumentExtractionResult;
}

export interface ExpenseOcrProvider {
  readonly id: string;
  analyzeReceipt(
    input: {
      nombreArchivo: string;
      mimeType: string;
      base64Data: string;
      xmlText?: string;
    },
    onStage?: (stageIndex: number, stageLabel: string) => void
  ): Promise<ExpenseOcrAnalysisResult>;
}

const VALID_EXPENSE_FORMS = [
  'Tarjeta corporativa',
  'Tarjeta de crédito',
  'Tarjeta de débito',
  'Transferencia SPEI',
  'Cargo domiciliado',
  'Efectivo',
  'Efectivo caja chica',
  'Por definir',
];

function normalizePaymentForm(raw: string | null): string {
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (/efectivo|cash|01\b/.test(lower)) return 'Efectivo';
  if (/d[eé]bito|28\b/.test(lower)) return 'Tarjeta de débito';
  if (/cr[eé]dito|04\b|tarjeta/.test(lower)) return 'Tarjeta corporativa';
  if (/transferencia|spei|03\b/.test(lower)) return 'Transferencia SPEI';
  if (/domiciliad/.test(lower)) return 'Cargo domiciliado';
  const exact = VALID_EXPENSE_FORMS.find((v) => v.toLowerCase() === lower);
  return exact || raw;
}

function normalizeFieldKey(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function getField(fields: ExtractedField[], keys: string[]): ExtractedField | undefined {
  for (const key of keys) {
    const target = normalizeFieldKey(key);
    const found = fields.find(
      (f) =>
        normalizeFieldKey(f.key) === target &&
        f.value !== null &&
        f.value !== undefined &&
        String(f.value).trim() !== ''
    );
    if (found) return found;
  }
  return undefined;
}

function getVal(fields: ExtractedField[], keys: string[]): string {
  return getField(fields, keys)?.value?.trim() || '';
}

function parseIsoDateOnly(raw: string): string {
  if (!raw) return '';
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : raw;
}

function extractTimeOnly(raw: string): string {
  if (!raw) return '';
  const m = raw.match(/(\d{2}:\d{2})/);
  return m ? m[1] : '';
}

export function mapExtractionToExpenseSuggestion(
  extraction: DocumentExtractionResult
): ExpenseOcrAnalysisResult {
  const fields = extraction.fields || [];
  const conceptos = extraction.conceptos || [];

  const suggestedCat =
    extraction.assistant?.suggestedExpenseCategory ||
    DocumentClassifier.suggestExpenseCategory(
      extraction.recognizedType,
      fields,
      conceptos,
      extraction.textoOcrCompleto
    ) ||
    'Otros';

  const proveedor = getVal(fields, [
    'establecimiento',
    'emisor_nombre',
    'proveedor',
    'beneficiario',
    'quien_recibe',
    'nombre_comercial',
    'razon_social',
  ]);
  const razonSocialEmisor = getVal(fields, [
    'emisor_nombre',
    'razon_social',
    'establecimiento',
    'proveedor',
  ]);
  const mainConceptFromItems =
    conceptos.length > 0
      ? conceptos
          .slice(0, 2)
          .map((c) => c.descripcion)
          .join(', ')
      : '';
  const concepto =
    getVal(fields, ['concepto', 'descripcion_concepto', 'detalle']) ||
    mainConceptFromItems ||
    (proveedor ? `Gasto en ${proveedor}` : '');

  const rawDate = getVal(fields, ['fecha_emision', 'fechaEmision', 'fecha', 'fecha_pago']);
  const rawHora = getVal(fields, ['hora']) || extractTimeOnly(rawDate);

  const ivaVal = getVal(fields, ['iva_trasladado', 'impuestos']);
  const iepsVal = getVal(fields, ['ieps']);
  const otrosImpVal = getVal(fields, ['otros_impuestos']);
  const ivaRet = Number(getVal(fields, ['iva_retenido']) || '0');
  const isrRet = Number(getVal(fields, ['isr_retenido']) || '0');
  const totalRet = ivaRet + isrRet;

  const totalImpuestosSum =
    (Number(ivaVal || '0') || 0) +
    (Number(iepsVal || '0') || 0) +
    (Number(otrosImpVal || '0') || 0);

  const draft: ExpenseAutoFillDraft = {
    tipoComprobante: getVal(fields, ['tipo_comprobante']) || extraction.recognizedType,
    concepto,
    descripcionDetallada:
      getVal(fields, ['descripcion_detallada']) ||
      conceptos.map((c) => c.descripcion).join(' · '),
    tipoOperacion: getVal(fields, ['tipo_operacion']),
    folioTicket: getVal(fields, ['numero_ticket', 'ticket', 'folio', 'numero_servicio', 'contrato']),
    numeroOperacion: getVal(fields, ['numero_operacion']),
    numeroAutorizacion: getVal(fields, ['numero_autorizacion']),
    referenciaPago: getVal(fields, ['referencia', 'clave_rastreo']),
    cajaTerminal: getVal(fields, ['caja_terminal']),
    proveedor,
    razonSocialEmisor: razonSocialEmisor || proveedor,
    rfcEmisor: (getVal(fields, ['emisor_rfc', 'rfcEmisor', 'rfc_emisor', 'rfc']) || '').toUpperCase(),
    sucursal: getVal(fields, ['sucursal']),
    domicilio: getVal(fields, ['domicilio']),
    calle: getVal(fields, ['calle']),
    colonia: getVal(fields, ['colonia']),
    ciudad: getVal(fields, ['ciudad']),
    municipio: getVal(fields, ['municipio']),
    estado: getVal(fields, ['estado']),
    codigoPostal: getVal(fields, ['cp_fiscal']),
    telefonoEmisor: getVal(fields, ['telefono']),
    fecha: parseIsoDateOnly(rawDate),
    hora: rawHora,
    fechaPago: parseIsoDateOnly(getVal(fields, ['fecha_pago'])),
    fechaVencimiento: parseIsoDateOnly(getVal(fields, ['fecha_limite_pago'])),
    moneda:
      getVal(fields, ['moneda']) ||
      (getVal(fields, ['total', 'montoTotal', 'monto_total', 'importe', 'monto']) ? 'MXN' : ''),
    formaPago: normalizePaymentForm(getVal(fields, ['forma_pago'])),
    metodoPago: getVal(fields, ['metodo_pago']),
    bancoInstitucion: getVal(fields, ['banco', 'institucion']),
    ultimos4Tarjeta: getVal(fields, ['ultimos_4_tarjeta', 'cuenta_origen']),
    subtotal: getVal(fields, ['subtotal']),
    iva: ivaVal,
    ieps: iepsVal,
    otrosImpuestos: otrosImpVal,
    retenciones: totalRet > 0 ? totalRet.toFixed(2) : '',
    impuestosIdentificados: totalImpuestosSum > 0 ? totalImpuestosSum.toFixed(2) : '',
    descuento: getVal(fields, ['descuento']),
    propina: getVal(fields, ['propina']),
    monto: getVal(fields, ['total', 'montoTotal', 'monto_total', 'importe', 'monto']),
    montoPagado: getVal(fields, ['monto_pagado']),
    cambio: getVal(fields, ['cambio']),
    esCfdi: extraction.fiscalIntelligence.esCfdi,
    uuid: (getVal(fields, ['uuid']) || '').toUpperCase(),
    serie: getVal(fields, ['serie']),
    folioFiscal: getVal(fields, ['folio']),
    emisorRegimen: getVal(fields, ['emisor_regimen']),
    receptorRfc: (getVal(fields, ['receptor_rfc']) || '').toUpperCase(),
    receptorNombre: getVal(fields, ['receptor_nombre']),
    usoCfdi: getVal(fields, ['uso_cfdi']),
    empleadoCajero: getVal(fields, ['empleado_cajero']),
    mesa: getVal(fields, ['mesa']),
    referenciasComerciales: getVal(fields, ['referencias_comerciales']),
    observacionesImpresas: getVal(fields, ['observaciones_impresas']),
    categoria: suggestedCat,
    categoriaSugeridaOcr: suggestedCat,
    conceptosDetalle: conceptos,
  };

  // Respaldo determinista: si el extractor estructurado dejó campos vacíos,
  // se reinterpreta el texto OCR crudo para completar lo que sí es legible.
  // Si no hay texto OCR crudo, no inventamos datos: los campos se mantienen con
  // lo extraído por el estructurado o quedan vacíos, y registramos diagnóstico.
  const ocrText = String(extraction.textoOcrCompleto || '').trim();
  if (ocrText) {
    const robust = parseReceiptText(ocrText);
    logOcrDebug('extraction.textoOcrCompleto (pipeline)', ocrText);
    logOcrDebug('parsed robusto (pipeline)', robust);

    const fill = (current: string, fallback: string): string =>
      current && current.trim() ? current : fallback || '';

    draft.proveedor = fill(draft.proveedor, robust.establecimiento);
    draft.razonSocialEmisor = fill(
      draft.razonSocialEmisor,
      robust.razonSocial || robust.establecimiento
    );
    draft.rfcEmisor = fill(draft.rfcEmisor, robust.rfc).toUpperCase();
    draft.monto = fill(draft.monto, robust.monto);
    draft.fecha = fill(draft.fecha, robust.fecha);
    draft.hora = fill(draft.hora, robust.hora);
    draft.folioTicket = fill(draft.folioTicket, robust.folio);
    draft.concepto = fill(draft.concepto, robust.concepto);
    draft.descripcionDetallada = fill(draft.descripcionDetallada, robust.descripcionDetallada);
    draft.subtotal = fill(draft.subtotal, robust.subtotal);
    draft.iva = fill(draft.iva, robust.iva);
    draft.ieps = fill(draft.ieps, robust.ieps);
    draft.descuento = fill(draft.descuento, robust.descuento);
    draft.propina = fill(draft.propina, robust.propina);
    draft.cambio = fill(draft.cambio, robust.cambio);
    draft.montoPagado = fill(draft.montoPagado, robust.montoPagado);
    draft.moneda = fill(draft.moneda, robust.moneda);
    draft.formaPago = fill(draft.formaPago, robust.formaPago);

    if (robust.concepto && (!draft.concepto || /^Gasto en /i.test(draft.concepto))) {
      draft.concepto = robust.concepto;
    }

    const impuestoSum = [draft.iva, draft.ieps, draft.otrosImpuestos]
      .map((value) => parseAmountValue(value) ?? 0)
      .reduce((total, value) => total + value, 0);
    if (impuestoSum > 0) {
      draft.impuestosIdentificados = impuestoSum.toFixed(2);
    }

    if (
      (!draft.categoria || draft.categoria === 'Otros') &&
      robust.categoria &&
      robust.categoria !== 'Otros'
    ) {
      draft.categoria = robust.categoria;
      draft.categoriaSugeridaOcr = robust.categoria;
    }
    if (draft.conceptosDetalle.length === 0 && robust.conceptos.length > 0) {
      draft.conceptosDetalle = robust.conceptos;
    }
  } else {
    // Cuando el OCR no devuelve texto legible, registramos diagnóstico para el equipo.
    // No inventamos datos: los campos permanecen con lo extraído o vacío.
    logOcrDebug('sin texto OCR crudo para parser robusto', {
      extractionEngine: extraction.engine,
      recognizedType: extraction.recognizedType,
      hasFields: !!extraction.fields?.length,
      fieldKeys: extraction.fields?.map((f) => f.key),
      textoOcrCompleto: extraction.textoOcrCompleto,
    });
  }

  // Map field keys from OCR fields to form field keys for confidence & crop preview
  const keyAliases: Record<keyof ExpenseAutoFillDraft | string, string[]> = {
    tipoComprobante: ['tipo_comprobante'],
    concepto: ['concepto'],
    descripcionDetallada: ['descripcion_detallada'],
    tipoOperacion: ['tipo_operacion'],
    folioTicket: ['numero_ticket', 'ticket', 'folio', 'numero_servicio', 'contrato'],
    numeroOperacion: ['numero_operacion'],
    numeroAutorizacion: ['numero_autorizacion'],
    referenciaPago: ['referencia', 'clave_rastreo'],
    cajaTerminal: ['caja_terminal'],
    proveedor: [
      'establecimiento',
      'emisor_nombre',
      'proveedor',
      'beneficiario',
      'nombre_comercial',
      'razon_social',
    ],
    razonSocialEmisor: ['emisor_nombre', 'razon_social', 'establecimiento', 'proveedor'],
    rfcEmisor: ['emisor_rfc', 'rfcEmisor', 'rfc_emisor', 'rfc'],
    sucursal: ['sucursal'],
    domicilio: ['domicilio'],
    calle: ['calle'],
    colonia: ['colonia'],
    ciudad: ['ciudad'],
    municipio: ['municipio'],
    estado: ['estado'],
    codigoPostal: ['cp_fiscal'],
    telefonoEmisor: ['telefono'],
    fecha: ['fecha_emision', 'fechaEmision', 'fecha', 'fecha_pago'],
    hora: ['hora'],
    fechaPago: ['fecha_pago'],
    fechaVencimiento: ['fecha_limite_pago'],
    moneda: ['moneda'],
    formaPago: ['forma_pago'],
    metodoPago: ['metodo_pago'],
    bancoInstitucion: ['banco', 'institucion'],
    ultimos4Tarjeta: ['ultimos_4_tarjeta', 'cuenta_origen'],
    subtotal: ['subtotal'],
    iva: ['iva_trasladado', 'impuestos'],
    ieps: ['ieps'],
    otrosImpuestos: ['otros_impuestos'],
    descuento: ['descuento'],
    propina: ['propina'],
    monto: ['total', 'montoTotal', 'monto_total', 'importe', 'monto'],
    montoPagado: ['monto_pagado'],
    cambio: ['cambio'],
    uuid: ['uuid'],
    serie: ['serie'],
    folioFiscal: ['folio'],
    emisorRegimen: ['emisor_regimen'],
    receptorRfc: ['receptor_rfc'],
    receptorNombre: ['receptor_nombre'],
    usoCfdi: ['uso_cfdi'],
  };

  const fieldConfidences: Record<string, ExpenseFieldConfidenceMeta> = {};
  for (const [draftKey, ocrKeys] of Object.entries(keyAliases)) {
    const matched = getField(fields, ocrKeys);
    if (matched) {
      fieldConfidences[draftKey] = {
        confidence: matched.confidence,
        score: matched.confidenceScore,
        originalValue: matched.originalOcrValue ?? matched.value,
        regionHint: matched.regionHint,
        bbox: matched.bbox,
      };
    } else {
      fieldConfidences[draftKey] = {
        confidence: 'no_identificado',
        score: 0,
        originalValue: null,
      };
    }
  }

  return {
    draft,
    fieldConfidences,
    overallConfidence: extraction.overallConfidence,
    overallConfidenceScore: extraction.overallConfidenceScore,
    arithmeticChecks: extraction.assistant?.arithmeticChecks || [],
    warnings: extraction.fiscalIntelligence.advertencias || [],
    fileHash: extraction.fileHash,
    extraction,
  };
}

class PortalExpenseOcrProvider implements ExpenseOcrProvider {
  public readonly id = 'facturacionloop-portal-ocr-adapter';

  async analyzeReceipt(
    input: {
      nombreArchivo: string;
      mimeType: string;
      base64Data: string;
      xmlText?: string;
    },
    onStage?: (stageIndex: number, stageLabel: string) => void
  ): Promise<ExpenseOcrAnalysisResult> {
    // Map backend/XML 7-stage callbacks cleanly onto the 8 expense stages
    let maxEmitted = -1;
    const emit = (idx: number) => {
      const clamped = Math.max(0, Math.min(EXPENSE_OCR_STAGES.length - 1, idx));
      if (clamped > maxEmitted) {
        maxEmitted = clamped;
        onStage?.(clamped, EXPENSE_OCR_STAGES[clamped]);
      }
    };

    emit(0);
    const stageTimer = setInterval(() => {
      if (maxEmitted < 6) {
        emit(maxEmitted + 1);
      }
    }, 850);

    try {
      const extraction = await portalApi.analyzeDocument(
        {
          nombreArchivo: input.nombreArchivo,
          mimeType: input.mimeType,
          base64Data: input.base64Data,
          categoria: 'Gastos',
          xmlText: input.xmlText,
        },
        (backendIdx) => {
          // Spread 0..6 across 0..7
          const mapped = Math.min(6, Math.round((backendIdx / 6) * 6));
          emit(mapped);
        }
      );
      clearInterval(stageTimer);
      emit(6);
      logOcrDebug('extraction (backend)', {
        engine: extraction.engine,
        recognizedType: extraction.recognizedType,
        textoOcrCompleto: extraction.textoOcrCompleto,
        fields: extraction.fields,
      });
      const result = mapExtractionToExpenseSuggestion(extraction);
      emit(7);
      return result;
    } catch (err) {
      clearInterval(stageTimer);
      throw err;
    }
  }
}

export const defaultExpenseOcrProvider: ExpenseOcrProvider = new PortalExpenseOcrProvider();

export function createEmptyExpenseDraft(): ExpenseAutoFillDraft {
  return {
    tipoComprobante: 'Ticket de compra',
    concepto: '',
    descripcionDetallada: '',
    tipoOperacion: '',
    folioTicket: '',
    numeroOperacion: '',
    numeroAutorizacion: '',
    referenciaPago: '',
    cajaTerminal: '',
    proveedor: '',
    razonSocialEmisor: '',
    rfcEmisor: '',
    sucursal: '',
    domicilio: '',
    calle: '',
    colonia: '',
    ciudad: '',
    municipio: '',
    estado: '',
    codigoPostal: '',
    telefonoEmisor: '',
    fecha: new Date().toISOString().slice(0, 10),
    hora: '',
    fechaPago: '',
    fechaVencimiento: '',
    moneda: 'MXN',
    formaPago: 'Tarjeta corporativa',
    metodoPago: '',
    bancoInstitucion: '',
    ultimos4Tarjeta: '',
    subtotal: '',
    iva: '',
    ieps: '',
    otrosImpuestos: '',
    retenciones: '',
    impuestosIdentificados: '',
    descuento: '',
    propina: '',
    monto: '',
    montoPagado: '',
    cambio: '',
    esCfdi: false,
    uuid: '',
    serie: '',
    folioFiscal: '',
    emisorRegimen: '',
    receptorRfc: '',
    receptorNombre: '',
    usoCfdi: '',
    empleadoCajero: '',
    mesa: '',
    referenciasComerciales: '',
    observacionesImpresas: '',
    categoria: 'Otros',
    categoriaSugeridaOcr: 'Otros',
    conceptosDetalle: [],
  };
}

export function expenseRecordToDraft(exp: ExpenseRecord): ExpenseAutoFillDraft {
  return {
    tipoComprobante: exp.tipoComprobante || (exp.esCfdi ? 'CFDI' : 'Ticket de compra'),
    concepto: exp.concepto || '',
    descripcionDetallada: exp.descripcionDetallada || '',
    tipoOperacion: exp.tipoOperacion || '',
    folioTicket: exp.folioTicket || '',
    numeroOperacion: exp.numeroOperacion || '',
    numeroAutorizacion: exp.numeroAutorizacion || '',
    referenciaPago: exp.referenciaPago || '',
    cajaTerminal: exp.cajaTerminal || '',
    proveedor: exp.proveedor || '',
    razonSocialEmisor: exp.razonSocialEmisor || '',
    rfcEmisor: exp.rfcEmisor || '',
    sucursal: exp.sucursal || '',
    domicilio: exp.domicilio || '',
    calle: exp.calle || '',
    colonia: exp.colonia || '',
    ciudad: exp.ciudad || '',
    municipio: exp.municipio || '',
    estado: exp.estado || '',
    codigoPostal: exp.codigoPostal || '',
    telefonoEmisor: exp.telefonoEmisor || '',
    fecha: exp.fecha || '',
    hora: exp.hora || '',
    fechaPago: exp.fechaPago || '',
    fechaVencimiento: exp.fechaVencimiento || '',
    moneda: exp.moneda || 'MXN',
    formaPago: exp.formaPago || 'Tarjeta corporativa',
    metodoPago: exp.metodoPago || '',
    bancoInstitucion: exp.bancoInstitucion || '',
    ultimos4Tarjeta: exp.ultimos4Tarjeta || '',
    subtotal: exp.subtotal !== undefined ? String(exp.subtotal) : '',
    iva: exp.iva !== undefined ? String(exp.iva) : '',
    ieps: exp.ieps !== undefined ? String(exp.ieps) : '',
    otrosImpuestos: exp.otrosImpuestos !== undefined ? String(exp.otrosImpuestos) : '',
    retenciones: exp.retenciones !== undefined ? String(exp.retenciones) : '',
    impuestosIdentificados:
      exp.impuestosIdentificados !== undefined ? String(exp.impuestosIdentificados) : '',
    descuento: exp.descuento !== undefined ? String(exp.descuento) : '',
    propina: exp.propina !== undefined ? String(exp.propina) : '',
    monto: exp.monto !== undefined ? String(exp.monto) : '',
    montoPagado: exp.montoPagado !== undefined ? String(exp.montoPagado) : '',
    cambio: exp.cambio !== undefined ? String(exp.cambio) : '',
    esCfdi: Boolean(exp.esCfdi),
    uuid: exp.uuid || '',
    serie: exp.serie || '',
    folioFiscal: exp.folioFiscal || '',
    emisorRegimen: exp.emisorRegimen || '',
    receptorRfc: exp.receptorRfc || '',
    receptorNombre: exp.receptorNombre || '',
    usoCfdi: exp.usoCfdi || '',
    empleadoCajero: exp.empleadoCajero || '',
    mesa: exp.mesa || '',
    referenciasComerciales: exp.referenciasComerciales || '',
    observacionesImpresas: exp.observacionesImpresas || '',
    categoria: exp.categoria,
    categoriaSugeridaOcr: exp.categoriaSugeridaOcr || exp.categoria,
    conceptosDetalle: exp.conceptosDetalle || [],
  };
}
