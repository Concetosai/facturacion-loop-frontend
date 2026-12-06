import type {
  ClosingModuleKey,
  PeriodClosingAuditEvent,
  PeriodClosingIncludedRecord,
  PeriodClosingPreview,
  PeriodClosingRecord,
  PeriodClosingSummary,
  PortalStateResponse,
} from '../types/portal';
import { normalizeText } from './universalFilterService';

const MONTH_NAMES = [
  '',
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const ALL_CLOSING_MODULES: ClosingModuleKey[] = [
  'gastos',
  'compras',
  'recibos',
  'facturas',
  'documentos',
  'solicitudes',
];

export const CLOSING_MODULE_LABELS: Record<ClosingModuleKey, string> = {
  gastos: 'Mis Gastos',
  compras: 'Mis Compras',
  recibos: 'Mis Recibos y pagos',
  facturas: 'Mis Facturas',
  documentos: 'Mis Documentos',
  solicitudes: 'Solicitudes',
};

export interface PeriodClosingScopeInput {
  year: number;
  month: number; // 1..12 or 0 for custom range
  fechaInicio?: string;
  fechaFin?: string;
  modules: ClosingModuleKey[];
  categories?: string[];
}

export function resolvePeriodBounds(input: PeriodClosingScopeInput): {
  periodKey: string;
  periodLabel: string;
  fechaInicio: string;
  fechaFin: string;
} {
  if (input.month >= 1 && input.month <= 12) {
    const start = new Date(input.year, input.month - 1, 1);
    const end = new Date(input.year, input.month, 0);
    const mm = String(input.month).padStart(2, '0');
    const lastDay = String(end.getDate()).padStart(2, '0');
    return {
      periodKey: `${input.year}-${mm}`,
      periodLabel: `${MONTH_NAMES[input.month]} ${input.year}`,
      fechaInicio: input.fechaInicio?.slice(0, 10) || `${input.year}-${mm}-01`,
      fechaFin: input.fechaFin?.slice(0, 10) || `${input.year}-${mm}-${lastDay}`,
    };
  }

  const startStr = (input.fechaInicio || new Date().toISOString()).slice(0, 10);
  const endStr = (input.fechaFin || startStr).slice(0, 10);
  return {
    periodKey: `${startStr}_${endStr}`,
    periodLabel: `Periodo ${startStr} a ${endStr}`,
    fechaInicio: startStr,
    fechaFin: endStr,
  };
}

function inDateRange(dateStr: string | undefined, start: string, end: string): boolean {
  const iso = (dateStr || '').slice(0, 10);
  if (!iso) return false;
  return iso >= start && iso <= end;
}

function matchesCategories(category: string | undefined, categories?: string[]): boolean {
  if (!categories || categories.length === 0) return true;
  const norm = normalizeText(category);
  return categories.some((c) => normalizeText(c) === norm);
}

export class PeriodClosingService {
  static buildClosingPreview(
    state: PortalStateResponse,
    input: PeriodClosingScopeInput
  ): PeriodClosingPreview {
    const bounds = resolvePeriodBounds(input);
    const modules = input.modules.length > 0 ? input.modules : ALL_CLOSING_MODULES;
    const categories = (input.categories || []).filter(Boolean);
    const cid = state.company.id;

    const existingClosings = (state.periodClosings || []).filter(
      (c) => c.companyId === cid && c.periodKey === bounds.periodKey && c.status === 'Cerrado'
    );
    const alreadyClosedModules = modules.filter((m) =>
      existingClosings.some((c) => c.modules.includes(m))
    );

    const includedRecords: PeriodClosingIncludedRecord[] = [];
    const referencedDocIds = new Set<string>();

    let totalGastos = 0;
    let totalCompras = 0;
    let totalRecibos = 0;
    let totalFacturas = 0;
    let unprocessedOcrDocuments = 0;
    let pendingRecords = 0;
    let possibleDuplicates = 0;
    let recordsWithObservations = 0;

    // Detección de posible duplicado cruzado Gastos↔Compras (mismo proveedor/RFC,
    // monto y fecha ±1 día). Solo marca el aviso: no altera los totales.
    const normKey = (s?: string) => normalizeText(s || '').trim();
    const normRfcKey = (s?: string) => (s || '').trim().toUpperCase();
    const dayDiffKey = (a?: string, b?: string): number => {
      if (!a || !b) return Number.POSITIVE_INFINITY;
      const ta = Date.parse(a.slice(0, 10));
      const tb = Date.parse(b.slice(0, 10));
      if (Number.isNaN(ta) || Number.isNaN(tb)) return Number.POSITIVE_INFINITY;
      return Math.abs(ta - tb) / 86400000;
    };
    const sameSupplierKey = (
      aName?: string,
      aRfc?: string,
      bName?: string,
      bRfc?: string
    ): boolean =>
      Boolean(
        (aRfc && bRfc && normRfcKey(aRfc) === normRfcKey(bRfc)) ||
          (aName && bName && normKey(aName) === normKey(bName))
      );
    const periodGastos: Array<{ proveedor?: string; rfc?: string; fecha: string; monto: number }> = [];
    const periodCompras: Array<{ proveedor?: string; rfc?: string; fecha: string; monto: number }> = [];

    if (modules.includes('gastos')) {
      const seenKeys = new Map<string, number>();
      for (const exp of state.expenses) {
        if (exp.companyId !== cid || exp.archived) continue;
        if (!inDateRange(exp.fecha, bounds.fechaInicio, bounds.fechaFin)) continue;
        if (!matchesCategories(exp.categoria, categories)) continue;

        totalGastos += exp.monto;
        if (exp.documentoId) referencedDocIds.add(exp.documentoId);
        if (exp.estadoRevision !== 'Validado') pendingRecords += 1;
        if (exp.notasObservaciones || (exp.notasHistorial && exp.notasHistorial.length > 0)) {
          recordsWithObservations += 1;
        }
        const dupKey = `${exp.fecha.slice(0, 10)}|${exp.monto.toFixed(2)}`;
        seenKeys.set(dupKey, (seenKeys.get(dupKey) || 0) + 1);
        periodGastos.push({
          proveedor: exp.proveedor,
          rfc: exp.rfcEmisor,
          fecha: exp.fecha,
          monto: exp.monto,
        });

        includedRecords.push({
          module: 'gastos',
          recordId: exp.id,
          label: `${exp.concepto}${exp.proveedor ? ` · ${exp.proveedor}` : ''}`,
          date: exp.fecha.slice(0, 10),
          amount: exp.monto,
          documentoId: exp.documentoId,
          archivoNombre: exp.archivoNombre,
          category: exp.categoria,
        });
      }
      for (const count of seenKeys.values()) {
        if (count > 1) possibleDuplicates += count - 1;
      }
    }

    if (modules.includes('compras')) {
      for (const pur of state.purchases) {
        if (pur.companyId !== cid || pur.archived) continue;
        if (!inDateRange(pur.fecha, bounds.fechaInicio, bounds.fechaFin)) continue;
        if (!matchesCategories(pur.categoria, categories)) continue;

        totalCompras += pur.total;
        if (pur.documentoId) referencedDocIds.add(pur.documentoId);
        if ((pur.estadoRevision && pur.estadoRevision !== 'Validado') || pur.estadoComprobante === 'Sin comprobante') {
          pendingRecords += 1;
        }
        periodCompras.push({
          proveedor: pur.proveedor,
          rfc: pur.rfcProveedor,
          fecha: pur.fecha,
          monto: pur.total,
        });
        includedRecords.push({
          module: 'compras',
          recordId: pur.id,
          label: `${pur.proveedor} · ${pur.concepto}`,
          date: pur.fecha.slice(0, 10),
          amount: pur.total,
          documentoId: pur.documentoId,
          archivoNombre: pur.archivoNombre,
          category: pur.categoria,
        });
      }
    }

    // Duplicado cruzado Gastos↔Compras: mismo proveedor/RFC + monto + fecha ±1 día.
    // Se cuenta como posible duplicado (aviso). No modifica los totales.
    if (modules.includes('gastos') && modules.includes('compras')) {
      const matchedCompras = new Set<number>();
      for (const gasto of periodGastos) {
        const idx = periodCompras.findIndex(
          (compra, i) =>
            !matchedCompras.has(i) &&
            Math.abs(compra.monto - gasto.monto) <= 0.5 &&
            dayDiffKey(gasto.fecha, compra.fecha) <= 1 &&
            sameSupplierKey(gasto.proveedor, gasto.rfc, compra.proveedor, compra.rfc)
        );
        if (idx >= 0) {
          matchedCompras.add(idx);
          possibleDuplicates += 1;
        }
      }
    }

    if (modules.includes('recibos')) {
      for (const rec of state.receipts) {
        if (rec.companyId !== cid || rec.archived) continue;
        if (!inDateRange(rec.fechaPago, bounds.fechaInicio, bounds.fechaFin)) continue;
        if (!matchesCategories(rec.tipoRecibo || 'Recibo de pago', categories)) continue;

        // Un recibo ligado a una operación (factura/compra/gasto/venta) ya está
        // contado por esa operación, por lo que no suma al cierre. Un recibo sin
        // vínculo (anticipo o pago sin operación) sí suma.
        if (!rec.linkedEntityId) totalRecibos += rec.monto;
        if (rec.documentoId) referencedDocIds.add(rec.documentoId);
        if (rec.estadoRevision !== 'Validado') pendingRecords += 1;
        includedRecords.push({
          module: 'recibos',
          recordId: rec.id,
          label: `${rec.cliente} · Ref. ${rec.referencia}`,
          date: rec.fechaPago.slice(0, 10),
          amount: rec.monto,
          documentoId: rec.documentoId,
          archivoNombre: rec.archivoNombre,
          category: rec.tipoRecibo || 'Recibo de pago',
        });
      }
    }

    if (modules.includes('facturas')) {
      for (const inv of state.invoices) {
        if (inv.companyId !== cid || inv.archived) continue;
        if (!inDateRange(inv.fechaEmision, bounds.fechaInicio, bounds.fechaFin)) continue;
        if (!matchesCategories(inv.tipoComprobante || 'Ingreso', categories)) continue;

        totalFacturas += inv.total;
        if (inv.estadoTimbrado === 'Por confirmar' || inv.estadoPago === 'Pendiente de pago') {
          pendingRecords += 1;
        }
        includedRecords.push({
          module: 'facturas',
          recordId: inv.id,
          label: `CFDI ${inv.serie}-${inv.folio} · ${inv.nombreContraparte}`,
          date: inv.fechaEmision.slice(0, 10),
          amount: inv.total,
          category: inv.direction,
        });
      }
    }

    if (modules.includes('documentos')) {
      for (const doc of state.documents) {
        if (doc.companyId !== cid || doc.archived) continue;
        if (!inDateRange(doc.fechaSubida, bounds.fechaInicio, bounds.fechaFin)) continue;
        if (!matchesCategories(doc.categoria, categories)) continue;

        referencedDocIds.add(doc.id);
        if (!doc.extraction || doc.processingStatus === 'Datos pendientes de confirmación') {
          unprocessedOcrDocuments += 1;
        }
        if (doc.estado === 'Pendiente de revisión' || doc.estado === 'Requiere corrección') {
          pendingRecords += 1;
        }
        if ((doc.extraction?.assistant?.duplicates?.length || 0) > 0) {
          possibleDuplicates += 1;
        }
        if (doc.comentarioContador || (doc.extraction?.assistant?.accountantObservations?.length || 0) > 0) {
          recordsWithObservations += 1;
        }
        includedRecords.push({
          module: 'documentos',
          recordId: doc.id,
          label: doc.nombreArchivo,
          date: doc.fechaSubida.slice(0, 10),
          documentoId: doc.id,
          archivoNombre: doc.nombreArchivo,
          category: doc.categoria,
        });
      }
    }

    if (modules.includes('solicitudes')) {
      for (const reqItem of state.requests) {
        if (reqItem.companyId !== cid || reqItem.archived) continue;
        if (!inDateRange(reqItem.fechaSolicitud, bounds.fechaInicio, bounds.fechaFin)) continue;
        if (!matchesCategories(reqItem.categoriaSugerida, categories)) continue;

        if (['Pendiente', 'En proceso', 'Requiere corrección'].includes(reqItem.estado)) {
          pendingRecords += 1;
        }
        includedRecords.push({
          module: 'solicitudes',
          recordId: reqItem.id,
          label: reqItem.titulo,
          date: reqItem.fechaSolicitud.slice(0, 10),
          category: reqItem.categoriaSugerida,
        });
      }
    }

    const totalOperaciones = totalGastos + totalCompras + totalRecibos + totalFacturas;
    const summary: PeriodClosingSummary = {
      totalRecords: includedRecords.length,
      totalOperaciones,
      totalGastos,
      totalCompras,
      totalRecibos,
      totalFacturas,
      attachedDocuments: referencedDocIds.size,
      unprocessedOcrDocuments,
      pendingRecords,
      possibleDuplicates,
      recordsWithObservations,
    };

    const warnings: string[] = [];
    if (alreadyClosedModules.length > 0) {
      warnings.push(
        `Los módulos ${alreadyClosedModules.map((m) => CLOSING_MODULE_LABELS[m]).join(', ')} ya cuentan con un cierre activo para ${bounds.periodLabel}.`
      );
    }
    if (pendingRecords > 0) {
      warnings.push(
        `Hay ${pendingRecords} registro(s) pendientes de validación o revisión. Puedes continuar si deseas archivar administrativamente la vista operativa.`
      );
    }
    if (unprocessedOcrDocuments > 0) {
      warnings.push(
        `Existen ${unprocessedOcrDocuments} documento(s) sin OCR estructurado o pendientes de confirmación.`
      );
    }
    if (possibleDuplicates > 0) {
      warnings.push(
        `Se detectaron ${possibleDuplicates} posible(s) coincidencia(s) duplicada(s) en el periodo.`
      );
    }
    if (includedRecords.length === 0) {
      warnings.push('No se encontraron registros operativos activos dentro del rango y alcance seleccionados.');
    }

    return {
      periodKey: bounds.periodKey,
      periodLabel: bounds.periodLabel,
      fechaInicio: bounds.fechaInicio,
      fechaFin: bounds.fechaFin,
      modules,
      categories,
      alreadyClosedModules,
      summary,
      warnings,
      includedRecords,
    };
  }

  static executePeriodClosing(
    state: PortalStateResponse,
    input: PeriodClosingScopeInput & { actorName: string; note?: string }
  ): {
    closing: PeriodClosingRecord;
    idempotentHit: boolean;
    affectedCount: number;
  } {
    const preview = this.buildClosingPreview(state, input);
    const cid = state.company.id;
    const nowIso = new Date().toISOString();

    // Idempotent check: if an identical active Cerrado closing exists for same period + modules + categories
    const sortedModules = [...preview.modules].sort().join(',');
    const sortedCats = [...preview.categories].sort().join(',');
    const existing = (state.periodClosings || []).find(
      (c) =>
        c.companyId === cid &&
        c.periodKey === preview.periodKey &&
        c.status === 'Cerrado' &&
        [...c.modules].sort().join(',') === sortedModules &&
        [...c.categories].sort().join(',') === sortedCats
    );

    if (existing && preview.includedRecords.length === 0) {
      return { closing: existing, idempotentHit: true, affectedCount: 0 };
    }

    const closingId = `cierre_${Date.now()}`;
    const includedIdsByModule = new Map<ClosingModuleKey, Set<string>>();
    for (const item of preview.includedRecords) {
      if (!includedIdsByModule.has(item.module)) {
        includedIdsByModule.set(item.module, new Set());
      }
      includedIdsByModule.get(item.module)!.add(item.recordId);
    }

    const archiveReason = `Cierre administrativo de periodo: ${preview.periodLabel}`;

    const gastosIds = includedIdsByModule.get('gastos');
    if (gastosIds) {
      state.expenses.forEach((e) => {
        if (e.companyId === cid && gastosIds.has(e.id)) {
          e.archived = true;
          e.archivedAt = nowIso;
          e.archivedBy = input.actorName;
          e.archivedReason = archiveReason;
          e.closedPeriodId = closingId;
          e.closedPeriodLabel = preview.periodLabel;
        }
      });
    }

    const comprasIds = includedIdsByModule.get('compras');
    if (comprasIds) {
      state.purchases.forEach((p) => {
        if (p.companyId === cid && comprasIds.has(p.id)) {
          p.archived = true;
          p.archivedAt = nowIso;
          p.archivedBy = input.actorName;
          p.archivedReason = archiveReason;
          p.closedPeriodId = closingId;
          p.closedPeriodLabel = preview.periodLabel;
        }
      });
    }

    const recibosIds = includedIdsByModule.get('recibos');
    if (recibosIds) {
      state.receipts.forEach((r) => {
        if (r.companyId === cid && recibosIds.has(r.id)) {
          r.archived = true;
          r.archivedAt = nowIso;
          r.archivedBy = input.actorName;
          r.archivedReason = archiveReason;
          r.closedPeriodId = closingId;
          r.closedPeriodLabel = preview.periodLabel;
        }
      });
    }

    const facturasIds = includedIdsByModule.get('facturas');
    if (facturasIds) {
      state.invoices.forEach((inv) => {
        if (inv.companyId === cid && facturasIds.has(inv.id)) {
          inv.archived = true;
          inv.archivedAt = nowIso;
          inv.archivedBy = input.actorName;
          inv.archivedReason = archiveReason;
          inv.closedPeriodId = closingId;
          inv.closedPeriodLabel = preview.periodLabel;
        }
      });
    }

    const docsIds = includedIdsByModule.get('documentos');
    if (docsIds) {
      state.documents.forEach((d) => {
        if (d.companyId === cid && docsIds.has(d.id)) {
          d.archived = true;
          d.archivedAt = nowIso;
          d.archivedBy = input.actorName;
          d.archivedReason = archiveReason;
          d.closedPeriodId = closingId;
          d.closedPeriodLabel = preview.periodLabel;
        }
      });
    }

    const reqIds = includedIdsByModule.get('solicitudes');
    if (reqIds) {
      state.requests.forEach((r) => {
        if (r.companyId === cid && reqIds.has(r.id)) {
          r.archived = true;
          r.archivedAt = nowIso;
          r.archivedBy = input.actorName;
          r.archivedReason = archiveReason;
          r.closedPeriodId = closingId;
          r.closedPeriodLabel = preview.periodLabel;
        }
      });
    }

    const closing: PeriodClosingRecord = {
      id: closingId,
      companyId: cid,
      periodKey: preview.periodKey,
      periodLabel: preview.periodLabel,
      year: input.year,
      month: input.month,
      fechaInicio: preview.fechaInicio,
      fechaFin: preview.fechaFin,
      modules: preview.modules,
      categories: preview.categories,
      status: 'Cerrado',
      closedAt: nowIso,
      closedBy: input.actorName,
      note: input.note?.trim() || undefined,
      summary: preview.summary,
      includedRecords: preview.includedRecords,
      reopenHistory: [],
      auditLog: [
        {
          id: `caud_${Date.now()}`,
          timestamp: nowIso,
          action: 'cierre',
          actorName: input.actorName,
          detail: `Cierre administrativo ejecutado sobre ${preview.includedRecords.length} registro(s) en ${preview.modules.map((m) => CLOSING_MODULE_LABELS[m]).join(', ')}.`,
        },
      ],
    };

    state.periodClosings = [closing, ...(state.periodClosings || [])];
    return {
      closing,
      idempotentHit: false,
      affectedCount: preview.includedRecords.length,
    };
  }

  static reopenPeriod(
    state: PortalStateResponse,
    params: { closingId: string; actorName: string; motivo: string }
  ): PeriodClosingRecord {
    const motivo = (params.motivo || '').trim();
    if (motivo.length < 5) {
      throw new Error('Debes indicar un motivo claro de reapertura (mínimo 5 caracteres).');
    }

    const closing = (state.periodClosings || []).find(
      (c) => c.id === params.closingId && c.companyId === state.company.id
    );
    if (!closing) {
      throw new Error('Periodo archivado no encontrado.');
    }
    if (closing.status === 'Reabierto') {
      throw new Error('Este cierre ya fue reabierto anteriormente.');
    }

    const nowIso = new Date().toISOString();
    const affectedIds: string[] = [];

    const unlock = <
      T extends {
        id: string;
        companyId: string;
        archived?: boolean;
        archivedAt?: string;
        archivedBy?: string;
        archivedReason?: string;
        closedPeriodId?: string;
        closedPeriodLabel?: string;
      }
    >(
      list: T[]
    ) => {
      list.forEach((item) => {
        if (item.companyId === state.company.id && item.closedPeriodId === closing.id) {
          item.archived = false;
          item.archivedAt = undefined;
          item.archivedBy = undefined;
          item.archivedReason = undefined;
          item.closedPeriodId = undefined;
          item.closedPeriodLabel = undefined;
          affectedIds.push(item.id);
        }
      });
    };

    unlock(state.expenses);
    unlock(state.purchases);
    unlock(state.receipts);
    unlock(state.invoices);
    unlock(state.documents);
    unlock(state.requests);

    closing.status = 'Reabierto';
    closing.reopenHistory.push({
      id: `reopen_${Date.now()}`,
      timestamp: nowIso,
      actorName: params.actorName,
      motivo,
      affectedRecordCount: affectedIds.length,
      affectedRecordIds: affectedIds,
    });
    closing.auditLog.push({
      id: `caud_${Date.now()}`,
      timestamp: nowIso,
      action: 'reapertura',
      actorName: params.actorName,
      detail: `Reapertura controlada (${affectedIds.length} registros restaurados a vista operativa). Motivo: ${motivo}`,
    });

    return closing;
  }

  static archiveRecordsByCriteria(
    state: PortalStateResponse,
    params: {
      module: ClosingModuleKey;
      actorName: string;
      reason: string;
      recordIds?: string[];
      categoria?: string;
      estado?: string;
      establecimiento?: string;
      fechaInicio?: string;
      fechaFin?: string;
    }
  ): { archivedCount: number } {
    const cid = state.company.id;
    const nowIso = new Date().toISOString();
    const reason = (params.reason || '').trim() || 'Archivado administrativo por criterio';
    const idSet = params.recordIds && params.recordIds.length > 0 ? new Set(params.recordIds) : null;
    let archivedCount = 0;

    const shouldArchive = (
      id: string,
      date: string,
      cat?: string,
      status?: string,
      vendor?: string
    ): boolean => {
      if (idSet) return idSet.has(id);
      if (params.fechaInicio && date.slice(0, 10) < params.fechaInicio) return false;
      if (params.fechaFin && date.slice(0, 10) > params.fechaFin) return false;
      if (params.categoria && normalizeText(cat) !== normalizeText(params.categoria)) return false;
      if (params.estado && normalizeText(status) !== normalizeText(params.estado)) return false;
      if (params.establecimiento && !normalizeText(vendor).includes(normalizeText(params.establecimiento))) {
        return false;
      }
      return true;
    };

    const applyArchive = <
      T extends {
        id: string;
        companyId: string;
        archived?: boolean;
        archivedAt?: string;
        archivedBy?: string;
        archivedReason?: string;
      }
    >(
      item: T
    ) => {
      if (!item.archived) {
        item.archived = true;
        item.archivedAt = nowIso;
        item.archivedBy = params.actorName;
        item.archivedReason = reason;
        archivedCount += 1;
      }
    };

    if (params.module === 'gastos') {
      state.expenses.forEach((e) => {
        if (
          e.companyId === cid &&
          shouldArchive(e.id, e.fecha, e.categoria, e.estadoRevision, e.proveedor || e.razonSocialEmisor)
        ) {
          applyArchive(e);
        }
      });
    } else if (params.module === 'compras') {
      state.purchases.forEach((p) => {
        if (p.companyId === cid && shouldArchive(p.id, p.fecha, p.categoria, p.estadoComprobante, p.proveedor)) {
          applyArchive(p);
        }
      });
    } else if (params.module === 'recibos') {
      state.receipts.forEach((r) => {
        if (
          r.companyId === cid &&
          shouldArchive(r.id, r.fechaPago, r.tipoRecibo, r.estadoRevision, r.cliente)
        ) {
          applyArchive(r);
        }
      });
    } else if (params.module === 'facturas') {
      state.invoices.forEach((inv) => {
        if (
          inv.companyId === cid &&
          shouldArchive(inv.id, inv.fechaEmision, inv.tipoComprobante, inv.estadoTimbrado, inv.nombreContraparte)
        ) {
          applyArchive(inv);
        }
      });
    } else if (params.module === 'documentos') {
      state.documents.forEach((d) => {
        if (
          d.companyId === cid &&
          shouldArchive(d.id, d.fechaSubida, d.categoria, d.estado, d.subidoPor)
        ) {
          applyArchive(d);
        }
      });
    } else if (params.module === 'solicitudes') {
      state.requests.forEach((r) => {
        if (
          r.companyId === cid &&
          shouldArchive(r.id, r.fechaSolicitud, r.categoriaSugerida, r.estado, r.solicitadoPor)
        ) {
          applyArchive(r);
        }
      });
    }

    return { archivedCount };
  }

  static restoreArchivedRecords(
    state: PortalStateResponse,
    params: { module: ClosingModuleKey; recordIds: string[]; actorName: string }
  ): { restoredCount: number } {
    const cid = state.company.id;
    const idSet = new Set(params.recordIds);
    let restoredCount = 0;

    const restore = <
      T extends {
        id: string;
        companyId: string;
        archived?: boolean;
        archivedAt?: string;
        archivedBy?: string;
        archivedReason?: string;
        closedPeriodId?: string;
        closedPeriodLabel?: string;
      }
    >(
      list: T[]
    ) => {
      list.forEach((item) => {
        if (item.companyId === cid && idSet.has(item.id) && item.archived) {
          item.archived = false;
          item.archivedAt = undefined;
          item.archivedBy = undefined;
          item.archivedReason = undefined;
          item.closedPeriodId = undefined;
          item.closedPeriodLabel = undefined;
          restoredCount += 1;
        }
      });
    };

    if (params.module === 'gastos') restore(state.expenses);
    if (params.module === 'compras') restore(state.purchases);
    if (params.module === 'recibos') restore(state.receipts);
    if (params.module === 'facturas') restore(state.invoices);
    if (params.module === 'documentos') restore(state.documents);
    if (params.module === 'solicitudes') restore(state.requests);

    return { restoredCount };
  }

  static detectClosedPeriodForDate(
    state: PortalStateResponse,
    dateStr: string | undefined,
    targetModule: ClosingModuleKey
  ): PeriodClosingRecord | undefined {
    const iso = (dateStr || '').slice(0, 10);
    if (!iso) return undefined;
    return (state.periodClosings || []).find(
      (c) =>
        c.companyId === state.company.id &&
        c.status === 'Cerrado' &&
        c.modules.includes(targetModule) &&
        iso >= c.fechaInicio &&
        iso <= c.fechaFin
    );
  }

  static buildPeriodCsvReport(closing: PeriodClosingRecord): string {
    const header = ['Modulo', 'ID Registro', 'Fecha', 'Categoria', 'Concepto / Referencia', 'Importe', 'Documento Adjunto'].join(',');
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = closing.includedRecords.map((r) =>
      [
        escapeCsv(CLOSING_MODULE_LABELS[r.module]),
        escapeCsv(r.recordId),
        escapeCsv(r.date),
        escapeCsv(r.category || ''),
        escapeCsv(r.label),
        escapeCsv(r.amount !== undefined ? r.amount.toFixed(2) : ''),
        escapeCsv(r.archivoNombre || ''),
      ].join(',')
    );
    const meta = [
      `"Periodo","${closing.periodLabel} (${closing.fechaInicio} a ${closing.fechaFin})"`,
      `"Estado","${closing.status}"`,
      `"Cerrado por","${closing.closedBy}"`,
      `"Fecha cierre","${closing.closedAt}"`,
      `"Total operaciones","$${closing.summary.totalOperaciones.toFixed(2)}"`,
      '',
    ];
    return [...meta, header, ...rows].join('\n');
  }
}

export function appendAuditToClosings(
  closings: PeriodClosingRecord[] | undefined,
  closingId: string,
  event: PeriodClosingAuditEvent
): PeriodClosingRecord[] {
  return (closings || []).map((c) =>
    c.id === closingId ? { ...c, auditLog: [...c.auditLog, event] } : c
  );
}
