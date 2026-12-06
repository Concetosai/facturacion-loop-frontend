import type {
  AssistantInsight,
  CanonicalStructuredOutput,
  DocumentCategory,
  DuplicateMatch,
  ExpenseRecord,
  InvoiceRecord,
  ModuleIntegrationSuggestion,
  PortalDocument,
  PurchaseRecord,
  ReceiptRecord,
  RecognizedDocumentType,
  RelatedRecordMatch,
} from '../../types/portal.ts';
import type { DataValidationReport } from './DataValidator.ts';
import { DocumentClassifier } from './DocumentClassifier.ts';

export interface PortalContextSnapshot {
  documents?: Array<
    Pick<
      PortalDocument,
      'id' | 'nombreArchivo' | 'fileHash' | 'fechaSubida' | 'estado' | 'extraction'
    >
  >;
  invoices?: Array<
    Pick<
      InvoiceRecord,
      'id' | 'serie' | 'folio' | 'uuid' | 'rfcContraparte' | 'nombreContraparte' | 'total' | 'fechaEmision' | 'direction'
    >
  >;
  purchases?: Array<
    Pick<
      PurchaseRecord,
      'id' | 'proveedor' | 'rfcProveedor' | 'total' | 'fecha' | 'documentoId'
    >
  >;
  receipts?: Array<
    Pick<
      ReceiptRecord,
      'id' | 'cliente' | 'monto' | 'fechaPago' | 'referencia' | 'documentoId'
    >
  >;
  expenses?: Array<
    Pick<
      ExpenseRecord,
      'id' | 'concepto' | 'monto' | 'fecha' | 'documentoId'
    >
  >;
}

export class DocumentAssistant {
  static buildInsights(params: {
    fileHash?: string;
    currentDocumentId?: string;
    recognizedType: RecognizedDocumentType;
    suggestedCategory: DocumentCategory;
    structured: CanonicalStructuredOutput;
    validation: DataValidationReport;
    ocrText: string;
    context?: PortalContextSnapshot;
  }): AssistantInsight {
    const {
      fileHash,
      currentDocumentId,
      recognizedType,
      structured,
      validation,
      ocrText,
      context,
    } = params;

    const duplicates: DuplicateMatch[] = [];
    const relatedRecords: RelatedRecordMatch[] = [];

    const uuid = structured.transaction.uuid?.toUpperCase();
    const folio = structured.transaction.folio?.trim();
    const issuerRfc = structured.issuer.rfc?.toUpperCase();
    const issuerName = structured.issuer.name?.toLowerCase();
    const total = structured.transaction.total;
    const datePrefix = structured.transaction.date?.slice(0, 10);
    const reference =
      structured.transaction.tracking_key || structured.transaction.reference;

    // 1. Duplicate checks across documents
    for (const doc of context?.documents || []) {
      if (currentDocumentId && doc.id === currentDocumentId) continue;
      if (fileHash && doc.fileHash && doc.fileHash === fileHash) {
        duplicates.push({
          type: 'file_hash',
          matchedId: doc.id,
          matchedSource: 'document',
          matchedLabel: doc.nombreArchivo,
          reason: 'Archivo idéntico ya registrado en el portal (huella SHA-256 coincidente).',
        });
        continue;
      }

      const otherUuid = doc.extraction?.fields
        .find((f) => f.key === 'uuid')
        ?.value?.toUpperCase();
      if (uuid && otherUuid && uuid === otherUuid) {
        duplicates.push({
          type: 'uuid',
          matchedId: doc.id,
          matchedSource: 'document',
          matchedLabel: doc.nombreArchivo,
          reason: `El UUID ${uuid} ya existe en otro documento cargado.`,
        });
        continue;
      }

      const otherTotal = Number(
        doc.extraction?.fields.find((f) => f.key === 'total' || f.key === 'importe')
          ?.value || 'NaN'
      );
      const otherDate = doc.extraction?.fields
        .find((f) => f.key === 'fecha_emision' || f.key === 'fecha')
        ?.value?.slice(0, 10);
      const otherRef =
        doc.extraction?.fields.find((f) => f.key === 'clave_rastreo' || f.key === 'referencia')
          ?.value;

      if (
        total !== null &&
        !Number.isNaN(otherTotal) &&
        Math.abs(total - otherTotal) < 0.05 &&
        datePrefix &&
        otherDate === datePrefix &&
        ((reference && otherRef && reference === otherRef) ||
          (folio &&
            doc.extraction?.fields.find((f) => f.key === 'folio')?.value === folio))
      ) {
        duplicates.push({
          type: 'amount_date_ref',
          matchedId: doc.id,
          matchedSource: 'document',
          matchedLabel: doc.nombreArchivo,
          reason: `Coincide importe ($${total.toFixed(2)}), fecha (${datePrefix}) y folio/referencia.`,
        });
      }
    }

    // 2. Duplicate & relation checks across invoices
    for (const inv of context?.invoices || []) {
      if (uuid && inv.uuid && uuid === inv.uuid.toUpperCase()) {
        duplicates.push({
          type: 'uuid',
          matchedId: inv.id,
          matchedSource: 'invoice',
          matchedLabel: `CFDI ${inv.serie}-${inv.folio} (${inv.nombreContraparte})`,
          reason: `Este CFDI (UUID ${uuid.slice(0, 8)}…) ya figura en Mis Facturas.`,
        });
      } else if (
        issuerRfc &&
        inv.rfcContraparte.toUpperCase() === issuerRfc &&
        folio &&
        inv.folio.replace(/\D/g, '') === folio.replace(/\D/g, '')
      ) {
        duplicates.push({
          type: 'folio_rfc',
          matchedId: inv.id,
          matchedSource: 'invoice',
          matchedLabel: `CFDI ${inv.serie}-${inv.folio} (${inv.nombreContraparte})`,
          reason: `Mismo emisor (${issuerRfc}) y folio (${folio}) que una factura registrada.`,
        });
      } else if (
        total !== null &&
        Math.abs(inv.total - total) < 1 &&
        ((issuerRfc && inv.rfcContraparte.toUpperCase() === issuerRfc) ||
          (issuerName && inv.nombreContraparte.toLowerCase().includes(issuerName.slice(0, 8))))
      ) {
        relatedRecords.push({
          source: 'invoice',
          id: inv.id,
          label: `CFDI ${inv.serie}-${inv.folio} · ${inv.nombreContraparte} ($${inv.total.toLocaleString('es-MX')})`,
          matchReason: 'Coincidencia de importe y contraparte.',
        });
      }
    }

    // 3. Related records in Purchases & Receipts
    for (const pur of context?.purchases || []) {
      const sameVendor =
        (issuerRfc && pur.rfcProveedor.toUpperCase() === issuerRfc) ||
        (issuerName && pur.proveedor.toLowerCase().includes(issuerName.slice(0, 8)));
      if (total !== null && Math.abs(pur.total - total) < 1 && sameVendor) {
        relatedRecords.push({
          source: 'purchase',
          id: pur.id,
          label: `Compra: ${pur.proveedor} ($${pur.total.toLocaleString('es-MX')})`,
          matchReason: 'Proveedor e importe coincidentes.',
        });
      }
    }

    for (const rec of context?.receipts || []) {
      const refMatch =
        reference &&
        rec.referencia &&
        rec.referencia.toLowerCase().includes(reference.toLowerCase());
      const amountMatch = total !== null && Math.abs(rec.monto - total) < 1;
      if (refMatch || (amountMatch && datePrefix && rec.fechaPago === datePrefix)) {
        relatedRecords.push({
          source: 'receipt',
          id: rec.id,
          label: `Recibo: ${rec.cliente} · ${rec.referencia} ($${rec.monto.toLocaleString('es-MX')})`,
          matchReason: refMatch
            ? 'Referencia bancaria coincidente.'
            : 'Fecha e importe coincidentes.',
        });
      }
    }

    // 4. Expense category suggestion
    const suggestedExpenseCategory = DocumentClassifier.suggestExpenseCategory(
      recognizedType,
      [],
      [],
      `${ocrText} ${structured.issuer.name || ''} ${structured.items.map((i) => i.description).join(' ')}`
    );

    // 5. Module reuse suggestions (never auto-creating definitive accounting entries)
    const moduleSuggestions: ModuleIntegrationSuggestion[] = [];
    if (
      recognizedType === 'Ticket de compra' ||
      recognizedType === 'Recibo de servicio' ||
      recognizedType === 'Nota de venta'
    ) {
      moduleSuggestions.push({
        targetModule: 'gastos',
        label: `Sugerir registro en Mis Gastos${suggestedExpenseCategory ? ` (${suggestedExpenseCategory})` : ''}`,
        suggestedExpenseCategory,
        reason:
          recognizedType === 'Ticket de compra'
            ? 'Clasificado como posible gasto operativo (pendiente de revisión fiscal / CFDI).'
            : 'Recibo de servicio o nota utilizable para control de gastos empresariales.',
      });
    }

    if (
      recognizedType === 'Factura de compra' ||
      recognizedType === 'CFDI' ||
      recognizedType === 'Nota de crédito'
    ) {
      moduleSuggestions.push({
        targetModule: 'compras',
        label: 'Sugerir registro en Mis Compras',
        reason: 'Comprobante de proveedor con desglose de subtotal, impuestos y total.',
      });
      if (structured.transaction.uuid) {
        moduleSuggestions.push({
          targetModule: 'facturas',
          label: 'Relacionar / registrar en Mis Facturas (CFDI)',
          reason: `Incluye UUID ${structured.transaction.uuid.slice(0, 8)}… listo para consulta.`,
        });
      }
    }

    if (recognizedType === 'Comprobante bancario' || recognizedType === 'Recibo de pago') {
      moduleSuggestions.push({
        targetModule: 'recibos',
        label: 'Organizar en Mis Recibos (sujeto a conciliación)',
        reason:
          'Permite vincular transferencia o pago con una cuenta por cobrar/pagar sin marcarla conciliada automáticamente.',
      });
    }

    // Regla: un mismo documento no debe sugerir Gastos y Compras a la vez
    // (evita doble conteo del mismo comprobante en ambos módulos).
    if (moduleSuggestions.some((s) => s.targetModule === 'gastos')) {
      for (let i = moduleSuggestions.length - 1; i >= 0; i -= 1) {
        if (moduleSuggestions[i].targetModule === 'compras') moduleSuggestions.splice(i, 1);
      }
    }

    // 6. Accountant observations
    const accountantObservations: string[] = [];
    if (duplicates.length > 0) {
      accountantObservations.push(
        `Se detectaron ${duplicates.length} posible(s) duplicado(s) en el expediente. Revisar antes de contabilizar.`
      );
    }
    for (const check of validation.arithmeticChecks) {
      if (!check.passed) accountantObservations.push(check.message);
    }
    for (const warn of validation.formatWarnings) {
      accountantObservations.push(warn);
    }
    if (validation.missingCriticalFields.length > 0) {
      accountantObservations.push(
        `Campos clave no identificados: ${validation.missingCriticalFields.join(', ')}.`
      );
    }
    if (recognizedType === 'Ticket de compra' && suggestedExpenseCategory) {
      accountantObservations.push(
        `Asistente sugiere categoría de gasto "${suggestedExpenseCategory}". Verificar si se requiere CFDI para deducibilidad.`
      );
    }
    if (recognizedType === 'Estado de cuenta') {
      accountantObservations.push(
        `${structured.movements.length} movimiento(s) bancario(s) estructurado(s) disponibles para conciliación.`
      );
    }
    if (recognizedType === 'Comprobante bancario') {
      accountantObservations.push(
        'Comprobante bancario informativo: no constituye complemento de pago ni conciliación definitiva.'
      );
    }
    if (accountantObservations.length === 0) {
      accountantObservations.push(
        'Información legible y consistente. Lista para revisión del despacho contable.'
      );
    }

    return {
      duplicates,
      arithmeticChecks: validation.arithmeticChecks,
      missingCriticalFields: validation.missingCriticalFields,
      relatedRecords: relatedRecords.slice(0, 5),
      suggestedExpenseCategory,
      accountantObservations,
      moduleSuggestions,
    };
  }
}
