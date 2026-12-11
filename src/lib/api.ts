import type {
  AccountantRequest,
  AccountingFirmLink,
  ClientRecord,
  ClosingModuleKey,
  CollaboratorUser,
  CompanyFiscalProfile,
  DocumentCategory,
  DocumentExtractionResult,
  DocumentProcessingEvent,
  EvidenceKind,
  EvidenceMetadata,
  ExpenseCategory,
  ExpenseDuplicateMatch,
  ExpenseFieldConfidenceMeta,
  ExpenseRecord,
  ExtractedConceptItem,
  ExtractedField,
  FirmPermissions,
  GlobalSearchResponse,
  InvoiceRecord,
  ModuleViewKey,
  PeriodClosingPreview,
  PeriodClosingRecord,
  PortalDocument,
  PortalNotification,
  PortalStateResponse,
  ProcessingLifecycleStatus,
  PurchaseRecord,
  ReceiptRecord,
  ReceiptType,
  RequestStatus,
  SaleRecord,
  UniversalFilterState,
  UserPreferences,
  UserProfile,
  ViewMode,
} from '../types/portal';
import {
  apiFetch,
  apiRequest,
  fetchCompanies,
  getEmpresaId,
  localApiRequest,
  portalRequest,
  setEmpresaId,
} from './apiClient';
import { validateClientFiscalData } from './fiscalValidation';
import { parseCfdiXmlToExtraction } from './cfdiXmlParser';
import { DataNormalizer } from '../services/intelligence/DataNormalizer';
import { ConfidenceAnalyzer } from '../services/intelligence/ConfidenceAnalyzer';
import { DataValidator } from '../services/intelligence/DataValidator';
import { StructuredOutputBuilder } from '../services/intelligence/StructuredOutputBuilder';
import {
  DocumentAssistant,
  type PortalContextSnapshot,
} from '../services/intelligence/DocumentAssistant';
import { executeGlobalSearch } from '../services/globalSearchService';
import {
  DEFAULT_UNIVERSAL_FILTER,
  queryModuleRecords,
} from '../services/universalFilterService';
import { PeriodClosingService, type PeriodClosingScopeInput } from '../services/periodClosingService';

let cachedViewPreferences: Record<string, ViewMode> = {};

async function computeClientSha256(base64Data?: string): Promise<string | undefined> {
  if (!base64Data) return undefined;
  try {
    const clean = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const binary = atob(clean);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return undefined;
  }
}

function buildContextSnapshot(state: PortalStateResponse): PortalContextSnapshot {
  return {
    documents: (state.documents || []).map((d) => ({
      id: d.id,
      nombreArchivo: d.nombreArchivo,
      fileHash: d.fileHash,
      fechaSubida: d.fechaSubida,
      estado: d.estado,
      extraction: d.extraction,
    })),
    invoices: (state.invoices || []).map((i) => ({
      id: i.id,
      serie: i.serie,
      folio: i.folio,
      uuid: i.uuid,
      rfcContraparte: i.rfcContraparte,
      nombreContraparte: i.nombreContraparte,
      total: i.total,
      fechaEmision: i.fechaEmision,
      direction: i.direction,
    })),
    purchases: (state.purchases || []).map((p) => ({
      id: p.id,
      proveedor: p.proveedor,
      rfcProveedor: p.rfcProveedor,
      total: p.total,
      fecha: p.fecha,
      documentoId: p.documentoId,
    })),
    receipts: (state.receipts || []).map((r) => ({
      id: r.id,
      cliente: r.cliente,
      monto: r.monto,
      fechaPago: r.fechaPago,
      referencia: r.referencia,
      documentoId: r.documentoId,
    })),
    expenses: (state.expenses || []).map((e) => ({
      id: e.id,
      concepto: e.concepto,
      monto: e.monto,
      fecha: e.fecha,
      documentoId: e.documentoId,
    })),
  };
}

function detectFileType(mimeType: string, filename: string): 'PDF' | 'XML' | 'Imagen' {
  const lower = filename.toLowerCase();
  if (mimeType.includes('xml') || lower.endsWith('.xml')) return 'XML';
  if (mimeType.includes('pdf') || lower.endsWith('.pdf')) return 'PDF';
  return 'Imagen';
}

function triggerBrowserDownload(filename: string, blobOrDataUrl: Blob | string) {
  const url =
    typeof blobOrDataUrl === 'string'
      ? blobOrDataUrl
      : URL.createObjectURL(blobOrDataUrl);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof blobOrDataUrl !== 'string') {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function estimateBase64Bytes(base64Data?: string): number {
  if (!base64Data) return 112400;
  const clean = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  return Math.max(1024, Math.floor((clean.length * 3) / 4));
}

async function downloadPath(path: string, fallbackName: string) {
  const response = await apiFetch(path);
  if (!response.ok) {
    throw new Error(`No se pudo descargar el archivo (${response.status}).`);
  }
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  triggerBrowserDownload(match?.[1] ? decodeURIComponent(match[1]) : fallbackName, blob);
}

function numericId(value?: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export const portalApi = {
  getState: async (): Promise<PortalStateResponse> => {
    const state = await portalRequest<PortalStateResponse>('/portal/state');
    cachedViewPreferences = state.viewPreferences || {};
    return state;
  },

  getCompanies: async (): Promise<CompanyFiscalProfile[]> => fetchCompanies(),

  switchCompany: async (companyId: string): Promise<PortalStateResponse> => {
    setEmpresaId(companyId);
    return portalApi.getState();
  },

  getStoredFilePreview: (
    _docId?: string
  ): { dataUrl: string; fileName: string; mimeType: string } | null => null,

  downloadDocument: async (docId: string) => {
    await downloadPath(`/documents/${encodeURIComponent(docId)}/download`, `documento_${docId}`);
  },

  downloadInvoiceXml: async (invoiceId: string) => {
    await downloadPath(`/facturas/${encodeURIComponent(invoiceId)}/xml`, `cfdi_${invoiceId}.xml`);
  },

  // --- Evidencias (Cloudinary) -------------------------------------------------
  // La subida se firma server-side; el frontend solo envía el archivo en base64.
  // La URL de vista se pide bajo demanda y nunca se persiste.
  uploadRecordEvidence: async (payload: {
    companyId: string;
    recordId: string;
    kind: EvidenceKind;
    originalName: string;
    mimeType: string;
    base64Data: string;
  }): Promise<EvidenceMetadata> =>
    portalRequest<EvidenceMetadata>('/evidencias/upload', {
      method: 'POST',
      body: payload,
    }),

  getEvidenceViewUrl: async (publicId: string, expiresIn?: number): Promise<string> => {
    const query = expiresIn ? `?expiresIn=${encodeURIComponent(String(expiresIn))}` : '';
    const result = await portalRequest<{ url: string }>(
      `/evidencias/${encodeURIComponent(publicId)}/view-url${query}`
    );
    return result.url;
  },

  openEvidence: async (evidence: EvidenceMetadata): Promise<void> => {
    const url = await portalApi.getEvidenceViewUrl(evidence.publicId);
    window.open(url, '_blank', 'noopener,noreferrer');
  },

  analyzeDocument: async (
    payload: {
      nombreArchivo: string;
      mimeType: string;
      base64Data: string;
      categoria: DocumentCategory;
      xmlText?: string;
    },
    onStage?: (stageIndex: number, stageLabel: string) => void
  ): Promise<DocumentExtractionResult> => {
    const lowerName = payload.nombreArchivo.toLowerCase();
    const isXml = payload.mimeType.includes('xml') || lowerName.endsWith('.xml');
    const fileHash = await computeClientSha256(payload.base64Data);

    if (isXml) {
      onStage?.(0, 'Recibiendo documento...');
      let xmlContent = payload.xmlText || '';
      if (!xmlContent && payload.base64Data) {
        const clean = payload.base64Data.includes(',')
          ? payload.base64Data.split(',')[1]
          : payload.base64Data;
        try {
          const binary = atob(clean);
          const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
          xmlContent = new TextDecoder('utf-8').decode(bytes);
        } catch {
          xmlContent = '';
        }
      }
      if (!xmlContent.trim()) {
        throw new Error('El archivo XML no contiene información legible.');
      }

      const state = await portalApi.getState();
      const context = buildContextSnapshot(state);

      onStage?.(2, 'Leyendo información...');
      const baseRes = parseCfdiXmlToExtraction(xmlContent, payload.categoria);
      onStage?.(4, 'Organizando información...');
      const normalized = DataNormalizer.normalizeFields(baseRes.fields);
      const scored = ConfidenceAnalyzer.analyzeFields(normalized);
      onStage?.(5, 'Verificando consistencia...');
      const validation = DataValidator.validate(
        baseRes.recognizedType,
        scored.fields,
        baseRes.conceptos,
        baseRes.movimientosBancarios
      );
      const hasInconsistencies =
        validation.arithmeticChecks.some((c) => !c.passed) ||
        validation.formatWarnings.length > 0;
      const structuredJson = StructuredOutputBuilder.build({
        recognizedType: baseRes.recognizedType,
        overallConfidence: scored.overallConfidence,
        fields: scored.fields,
        conceptos: baseRes.conceptos,
        movimientos: baseRes.movimientosBancarios,
        hasInconsistencies,
      });
      onStage?.(6, 'Preparando documento para tu despacho...');
      const assistant = DocumentAssistant.buildInsights({
        fileHash,
        recognizedType: baseRes.recognizedType,
        suggestedCategory: baseRes.suggestedPortalCategory,
        structured: structuredJson,
        validation,
        ocrText: baseRes.textoOcrCompleto,
        context,
      });

      return {
        ...baseRes,
        fileHash,
        overallConfidence: scored.overallConfidence,
        overallConfidenceScore: scored.overallScore,
        fields: scored.fields,
        structuredJson,
        assistant,
      };
    }

    onStage?.(0, 'Recibiendo documento...');
    onStage?.(2, 'Procesando archivo...');
    const result = await portalRequest<DocumentExtractionResult>('/documents/analyze', {
      method: 'POST',
      body: {
        nombreArchivo: payload.nombreArchivo,
        mimeType: payload.mimeType,
        base64Data: payload.base64Data,
        categoria: payload.categoria,
      },
    });
    onStage?.(4, 'Organizando información...');
    onStage?.(6, 'Preparando documento para tu despacho...');
    return result;
  },

  uploadDocument: async (payload: {
    nombreArchivo: string;
    mimeType: string;
    base64Data?: string;
    categoria: DocumentCategory;
    descripcion?: string;
    extraction?: DocumentExtractionResult;
    processingHistory?: DocumentProcessingEvent[];
    confirmedByEntrepreneur?: boolean;
    processingStatus?: ProcessingLifecycleStatus;
  }): Promise<PortalDocument> =>
    apiRequest<PortalDocument>('/documents', {
      method: 'POST',
      body: {
        nombreArchivo: payload.nombreArchivo,
        mimeType: payload.mimeType,
        base64Data: payload.base64Data,
        categoria: payload.categoria,
        descripcion: payload.descripcion,
        extraction: payload.extraction,
        processingStatus: payload.processingStatus,
        confirmedByEntrepreneur: payload.confirmedByEntrepreneur,
      },
    }),

  updateDocument: async (
    id: string,
    payload: {
      descripcion?: string;
      nombreArchivo?: string;
      mimeType?: string;
      base64Data?: string;
      extraction?: DocumentExtractionResult;
      processingHistory?: DocumentProcessingEvent[];
      confirmedByEntrepreneur?: boolean;
    }
  ): Promise<PortalDocument> =>
    apiRequest<PortalDocument>(`/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    }),

  accountantReviewDocument: async (
    docId: string,
    payload: {
      action:
        | 'validar'
        | 'marcar_revisado'
        | 'corregir_datos'
        | 'solicitar_correccion'
        | 'relacionar'
        | 'rechazar';
      accountantName: string;
      updatedFields?: ExtractedField[];
      comentarioContador?: string;
      linkedRecordId?: string;
      linkedRecordLabel?: string;
    }
  ): Promise<PortalDocument> =>
    apiRequest<PortalDocument>(`/documents/${encodeURIComponent(docId)}/review`, {
      method: 'POST',
      body: payload,
    }),

  integrateDocumentIntoModule: async (
    docId: string,
    payload: {
      targetModule: 'compras' | 'gastos' | 'facturas' | 'recibos';
      actor: string;
      expenseCategory?: ExpenseCategory['name'];
    }
  ): Promise<{ document: PortalDocument; recordId: string; label: string }> => {
    const state = await portalApi.getState();
    const doc = state.documents.find((d) => d.id === docId);
    if (!doc) throw new Error('Documento no encontrado.');
    if (!doc.extraction) {
      throw new Error('Este documento no cuenta con datos estructurados para integrar.');
    }
    const already = (doc.integratedRecords || []).find((r) => r.module === payload.targetModule);
    if (already) {
      throw new Error(
        `Este documento ya fue integrado en ${payload.targetModule} (${already.label}).`
      );
    }

    const getVal = (keys: string[]) => {
      for (const k of keys) {
        const field = doc.extraction?.fields.find(
          (item) => item.key.toLowerCase() === k.toLowerCase()
        );
        if (field && field.value) return field.value;
      }
      return '';
    };

    const issuerName =
      getVal(['emisor_nombre', 'establecimiento', 'proveedor', 'beneficiario', 'quien_recibe']) ||
      doc.nombreArchivo.replace(/\.[^.]+$/, '');
    const issuerRfc = getVal(['emisor_rfc', 'rfc']) || 'XAXX010101000';
    const total = Math.max(0, Number(getVal(['total', 'importe', 'monto']) || '0'));
    const subtotal =
      Number(getVal(['subtotal']) || '0') || Number((total / 1.16).toFixed(2));
    const iva =
      Number(getVal(['iva_trasladado', 'impuestos']) || '0') ||
      Math.max(0, Number((total - subtotal).toFixed(2)));
    const date = (
      getVal(['fecha_emision', 'fecha', 'fecha_pago']) || new Date().toISOString()
    ).slice(0, 10);
    const concept =
      doc.extraction.conceptos[0]?.descripcion ||
      getVal(['concepto']) ||
      doc.descripcion ||
      doc.nombreArchivo;

    let recordId = '';
    let label = '';

    if (payload.targetModule === 'compras') {
      const created = await portalApi.createPurchase({
        proveedor: issuerName,
        rfcProveedor: issuerRfc,
        concepto: concept,
        categoria: doc.extraction.assistant?.suggestedExpenseCategory || 'Operación general',
        fecha: date,
        metodoPago: getVal(['forma_pago', 'metodo_pago']) || 'Por definir',
        total: Number(total.toFixed(2)),
        archivoNombre: doc.nombreArchivo,
      });
      recordId = created.id;
      label = `Compra: ${created.proveedor} ($${created.total.toLocaleString('es-MX')})`;
    } else if (payload.targetModule === 'gastos') {
      const category: ExpenseCategory['name'] =
        payload.expenseCategory ||
        doc.extraction.assistant?.suggestedExpenseCategory ||
        'Otros';
      const created = await portalApi.createExpense({
        concepto: `${issuerName} — ${concept}`.slice(0, 120),
        categoria: category,
        fecha: date,
        monto: Number(total.toFixed(2)),
        formaPago: getVal(['forma_pago']) || 'Tarjeta empresarial',
        esCfdi: doc.extraction.fiscalIntelligence.esCfdi,
        archivoNombre: doc.nombreArchivo,
      });
      recordId = created.id;
      label = `Gasto (${category}): $${created.monto.toLocaleString('es-MX')}`;
    } else if (payload.targetModule === 'recibos') {
      const created = await portalApi.createReceipt({
        cliente: getVal(['ordenante', 'quien_paga', 'beneficiario']) || issuerName,
        concepto: concept,
        fechaPago: date,
        cuentaBancaria: getVal(['banco', 'cuenta_origen']) || 'Cuenta empresarial',
        referencia:
          getVal(['clave_rastreo', 'referencia', 'numero_operacion']) ||
          `DOC-${doc.id.slice(-6)}`,
        monto: Number(total.toFixed(2)),
        archivoNombre: doc.nombreArchivo,
      });
      recordId = created.id;
      label = `Recibo: ${created.cliente} ($${created.monto.toLocaleString('es-MX')})`;
    } else {
      const uuid = getVal(['uuid']) || `DOC-${Date.now()}`;
      const created = await portalApi.importInvoiceXml({
        nombreArchivo: doc.nombreArchivo,
        xmlContent: `<cfdi:Comprobante Uuid="${uuid}" Total="${total}"><cfdi:Emisor Rfc="${issuerRfc}" Nombre="${issuerName}"/><cfdi:Conceptos><cfdi:Concepto Descripcion="${concept}"/></cfdi:Conceptos></cfdi:Comprobante>`,
        direction: 'Recibida',
      });
      recordId = created.id;
      label = `CFDI ${created.serie}-${created.folio} ($${created.total.toLocaleString('es-MX')})`;
    }

    const updated = await portalApi.updateDocument(doc.id, {
      processingHistory: [
        {
          timestamp: new Date().toISOString(),
          stage: 'Integrado a proceso contable',
          actor: payload.actor,
          detail: `Generado en módulo ${payload.targetModule}: ${label}`,
        },
      ],
    });

    const document = await apiRequest<PortalDocument>(`/documents/${encodeURIComponent(doc.id)}`, {
      method: 'PATCH',
      body: {
        integratedRecord: {
          module: payload.targetModule,
          recordId,
          label,
          actor: payload.actor,
        },
        linkedRecordId: recordId,
        linkedRecordLabel: label,
      },
    });

    return { document: document || updated, recordId, label };
  },

  importInvoiceXml: async (payload: {
    nombreArchivo: string;
    xmlContent: string;
    direction: 'Emitida' | 'Recibida';
  }): Promise<InvoiceRecord> =>
    apiRequest<InvoiceRecord>('/invoices/import-xml', {
      method: 'POST',
      body: {
        nombreArchivo: payload.nombreArchivo,
        xmlContent: payload.xmlContent,
        direction: payload.direction,
      },
    }),

  createPurchase: async (payload: {
    proveedor: string;
    rfcProveedor?: string;
    concepto: string;
    productosServicios?: string;
    categoria: string;
    fecha: string;
    metodoPago: string;
    total: number;
    origen?: 'Manual' | 'CFDI recibido';
    linkedInvoiceId?: string;
    linkedInvoiceLabel?: string;
    archivoNombre?: string;
    mimeType?: string;
    base64Data?: string;
  }): Promise<PurchaseRecord> =>
    portalRequest<PurchaseRecord>('/compras', {
      method: 'POST',
      body: {
        proveedor: payload.proveedor,
        rfcProveedor: payload.rfcProveedor,
        concepto: payload.concepto,
        productosServicios: payload.productosServicios,
        categoria: payload.categoria,
        fecha: payload.fecha,
        metodoPago: payload.metodoPago,
        total: payload.total,
        archivoNombre: payload.archivoNombre,
        mimeType: payload.mimeType,
        base64Data: payload.base64Data,
        linkedInvoiceId: payload.linkedInvoiceId,
        linkedInvoiceLabel: payload.linkedInvoiceLabel,
      },
    }),

  linkPurchaseRecord: async (
    purchaseId: string,
    payload: {
      linkedInvoiceId?: string;
      linkedInvoiceLabel?: string;
      documentoId?: string;
      archivoNombre?: string;
    }
  ): Promise<PurchaseRecord> =>
    apiRequest<PurchaseRecord>(`/compras/${encodeURIComponent(purchaseId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  createReceipt: async (payload: {
    cliente: string;
    clientId?: string;
    tipoRecibo?: ReceiptType;
    concepto: string;
    fechaPago: string;
    cuentaBancaria: string;
    referencia: string;
    monto: number;
    linkedEntityType?: 'venta' | 'compra' | 'factura' | 'gasto';
    linkedEntityId?: string;
    linkedEntityLabel?: string;
    archivoNombre?: string;
    mimeType?: string;
    base64Data?: string;
  }): Promise<ReceiptRecord> =>
    portalRequest<ReceiptRecord>('/recibos', {
      method: 'POST',
      body: {
        ...payload,
        clientId: payload.clientId,
      },
    }),

  linkReceiptRecord: async (
    receiptId: string,
    payload: {
      linkedEntityType?: 'venta' | 'compra' | 'factura' | 'gasto';
      linkedEntityId?: string;
      linkedEntityLabel?: string;
    }
  ): Promise<ReceiptRecord> =>
    portalRequest<ReceiptRecord>(`/receipts/${encodeURIComponent(receiptId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  checkExpenseDuplicates: async (input: {
    proveedor?: string;
    rfcEmisor?: string;
    folioTicket?: string;
    fecha?: string;
    monto?: number;
    uuid?: string;
    fileHash?: string;
    excludeExpenseId?: string;
  }): Promise<ExpenseDuplicateMatch[]> => {
    const result = await portalRequest<{
      duplicates: Array<{ id: string; source?: 'expense' | 'purchase'; label: string; fecha?: string; monto?: number; reason: string }>;
    }>('/expenses/check-duplicates', { method: 'POST', body: input });
    return (result.duplicates || []).map((item) => ({
      id: item.id,
      source: item.source ?? 'expense',
      label: item.label,
      fecha: item.fecha,
      monto: item.monto,
      reason: item.reason,
    })) as ExpenseDuplicateMatch[];
  },

  createExpense: async (payload: {
    tipoComprobante?: string;
    concepto: string;
    descripcionDetallada?: string;
    tipoOperacion?: string;
    folioTicket?: string;
    numeroOperacion?: string;
    numeroAutorizacion?: string;
    referenciaPago?: string;
    cajaTerminal?: string;
    proveedor?: string;
    razonSocialEmisor?: string;
    rfcEmisor?: string;
    sucursal?: string;
    domicilio?: string;
    calle?: string;
    colonia?: string;
    ciudad?: string;
    municipio?: string;
    estado?: string;
    codigoPostal?: string;
    telefonoEmisor?: string;
    categoria: ExpenseRecord['categoria'];
    categoriaSugeridaOcr?: ExpenseRecord['categoria'];
    fecha: string;
    hora?: string;
    fechaPago?: string;
    fechaVencimiento?: string;
    moneda?: string;
    formaPago: string;
    metodoPago?: string;
    bancoInstitucion?: string;
    ultimos4Tarjeta?: string;
    conceptosDetalle?: ExtractedConceptItem[];
    subtotal?: number;
    iva?: number;
    ieps?: number;
    otrosImpuestos?: number;
    retenciones?: number;
    impuestosIdentificados?: number;
    descuento?: number;
    propina?: number;
    monto: number;
    montoPagado?: number;
    cambio?: number;
    esCfdi?: boolean;
    uuid?: string;
    serie?: string;
    folioFiscal?: string;
    emisorRegimen?: string;
    receptorRfc?: string;
    receptorNombre?: string;
    usoCfdi?: string;
    empleadoCajero?: string;
    mesa?: string;
    referenciasComerciales?: string;
    observacionesImpresas?: string;
    notasObservaciones?: string;
    notaMeta?: {
      proyecto?: string;
      motivo?: string;
      areaVehiculo?: string;
      autorizadoPor?: string;
    };
    ocrExtraction?: DocumentExtractionResult;
    fieldConfidences?: Record<string, ExpenseFieldConfidenceMeta>;
    fileHash?: string;
    editedFieldsCount?: number;
    archivoNombre?: string;
    mimeType?: string;
    base64Data?: string;
  }): Promise<ExpenseRecord> =>
    portalRequest<ExpenseRecord>('/gastos', {
      method: 'POST',
      body: payload,
    }),

  updateExpense: async (
    expenseId: string,
    patch: Partial<ExpenseRecord>,
    actorName?: string,
    actorRole: 'empresario' | 'contador' = 'empresario'
  ): Promise<ExpenseRecord> =>
    apiRequest<ExpenseRecord>(`/gastos/${encodeURIComponent(expenseId)}`, {
      method: 'PATCH',
      body: { patch, actorName, actorRole },
    }),

  addExpenseNote: async (
    expenseId: string,
    payload: {
      authorRole: 'empresario' | 'contador';
      authorName: string;
      proyecto?: string;
      motivo?: string;
      areaVehiculo?: string;
      autorizadoPor?: string;
      texto: string;
    }
  ): Promise<ExpenseRecord> =>
    apiRequest<ExpenseRecord>(`/expenses/${encodeURIComponent(expenseId)}/notes`, {
      method: 'POST',
      body: payload,
    }),

  reviewExpense: async (
    expenseId: string,
    payload: {
      action: 'validar' | 'en_revision' | 'requiere_correccion';
      accountantName: string;
      comentario?: string;
    }
  ): Promise<ExpenseRecord> =>
    apiRequest<ExpenseRecord>(`/expenses/${encodeURIComponent(expenseId)}/review`, {
      method: 'POST',
      body: payload,
    }),

  deleteExpense: async (expenseId: string): Promise<void> => {
    await apiRequest(`/gastos/${encodeURIComponent(expenseId)}`, {
      method: 'DELETE',
    });
  },

  linkExpenseRecord: async (
    expenseId: string,
    payload: {
      linkedDocumentId?: string;
      linkedInvoiceId?: string;
      linkedRecordLabel?: string;
      actorName?: string;
    }
  ): Promise<ExpenseRecord> =>
    apiRequest<ExpenseRecord>(`/gastos/${encodeURIComponent(expenseId)}`, {
      method: 'PATCH',
      body: { patch: payload, actorName: payload.actorName },
    }),

  linkDocumentRecord: async (
    docId: string,
    payload: {
      linkedRecordId?: string;
      linkedRecordLabel?: string;
      linkedClientId?: string;
    }
  ): Promise<PortalDocument> =>
    apiRequest<PortalDocument>(`/documents/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  createClient: async (
    payload: Omit<
      ClientRecord,
      'id' | 'companyId' | 'estadoRegistro' | 'fechaRegistro' | 'verificadoAnteSat'
    >
  ): Promise<ClientRecord> => {
    const validation = validateClientFiscalData(payload);
    return portalRequest<ClientRecord>('/clientes', {
      method: 'POST',
      body: {
        ...payload,
        rfc: payload.rfc?.trim().toUpperCase(),
        estadoRegistro: validation.estadoRegistro,
      },
    });
  },

  updateClient: async (
    clientId: string,
    payload: Partial<ClientRecord>
  ): Promise<ClientRecord> =>
    portalRequest<ClientRecord>(`/clientes/${encodeURIComponent(clientId)}`, {
      method: 'PATCH',
      body: payload,
    }),

  toggleClientStatus: async (clientId: string): Promise<ClientRecord> => {
    const state = await portalApi.getState();
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) throw new Error('Cliente no encontrado.');
    return portalRequest<ClientRecord>(`/clientes/${encodeURIComponent(clientId)}`, {
      method: 'PATCH',
      body: { activo: !client.activo },
    });
  },

  deleteClient: async (clientId: string): Promise<void> => {
    await portalRequest(`/clientes/${encodeURIComponent(clientId)}`, {
      method: 'DELETE',
    });
  },

  checkClientRfcDuplicate: async (
    rfc: string,
    excludeId?: string
  ): Promise<{ duplicates: Array<{ id: string; nombreRazonSocial: string; estadoRegistro: string }> }> => {
    const params = new URLSearchParams({ rfc });
    if (excludeId) params.set('excludeId', excludeId);
    return portalRequest(`/clientes/check-duplicates?${params.toString()}`);
  },

  importClientsBulk: async (
    rows: Array<
      Omit<
        ClientRecord,
        'id' | 'companyId' | 'estadoRegistro' | 'fechaRegistro' | 'verificadoAnteSat'
      >
    >
  ): Promise<{ created: ClientRecord[]; skippedDuplicates: number }> => {
    const state = await portalApi.getState();
    const existing = new Set(
      (state.clients || [])
        .map((c) => c.rfc?.trim().toUpperCase())
        .filter((rfc): rfc is string => Boolean(rfc))
    );
    const created: ClientRecord[] = [];
    let skippedDuplicates = 0;

    for (const row of rows) {
      const rfc = row.rfc?.trim().toUpperCase();
      const isGeneric = rfc === 'XAXX010101000' || rfc === 'XEXX010101000';
      if (rfc && !isGeneric && existing.has(rfc)) {
        skippedDuplicates += 1;
        continue;
      }
      try {
        const item = await portalApi.createClient(row);
        created.push(item);
        if (rfc) existing.add(rfc);
      } catch {
        skippedDuplicates += 1;
      }
    }

    return { created, skippedDuplicates };
  },

  createSale: async (payload: {
    clientId: string;
    concepto: string;
    fecha: string;
    subtotal: number;
    estadoPago: 'Pagada' | 'Pendiente de pago';
    invoiceId?: string;
  }): Promise<SaleRecord> =>
    apiRequest<SaleRecord>('/ventas', {
      method: 'POST',
      body: {
        clientId: numericId(payload.clientId),
        concepto: payload.concepto,
        fecha: payload.fecha,
        subtotal: payload.subtotal,
        estadoPago: payload.estadoPago,
        invoiceId: numericId(payload.invoiceId),
      },
    }),

  createInvoice: async (payload: {
    clientId?: string;
    tipoComprobante: 'Ingreso' | 'Egreso' | 'Complemento de pago';
    rfcContraparte: string;
    nombreContraparte: string;
    regimenContraparte?: string;
    cpContraparte?: string;
    usoCfdi?: string;
    concepto: string;
    subtotal: number;
    metodoPago: 'PUE' | 'PPD';
    formaPago: string;
    relatedInvoiceId?: string;
    relatedInvoiceLabel?: string;
  }): Promise<InvoiceRecord> =>
    apiRequest<InvoiceRecord>('/facturas', {
      method: 'POST',
      body: payload,
    }),

  sendMessage: async (payload: {
    conversationId: string;
    text: string;
    attachmentName?: string;
    mimeType?: string;
    base64Data?: string;
    relatedRefLabel?: string;
  }) =>
    apiRequest('/messages', {
      method: 'POST',
      body: {
        ...payload,
        conversationId: numericId(payload.conversationId),
      },
    }),

  markConversationRead: async (conversationId: string) => {
    await apiRequest(`/conversations/${encodeURIComponent(conversationId)}/read`, {
      method: 'PATCH',
    });
    return { ok: true };
  },

  respondRequest: async (
    id: string,
    payload: {
      respuesta: string;
      archivoNombre?: string;
      mimeType?: string;
      base64Data?: string;
    }
  ): Promise<AccountantRequest> =>
    apiRequest<AccountantRequest>(`/requests/${encodeURIComponent(id)}/respond`, {
      method: 'POST',
      body: payload,
    }),

  updateRequestStatus: async (
    id: string,
    estado: RequestStatus,
    note?: string
  ): Promise<AccountantRequest> =>
    apiRequest<AccountantRequest>(`/solicitudes/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: { estado, note },
    }),

  updateProfile: async (payload: {
    user?: Partial<UserProfile>;
    company?: Partial<CompanyFiscalProfile>;
  }) =>
    apiRequest<{ user: UserProfile; company: CompanyFiscalProfile }>('/profile', {
      method: 'PATCH',
      body: payload,
    }),

  linkFirm: async (code: string): Promise<AccountingFirmLink> =>
    apiRequest<AccountingFirmLink>('/firm/link', {
      method: 'POST',
      body: { code },
    }),

  unlinkFirm: async (): Promise<AccountingFirmLink> =>
    apiRequest<AccountingFirmLink>('/firm/unlink', { method: 'POST' }),

  updateFirmPermissions: async (
    permissions: Partial<FirmPermissions>
  ): Promise<AccountingFirmLink> =>
    apiRequest<AccountingFirmLink>('/firm/permissions', {
      method: 'PATCH',
      body: { permissions },
    }),

  addCollaborator: async (payload: {
    name: string;
    email: string;
    role: CollaboratorUser['role'];
  }): Promise<CollaboratorUser[]> =>
    apiRequest<CollaboratorUser[]>('/collaborators', {
      method: 'POST',
      body: payload,
    }),

  toggleCollaborator: async (
    collaboratorId: string,
    patch: Partial<CollaboratorUser>
  ): Promise<CollaboratorUser[]> =>
    apiRequest<CollaboratorUser[]>(`/collaborators/${encodeURIComponent(collaboratorId)}`, {
      method: 'PATCH',
      body: patch,
    }),

  registerWithFirmCode: async (payload: {
    name: string;
    email: string;
    companyName: string;
    rfc: string;
    code: string;
  }) => {
    await portalApi.updateProfile({
      user: { name: payload.name, email: payload.email },
      company: {
        razonSocial: payload.companyName,
        nombreComercial: payload.companyName,
        rfc: payload.rfc.toUpperCase(),
      },
    });
    await portalApi.linkFirm(payload.code);
    return portalApi.getState();
  },

  updateSettings: async (prefs: Partial<UserPreferences>): Promise<UserPreferences> =>
    portalRequest<UserPreferences>('/settings', {
      method: 'PATCH',
      body: prefs,
    }),

  updatePassword: async (payload: { currentPassword: string; newPassword: string }) =>
    apiRequest<{ ok: boolean; message: string }>('/settings/password', {
      method: 'POST',
      body: payload,
    }),

  revokeSession: async (sessionId: string) =>
    apiRequest(`/settings/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }),

  markNotificationsRead: async (): Promise<PortalNotification[]> =>
    apiRequest<PortalNotification[]>('/notifications/read', { method: 'PATCH' }),

  getViewMode: (module: ModuleViewKey): ViewMode => cachedViewPreferences[module] || 'lista',

  setViewMode: async (
    module: ModuleViewKey,
    viewMode: ViewMode
  ): Promise<Record<string, ViewMode>> => {
    const result = await apiRequest<Record<string, ViewMode>>('/preferences/view-mode', {
      method: 'PUT',
      body: { module, viewMode },
    });
    cachedViewPreferences = result || { ...cachedViewPreferences, [module]: viewMode };
    return cachedViewPreferences;
  },

  globalSearch: async (
    query: string,
    includeArchived = true
  ): Promise<GlobalSearchResponse> => {
    const state = await portalApi.getState();
    return executeGlobalSearch({
      query,
      state,
      authorizedCompanyIds: [state.company.id],
      includeArchived,
    });
  },

  queryModule: async (module: ModuleViewKey, filter: Partial<UniversalFilterState>) => {
    const state = await portalApi.getState();
    const merged: UniversalFilterState = {
      ...DEFAULT_UNIVERSAL_FILTER,
      ...filter,
    };
    return queryModuleRecords(module, state, merged);
  },

  previewPeriodClosing: async (
    input: PeriodClosingScopeInput
  ): Promise<PeriodClosingPreview> => {
    const state = await portalApi.getState();
    return PeriodClosingService.buildClosingPreview(state, input);
  },

  executePeriodClosing: async (
    input: PeriodClosingScopeInput & { note?: string }
  ): Promise<{
    closing: PeriodClosingRecord;
    idempotentHit: boolean;
    affectedCount: number;
  }> =>
    apiRequest('/period-closings', {
      method: 'POST',
      body: input,
    }),

  reopenPeriod: async (params: {
    closingId: string;
    motivo: string;
  }): Promise<PeriodClosingRecord> =>
    apiRequest<PeriodClosingRecord>(
      `/period-closings/${encodeURIComponent(params.closingId)}/reopen`,
      {
        method: 'POST',
        body: { motivo: params.motivo },
      }
    ),

  archiveRecords: async (params: {
    module: ClosingModuleKey;
    reason: string;
    recordIds?: string[];
    categoria?: string;
    estado?: string;
    establecimiento?: string;
    fechaInicio?: string;
    fechaFin?: string;
  }): Promise<{ archivedCount: number }> =>
    apiRequest('/records/archive', {
      method: 'POST',
      body: params,
    }),

  restoreArchivedRecords: async (params: {
    module: ClosingModuleKey;
    recordIds: string[];
  }): Promise<{ restoredCount: number }> =>
    apiRequest('/records/restore', {
      method: 'POST',
      body: params,
    }),

  getSatState: async (): Promise<any> => {
    return localApiRequest<any>('/sat/state', { method: 'GET' });
  },

  startAdnAssessment: async (): Promise<any> => {
    return localApiRequest<any>('/sat/adn/start', { method: 'POST' });
  },

  answerAdnQuestion: async (params: {
    assessmentId: string;
    questionId: string;
    value: unknown;
  }): Promise<any> => {
    return localApiRequest<any>('/sat/adn/answer', {
      method: 'POST',
      body: params,
    });
  },

  getAdnResult: async (assessmentId: string): Promise<any> => {
    return localApiRequest<any>(`/sat/adn/result/${encodeURIComponent(assessmentId)}`, {
      method: 'GET',
    });
  },

  resetAdnAssessment: async (): Promise<any> => {
    return localApiRequest<any>('/sat/adn/reset', { method: 'POST' });
  },

  downloadPeriodSummaryCsv: (closing: PeriodClosingRecord) => {
    const csv = PeriodClosingService.buildPeriodCsvReport(closing);
    triggerBrowserDownload(
      `Cierre_${closing.periodKey}_${closing.id}.csv`,
      new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
    );
  },

  downloadPeriodSummaryJson: (closing: PeriodClosingRecord) => {
    triggerBrowserDownload(
      `Cierre_${closing.periodKey}_${closing.id}.json`,
      new Blob([JSON.stringify(closing, null, 2)], { type: 'application/json;charset=utf-8' })
    );
  },
};

export { getEmpresaId };
