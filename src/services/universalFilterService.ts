import type {
  AccountantRequest,
  ClientRecord,
  ExpenseRecord,
  InvoiceRecord,
  ModuleViewKey,
  PortalDocument,
  PortalStateResponse,
  PurchaseRecord,
  ReceiptRecord,
  TemporalFilterPreset,
  UniversalFilterState,
} from '../types/portal';

export const DEFAULT_UNIVERSAL_FILTER: UniversalFilterState = {
  query: '',
  preset: 'todos',
  fechaInicio: '',
  fechaFin: '',
  categoria: '',
  tipoOperacion: '',
  formaPago: '',
  estado: '',
  establecimiento: '',
  responsable: '',
  estadoRevisionContable: '',
  includeArchived: false,
};

export function normalizeText(value: string | undefined | null): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolveTemporalRange(
  preset: TemporalFilterPreset,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): { startDate: string; endDate: string } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (preset) {
    case 'hoy': {
      const iso = toIsoDate(today);
      return { startDate: iso, endDate: iso };
    }
    case 'ultimos_7': {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { startDate: toIsoDate(start), endDate: toIsoDate(today) };
    }
    case 'ultimos_30': {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      return { startDate: toIsoDate(start), endDate: toIsoDate(today) };
    }
    case 'esta_semana': {
      const dayOfWeek = today.getDay();
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday = new Date(today);
      monday.setDate(today.getDate() - diffToMonday);
      return { startDate: toIsoDate(monday), endDate: toIsoDate(today) };
    }
    case 'este_mes': {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startDate: toIsoDate(start), endDate: toIsoDate(end) };
    }
    case 'mes_anterior': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { startDate: toIsoDate(start), endDate: toIsoDate(end) };
    }
    case 'anio_actual': {
      const start = new Date(today.getFullYear(), 0, 1);
      const end = new Date(today.getFullYear(), 11, 31);
      return { startDate: toIsoDate(start), endDate: toIsoDate(end) };
    }
    case 'personalizado':
      return {
        startDate: (customStart || '').slice(0, 10),
        endDate: (customEnd || '').slice(0, 10),
      };
    case 'todos':
    default:
      return { startDate: '', endDate: '' };
  }
}

function matchesDateRange(dateStr: string | undefined, startDate: string, endDate: string): boolean {
  if (!startDate && !endDate) return true;
  const iso = (dateStr || '').slice(0, 10);
  if (!iso) return false;
  if (startDate && iso < startDate) return false;
  if (endDate && iso > endDate) return false;
  return true;
}

function matchesTokens(haystackParts: Array<string | number | undefined | null>, query: string): boolean {
  const q = normalizeText(query);
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  const haystack = normalizeText(haystackParts.filter((v) => v !== undefined && v !== null).join(' '));
  return tokens.every((t) => haystack.includes(t));
}

function matchesOption(actual: string | undefined | null, expected: string): boolean {
  if (!expected) return true;
  return normalizeText(actual) === normalizeText(expected);
}

function matchesPartialOption(actual: string | undefined | null, expected: string): boolean {
  if (!expected) return true;
  return normalizeText(actual).includes(normalizeText(expected));
}

export function countActiveFilters(filter: UniversalFilterState): number {
  let count = 0;
  if (filter.query.trim()) count += 1;
  if (filter.preset !== 'todos') count += 1;
  if (filter.categoria) count += 1;
  if (filter.tipoOperacion) count += 1;
  if (filter.formaPago) count += 1;
  if (filter.estado) count += 1;
  if (filter.establecimiento) count += 1;
  if (filter.responsable) count += 1;
  if (filter.estadoRevisionContable) count += 1;
  if (filter.includeArchived) count += 1;
  return count;
}

export function filterInvoices(
  invoices: InvoiceRecord[],
  filter: UniversalFilterState,
  now: Date = new Date()
): InvoiceRecord[] {
  const { startDate, endDate } = resolveTemporalRange(
    filter.preset,
    filter.fechaInicio,
    filter.fechaFin,
    now
  );
  return invoices.filter((inv) => {
    if (!filter.includeArchived && inv.archived) return false;
    if (!matchesDateRange(inv.fechaEmision, startDate, endDate)) return false;
    if (filter.tipoOperacion && !matchesOption(inv.direction, filter.tipoOperacion)) return false;
    if (filter.categoria && !matchesOption(inv.tipoComprobante || 'Ingreso', filter.categoria)) {
      return false;
    }
    if (filter.formaPago && !matchesPartialOption(inv.formaPago, filter.formaPago)) return false;
    if (filter.estado && !matchesOption(inv.estadoTimbrado, filter.estado)) return false;
    if (filter.estadoRevisionContable && !matchesOption(inv.estadoPago || 'Pagada', filter.estadoRevisionContable)) {
      return false;
    }
    if (filter.establecimiento && !matchesPartialOption(inv.nombreContraparte, filter.establecimiento)) {
      return false;
    }
    if (filter.responsable && !matchesPartialOption(inv.responsable || inv.historial?.[0]?.actor, filter.responsable)) {
      return false;
    }
    return matchesTokens(
      [
        inv.serie,
        inv.folio,
        `${inv.serie}-${inv.folio}`,
        inv.uuid,
        inv.rfcContraparte,
        inv.nombreContraparte,
        inv.concepto,
        inv.formaPago,
        inv.metodoPago,
        inv.total,
        inv.fechaEmision,
      ],
      filter.query
    );
  });
}

export function filterPurchases(
  purchases: PurchaseRecord[],
  filter: UniversalFilterState,
  now: Date = new Date()
): PurchaseRecord[] {
  const { startDate, endDate } = resolveTemporalRange(
    filter.preset,
    filter.fechaInicio,
    filter.fechaFin,
    now
  );
  return purchases.filter((p) => {
    if (!filter.includeArchived && p.archived) return false;
    if (!matchesDateRange(p.fecha, startDate, endDate)) return false;
    if (filter.categoria && !matchesOption(p.categoria, filter.categoria)) return false;
    if (filter.tipoOperacion && !matchesOption(p.origen || 'Manual', filter.tipoOperacion)) {
      return false;
    }
    if (filter.formaPago && !matchesPartialOption(p.metodoPago, filter.formaPago)) return false;
    if (filter.estado && !matchesOption(p.estadoComprobante, filter.estado)) return false;
    if (
      filter.estadoRevisionContable &&
      !matchesOption(p.estadoRevision || 'Pendiente de revisión', filter.estadoRevisionContable)
    ) {
      return false;
    }
    if (filter.establecimiento && !matchesPartialOption(p.proveedor, filter.establecimiento)) {
      return false;
    }
    if (filter.responsable && !matchesPartialOption(p.responsable, filter.responsable)) {
      return false;
    }
    return matchesTokens(
      [
        p.proveedor,
        p.rfcProveedor,
        p.concepto,
        p.productosServicios,
        p.categoria,
        p.metodoPago,
        p.total,
        p.fecha,
        p.linkedInvoiceLabel,
      ],
      filter.query
    );
  });
}

export function filterReceipts(
  receipts: ReceiptRecord[],
  filter: UniversalFilterState,
  now: Date = new Date()
): ReceiptRecord[] {
  const { startDate, endDate } = resolveTemporalRange(
    filter.preset,
    filter.fechaInicio,
    filter.fechaFin,
    now
  );
  return receipts.filter((r) => {
    if (!filter.includeArchived && r.archived) return false;
    if (!matchesDateRange(r.fechaPago, startDate, endDate)) return false;
    if (filter.categoria && !matchesOption(r.tipoRecibo || 'Recibo de pago', filter.categoria)) {
      return false;
    }
    if (filter.tipoOperacion && !matchesOption(r.linkedEntityType || 'general', filter.tipoOperacion)) {
      return false;
    }
    if (filter.formaPago && !matchesPartialOption(r.cuentaBancaria, filter.formaPago)) return false;
    if (filter.estado && !matchesOption(r.estadoRevision, filter.estado)) return false;
    if (
      filter.estadoRevisionContable &&
      !matchesOption(r.estadoRevision, filter.estadoRevisionContable)
    ) {
      return false;
    }
    if (filter.establecimiento && !matchesPartialOption(r.cliente, filter.establecimiento)) {
      return false;
    }
    if (filter.responsable && !matchesPartialOption(r.responsable, filter.responsable)) {
      return false;
    }
    return matchesTokens(
      [
        r.cliente,
        r.concepto,
        r.referencia,
        r.cuentaBancaria,
        r.tipoRecibo,
        r.monto,
        r.fechaPago,
        r.linkedEntityLabel,
      ],
      filter.query
    );
  });
}

export function filterExpenses(
  expenses: ExpenseRecord[],
  filter: UniversalFilterState,
  now: Date = new Date()
): ExpenseRecord[] {
  const { startDate, endDate } = resolveTemporalRange(
    filter.preset,
    filter.fechaInicio,
    filter.fechaFin,
    now
  );
  return expenses.filter((e) => {
    if (!filter.includeArchived && e.archived) return false;
    if (!matchesDateRange(e.fecha, startDate, endDate)) return false;
    if (filter.categoria && !matchesOption(e.categoria, filter.categoria)) return false;
    if (
      filter.tipoOperacion &&
      !matchesOption(e.tipoComprobante || e.tipoOperacion || 'Gasto', filter.tipoOperacion)
    ) {
      return false;
    }
    if (filter.formaPago && !matchesPartialOption(e.formaPago, filter.formaPago)) return false;
    if (filter.estado && !matchesOption(e.estadoRevision, filter.estado)) return false;
    if (
      filter.estadoRevisionContable &&
      !matchesOption(e.estadoRevision, filter.estadoRevisionContable)
    ) {
      return false;
    }
    if (
      filter.establecimiento &&
      !matchesPartialOption(e.proveedor || e.razonSocialEmisor || e.sucursal, filter.establecimiento)
    ) {
      return false;
    }
    if (
      filter.responsable &&
      !matchesPartialOption(e.responsable || e.revisadoPor, filter.responsable)
    ) {
      return false;
    }
    return matchesTokens(
      [
        e.concepto,
        e.descripcionDetallada,
        e.categoria,
        e.proveedor,
        e.razonSocialEmisor,
        e.rfcEmisor,
        e.folioTicket,
        e.numeroOperacion,
        e.referenciaPago,
        e.ciudad,
        e.sucursal,
        e.formaPago,
        e.monto,
        e.fecha,
        e.notasObservaciones,
        ...(e.notasHistorial || []).map((n) => n.texto),
      ],
      filter.query
    );
  });
}

export function filterClients(
  clients: ClientRecord[],
  filter: UniversalFilterState,
  now: Date = new Date()
): ClientRecord[] {
  const { startDate, endDate } = resolveTemporalRange(
    filter.preset,
    filter.fechaInicio,
    filter.fechaFin,
    now
  );
  return clients.filter((c) => {
    if (!filter.includeArchived && (c.archived || !c.activo)) return false;
    if (!matchesDateRange(c.fechaRegistro, startDate, endDate)) return false;
    if (filter.tipoOperacion && !matchesOption(c.tipoPersona, filter.tipoOperacion)) return false;
    if (filter.estado && !matchesOption(c.estadoRegistro, filter.estado)) return false;
    if (filter.categoria && !matchesOption(c.usoCfdiHabitual || '', filter.categoria)) return false;
    if (filter.establecimiento && !matchesPartialOption(c.ciudad || c.estado, filter.establecimiento)) {
      return false;
    }
    return matchesTokens(
      [
        c.nombreRazonSocial,
        c.nombreComercial,
        c.rfc,
        c.correo,
        c.correoFacturacion,
        c.telefono,
        c.ciudad,
        c.estado,
        c.usoCfdiHabitual,
      ],
      filter.query
    );
  });
}

export function filterDocuments(
  documents: PortalDocument[],
  filter: UniversalFilterState,
  now: Date = new Date(),
  forceIncludeArchived = false
): PortalDocument[] {
  const { startDate, endDate } = resolveTemporalRange(
    filter.preset,
    filter.fechaInicio,
    filter.fechaFin,
    now
  );
  return documents.filter((d) => {
    if (!filter.includeArchived && !forceIncludeArchived && d.archived) return false;
    if (!matchesDateRange(d.fechaSubida, startDate, endDate)) return false;
    if (filter.categoria && !matchesOption(d.categoria, filter.categoria)) return false;
    if (filter.tipoOperacion && !matchesOption(d.tipoArchivo, filter.tipoOperacion)) return false;
    if (filter.estado && !matchesOption(d.estado, filter.estado)) return false;
    if (
      filter.estadoRevisionContable &&
      !matchesOption(d.processingStatus || d.estado, filter.estadoRevisionContable)
    ) {
      return false;
    }
    if (
      filter.establecimiento &&
      !matchesPartialOption(
        d.extraction?.structuredJson?.issuer?.name || d.linkedRecordLabel,
        filter.establecimiento
      )
    ) {
      return false;
    }
    if (filter.responsable && !matchesPartialOption(d.subidoPor, filter.responsable)) return false;
    const extractedValues = (d.extraction?.fields || []).map((f) => f.value || '').join(' ');
    return matchesTokens(
      [
        d.nombreArchivo,
        d.categoria,
        d.descripcion,
        d.subidoPor,
        d.estado,
        d.linkedRecordLabel,
        d.comentarioContador,
        d.extraction?.recognizedType,
        d.extraction?.textoOcrCompleto,
        extractedValues,
        d.fechaSubida,
      ],
      filter.query
    );
  });
}

export function filterRequests(
  requests: AccountantRequest[],
  filter: UniversalFilterState,
  now: Date = new Date()
): AccountantRequest[] {
  const { startDate, endDate } = resolveTemporalRange(
    filter.preset,
    filter.fechaInicio,
    filter.fechaFin,
    now
  );
  return requests.filter((r) => {
    if (!filter.includeArchived && r.archived) return false;
    if (!matchesDateRange(r.fechaSolicitud, startDate, endDate)) return false;
    if (filter.categoria && !matchesOption(r.categoriaSugerida, filter.categoria)) return false;
    if (filter.tipoOperacion && !matchesOption(r.prioridad, filter.tipoOperacion)) return false;
    if (filter.estado && !matchesOption(r.estado, filter.estado)) return false;
    if (filter.responsable && !matchesPartialOption(r.solicitadoPor, filter.responsable)) {
      return false;
    }
    return matchesTokens(
      [
        r.titulo,
        r.descripcion,
        r.categoriaSugerida,
        r.solicitadoPor,
        r.estado,
        r.fechaLimite,
        r.respuestaEmpresario,
        ...(r.documentosSolicitados || []),
      ],
      filter.query
    );
  });
}

export function queryModuleRecords(
  module: ModuleViewKey,
  state: PortalStateResponse,
  filter: UniversalFilterState,
  now: Date = new Date()
) {
  switch (module) {
    case 'facturas':
      return filterInvoices(state.invoices, filter, now);
    case 'compras':
      return filterPurchases(state.purchases, filter, now);
    case 'recibos':
      return filterReceipts(state.receipts, filter, now);
    case 'gastos':
      return filterExpenses(state.expenses, filter, now);
    case 'clientes':
      return filterClients(state.clients, filter, now);
    case 'documentos':
      return filterDocuments(state.documents, filter, now, false);
    case 'contador_ocr':
      return filterDocuments(state.documents, filter, now, true);
    case 'solicitudes':
      return filterRequests(state.requests, filter, now);
    default:
      return [];
  }
}
