import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Code2,
  Download,
  Edit3,
  Eye,
  FileJson,
  FileText,
  History,
  Link2,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  ExtractedField,
  InvoiceRecord,
  PortalDocument,
  PurchaseRecord,
  UniversalFilterState,
  ViewMode,
} from '../types/portal';
import { portalApi } from '../lib/api';
import { formatDateTime, formatFileSize } from '../lib/formatters';
import {
  DEFAULT_UNIVERSAL_FILTER,
  filterDocuments,
} from '../services/universalFilterService';
import {
  ConfidenceIndicator,
  LifecycleStatusBadge,
  SemanticStatus,
} from './StatusText';
import { UniversalFilterBar } from './UniversalFilterBar';
import { ConfigurableTable, type TableColumn } from './ViewModeSwitcher';

interface AccountantExtractedDocsViewProps {
  documents: PortalDocument[];
  invoices: InvoiceRecord[];
  purchases: PurchaseRecord[];
  accountantName: string;
  initialDocId?: string | null;
  onRefresh: () => Promise<void>;
  filterState?: UniversalFilterState;
  onFilterChange?: (next: UniversalFilterState) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  onOpenArchivedPeriods?: () => void;
}

export const AccountantExtractedDocsView: React.FC<AccountantExtractedDocsViewProps> = ({
  documents,
  invoices,
  purchases,
  accountantName,
  initialDocId = null,
  onRefresh,
  filterState,
  onFilterChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  onOpenArchivedPeriods,
}) => {
  const [localFilter, setLocalFilter] = useState<UniversalFilterState>({
    ...DEFAULT_UNIVERSAL_FILTER,
    includeArchived: true,
  });
  const [localViewMode, setLocalViewMode] = useState<ViewMode>(() =>
    portalApi.getViewMode('contador_ocr')
  );
  const activeFilter = filterState
    ? { ...filterState, includeArchived: true }
    : localFilter;
  const setActiveFilter = onFilterChange || setLocalFilter;
  const activeViewMode = controlledViewMode || localViewMode;
  const handleViewMode = (mode: ViewMode) => {
    setLocalViewMode(mode);
    onViewModeChange?.(mode);
  };

  const [selectedId, setSelectedId] = useState<string>(
    initialDocId || documents.find((d) => Boolean(d.extraction))?.id || documents[0]?.id || ''
  );
  const [editingFields, setEditingFields] = useState(false);
  const [draftFields, setDraftFields] = useState<ExtractedField[]>([]);
  const [correctionNote, setCorrectionNote] = useState('');
  const [showCorrectionBox, setShowCorrectionBox] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [showOcrText, setShowOcrText] = useState(false);
  const [showStructuredJson, setShowStructuredJson] = useState(false);
  const [integratingModule, setIntegratingModule] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const docsWithExtraction = useMemo(
    () => filterDocuments(documents, activeFilter, new Date(), true),
    [documents, activeFilter]
  );

  const docCategories = useMemo(
    () => Array.from(new Set(documents.map((d) => d.categoria).filter(Boolean))),
    [documents]
  );
  const docUploaders = useMemo(
    () => Array.from(new Set(documents.map((d) => d.subidoPor).filter(Boolean))),
    [documents]
  );

  const activeDoc =
    docsWithExtraction.find((d) => d.id === selectedId) || docsWithExtraction[0] || null;

  const selectDoc = (doc: PortalDocument) => {
    setSelectedId(doc.id);
    setEditingFields(false);
    setShowCorrectionBox(false);
    setShowRejectBox(false);
    setShowOcrText(false);
    setShowStructuredJson(false);
    setFeedback(null);
    setErrorMsg(null);
    setDraftFields(doc.extraction?.fields || []);
    setLinkValue(doc.linkedRecordId || '');
  };

  const handleStartEdit = () => {
    if (!activeDoc?.extraction) return;
    setDraftFields(activeDoc.extraction.fields.map((f) => ({ ...f })));
    setEditingFields(true);
    setFeedback(null);
    setErrorMsg(null);
  };

  const handleSaveEditedFields = async () => {
    if (!activeDoc?.extraction) return;
    await portalApi.accountantReviewDocument(activeDoc.id, {
      action: 'corregir_datos',
      updatedFields: draftFields,
      accountantName,
    });
    setEditingFields(false);
    setFeedback('Datos extraídos actualizados en la ficha del documento.');
    await onRefresh();
  };

  const handleValidate = async (action: 'validar' | 'marcar_revisado') => {
    if (!activeDoc) return;
    setErrorMsg(null);
    await portalApi.accountantReviewDocument(activeDoc.id, {
      action,
      accountantName,
    });
    setFeedback(
      action === 'validar'
        ? 'Información revisada y confirmada por el despacho contable.'
        : 'Documento marcado en revisión contable.'
    );
    await onRefresh();
  };

  const handleRequestCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc || !correctionNote.trim()) return;
    setErrorMsg(null);
    await portalApi.accountantReviewDocument(activeDoc.id, {
      action: 'solicitar_correccion',
      comentarioContador: correctionNote.trim(),
      accountantName,
    });
    setShowCorrectionBox(false);
    setCorrectionNote('');
    setFeedback('Se notificó al empresario que el comprobante requiere corrección.');
    await onRefresh();
  };

  const handleRejectDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc) return;
    setErrorMsg(null);
    await portalApi.accountantReviewDocument(activeDoc.id, {
      action: 'rechazar',
      comentarioContador:
        rejectNote.trim() ||
        'Documento marcado como no legible o rechazado. Por favor sube un archivo nítido.',
      accountantName,
    });
    setShowRejectBox(false);
    setRejectNote('');
    setFeedback('Documento marcado como rechazado o no legible.');
    await onRefresh();
  };

  const handleIntegrateModule = async (
    targetModule: 'compras' | 'gastos' | 'facturas' | 'recibos',
    expenseCategory?: NonNullable<PortalDocument['extraction']>['assistant'] extends infer A
      ? A extends { suggestedExpenseCategory?: infer C }
        ? C
        : undefined
      : undefined
  ) => {
    if (!activeDoc) return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      setIntegratingModule(targetModule);
      const res = await portalApi.integrateDocumentIntoModule(activeDoc.id, {
        targetModule,
        actor: accountantName,
        expenseCategory,
      });
      setFeedback(`Integración autorizada en ${targetModule}: ${res.label}`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo integrar el documento en el módulo.'
      );
    } finally {
      setIntegratingModule(null);
    }
  };

  const handleLinkRecord = async (val: string) => {
    setLinkValue(val);
    if (!activeDoc || !val) return;
    const inv = invoices.find((i) => i.id === val);
    const pur = purchases.find((p) => p.id === val);
    const label = inv
      ? `Factura ${inv.serie}-${inv.folio} (${inv.nombreContraparte})`
      : pur
      ? `Compra: ${pur.proveedor} ($${pur.total.toLocaleString('es-MX')})`
      : val;

    await portalApi.accountantReviewDocument(activeDoc.id, {
      action: 'relacionar',
      linkedRecordId: val,
      linkedRecordLabel: label,
      accountantName,
    });
    setFeedback(`Documento vinculado con: ${label}`);
    await onRefresh();
  };

  const handleExportJson = () => {
    if (!activeDoc) return;
    const payload = {
      documentoId: activeDoc.id,
      archivoOriginal: activeDoc.nombreArchivo,
      fileHash: activeDoc.fileHash || activeDoc.extraction?.fileHash || null,
      empresaId: activeDoc.companyId,
      subidoPor: activeDoc.subidoPor,
      fechaSubida: activeDoc.fechaSubida,
      estadoRevision: activeDoc.estado,
      estadoProcesamiento: activeDoc.processingStatus || null,
      registroRelacionado: activeDoc.linkedRecordLabel || null,
      registrosIntegrados: activeDoc.integratedRecords || [],
      structuredJson: activeDoc.extraction?.structuredJson || null,
      extraccion: activeDoc.extraction || null,
      historialProcesamiento: activeDoc.processingHistory || [],
      auditoriaAccesos: activeDoc.accessLog || [],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Extraccion_${activeDoc.nombreArchivo}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const fieldsToRender = editingFields
    ? draftFields
    : activeDoc?.extraction?.fields || [];

  const assistant = activeDoc?.extraction?.assistant;

  const ocrTableColumns = useMemo<TableColumn<PortalDocument>[]>(
    () => [
      {
        key: 'archivo',
        label: 'Documento / Tipo OCR',
        sortable: true,
        sortValue: (d) => d.nombreArchivo,
        render: (d) => (
          <div className="max-w-[240px]">
            <p className="font-semibold text-xs truncate">{d.nombreArchivo}</p>
            <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate">
              {d.extraction?.recognizedType || d.categoria}
            </p>
          </div>
        ),
      },
      {
        key: 'emisor',
        label: 'Emisor / RFC',
        render: (d) => {
          const issuer = d.extraction?.structuredJson?.issuer;
          return (
            <div className="text-xs max-w-[180px]">
              <p className="truncate">{issuer?.name || '—'}</p>
              <p className="font-mono-tabular text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60">
                {issuer?.rfc || ''}
              </p>
            </div>
          );
        },
      },
      {
        key: 'fecha',
        label: 'Carga / Periodo',
        sortable: true,
        sortValue: (d) => d.fechaSubida,
        render: (d) => (
          <div className="text-xs">
            <p className="font-mono-tabular">{formatDateTime(d.fechaSubida)}</p>
            {d.archived && (
              <p className="text-[10px] font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
                Periodo cerrado: {d.closedPeriodLabel || 'Histórico'}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'ciclo',
        label: 'Ciclo OCR',
        render: (d) =>
          d.processingStatus ? (
            <LifecycleStatusBadge status={d.processingStatus} />
          ) : (
            <span className="text-xs opacity-60">Sin procesar</span>
          ),
      },
      {
        key: 'estado',
        label: 'Estado contable',
        sortable: true,
        sortValue: (d) => d.estado,
        render: (d) => <SemanticStatus status={d.estado} />,
      },
    ],
    []
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0]">
            Panel del Despacho Contable · {accountantName}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Documentos con información extraída
          </h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Consulta importes, RFC, impuestos, alertas de consistencia y texto OCR. El despacho conserva acceso completo incluso en periodos cerrados.
          </p>
        </div>
      </div>

      <UniversalFilterBar
        moduleKey="contador_ocr"
        filter={activeFilter}
        onChange={setActiveFilter}
        totalResults={docsWithExtraction.length}
        viewMode={activeViewMode}
        onViewModeChange={handleViewMode}
        facets={{
          searchPlaceholder: 'Buscar documento, RFC, texto OCR o folio...',
          categories: { label: 'Categoría', options: docCategories },
          operationTypes: { label: 'Formato', options: ['PDF', 'XML', 'Imagen'] },
          statuses: {
            label: 'Estado contable',
            options: [
              'Recibido',
              'En revisión',
              'Pendiente de revisión',
              'Validado',
              'Requiere corrección',
              'Rechazado',
            ],
          },
          reviewStatuses: {
            label: 'Ciclo OCR',
            options: [
              'Documento recibido',
              'Analizando documento',
              'Datos pendientes de confirmación',
              'Enviado al despacho',
              'En revisión contable',
              'Validado',
              'Requiere corrección',
              'Rechazado',
            ],
          },
          responsables: { label: 'Subido por', options: docUploaders },
          showArchivedToggle: false,
        }}
        onOpenArchivedPeriods={onOpenArchivedPeriods}
      />

      {activeViewMode === 'tabla' && (
        <ConfigurableTable
          moduleKey="contador_ocr"
          rows={docsWithExtraction}
          rowKey={(d) => d.id}
          columns={ocrTableColumns}
          defaultSortKey="fecha"
          defaultSortDir="desc"
          emptyMessage="No hay documentos que coincidan con tu búsqueda o filtros."
          onRowClick={(doc) => selectDoc(doc)}
          renderActions={(doc) => (
            <button
              type="button"
              onClick={() => selectDoc(doc)}
              className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold border ${
                activeDoc?.id === doc.id
                  ? 'bg-[#00D9C0] text-[#071A19] border-[#00D9C0]'
                  : 'border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0]'
              }`}
            >
              {activeDoc?.id === doc.id ? 'En inspector' : 'Revisar'}
            </button>
          )}
          renderMobileCard={(doc) => (
            <div className="space-y-2" onClick={() => selectDoc(doc)}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-xs truncate">{doc.nombreArchivo}</p>
                <SemanticStatus status={doc.estado} />
              </div>
              <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {doc.extraction?.recognizedType || doc.categoria}
                {doc.archived ? ` · Periodo cerrado: ${doc.closedPeriodLabel || 'Histórico'}` : ''}
              </p>
            </div>
          )}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Queue (shown in Lista view) */}
        {activeViewMode === 'lista' && (
          <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-between text-xs font-semibold">
              <span>Bandeja documental</span>
              <span className="font-mono-tabular text-[#172322]/60 dark:text-[#D9E8E2]/60">
                {docsWithExtraction.length}
              </span>
            </div>

            <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440] max-h-[640px] overflow-y-auto">
              {docsWithExtraction.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  No hay documentos con los filtros actuales.
                </div>
              ) : (
                docsWithExtraction.map((doc) => {
                  const isSelected = activeDoc?.id === doc.id;
                  const dupCount = doc.extraction?.assistant?.duplicates?.length || 0;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => selectDoc(doc)}
                      className={`w-full text-left p-4 transition-colors space-y-1.5 ${
                        isSelected
                          ? 'bg-[#F2F7F5] dark:bg-[#071A19]/80'
                          : 'hover:bg-[#F2F7F5]/60 dark:hover:bg-[#071A19]/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-xs truncate">{doc.nombreArchivo}</p>
                        <SemanticStatus status={doc.estado} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">
                        <span>{doc.extraction?.recognizedType || doc.categoria}</span>
                        {doc.extraction ? (
                          <span className="text-[#0E7A5F] dark:text-[#55D6B0] font-semibold inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            OCR listo
                          </span>
                        ) : (
                          <span>Sin OCR</span>
                        )}
                      </div>
                      {(doc.processingStatus || dupCount > 0 || doc.archived) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {doc.processingStatus && (
                            <LifecycleStatusBadge status={doc.processingStatus} />
                          )}
                          {doc.archived && (
                            <span className="text-[10px] font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
                              Periodo cerrado: {doc.closedPeriodLabel || 'Histórico'}
                            </span>
                          )}
                          {dupCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#C6A66B]/40 bg-[#C6A66B]/14 text-[10px] font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
                              Posible duplicado ({dupCount})
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Right Detail & Accountant Actions */}
        <div
          className={`${
            activeViewMode === 'tabla' ? 'lg:col-span-12' : 'lg:col-span-8'
          } rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-5`}
        >
          {!activeDoc ? (
            <div className="p-8 text-center text-sm text-[#172322]/65 dark:text-[#D9E8E2]/65">
              Selecciona un documento de la lista para consultar su información extraída.
            </div>
          ) : (
            <>
              {/* Header + Actions */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#D9E8E2] dark:border-[#1E4440]">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold truncate">
                      {activeDoc.nombreArchivo}
                    </h2>
                    <SemanticStatus status={activeDoc.estado} />
                    {activeDoc.processingStatus && (
                      <LifecycleStatusBadge status={activeDoc.processingStatus} />
                    )}
                    {activeDoc.archived && (
                      <span className="text-[11px] font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
                        · Periodo cerrado: {activeDoc.closedPeriodLabel || 'Archivo histórico'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                    Subido por <strong>{activeDoc.subidoPor}</strong> ·{' '}
                    <span className="font-mono-tabular">{formatDateTime(activeDoc.fechaSubida)}</span> ·{' '}
                    <span className="font-mono-tabular">{formatFileSize(activeDoc.tamanoBytes)}</span>
                    {(activeDoc.fileHash || activeDoc.extraction?.fileHash) && (
                      <>
                        {' '}
                        ·{' '}
                        <span className="font-mono-tabular">
                          SHA-256: {(activeDoc.fileHash || activeDoc.extraction?.fileHash)?.slice(0, 12)}
                        </span>
                      </>
                    )}
                  </p>
                  {activeDoc.linkedRecordLabel && (
                    <p className="text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0] flex items-center gap-1.5 pt-0.5">
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Relacionado con: {activeDoc.linkedRecordLabel}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => portalApi.downloadDocument(activeDoc.id)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar original</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                  >
                    <FileJson className="w-3.5 h-3.5 text-[#C6A66B]" />
                    <span>Exportar JSON</span>
                  </button>
                </div>
              </div>

              {feedback && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-[#55D6B0]/15 border border-[#55D6B0]/40 text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{feedback}</span>
                </div>
              )}

              {errorMsg && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs font-medium text-[#B91C1C] dark:text-[#F87171]">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Accountant Action Toolbar */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleValidate('validar')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Validar información</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleValidate('marcar_revisado')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Marcar en revisión</span>
                </button>
                {activeDoc.extraction && !editingFields && (
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Corregir datos</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowCorrectionBox((v) => !v);
                    setShowRejectBox(false);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#C6A66B]/45 text-xs font-medium text-[#8F6F36] dark:text-[#C6A66B]"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Solicitar corrección</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRejectBox((v) => !v);
                    setShowCorrectionBox(false);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#DC2626]/35 text-xs font-medium text-[#B91C1C] dark:text-[#F87171]"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Marcar no legible / Rechazar</span>
                </button>

                <select
                  value={linkValue}
                  onChange={(e) => handleLinkRecord(e.target.value)}
                  aria-label="Relacionar con factura o compra"
                  className="min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
                >
                  <option value="">Relacionar con factura o compra…</option>
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      CFDI {inv.serie}-{inv.folio} · {inv.nombreContraparte}
                    </option>
                  ))}
                  {purchases.map((pur) => (
                    <option key={pur.id} value={pur.id}>
                      Compra · {pur.proveedor} (${pur.total.toLocaleString('es-MX')})
                    </option>
                  ))}
                </select>
              </div>

              {showCorrectionBox && (
                <form
                  onSubmit={handleRequestCorrection}
                  className="p-4 rounded-xl bg-[#C6A66B]/10 border border-[#C6A66B]/35 space-y-3"
                >
                  <label className="block text-xs font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
                    Indica al empresario qué debe corregir o volver a subir:
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={correctionNote}
                    onChange={(e) => setCorrectionNote(e.target.value)}
                    placeholder="Ej. El RFC del emisor no es legible en la esquina superior; sube el PDF o una foto más nítida."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCorrectionBox(false)}
                      className="px-3 py-1.5 text-xs"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-[#8F6F36] text-white text-xs font-semibold"
                    >
                      Enviar solicitud de corrección
                    </button>
                  </div>
                </form>
              )}

              {showRejectBox && (
                <form
                  onSubmit={handleRejectDocument}
                  className="p-4 rounded-xl bg-[#DC2626]/8 border border-[#DC2626]/25 space-y-3"
                >
                  <label className="block text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                    Motivo de rechazo o ilegibilidad:
                  </label>
                  <textarea
                    rows={2}
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="Ej. Imagen cortada o borrosa que impide verificar importe y fecha."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRejectBox(false)}
                      className="px-3 py-1.5 text-xs"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold"
                    >
                      Confirmar rechazo / no legible
                    </button>
                  </div>
                </form>
              )}

              {/* Extracted Data Content */}
              {!activeDoc.extraction ? (
                <div className="p-5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] text-xs space-y-1">
                  <p className="font-semibold">Documento cargado sin procesamiento OCR estructurado</p>
                  <p className="text-[#172322]/70 dark:text-[#D9E8E2]/70">
                    Puedes descargar el archivo original o pedir al empresario que lo reenvíe mediante el analizador inteligente.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Fiscal intelligence summary */}
                  <div className="p-4 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/75 border border-[#D9E8E2] dark:border-[#244B47] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                        <span className="font-bold">
                          Tipo identificado: {activeDoc.extraction.recognizedType}
                        </span>
                        <ConfidenceIndicator
                          confidence={activeDoc.extraction.overallConfidence}
                          score={activeDoc.extraction.overallConfidenceScore}
                        />
                      </div>
                      <p className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                        {activeDoc.extraction.fiscalIntelligence.notaFiscal}
                      </p>
                    </div>
                    <span className="font-mono-tabular text-[11px] font-semibold text-[#8F6F36] dark:text-[#C6A66B] shrink-0">
                      {activeDoc.extraction.fiscalIntelligence.estadoValidacionSat}
                    </span>
                  </div>

                  {/* Asistente Documental Summary Card */}
                  {assistant && (
                    <div className="p-4 rounded-xl bg-[#F2F7F5]/90 dark:bg-[#071A19]/80 border border-[#00D9C0]/35 space-y-3 text-xs">
                      <div className="flex items-center gap-2 font-display text-sm font-bold text-[#0E7A5F] dark:text-[#55D6B0]">
                        <Sparkles className="w-4 h-4 shrink-0" />
                        <span>Asistente Documental — Revisión e Integración</span>
                      </div>

                      {assistant.duplicates.length > 0 && (
                        <div className="p-3 rounded-lg bg-[#C6A66B]/14 border border-[#C6A66B]/40 space-y-1">
                          <p className="font-semibold text-[#8F6F36] dark:text-[#C6A66B] flex items-center gap-1.5">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>Posibles duplicados detectados ({assistant.duplicates.length})</span>
                          </p>
                          {assistant.duplicates.map((dup, i) => (
                            <p key={i} className="text-[#172322]/85 dark:text-[#D9E8E2]/85">
                              • <strong>{dup.matchedLabel}</strong>: {dup.reason}
                            </p>
                          ))}
                        </div>
                      )}

                      {assistant.arithmeticChecks.length > 0 && (
                        <div className="space-y-1">
                          <p className="font-semibold text-[#172322]/80 dark:text-[#D9E8E2]/80">
                            Validaciones aritméticas y de formato:
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {assistant.arithmeticChecks.map((chk) => (
                              <div
                                key={chk.id}
                                className={`p-2 rounded-lg border flex items-start gap-2 ${
                                  chk.passed
                                    ? 'bg-[#55D6B0]/10 border-[#55D6B0]/30 text-[#0E7A5F] dark:text-[#55D6B0]'
                                    : 'bg-[#DC2626]/10 border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171]'
                                }`}
                              >
                                {chk.passed ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                ) : (
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                )}
                                <span>{chk.message}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {assistant.missingCriticalFields.length > 0 && (
                        <p className="text-[#8F6F36] dark:text-[#C6A66B]">
                          <strong>Campos clave faltantes o no detectados:</strong>{' '}
                          {assistant.missingCriticalFields.join(', ')}
                        </p>
                      )}

                      {assistant.relatedRecords.length > 0 && (
                        <div className="space-y-1">
                          <p className="font-semibold text-[#172322]/80 dark:text-[#D9E8E2]/80">
                            Posibles coincidencias en el portal:
                          </p>
                          {assistant.relatedRecords.map((rel, idx) => (
                            <p key={idx} className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                              • {rel.label} ({rel.matchReason})
                            </p>
                          ))}
                        </div>
                      )}

                      {assistant.accountantObservations.length > 0 && (
                        <div className="space-y-1">
                          <p className="font-semibold text-[#172322]/80 dark:text-[#D9E8E2]/80">
                            Observaciones sugeridas para revisión:
                          </p>
                          {assistant.accountantObservations.map((obs, idx) => (
                            <p key={idx} className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                              • {obs}
                            </p>
                          ))}
                        </div>
                      )}

                      {assistant.moduleSuggestions.length > 0 && (
                        <div className="pt-2 border-t border-[#D9E8E2] dark:border-[#244B47] space-y-2">
                          <p className="font-semibold text-[#172322]/85 dark:text-[#D9E8E2]/85">
                            Integración autorizada en módulos operativos (sin duplicar):
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {assistant.moduleSuggestions.map((sug) => {
                              const alreadyIntegrated =
                                Boolean(sug.appliedRecordId) ||
                                Boolean(
                                  activeDoc.integratedRecords?.some(
                                    (r) => r.module === sug.targetModule
                                  )
                                );
                              return (
                                <button
                                  key={sug.targetModule}
                                  type="button"
                                  disabled={
                                    alreadyIntegrated || integratingModule === sug.targetModule
                                  }
                                  onClick={() =>
                                    handleIntegrateModule(
                                      sug.targetModule,
                                      sug.suggestedExpenseCategory
                                    )
                                  }
                                  className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                                    alreadyIntegrated
                                      ? 'bg-[#55D6B0]/15 border-[#55D6B0]/40 text-[#0E7A5F] dark:text-[#55D6B0] cursor-default'
                                      : 'bg-[#00D9C0] border-[#00D9C0] text-[#071A19] hover:bg-[#55D6B0]'
                                  }`}
                                  title={sug.reason}
                                >
                                  {alreadyIntegrated ? (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Ya integrado en {sug.targetModule}</span>
                                    </>
                                  ) : (
                                    <>
                                      <span>
                                        {integratingModule === sug.targetModule
                                          ? 'Integrando...'
                                          : `Autorizar integración en ${sug.targetModule}`}
                                      </span>
                                      <ArrowRight className="w-3.5 h-3.5" />
                                    </>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Structured Fields Grid */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold">Datos estructurados extraídos</h3>
                      {editingFields && (
                        <button
                          type="button"
                          onClick={handleSaveEditedFields}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00D9C0] text-[#071A19] text-xs font-semibold"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Guardar cambios</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {fieldsToRender.map((f, idx) => (
                        <div
                          key={f.key}
                          className="p-3 rounded-xl bg-[#F2F7F5]/75 dark:bg-[#071A19]/50 border border-[#D9E8E2] dark:border-[#244B47] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-[#172322]/70 dark:text-[#D9E8E2]/70">
                              {f.label}
                            </span>
                            <ConfidenceIndicator
                              confidence={f.confidence}
                              score={f.confidenceScore}
                            />
                          </div>
                          {editingFields ? (
                            <input
                              type="text"
                              value={f.value ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftFields((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          value: val === '' ? null : val,
                                          editedByUser: true,
                                        }
                                      : item
                                  )
                                );
                              }}
                              className="w-full min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#102B29] border border-[#55D6B0] text-sm font-mono-tabular"
                            />
                          ) : (
                            <p className="text-sm font-mono-tabular font-semibold break-all">
                              {f.value ?? '—'}
                            </p>
                          )}
                          {f.editedByUser && (
                            <p className="text-[10px] text-[#0E7A5F] dark:text-[#55D6B0] font-medium">
                              Editado (OCR original: {f.originalOcrValue ?? 'vacío'})
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Full OCR Text & Canonical JSON Toggles */}
                  <div className="border-t border-[#D9E8E2] dark:border-[#1E4440] pt-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() => setShowOcrText((v) => !v)}
                        className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] inline-flex items-center gap-1.5 hover:underline"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>
                          {showOcrText ? 'Ocultar texto OCR completo' : 'Ver texto OCR completo'}
                        </span>
                      </button>

                      {activeDoc.extraction.structuredJson && (
                        <button
                          type="button"
                          onClick={() => setShowStructuredJson((v) => !v)}
                          className="text-xs font-semibold text-[#8F6F36] dark:text-[#C6A66B] inline-flex items-center gap-1.5 hover:underline"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          <span>
                            {showStructuredJson
                              ? 'Ocultar JSON estructurado'
                              : 'Ver JSON estructurado'}
                          </span>
                        </button>
                      )}
                    </div>

                    {showOcrText && (
                      <pre className="p-3.5 rounded-xl bg-[#071A19] text-[#D9E8E2] text-xs font-mono-tabular max-h-52 overflow-auto whitespace-pre-wrap">
                        {activeDoc.extraction.textoOcrCompleto}
                      </pre>
                    )}

                    {showStructuredJson && activeDoc.extraction.structuredJson && (
                      <pre className="p-3.5 rounded-xl bg-[#071A19] text-[#55D6B0] text-xs font-mono-tabular max-h-64 overflow-auto whitespace-pre-wrap">
                        {JSON.stringify(activeDoc.extraction.structuredJson, null, 2)}
                      </pre>
                    )}
                  </div>

                  {/* Processing History & Access Audit Trail */}
                  {((activeDoc.processingHistory && activeDoc.processingHistory.length > 0) ||
                    (activeDoc.accessLog && activeDoc.accessLog.length > 0)) && (
                    <div className="border-t border-[#D9E8E2] dark:border-[#1E4440] pt-4 space-y-3">
                      {activeDoc.processingHistory && activeDoc.processingHistory.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75 flex items-center gap-1.5">
                            <History className="w-3.5 h-3.5" />
                            <span>Historial de procesamiento</span>
                          </h3>
                          <div className="space-y-1.5 text-xs">
                            {activeDoc.processingHistory.map((ev, i) => (
                              <div key={i} className="flex items-start justify-between gap-3">
                                <span>
                                  <strong>{ev.stage}</strong> ({ev.actor}) — {ev.detail}
                                </span>
                                <span className="font-mono-tabular text-[11px] opacity-65 shrink-0">
                                  {formatDateTime(ev.timestamp)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {activeDoc.accessLog && activeDoc.accessLog.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-[#D9E8E2]/60 dark:border-[#1E4440]/60">
                          <h3 className="text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75">
                            Bitácora de auditoría y accesos
                          </h3>
                          <div className="space-y-1 text-xs">
                            {activeDoc.accessLog.map((ev, i) => (
                              <div key={i} className="flex items-start justify-between gap-3">
                                <span>
                                  <span className="font-mono-tabular uppercase text-[10px] px-1.5 py-0.5 rounded bg-[#D9E8E2]/50 dark:bg-[#071A19] mr-1.5">
                                    {ev.action}
                                  </span>
                                  <strong>{ev.actor}</strong> — {ev.detail}
                                </span>
                                <span className="font-mono-tabular text-[11px] opacity-65 shrink-0">
                                  {formatDateTime(ev.timestamp)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

