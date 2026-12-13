export type NavModuleId =
  | 'inicio'
  | 'facturas'
  | 'compras'
  | 'recibos'
  | 'gastos'
  | 'clientes'
  | 'documentos'
  | 'mensajes'
  | 'solicitudes'
  | 'perfil'
  | 'configuracion'
  | 'contador_ocr'
  | 'archivo'
  | 'sat';

export type DocumentCategory =
  | 'Facturas de compra'
  | 'Tickets de compra'
  | 'Tickets'
  | 'Recibos de pago'
  | 'Comprobantes bancarios'
  | 'Gastos'
  | 'Estados de cuenta'
  | 'Nómina'
  | 'Facturas de servicios'
  | 'Notas de crédito'
  | 'Contratos'
  | 'Documentos fiscales'
  | 'Otros documentos';

export type ClientFiscalStatus =
  | 'Contacto comercial'
  | 'Receptor fiscal incompleto'
  | 'Receptor fiscal completo';

export interface ClientRecord {
  id: string;
  companyId: string;
  tipoPersona: 'Física' | 'Moral';
  nombreRazonSocial: string;
  nombreComercial?: string;
  telefono?: string;
  correo?: string;
  direccion?: string;
  ciudad?: string;
  estado?: string;
  codigoPostal?: string;
  notasInternas?: string;
  // Fiscal fields
  rfc?: string;
  regimenFiscal?: string;
  codigoPostalFiscal?: string;
  usoCfdiHabitual?: string;
  correoFacturacion?: string;
  informacionAdicional?: string;
  // Verification & status
  esReceptorFiscal: boolean;
  estadoRegistro: ClientFiscalStatus;
  activo: boolean;
  fechaRegistro: string;
  ultimaVerificacion?: string;
  fuenteVerificacion?: string;
  verificadoAnteSat: boolean;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archivedReason?: string;
}

export interface SaleRecord {
  id: string;
  companyId: string;
  clientId: string;
  clientName: string;
  concepto: string;
  fecha: string;
  subtotal: number;
  iva: number;
  total: number;
  estadoPago: 'Pagada' | 'Pendiente de pago';
  invoiceId?: string;
}

export type ProcessingLifecycleStatus =
  | 'Documento recibido'
  | 'En procesamiento'
  | 'Procesamiento completado'
  | 'Datos pendientes de confirmación'
  | 'Enviado al despacho'
  | 'En revisión contable'
  | 'Corrección solicitada'
  | 'Revisado por contador'
  | 'Integrado a un proceso contable'
  | 'Rechazado o no legible';

export type RecognizedDocumentType =
  | 'Factura de compra'
  | 'CFDI'
  | 'Ticket de compra'
  | 'Recibo de pago'
  | 'Comprobante bancario'
  | 'Estado de cuenta'
  | 'Recibo de servicio'
  | 'Nómina'
  | 'Nota de venta'
  | 'Nota de crédito'
  | 'Otro documento empresarial';

export type FieldConfidence = 'alta' | 'media' | 'baja' | 'no_identificado';

export interface ExtractedField {
  key: string;
  label: string;
  value: string | null;
  confidence: FieldConfidence;
  confidenceScore?: number;
  section: 'identificacion' | 'emisor_receptor' | 'importes' | 'bancario' | 'adicional';
  regionHint?: string;
  bbox?: [number, number, number, number];
  editedByUser?: boolean;
  originalOcrValue?: string | null;
}

export interface ExtractedConceptItem {
  descripcion: string;
  claveProdServ?: string | null;
  cantidad?: number | null;
  unidad?: string | null;
  precioUnitario?: number | null;
  descuento?: number | null;
  importe?: number | null;
}

export interface BankStatementMovement {
  fecha: string;
  referencia?: string | null;
  descripcion: string;
  tipo: 'deposito' | 'retiro' | 'comision';
  importe: number;
}

export interface DocumentProcessingEvent {
  timestamp: string;
  stage: string;
  actor: string;
  detail: string;
}

export interface AccessAuditEvent {
  timestamp: string;
  action: 'upload' | 'analyze' | 'view_ocr' | 'edit_fields' | 'download' | 'validate' | 'integrate' | 'reject';
  actor: string;
  detail: string;
}

export interface DuplicateMatch {
  type: 'file_hash' | 'uuid' | 'folio_rfc' | 'amount_date_ref';
  matchedId: string;
  matchedSource: 'document' | 'invoice' | 'purchase' | 'receipt' | 'expense';
  matchedLabel: string;
  reason: string;
}

export interface ArithmeticCheck {
  id: string;
  passed: boolean;
  expectedValue?: number;
  reportedValue?: number;
  message: string;
}

export interface RelatedRecordMatch {
  source: 'invoice' | 'purchase' | 'receipt' | 'expense' | 'document';
  id: string;
  label: string;
  matchReason: string;
}

export interface ModuleIntegrationSuggestion {
  targetModule: 'compras' | 'gastos' | 'facturas' | 'recibos';
  label: string;
  suggestedExpenseCategory?: ExpenseCategory['name'];
  reason: string;
  appliedRecordId?: string;
}

export interface AssistantInsight {
  duplicates: DuplicateMatch[];
  arithmeticChecks: ArithmeticCheck[];
  missingCriticalFields: string[];
  relatedRecords: RelatedRecordMatch[];
  suggestedExpenseCategory?: ExpenseCategory['name'];
  accountantObservations: string[];
  moduleSuggestions: ModuleIntegrationSuggestion[];
}

export interface CanonicalStructuredOutput {
  document_type: string;
  document_status: 'processed' | 'needs_review' | 'unreadable';
  issuer: {
    name: string | null;
    rfc: string | null;
    regimen_fiscal?: string | null;
  };
  recipient: {
    name: string | null;
    rfc: string | null;
    regimen_fiscal?: string | null;
    uso_cfdi?: string | null;
  };
  transaction: {
    uuid?: string | null;
    serie?: string | null;
    folio?: string | null;
    date: string | null;
    due_date?: string | null;
    currency: string | null;
    payment_method?: string | null;
    payment_form?: string | null;
    reference?: string | null;
    tracking_key?: string | null;
    subtotal: number | null;
    discount?: number | null;
    tax: number | null;
    retentions?: number | null;
    total: number | null;
  };
  bank?: {
    institution: string | null;
    holder: string | null;
    account_masked: string | null;
    destination_masked?: string | null;
    period?: string | null;
    opening_balance?: number | null;
    total_deposits?: number | null;
    total_withdrawals?: number | null;
    commissions?: number | null;
    closing_balance?: number | null;
  };
  items: Array<{
    description: string;
    product_key?: string | null;
    quantity: number | null;
    unit?: string | null;
    unit_price: number | null;
    discount?: number | null;
    amount: number | null;
  }>;
  movements: Array<{
    date: string;
    reference: string | null;
    description: string;
    type: 'deposito' | 'retiro' | 'comision';
    amount: number;
  }>;
  confidence: Record<string, number>;
  requires_accountant_review: boolean;
}

export interface DocumentExtractionResult {
  engine: 'cfdi-xml-parser' | 'pdf-text-ocr' | 'gemini-multimodal-ocr' | 'tesseract-ocr';
  recognizedType: RecognizedDocumentType;
  suggestedPortalCategory: DocumentCategory;
  categoryMismatch: boolean;
  overallConfidence: FieldConfidence;
  overallConfidenceScore?: number;
  fileHash?: string;
  textoOcrCompleto: string;
  fields: ExtractedField[];
  conceptos: ExtractedConceptItem[];
  movimientosBancarios: BankStatementMovement[];
  structuredJson?: CanonicalStructuredOutput;
  assistant?: AssistantInsight;
  fiscalIntelligence: {
    esCfdi: boolean;
    estadoValidacionSat: 'No aplica (no es CFDI)' | 'Pendiente de verificar ante el SAT';
    notaFiscal: string;
    advertencias: string[];
  };
  processedAt: string;
}

export interface ProcessingJobStatus {
  jobId: string;
  fileName: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  stageIndex: number;
  stageLabel: string;
  attempts: number;
  idempotentHit: boolean;
  fileHash: string;
  result?: DocumentExtractionResult;
  error?: string;
}

export type DocumentStatus =
  | 'Recibido'
  | 'Pendiente de revisión'
  | 'En revisión'
  | 'Validado'
  | 'Requiere corrección'
  | 'Archivado';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  roleTitle: string;
  initials: string;
}

export interface CompanyFiscalProfile {
  id: string;
  firmId: string;
  razonSocial: string;
  nombreComercial: string;
  tipoPersona?: 'Persona Moral' | 'Persona Física';
  rfc: string;
  regimenFiscal: string;
  codigoPostal: string;
  domicilioFiscal: string;
  contactoEmail: string;
  contactoTelefono: string;
}

export interface FirmHistoryEvent {
  date: string;
  action: 'Vinculación' | 'Cambio de despacho' | 'Desvinculación' | 'Actualización de permisos';
  firmName: string;
  detail: string;
}

export interface FirmPermissions {
  consultarDocumentos: boolean;
  revisarOcr: boolean;
  enviarSolicitudes: boolean;
  realizarObservaciones: boolean;
  consultarClientesYFacturas: boolean;
}

export interface AccountingFirmLink {
  firmId: string;
  firmName: string;
  accountantName: string;
  accountantRole: string;
  accountantEmail: string;
  invitationCode: string;
  linkedAt: string;
  status: 'Vinculado' | 'Pendiente de confirmación' | 'Sin despacho vinculado';
  permissions?: FirmPermissions;
  history?: FirmHistoryEvent[];
}

export interface CfdiEvent {
  date: string;
  label: string;
  actor: string;
}

export interface InvoiceRecord {
  id: string;
  companyId: string;
  clientId?: string;
  direction: 'Emitida' | 'Recibida';
  tipoComprobante?: 'Ingreso' | 'Egreso' | 'Complemento de pago';
  relatedInvoiceId?: string;
  relatedInvoiceLabel?: string;
  folio: string;
  serie: string;
  uuid: string;
  fechaEmision: string;
  rfcContraparte: string;
  nombreContraparte: string;
  regimenContraparte?: string;
  cpContraparte?: string;
  usoCfdi?: string;
  concepto: string;
  subtotal: number;
  iva: number;
  total: number;
  metodoPago: 'PUE' | 'PPD';
  formaPago: string;
  estadoPago?: 'Pagada' | 'Pendiente de pago';
  estadoTimbrado: 'Vigente' | 'Cancelado' | 'Por confirmar';
  fechaCancelacion?: string;
  motivoCancelacion?: string;
  historial: CfdiEvent[];
  responsable?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archivedReason?: string;
  closedPeriodId?: string;
  closedPeriodLabel?: string;
}

export type EvidenceKind = 'ticket_image' | 'invoice_pdf' | 'receipt_pdf' | 'other';

/**
 * Metadatos de una evidencia almacenada en Cloudinary. Nunca incluye la URL
 * (firmada y de vida corta) ni credenciales: solo lo necesario para volver a
 * referenciar el asset y pedir una URL firmada bajo demanda.
 */
export interface EvidenceMetadata {
  publicId: string;
  resourceType: string;
  format: string;
  bytes: number;
  createdAt: string;
  deliveryType: string;
  thumbUrl?: string;
  secureUrl?: string;
}

export interface PurchaseRecord {
  id: string;
  companyId: string;
  proveedor: string;
  rfcProveedor: string;
  concepto: string;
  productosServicios?: string;
  categoria: string;
  fecha: string;
  metodoPago: string;
  subtotal: number;
  iva: number;
  total: number;
  origen?: 'Manual' | 'CFDI recibido';
  estadoRevision?: 'Pendiente de revisión' | 'En revisión' | 'Validado';
  estadoComprobante: 'Factura adjunta' | 'Solo ticket' | 'Sin comprobante';
  documentoId?: string;
  archivoNombre?: string;
  evidence?: EvidenceMetadata | null;
  linkedInvoiceId?: string;
  linkedInvoiceLabel?: string;
  responsable?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archivedReason?: string;
  closedPeriodId?: string;
  closedPeriodLabel?: string;
}

export type ReceiptType =
  | 'Recibo de pago'
  | 'Comprobante bancario'
  | 'Complemento de pago CFDI'
  | 'Otro documento de pago';

export interface ReceiptRecord {
  id: string;
  companyId: string;
  clientId?: string;
  tipoRecibo?: ReceiptType;
  cliente: string;
  concepto: string;
  fechaPago: string;
  cuentaBancaria: string;
  referencia: string;
  monto: number;
  estadoRevision: 'Validado' | 'Pendiente de revisión' | 'En revisión';
  linkedEntityType?: 'venta' | 'compra' | 'factura' | 'gasto';
  linkedEntityId?: string;
  linkedEntityLabel?: string;
  documentoId?: string;
  archivoNombre?: string;
  evidence?: EvidenceMetadata | null;
  responsable?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archivedReason?: string;
  closedPeriodId?: string;
  closedPeriodLabel?: string;
}

export interface ExpenseCategory {
  id: string;
  name:
    | 'Transporte y gasolina'
    | 'Viáticos y alimentos'
    | 'Papelería y oficina'
    | 'Servicios y telefonía'
    | 'Renta y mantenimiento'
    | 'Otros'
    | 'Renta'
    | 'Servicios'
    | 'Transporte'
    | 'Combustible'
    | 'Alimentación'
    | 'Papelería'
    | 'Nómina'
    | 'Mantenimiento'
    | 'Publicidad';
}

export interface ExpenseNote {
  id: string;
  authorRole: 'empresario' | 'contador';
  authorName: string;
  createdAt: string;
  proyecto?: string;
  motivo?: string;
  areaVehiculo?: string;
  autorizadoPor?: string;
  texto: string;
}

export interface ExpenseFieldConfidenceMeta {
  confidence: FieldConfidence;
  score?: number;
  originalValue?: string | null;
  regionHint?: string;
  bbox?: [number, number, number, number];
}

export interface ExpenseHistoryEvent {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: 'empresario' | 'contador' | 'sistema';
  action: string;
  changes?: Array<{
    field: string;
    label: string;
    before: string | null;
    after: string | null;
  }>;
  detail: string;
}

export interface ExpenseDuplicateMatch {
  id: string;
  source: 'expense' | 'purchase' | 'document';
  label: string;
  fecha?: string;
  monto?: number;
  reason: string;
}

export interface ExpenseRecord {
  id: string;
  companyId: string;
  // Identificación del gasto
  tipoComprobante?: string;
  concepto: string;
  descripcionDetallada?: string;
  tipoOperacion?: string;
  folioTicket?: string;
  numeroOperacion?: string;
  numeroAutorizacion?: string;
  referenciaPago?: string;
  cajaTerminal?: string;
  // Establecimiento / emisor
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
  // Operación y pago
  fecha: string;
  hora?: string;
  fechaPago?: string;
  fechaVencimiento?: string;
  moneda?: string;
  formaPago: string;
  metodoPago?: string;
  bancoInstitucion?: string;
  ultimos4Tarjeta?: string;
  // Desglose económico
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
  // Datos fiscales CFDI (cuando aplique)
  esCfdi?: boolean;
  uuid?: string;
  serie?: string;
  folioFiscal?: string;
  emisorRegimen?: string;
  receptorRfc?: string;
  receptorNombre?: string;
  usoCfdi?: string;
  // Datos adicionales
  empleadoCajero?: string;
  mesa?: string;
  referenciasComerciales?: string;
  observacionesImpresas?: string;
  // Clasificación y notas
  categoria: ExpenseCategory['name'];
  categoriaSugeridaOcr?: ExpenseCategory['name'];
  notasObservaciones?: string;
  notasHistorial?: ExpenseNote[];
  // Control contable, OCR y trazabilidad
  deducibleEstimado: boolean;
  estadoRevision: 'Validado' | 'Pendiente de revisión' | 'En revisión' | 'Requiere corrección';
  documentoId?: string;
  archivoNombre?: string;
  evidence?: EvidenceMetadata | null;
  fileHash?: string;
  ocrExtraction?: DocumentExtractionResult;
  fieldConfidences?: Record<string, ExpenseFieldConfidenceMeta>;
  historialModificaciones?: ExpenseHistoryEvent[];
  linkedDocumentId?: string;
  linkedInvoiceId?: string;
  linkedRecordLabel?: string;
  revisadoPor?: string;
  fechaRevision?: string;
  responsable?: string;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archivedReason?: string;
  closedPeriodId?: string;
  closedPeriodLabel?: string;
}

export interface PortalDocument {
  id: string;
  companyId: string;
  firmId: string;
  nombreArchivo: string;
  tipoArchivo: 'PDF' | 'XML' | 'Imagen';
  mimeType: string;
  tamanoBytes: number;
  categoria: DocumentCategory;
  descripcion: string;
  estado: DocumentStatus;
  subidoPor: string;
  fechaSubida: string;
  ultimaActualizacion: string;
  comentarioContador?: string;
  revisadoPor?: string;
  hasStoredFile: boolean;
  fileHash?: string;
  processingStatus?: ProcessingLifecycleStatus;
  extraction?: DocumentExtractionResult;
  processingHistory?: DocumentProcessingEvent[];
  accessLog?: AccessAuditEvent[];
  linkedRecordLabel?: string;
  linkedRecordId?: string;
  linkedClientId?: string;
  integratedRecords?: Array<{
    module: 'compras' | 'gastos' | 'facturas' | 'recibos';
    recordId: string;
    label: string;
    integratedAt: string;
    actor: string;
  }>;
  confirmedByEntrepreneur?: boolean;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archivedReason?: string;
  closedPeriodId?: string;
  closedPeriodLabel?: string;
  isLateUploadForClosedPeriod?: boolean;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderType: 'empresario' | 'contador';
  senderName: string;
  text: string;
  timestamp: string;
  attachmentName?: string;
  attachmentDocId?: string;
  relatedRefLabel?: string;
}

export interface ConversationThread {
  id: string;
  companyId: string;
  firmId: string;
  participantName: string;
  participantRole: string;
  unreadCount: number;
  lastMessageAt: string;
  messages: ChatMessage[];
}

export type RequestStatus =
  | 'Pendiente'
  | 'En proceso'
  | 'Atendida'
  | 'Requiere corrección'
  | 'Cerrada'
  | 'Respondida'
  | 'Validada';

export interface AccountantRequest {
  id: string;
  companyId: string;
  firmId: string;
  titulo: string;
  descripcion: string;
  categoriaSugerida: DocumentCategory;
  solicitadoPor: string;
  fechaSolicitud: string;
  fechaLimite: string;
  prioridad: 'Alta' | 'Normal';
  estado: RequestStatus;
  documentosSolicitados?: string[];
  respuestaEmpresario?: string;
  documentoRespuestaId?: string;
  archivoRespuestaNombre?: string;
  historial?: Array<{ date: string; actor: string; detail: string }>;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  archivedReason?: string;
  closedPeriodId?: string;
  closedPeriodLabel?: string;
}

export interface ActivityEvent {
  id: string;
  tipo: 'factura' | 'compra' | 'gasto' | 'documento' | 'mensaje' | 'solicitud' | 'cliente';
  titulo: string;
  detalle: string;
  fecha: string;
  estadoColor: 'aqua' | 'gold' | 'slate' | 'amber';
  targetModule: NavModuleId;
}

export interface PortalNotification {
  id: string;
  titulo: string;
  mensaje: string;
  fecha: string;
  leida: boolean;
  targetModule: NavModuleId;
}

export interface ActiveSession {
  id: string;
  device: string;
  location: string;
  lastActive: string;
  current: boolean;
}

export interface CollaboratorUser {
  id: string;
  name: string;
  email: string;
  role: 'Administrador' | 'Facturación' | 'Operación' | 'Solo lectura';
  canManageClients: boolean;
  canEmitInvoices: boolean;
  canRegisterExpenses: boolean;
  canUploadDocuments: boolean;
  active: boolean;
}

export interface UserPreferences {
  themeMode: 'hybrid' | 'dark';
  notifyNewRequests: boolean;
  notifyDocumentUpdates: boolean;
  notifyMessages: boolean;
  notifyWeeklyDigest: boolean;
  shareNewXmlAutomatically?: boolean;
  requireConfirmBeforeOcrIntegrate?: boolean;
  showFiscalWarnings?: boolean;
}

export interface PortalStateResponse {
  user: UserProfile;
  company: CompanyFiscalProfile;
  firm: AccountingFirmLink;
  clients: ClientRecord[];
  sales: SaleRecord[];
  invoices: InvoiceRecord[];
  purchases: PurchaseRecord[];
  receipts: ReceiptRecord[];
  expenses: ExpenseRecord[];
  documents: PortalDocument[];
  conversations: ConversationThread[];
  requests: AccountantRequest[];
  activities: ActivityEvent[];
  notifications: PortalNotification[];
  sessions: ActiveSession[];
  collaborators?: CollaboratorUser[];
  preferences: UserPreferences;
  viewPreferences?: Record<string, ViewMode>;
  periodClosings?: PeriodClosingRecord[];
  integrationStatus: {
    satPacConnected: boolean;
    satPacLabel: string;
    satPacNotice: string;
  };
}

export type ViewMode = 'lista' | 'tabla';

export type ModuleViewKey =
  | 'facturas'
  | 'compras'
  | 'recibos'
  | 'gastos'
  | 'clientes'
  | 'documentos'
  | 'solicitudes'
  | 'contador_ocr';

export type TemporalFilterPreset =
  | 'todos'
  | 'hoy'
  | 'ultimos_7'
  | 'ultimos_30'
  | 'esta_semana'
  | 'este_mes'
  | 'mes_anterior'
  | 'anio_actual'
  | 'personalizado';

export interface UniversalFilterState {
  query: string;
  preset: TemporalFilterPreset;
  fechaInicio: string;
  fechaFin: string;
  categoria: string;
  tipoOperacion: string;
  formaPago: string;
  estado: string;
  establecimiento: string;
  responsable: string;
  estadoRevisionContable: string;
  includeArchived: boolean;
}

export type PeriodClosingStatus = 'Abierto' | 'En revisión' | 'Cerrado' | 'Reabierto';

export type ClosingModuleKey =
  | 'gastos'
  | 'compras'
  | 'recibos'
  | 'facturas'
  | 'documentos'
  | 'solicitudes';

export interface PeriodClosingIncludedRecord {
  module: ClosingModuleKey;
  recordId: string;
  label: string;
  date: string;
  amount?: number;
  documentoId?: string;
  archivoNombre?: string;
  category?: string;
}

export interface PeriodClosingReopenEvent {
  id: string;
  timestamp: string;
  actorName: string;
  motivo: string;
  affectedRecordCount: number;
  affectedRecordIds: string[];
}

export interface PeriodClosingAuditEvent {
  id: string;
  timestamp: string;
  action: 'cierre' | 'reapertura' | 'archivo_criterio' | 'restauracion' | 'documento_tardio';
  actorName: string;
  detail: string;
}

export interface PeriodClosingSummary {
  totalRecords: number;
  totalOperaciones: number;
  totalGastos: number;
  totalCompras: number;
  totalRecibos: number;
  totalFacturas: number;
  attachedDocuments: number;
  unprocessedOcrDocuments: number;
  pendingRecords: number;
  possibleDuplicates: number;
  recordsWithObservations: number;
}

export interface PeriodClosingRecord {
  id: string;
  companyId: string;
  periodKey: string;
  periodLabel: string;
  year: number;
  month: number;
  fechaInicio: string;
  fechaFin: string;
  modules: ClosingModuleKey[];
  categories: string[];
  status: PeriodClosingStatus;
  closedAt: string;
  closedBy: string;
  note?: string;
  summary: PeriodClosingSummary;
  includedRecords: PeriodClosingIncludedRecord[];
  reopenHistory: PeriodClosingReopenEvent[];
  auditLog: PeriodClosingAuditEvent[];
}

export interface PeriodClosingPreview {
  periodKey: string;
  periodLabel: string;
  fechaInicio: string;
  fechaFin: string;
  modules: ClosingModuleKey[];
  categories: string[];
  alreadyClosedModules: ClosingModuleKey[];
  summary: PeriodClosingSummary;
  warnings: string[];
  includedRecords: PeriodClosingIncludedRecord[];
}

export type GlobalSearchGroupKey =
  | 'facturas'
  | 'compras'
  | 'gastos'
  | 'recibos'
  | 'clientes'
  | 'documentos'
  | 'solicitudes';

export interface GlobalSearchResultItem {
  id: string;
  group: GlobalSearchGroupKey;
  targetModule: NavModuleId;
  companyId: string;
  title: string;
  subtitle: string;
  date?: string;
  folioOrRef?: string;
  amount?: number;
  status?: string;
  archived?: boolean;
  closedPeriodLabel?: string;
  matchedTerms: string[];
  score: number;
}

export interface GlobalSearchParsedIntent {
  rawQuery: string;
  textTokens: string[];
  month?: number;
  year?: number;
  minAmount?: number;
  maxAmount?: number;
  exactNumber?: string;
  moduleHint?: GlobalSearchGroupKey;
  labels: string[];
}

export interface GlobalSearchResponse {
  query: string;
  intent: GlobalSearchParsedIntent;
  totalMatches: number;
  groups: Array<{
    key: GlobalSearchGroupKey;
    label: string;
    items: GlobalSearchResultItem[];
  }>;
}

/* =====================================================================
   SAT — Mi Guía Fiscal / ADN Fiscal
   ===================================================================== */

export type SatNavModuleId =
  | 'sat'
  | 'adn_fiscal'
  | 'regimen_fiscal'
  | 'documentos_sat'
  | 'obligaciones'
  | 'guias_tramites'
  | 'avisos_contador';

export type JuridicalPersonality =
  | 'persona_fisica'
  | 'persona_moral'
  | 'asalariado'
  | 'varias_actividades'
  | 'no_seguro';

export type IncomeSource =
  | 'sueldo'
  | 'venta_productos'
  | 'servicios_profesionales'
  | 'servicios_independientes'
  | 'renta'
  | 'plataformas_digitales'
  | 'agropecuario'
  | 'intereses_inversiones'
  | 'dividendos'
  | 'otros'
  | 'ninguno';

export type MainActivity =
  | 'comercio'
  | 'servicios_profesionales'
  | 'servicios_tecnicos'
  | 'industria_manufactura'
  | 'construccion'
  | 'transporte'
  | 'agricultura_ganaderia'
  | 'arrendamiento'
  | 'plataformas_digitales'
  | 'otra';

export type PaymentMethod =
  | 'directo_cliente'
  | 'empresa_contratante'
  | 'plataforma'
  | 'varias';

export type OnlineSales =
  | 'plataformas'
  | 'propia_web_redes'
  | 'no'
  | 'no_seguro';

export type IncomeRange =
  | 'menos_300k'
  | 'de_300k_a_600k'
  | 'de_600k_a_1m'
  | 'de_1m_a_2m'
  | 'de_2m_a_3_5m'
  | 'mas_3_5m'
  | 'no_se';

export type YesNoUnsure = 'si' | 'no' | 'no_seguro';

export type AdnQuestionType = 'single' | 'multiple';

export type AdnAnswerValue = string | string[] | number | boolean;

export interface AdnOption {
  id: string;
  label: string;
  value: AdnAnswerValue;
  description?: string;
  example?: string;
  nextBlock?: string; // bloque a saltar si se elige esta opción
  skipRest?: boolean; // si es verdadero, termina el cuestionario y va directo a resultado
}

export interface AdnQuestion {
  id: string;
  block: string;
  blockLabel: string;
  question: string;
  type: AdnQuestionType;
  options: AdnOption[];
  required?: boolean;
  showWhen?: (answers: Record<string, unknown>) => boolean; // condición adaptativa
}

export interface AdnAnswerRecord {
  questionId: string;
  value: AdnAnswerValue;
  answeredAt: string;
}

export interface AdnAssessment {
  id: string;
  companyId: string;
  userId: string;
  status: 'en_progreso' | 'completado' | 'cancelado';
  currentQuestionIndex: number;
  answers: AdnAnswerRecord[];
  startedAt: string;
  completedAt?: string;
  result?: AdnResult;
}

export interface AdnResult {
  id: string;
  assessmentId: string;
  companyId: string;
  activityProfile: string;
  suggestedRegimes: RegimeSuggestion[];
  reasons: string[];
  conditionsToVerify: string[];
  incompatibilities: string[];
  legalBasis: string[];
  certaintyLevel: 'alto' | 'medio' | 'bajo' | 'indeterminado';
  status:
    | 'perfil_compatible_preliminar'
    | 'requiere_informacion_adicional'
    | 'posible_incompatibilidad'
    | 'revision_obligatoria_contador'
    | 'no_es_posible_determinar';
  generatedAt: string;
  normativeDate: string;
  advisoryWarning: string;
}

export interface RegimeSuggestion {
  clave: string;
  descripcion: string;
  tipo: 'persona_fisica' | 'persona_moral' | 'ambos';
  motivo: string;
  condiciones: string[];
  esRecomendado: boolean;
}

export interface FiscalRegimeCatalog {
  clave: string;
  descripcion: string;
  tipoContribuyente: 'persona_fisica' | 'persona_moral' | 'ambos';
  aplicabilidad: string[];
  limiteIngresosAnuales?: number;
  actividadesPermitidas?: string[];
  exclusiones?: string[];
  fundamentoLegal: string;
  vigente: boolean;
}

export interface SatDocument {
  id: string;
  companyId: string;
  tipo: 'constancia_situacion_fiscal' | 'opinion_cumplimiento' | 'acuse' | 'requerimiento' | 'aviso' | 'declaracion' | 'guia_contador' | 'orientacion';
  origen: 'contador' | 'sat' | 'empresario' | 'sistema';
  titulo: string;
  descripcion?: string;
  archivoNombre: string;
  mimeType: string;
  tamanoBytes: number;
  fechaSubida: string;
  subidoPor: string;
  leido: boolean;
  relacionadaCon?: string; // id de assessment u otro registro
  metadata?: Record<string, unknown>;
}

export interface SatKnowledgeArticle {
  id: string;
  titulo: string;
  tema: string;
  descripcion: string;
  tipoContribuyente: 'persona_fisica' | 'persona_moral' | 'ambos';
  regimenRelacionado?: string[];
  fundamentoLegal: string;
  fuenteOficial: string;
  urlOficial?: string;
  fechaPublicacion: string;
  fechaRevision: string;
  vigencia: 'vigente' | 'por_revisar' | 'sustituido' | 'historico';
  estado: 'vigente' | 'por_revisar' | 'sustituido' | 'historico';
}

export interface SatModuleState {
  assessments: AdnAssessment[];
  regimesCatalog: FiscalRegimeCatalog[];
  documents: SatDocument[];
  knowledgeArticles: SatKnowledgeArticle[];
  notifications: Array<{
    id: string;
    titulo: string;
    mensaje: string;
    fecha: string;
    leida: boolean;
    tipo: 'adn_completado' | 'documento_compartido' | 'aviso_contador' | 'sistema';
  }>;
}

export type AdnBlockKey = 'A' | 'B' | 'C' | 'D' | 'E';

export interface AdnBlockDefinition {
  key: AdnBlockKey;
  label: string;
  description: string;
  questions: string[]; // ids de preguntas
}


