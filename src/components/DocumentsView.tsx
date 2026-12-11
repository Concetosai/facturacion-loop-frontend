import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileCode2,
  FileImage,
  FileText,
  FolderOpen,
  RefreshCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  ClientRecord,
  DocumentCategory,
  DocumentStatus,
  ExpenseRecord,
  PortalDocument,
  PurchaseRecord,
  ReceiptRecord,
  SaleRecord,
  UniversalFilterState,
  ViewMode,
} from '../types/portal';
import { formatDateTime, formatFileSize } from '../lib/formatters';
import { portalApi } from '../lib/api';
import {
  DEFAULT_UNIVERSAL_FILTER,
  filterDocuments,
} from '../services/universalFilterService';
import { DOCUMENT_CATEGORIES } from './DocumentUploadModal';
import {
  ConfidenceIndicator,
  explainDocumentStatus,
  LifecycleStatusBadge,
  SemanticStatus,
} from './StatusText';
import { UniversalFilterBar } from './UniversalFilterBar';
import { ConfigurableTable, type TableColumn } from './ViewModeSwitcher';
import { PeriodClosingModal } from './PeriodClosingModal';

interface DocumentsViewProps {
  documents: PortalDocument[];
  clients?: ClientRecord[];
  purchases?: PurchaseRecord[];
  sales?: SaleRecord[];
  expenses?: ExpenseRecord[];
  receipts?: ReceiptRecord[];
  onRefresh?: () => Promise<void>;
  onOpenUpload: (category?: DocumentCategory) => void;
  onReplaceDoc: (doc: PortalDocument) => void;
  onInspectExtraction?: (docId: string) => void;
  filterState?: UniversalFilterState;
  onFilterChange?: (next: UniversalFilterState) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  onOpenArchivedPeriods?: () => void;
}

const ALL_STATUSES: DocumentStatus[] = [
  'Recibido',
  'Pendiente de revisión',
  'En revisión',
  'Validado',
  'Requiere corrección',
  'Archivado',
];

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  documents,
  clients = [],
  purchases = [],
  sales = [],
  expenses = [],
  receipts = [],
  onRefresh,
  onOpenUpload,
  onReplaceDoc,
  onInspectExtraction,
  filterState,
  onFilterChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  onOpenArchivedPeriods,
}) => {
  const [localFilter, setLocalFilter] = useState<UniversalFilterState>(DEFAULT_UNIVERSAL_FILTER);
  const [localViewMode, setLocalViewMode] = useState<ViewMode>(() => portalApi.getViewMode('documentos'));
  const activeFilter = filterState || localFilter;
  const setActiveFilter = onFilterChange || setLocalFilter;
  const activeViewMode = controlledViewMode || localViewMode;
  const handleViewMode = (mode: ViewMode) => {
    setLocalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const [closingModalOpen, setClosingModalOpen] = useState(false);

  const linkOptions = useMemo(() => {
    const opts: Array<{ value: string; recordId: string; label: string; clientId?: string }> = [];
    clients.forEach((c) =>
      opts.push({
        value: `cli:${c.id}`,
        recordId: c.id,
        label: `Cliente: ${c.nombreComercial || c.nombreRazonSocial}`,
        clientId: c.id,
      })
    );
    purchases.forEach((p) =>
      opts.push({
        value: `pur:${p.id}`,
        recordId: p.id,
        label: `Compra: ${p.proveedor}`,
      })
    );
    sales.forEach((s) =>
      opts.push({
        value: `sal:${s.id}`,
        recordId: s.id,
        label: `Venta: ${s.concepto}`,
        clientId: s.clientId,
      })
    );
    expenses.forEach((e) =>
      opts.push({
        value: `exp:${e.id}`,
        recordId: e.id,
        label: `Gasto: ${e.concepto}`,
      })
    );
    receipts.forEach((r) =>
      opts.push({
        value: `rec:${r.id}`,
        recordId: r.id,
        label: `Pago: ${r.cliente} (${r.referencia})`,
        clientId: r.clientId,
      })
    );
    return opts;
  }, [clients, purchases, sales, expenses, receipts]);

  const filtered = useMemo(() => filterDocuments(documents, activeFilter), [documents, activeFilter]);

  const uploaders = useMemo(
    () => Array.from(new Set(documents.map((d) => d.subidoPor).filter(Boolean))),
    [documents]
  );

  const correctionCount = documents.filter((d) => !d.archived && d.estado === 'Requiere corrección').length;

  const getIcon = (tipo: PortalDocument['tipoArchivo']) => {
    if (tipo === 'XML') return FileCode2;
    if (tipo === 'Imagen') return FileImage;
    return FileText;
  };

  const docColumns = useMemo<TableColumn<PortalDocument>[]>(
    () => [
      {
        key: 'archivo',
        label: 'Archivo',
        sortable: true,
        sortValue: (d) => d.nombreArchivo,
        render: (d) => (
          <div className="max-w-[260px]">
            <p className="font-semibold text-xs truncate">{d.nombreArchivo}</p>
            <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate">
              {d.descripcion}
            </p>
          </div>
        ),
      },
      {
        key: 'categoria',
        label: 'Categoría / Tipo',
        sortable: true,
        sortValue: (d) => d.categoria,
        render: (d) => (
          <div className="text-xs">
            <p>{d.categoria}</p>
            <p className="text-[11px] font-mono-tabular text-[#172322]/60 dark:text-[#D9E8E2]/60">
              {d.tipoArchivo} · {formatFileSize(d.tamanoBytes)}
            </p>
          </div>
        ),
      },
      {
        key: 'fecha',
        label: 'Fecha carga',
        sortable: true,
        sortValue: (d) => d.fechaSubida,
        render: (d) => (
          <div className="text-xs">
            <p className="font-mono-tabular">{formatDateTime(d.fechaSubida)}</p>
            <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60">
              {d.subidoPor}
              {d.isLateUploadForClosedPeriod ? ' · Carga posterior' : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'ocr',
        label: 'OCR / Extracción',
        render: (d) =>
          d.extraction ? (
            <span className="text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0]">
              {d.extraction.recognizedType}
            </span>
          ) : (
            <span className="text-xs text-[#172322]/50 dark:text-[#D9E8E2]/50">Sin OCR</span>
          ),
      },
      {
        key: 'estado',
        label: 'Estado',
        sortable: true,
        sortValue: (d) => d.estado,
        render: (d) => (
          <div className="space-y-0.5">
            <SemanticStatus status={d.estado} />
            {d.archived && (
              <p className="text-[10px] text-[#8F6F36] dark:text-[#C6A66B]">
                {d.closedPeriodLabel || 'Archivado'}
              </p>
            )}
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-5">
      {/* Header CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Mis Documentos</h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Centro documental compartido con tu despacho contable. Todo en un solo lugar, sin reenviar archivos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenUpload()}
          className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] transition-colors whitespace-nowrap"
        >
          <Upload className="w-4 h-4" />
          <span>Subir documento</span>
        </button>
      </div>

      {/* Category quick counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          ['Facturas de compra', 'Tickets de compra', 'Comprobantes bancarios', 'Estados de cuenta'] as DocumentCategory[]
        ).map((cat) => {
          const count = documents.filter((d) =>
            !d.archived &&
            (cat === 'Tickets de compra'
              ? d.categoria === 'Tickets de compra' || d.categoria === 'Tickets'
              : d.categoria === cat)
          ).length;
          const active = activeFilter.categoria === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() =>
                setActiveFilter({ ...activeFilter, categoria: active ? '' : cat })
              }
              className={`text-left p-3.5 rounded-xl border transition-colors ${
                active
                  ? 'bg-[#102B29] text-[#F2F7F5] border-[#00D9C0]'
                  : 'bg-white dark:bg-[#102B29] border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#55D6B0]'
              }`}
            >
              <p
                className={`text-xs truncate ${
                  active ? 'text-[#D9E8E2]/80' : 'text-[#172322]/65 dark:text-[#D9E8E2]/65'
                }`}
              >
                {cat}
              </p>
              <p className="font-display font-mono-tabular text-xl font-bold mt-1">{count}</p>
            </button>
          );
        })}
      </div>

      {correctionCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#DC2626]/8 border border-[#DC2626]/25 text-sm">
          <div className="flex items-start gap-2.5 text-[#B91C1C] dark:text-[#F87171]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Tienes {correctionCount} documento{correctionCount > 1 ? 's' : ''} que requiere corrección
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                Revisa el comentario de tu contador y vuelve a subir el archivo corregido sin perder el historial.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setActiveFilter({ ...activeFilter, estado: 'Requiere corrección' })
            }
            className="text-xs font-semibold underline text-[#B91C1C] dark:text-[#F87171] whitespace-nowrap shrink-0"
          >
            Mostrar por corregir
          </button>
        </div>
      )}

      {/* Universal Filter Bar & View Switcher */}
      <UniversalFilterBar
        moduleKey="documentos"
        filter={activeFilter}
        onChange={setActiveFilter}
        totalResults={filtered.length}
        viewMode={activeViewMode}
        onViewModeChange={handleViewMode}
        onOpenPeriodClosing={() => setClosingModalOpen(true)}
        onOpenArchivedPeriods={onOpenArchivedPeriods}
        facets={{
          searchPlaceholder: 'Buscar documento por nombre, texto OCR, categoría o folio...',
          categories: { label: 'Categoría', options: DOCUMENT_CATEGORIES },
          operationTypes: { label: 'Formato', options: ['PDF', 'XML', 'Imagen'] },
          statuses: { label: 'Estado de revisión', options: ALL_STATUSES },
          responsables: { label: 'Subido por', options: uploaders },
        }}
      />

      {/* Document List or Table */}
      {activeViewMode === 'tabla' ? (
        <ConfigurableTable
          moduleKey="documentos"
          rows={filtered}
          rowKey={(d) => d.id}
          columns={docColumns}
          defaultSortKey="fecha"
          defaultSortDir="desc"
          emptyMessage="No hay documentos con este filtro. Puedes subir fotografías de tickets, facturas en PDF o XML en cualquier momento."
          renderActions={(doc) => (
            <div className="inline-flex items-center gap-1.5">
              {doc.extraction && onInspectExtraction && (
                <button
                  type="button"
                  onClick={() => onInspectExtraction(doc.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#00D9C0]/50 bg-[#00D9C0]/10 text-[#0E7A5F] dark:text-[#00D9C0] text-xs font-semibold"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>OCR</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => portalApi.downloadDocument(doc.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar</span>
              </button>
            </div>
          )}
        />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {filtered.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-[#55D6B0] mx-auto" />
              <p className="font-display font-semibold">No hay documentos con este filtro</p>
              <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                Puedes subir fotografías de tickets, facturas en PDF o XML en cualquier momento.
              </p>
            </div>
          ) : (
            filtered.map((doc) => {
            const Icon = getIcon(doc.tipoArchivo);
            const friendlyNote = explainDocumentStatus(doc.estado, doc.comentarioContador);
            return (
              <div key={doc.id} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{doc.nombreArchivo}</p>
                      <p className="text-xs text-[#172322]/75 dark:text-[#D9E8E2]/75 mt-0.5">
                        {doc.descripcion}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60 mt-1">
                        <span>{doc.categoria}</span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.tipoArchivo}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{formatFileSize(doc.tamanoBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Enviado por {doc.subidoPor}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{formatDateTime(doc.fechaSubida)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-start">
                    <SemanticStatus status={doc.estado} />
                    {doc.processingStatus && (
                      <LifecycleStatusBadge status={doc.processingStatus} />
                    )}
                    {!doc.linkedRecordId && linkOptions.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={async (e) => {
                          const opt = linkOptions.find((o) => o.value === e.target.value);
                          if (opt) {
                            await portalApi.linkDocumentRecord(doc.id, {
                              linkedRecordId: opt.recordId,
                              linkedRecordLabel: opt.label,
                              linkedClientId: opt.clientId,
                            });
                            if (onRefresh) await onRefresh();
                          }
                        }}
                        aria-label="Relacionar documento"
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-[11px] max-w-[170px]"
                      >
                        <option value="">Relacionar con...</option>
                        {linkOptions.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    )}
                    {doc.extraction && onInspectExtraction && (
                      <button
                        type="button"
                        onClick={() => onInspectExtraction(doc.id)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#00D9C0]/50 bg-[#00D9C0]/10 text-[#0E7A5F] dark:text-[#00D9C0] text-xs font-semibold hover:bg-[#00D9C0]/20"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Ver datos extraídos</span>
                      </button>
                    )}
                    {doc.estado === 'Requiere corrección' && (
                      <button
                        type="button"
                        onClick={() => onReplaceDoc(doc)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0]"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Corregir archivo</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => portalApi.downloadDocument(doc.id)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar</span>
                    </button>
                  </div>
                </div>

                {/* OCR Structured Intelligence Summary */}
                {doc.extraction && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#F2F7F5]/75 dark:bg-[#071A19]/45 border border-[#D9E8E2] dark:border-[#1E4440] text-xs">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-semibold text-[#0E7A5F] dark:text-[#55D6B0] inline-flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        {doc.extraction.recognizedType}
                      </span>
                      <span aria-hidden="true" className="text-[#172322]/30 dark:text-[#D9E8E2]/30">
                        ·
                      </span>
                      <ConfidenceIndicator
                        confidence={doc.extraction.overallConfidence}
                        score={doc.extraction.overallConfidenceScore}
                      />
                      <span aria-hidden="true" className="text-[#172322]/30 dark:text-[#D9E8E2]/30">
                        ·
                      </span>
                      <span className="font-mono-tabular text-[#172322]/75 dark:text-[#D9E8E2]/75">
                        {(doc.extraction.fields || []).filter((f) => f.value !== null).length} campos extraídos
                      </span>
                      {(doc.extraction.assistant?.duplicates.length || 0) > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[#172322]/30 dark:text-[#D9E8E2]/30">
                            ·
                          </span>
                          <span className="text-[#B91C1C] dark:text-[#F87171] font-semibold">
                            Posible duplicado
                          </span>
                        </>
                      )}
                      {doc.confirmedByEntrepreneur && (
                        <>
                          <span aria-hidden="true" className="text-[#172322]/30 dark:text-[#D9E8E2]/30">
                            ·
                          </span>
                          <span className="text-[#0E7A5F] dark:text-[#55D6B0] font-medium">
                            Confirmado por empresario
                          </span>
                        </>
                      )}
                      {doc.linkedRecordLabel && (
                        <>
                          <span aria-hidden="true" className="text-[#172322]/30 dark:text-[#D9E8E2]/30">
                            ·
                          </span>
                          <span className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                            Vinculado: {doc.linkedRecordLabel}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Friendly accountant note / status guidance */}
                <div
                  className={`text-xs px-3.5 py-2.5 rounded-xl border ${
                    doc.estado === 'Requiere corrección'
                      ? 'bg-[#DC2626]/8 border-[#DC2626]/25 text-[#B91C1C] dark:text-[#F87171]'
                      : 'bg-[#F2F7F5] dark:bg-[#071A19]/60 border-[#D9E8E2] dark:border-[#244B47] text-[#172322]/80 dark:text-[#D9E8E2]/80'
                  }`}
                >
                  <span className="font-semibold">
                    {doc.revisadoPor ? `${doc.revisadoPor}: ` : 'Estado: '}
                  </span>
                  <span>{friendlyNote}</span>
                </div>
              </div>
            );
          })
        )}
        </div>
      )}

      <PeriodClosingModal
        open={closingModalOpen}
        defaultModule="documentos"
        availableCategories={DOCUMENT_CATEGORIES}
        onClose={() => setClosingModalOpen(false)}
        onSuccess={() => onRefresh?.()}
      />
    </div>
  );
};
