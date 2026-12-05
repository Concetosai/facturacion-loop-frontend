import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCode2,
  FilePlus2,
  FileText,
  Info,
  Link2,
  Printer,
  Search,
  Share2,
  ShieldCheck,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ClientRecord,
  CompanyFiscalProfile,
  InvoiceRecord,
  PortalDocument,
  UniversalFilterState,
  ViewMode,
} from '../types/portal';
import { formatCurrencyMXN, formatShortDate, readFileAsText } from '../lib/formatters';
import {
  SAT_REGIMENES_FISCALES,
  SAT_USOS_CFDI,
  validateClientFiscalData,
} from '../lib/fiscalValidation';
import { portalApi } from '../lib/api';
import {
  DEFAULT_UNIVERSAL_FILTER,
  filterInvoices,
} from '../services/universalFilterService';
import { SemanticStatus } from './StatusText';
import { ModuleSuggestionsBanner } from './ModuleSuggestionsBanner';
import { UniversalFilterBar } from './UniversalFilterBar';
import { ConfigurableTable, type TableColumn } from './ViewModeSwitcher';
import { PeriodClosingModal } from './PeriodClosingModal';

interface InvoicesViewProps {
  invoices: InvoiceRecord[];
  company: CompanyFiscalProfile;
  satPacConnected: boolean;
  clients?: ClientRecord[];
  documents?: PortalDocument[];
  actorName?: string;
  preselectedClientForInvoice?: ClientRecord | null;
  onClearPreselectedClient?: () => void;
  onRefresh?: () => Promise<void>;
  onInvoiceImported: (inv: InvoiceRecord) => void;
  filterState?: UniversalFilterState;
  onFilterChange?: (next: UniversalFilterState) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  focusedRecordId?: string | null;
  onOpenArchivedPeriods?: () => void;
}

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  invoices,
  company,
  satPacConnected,
  clients = [],
  documents,
  actorName,
  preselectedClientForInvoice,
  onClearPreselectedClient,
  onRefresh,
  onInvoiceImported,
  filterState,
  onFilterChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  focusedRecordId,
  onOpenArchivedPeriods,
}) => {
  const [localFilter, setLocalFilter] = useState<UniversalFilterState>(DEFAULT_UNIVERSAL_FILTER);
  const [localViewMode, setLocalViewMode] = useState<ViewMode>(() => portalApi.getViewMode('facturas'));
  const activeFilter = filterState || localFilter;
  const setActiveFilter = onFilterChange || setLocalFilter;
  const activeViewMode = controlledViewMode || localViewMode;
  const handleViewMode = (mode: ViewMode) => {
    setLocalViewMode(mode);
    onViewModeChange?.(mode);
  };

  const [closingModalOpen, setClosingModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [shareStatus, setShareStatus] = useState('');
  const xmlInputRef = useRef<HTMLInputElement>(null);

  // New CFDI Creation Drawer
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [tipoComprobante, setTipoComprobante] = useState<
    'Ingreso' | 'Egreso' | 'Complemento de pago'
  >('Ingreso');
  const [rfcReceptor, setRfcReceptor] = useState('');
  const [nombreReceptor, setNombreReceptor] = useState('');
  const [regimenReceptor, setRegimenReceptor] = useState('');
  const [cpReceptor, setCpReceptor] = useState('');
  const [usoCfdi, setUsoCfdi] = useState('G03 - Gastos en general');
  const [concepto, setConcepto] = useState('');
  const [subtotal, setSubtotal] = useState('');
  const [metodoPago, setMetodoPago] = useState<'PUE' | 'PPD'>('PUE');
  const [formaPago, setFormaPago] = useState('03 - Transferencia electrónica');
  const [relatedInvoiceId, setRelatedInvoiceId] = useState<string | undefined>();
  const [relatedInvoiceLabel, setRelatedInvoiceLabel] = useState<string | undefined>();
  const [saveAsNewReceptor, setSaveAsNewReceptor] = useState(false);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    if (preselectedClientForInvoice) {
      applyClientToInvoiceForm(preselectedClientForInvoice);
      setShowCreateModal(true);
      onClearPreselectedClient?.();
    }
  }, [preselectedClientForInvoice]);

  const applyClientToInvoiceForm = (c: ClientRecord) => {
    setSelectedClientId(c.id);
    setRfcReceptor(c.rfc || '');
    setNombreReceptor(c.nombreRazonSocial);
    setRegimenReceptor(c.regimenFiscal || '');
    setCpReceptor(c.codigoPostalFiscal || c.codigoPostal || '');
    setUsoCfdi(c.usoCfdiHabitual || 'G03 - Gastos en general');
    setSaveAsNewReceptor(false);
  };

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return clients
      .filter((c) => c.activo)
      .filter(
        (c) =>
          !q ||
          c.nombreRazonSocial.toLowerCase().includes(q) ||
          (c.rfc || '').toLowerCase().includes(q)
      );
  }, [clients, clientSearch]);

  const receptorValidation = useMemo(
    () =>
      validateClientFiscalData({
        tipoPersona: rfcReceptor.trim().length === 12 ? 'Moral' : 'Física',
        nombreRazonSocial: nombreReceptor,
        rfc: rfcReceptor,
        regimenFiscal: regimenReceptor,
        codigoPostalFiscal: cpReceptor,
        usoCfdiHabitual: usoCfdi,
        esReceptorFiscal: true,
      }),
    [rfcReceptor, nombreReceptor, regimenReceptor, cpReceptor, usoCfdi]
  );

  useEffect(() => {
    if (focusedRecordId) {
      const target = invoices.find((inv) => inv.id === focusedRecordId);
      if (target) setSelectedInvoice(target);
    }
  }, [focusedRecordId, invoices]);

  const filtered = useMemo(() => filterInvoices(invoices, activeFilter), [invoices, activeFilter]);

  const counterparties = useMemo(
    () => Array.from(new Set(invoices.map((i) => i.nombreContraparte).filter(Boolean))),
    [invoices]
  );

  const invoiceColumns = useMemo<TableColumn<InvoiceRecord>[]>(
    () => [
      {
        key: 'folio',
        label: 'Folio / Tipo',
        sortable: true,
        sortValue: (inv) => `${inv.serie}-${inv.folio}`,
        render: (inv) => (
          <div>
            <p className="font-mono-tabular font-semibold">
              {inv.serie}-{inv.folio}
            </p>
            <p className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60">
              {inv.direction} · {inv.tipoComprobante || 'Ingreso'}
            </p>
          </div>
        ),
      },
      {
        key: 'contraparte',
        label: 'Contraparte y UUID',
        sortable: true,
        sortValue: (inv) => inv.nombreContraparte,
        render: (inv) => (
          <div className="max-w-[240px]">
            <p className="font-medium truncate">{inv.nombreContraparte}</p>
            <p className="text-xs font-mono-tabular text-[#172322]/60 dark:text-[#D9E8E2]/60 truncate">
              {inv.rfcContraparte} · {inv.uuid.slice(0, 14)}…
            </p>
          </div>
        ),
      },
      {
        key: 'fecha',
        label: 'Fecha / Pago',
        sortable: true,
        sortValue: (inv) => inv.fechaEmision,
        render: (inv) => (
          <div className="text-xs">
            <p className="font-mono-tabular">{formatShortDate(inv.fechaEmision)}</p>
            <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60 truncate max-w-[150px]">
              {inv.metodoPago} · {inv.formaPago}
            </p>
          </div>
        ),
      },
      {
        key: 'subtotal',
        label: 'Subtotal / IVA',
        align: 'right',
        defaultHidden: false,
        sortable: true,
        sortValue: (inv) => inv.subtotal,
        render: (inv) => (
          <div className="text-xs font-mono-tabular">
            <p>{formatCurrencyMXN(inv.subtotal)}</p>
            <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60">
              IVA {formatCurrencyMXN(inv.iva)}
            </p>
          </div>
        ),
      },
      {
        key: 'estado',
        label: 'Estado',
        sortable: true,
        sortValue: (inv) => inv.estadoTimbrado,
        render: (inv) => (
          <div className="space-y-0.5">
            <SemanticStatus status={inv.estadoTimbrado} />
            {inv.archived && (
              <p className="text-[10px] text-[#8F6F36] dark:text-[#C6A66B] font-medium">
                {inv.closedPeriodLabel || 'Archivado'}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'total',
        label: 'Total',
        align: 'right',
        sortable: true,
        sortValue: (inv) => inv.total,
        render: (inv) => (
          <span className="font-mono-tabular font-semibold whitespace-nowrap">
            {formatCurrencyMXN(inv.total)}
          </span>
        ),
      },
    ],
    []
  );

  const handleImportXml = async (file: File | undefined) => {
    if (!file) return;
    setImportFeedback(null);
    try {
      setImporting(true);
      const xmlContent = await readFileAsText(file);
      const direction: 'Emitida' | 'Recibida' =
        activeFilter.tipoOperacion === 'Emitida' ? 'Emitida' : 'Recibida';
      const created = await portalApi.importInvoiceXml({
        nombreArchivo: file.name,
        xmlContent,
        direction,
      });
      onInvoiceImported(created);
      setImportFeedback({
        type: 'ok',
        msg: `CFDI ${created.serie}-${created.folio} registrado en el portal.`,
      });
    } catch (err) {
      setImportFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Error al leer el archivo XML.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleOpenCreateModal = (related?: InvoiceRecord) => {
    setCreateError('');
    if (related) {
      setRelatedInvoiceId(related.id);
      setRelatedInvoiceLabel(`${related.serie}-${related.folio} (${related.uuid.slice(0, 8)}…)`);
      setTipoComprobante(related.metodoPago === 'PPD' ? 'Complemento de pago' : 'Egreso');
      const matched = clients.find(
        (c) =>
          c.id === related.clientId ||
          (c.rfc && c.rfc.toUpperCase() === related.rfcContraparte.toUpperCase())
      );
      if (matched) {
        applyClientToInvoiceForm(matched);
      } else {
        setSelectedClientId('');
        setRfcReceptor(related.rfcContraparte);
        setNombreReceptor(related.nombreContraparte);
        setRegimenReceptor(related.regimenContraparte || '');
        setCpReceptor(related.cpContraparte || '');
      }
      setConcepto(
        related.metodoPago === 'PPD'
          ? `Complemento de pago factura ${related.serie}-${related.folio}`
          : `Relacionado a CFDI ${related.serie}-${related.folio}`
      );
      setSubtotal(String(related.subtotal));
    } else {
      setRelatedInvoiceId(undefined);
      setRelatedInvoiceLabel(undefined);
      setTipoComprobante('Ingreso');
      setSelectedClientId('');
      setRfcReceptor('');
      setNombreReceptor('');
      setRegimenReceptor('');
      setCpReceptor('');
      setConcepto('');
      setSubtotal('');
    }
    setShowCreateModal(true);
  };

  const handleCreateInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    if (!nombreReceptor.trim() || !rfcReceptor.trim() || !concepto.trim() || Number(subtotal) <= 0) {
      setCreateError('Completa receptor, RFC, concepto y subtotal mayor a cero.');
      return;
    }
    if (!receptorValidation.rfcValid) {
      setCreateError('El RFC del receptor no tiene un formato válido del SAT.');
      return;
    }
    try {
      setCreatingInvoice(true);
      let resolvedClientId = selectedClientId || undefined;
      if (!resolvedClientId && saveAsNewReceptor) {
        const savedClient = await portalApi.createClient({
          tipoPersona: rfcReceptor.trim().length === 12 ? 'Moral' : 'Física',
          nombreRazonSocial: nombreReceptor.trim(),
          rfc: rfcReceptor.trim().toUpperCase(),
          regimenFiscal: regimenReceptor || undefined,
          codigoPostalFiscal: cpReceptor || undefined,
          usoCfdiHabitual: usoCfdi,
          esReceptorFiscal: true,
          activo: true,
        });
        resolvedClientId = savedClient.id;
      }

      const created = await portalApi.createInvoice({
        clientId: resolvedClientId,
        tipoComprobante,
        rfcContraparte: rfcReceptor,
        nombreContraparte: nombreReceptor,
        regimenContraparte: regimenReceptor || undefined,
        cpContraparte: cpReceptor || undefined,
        usoCfdi,
        concepto,
        subtotal: Number(subtotal),
        metodoPago,
        formaPago,
        relatedInvoiceId,
        relatedInvoiceLabel,
      });
      onInvoiceImported(created);
      if (onRefresh) await onRefresh();
      setShowCreateModal(false);
      setImportFeedback({
        type: 'ok',
        msg: `Comprobante ${created.serie}-${created.folio} preparado para ${created.nombreContraparte}.`,
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'No se pudo preparar la factura.');
    } finally {
      setCreatingInvoice(false);
    }
  };

  const handleShareInvoice = async (inv: InvoiceRecord) => {
    const summary = `CFDI ${inv.serie}-${inv.folio} | ${inv.nombreContraparte} (${inv.rfcContraparte}) | Total: ${formatCurrencyMXN(inv.total)} | UUID: ${inv.uuid}`;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(summary);
      }
      setShareStatus('Resumen fiscal copiado al portapapeles para compartir.');
      setTimeout(() => setShareStatus(''), 3500);
    } catch {
      setShareStatus(summary);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Mis Facturas (CFDI)</h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Emite desde tu catálogo de receptores, consulta emitidos/recibidos y gestiona complementos de pago.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={xmlInputRef}
            type="file"
            accept=".xml,text/xml,application/xml"
            onChange={(e) => handleImportXml(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => xmlInputRef.current?.click()}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] font-semibold text-xs hover:border-[#00D9C0] transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <span>{importing ? 'Importando...' : 'Importar XML CFDI'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenCreateModal()}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-xs hover:bg-[#55D6B0] transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Nueva factura CFDI</span>
          </button>
        </div>
      </div>

      {!satPacConnected && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-xs text-[#172322]/80 dark:text-[#D9E8E2]/80">
          <Info className="w-4 h-4 text-[#C6A66B] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#071A19] dark:text-[#F2F7F5]">
              Timbrado PAC y descarga masiva SAT pendiente de conectar
            </p>
            <p className="mt-0.5">
              Puedes preparar facturas usando tus receptores validados y descargar su estructura XML/PDF, o importar CFDIs timbrados. El timbrado automático en vivo se activa al conectar credenciales PAC en backend.
            </p>
          </div>
        </div>
      )}

      {importFeedback && (
        <div
          className={`flex items-center justify-between gap-2.5 p-3.5 rounded-xl border text-xs font-medium ${
            importFeedback.type === 'ok'
              ? 'bg-[#55D6B0]/15 border-[#55D6B0]/40 text-[#0E7A5F] dark:text-[#55D6B0]'
              : 'bg-[#DC2626]/10 border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171]'
          }`}
        >
          <div className="flex items-center gap-2">
            {importFeedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{importFeedback.msg}</span>
          </div>
          <button type="button" onClick={() => setImportFeedback(null)} className="underline">
            Cerrar
          </button>
        </div>
      )}

      {documents && onRefresh && (
        <ModuleSuggestionsBanner
          targetModule="facturas"
          documents={documents}
          actorName={actorName || 'Empresario'}
          onApplied={onRefresh}
        />
      )}

      {/* Universal Search, Filters & View Mode Switcher */}
      <UniversalFilterBar
        moduleKey="facturas"
        filter={activeFilter}
        onChange={setActiveFilter}
        totalResults={filtered.length}
        viewMode={activeViewMode}
        onViewModeChange={handleViewMode}
        onOpenPeriodClosing={() => setClosingModalOpen(true)}
        onOpenArchivedPeriods={onOpenArchivedPeriods}
        facets={{
          searchPlaceholder: 'Buscar por folio, UUID, RFC, cliente/proveedor o concepto...',
          operationTypes: { label: 'Flujo', options: ['Emitida', 'Recibida'] },
          categories: { label: 'Tipo CFDI', options: ['Ingreso', 'Egreso', 'Complemento de pago'] },
          paymentMethods: { label: 'Forma de pago', options: ['Transferencia', 'Tarjeta', 'Por definir', 'Efectivo'] },
          statuses: { label: 'Timbrado', options: ['Vigente', 'Cancelado', 'Por confirmar'] },
          reviewStatuses: { label: 'Estado de pago', options: ['Pagada', 'Pendiente de pago'] },
          establishments: { label: 'Contraparte', options: counterparties },
        }}
      />

      {/* Invoices List or Table */}
      {activeViewMode === 'tabla' ? (
        <ConfigurableTable
          moduleKey="facturas"
          rows={filtered}
          rowKey={(inv) => inv.id}
          columns={invoiceColumns}
          defaultSortKey="fecha"
          defaultSortDir="desc"
          emptyMessage="No hay facturas que coincidan con tu filtro. Ajusta los filtros, importa un XML o prepara un nuevo CFDI."
          onRowClick={(inv) => setSelectedInvoice(inv)}
          renderActions={(inv) => (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => portalApi.downloadInvoiceXml(inv.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                title="Descargar XML"
              >
                <FileCode2 className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                <span>XML</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedInvoice(inv)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
              >
                <span>Detalle</span>
              </button>
            </div>
          )}
          renderMobileCard={(inv) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65">
                    {inv.serie}-{inv.folio} · {inv.direction} · {inv.tipoComprobante || 'Ingreso'}
                  </p>
                  <p className="font-semibold text-sm truncate mt-0.5">{inv.nombreContraparte}</p>
                  <p className="text-[11px] font-mono-tabular text-[#172322]/60 dark:text-[#D9E8E2]/60">
                    {inv.rfcContraparte} · {formatShortDate(inv.fechaEmision)}
                  </p>
                </div>
                <SemanticStatus status={inv.estadoTimbrado} />
              </div>
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-base font-bold">
                  {formatCurrencyMXN(inv.total)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedInvoice(inv)}
                  className="min-h-[36px] px-3 rounded-lg bg-[#102B29] text-[#F2F7F5] text-xs font-medium"
                >
                  Detalle / PDF
                </button>
              </div>
            </div>
          )}
        />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {filtered.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FileText className="w-8 h-8 text-[#55D6B0] mx-auto" />
              <p className="font-display font-semibold">No hay facturas que coincidan con tu filtro</p>
              <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                Ajusta los filtros, importa un XML o prepara un nuevo CFDI desde tu catálogo de receptores.
              </p>
            </div>
          ) : (
            filtered.map((inv) => (
              <div
                key={inv.id}
                onClick={() => setSelectedInvoice(inv)}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F2F7F5]/65 dark:hover:bg-[#071A19]/40 cursor-pointer transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-sm truncate">{inv.nombreContraparte}</p>
                    <span className="font-mono-tabular text-xs text-[#0E7A5F] dark:text-[#55D6B0] font-semibold">
                      {inv.serie}-{inv.folio}
                    </span>
                    {inv.archived && (
                      <span className="text-[11px] font-medium text-[#8F6F36] dark:text-[#C6A66B]">
                        · {inv.closedPeriodLabel || 'Archivado'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 truncate">
                    {inv.concepto} · {inv.direction} · {inv.metodoPago} · {formatShortDate(inv.fechaEmision)}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55">
                    RFC {inv.rfcContraparte} · UUID {inv.uuid.slice(0, 18)}…
                  </p>
                </div>
                <div
                  className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <SemanticStatus status={inv.estadoTimbrado} />
                  <span className="font-mono-tabular font-bold text-sm">
                    {formatCurrencyMXN(inv.total)}
                  </span>
                  <button
                    type="button"
                    onClick={() => portalApi.downloadInvoiceXml(inv.id)}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>XML</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedInvoice(inv)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                  >
                    Detalle
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <PeriodClosingModal
        open={closingModalOpen}
        defaultModule="facturas"
        availableCategories={['Ingreso', 'Egreso', 'Complemento de pago']}
        onClose={() => setClosingModalOpen(false)}
        onSuccess={() => onRefresh?.()}
      />

      {/* Create CFDI Modal integrated with Clientes y Receptores */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateInvoiceSubmit}
            className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold">Nueva factura CFDI 4.0</h2>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  Selecciona un receptor de tu catálogo para autocompletar datos fiscales o captura uno nuevo al vuelo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              {createError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              {relatedInvoiceLabel && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-[#00D9C0]/10 border border-[#00D9C0]/30 text-[#0E7A5F] dark:text-[#55D6B0]">
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>
                    Factura relacionada con: <strong>{relatedInvoiceLabel}</strong>
                  </span>
                </div>
              )}

              {/* Search Receptor from Catalog */}
              <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                    Receptor del CFDI
                  </span>
                  <input
                    type="search"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Buscar cliente por nombre o RFC..."
                    className="min-h-[36px] px-3 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] w-full sm:w-64"
                  />
                </div>

                {filteredClients.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {filteredClients.slice(0, 8).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => applyClientToInvoiceForm(c)}
                        className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                          selectedClientId === c.id
                            ? 'bg-[#00D9C0]/15 border-[#00D9C0] text-[#071A19] dark:text-[#F2F7F5]'
                            : 'bg-[#F2F7F5] dark:bg-[#102B29] border-[#D9E8E2] dark:border-[#244B47]'
                        }`}
                      >
                        <span className="font-semibold block truncate max-w-[180px]">
                          {c.nombreComercial || c.nombreRazonSocial}
                        </span>
                        <span className="font-mono-tabular text-[11px] opacity-70">
                          {c.rfc || 'Sin RFC'} · {c.estadoRegistro === 'Receptor fiscal completo' ? 'Completo' : 'Pendiente'}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#D9E8E2] dark:border-[#1E4440]">
                  <div>
                    <label className="block font-semibold mb-1">Razón social / Nombre receptor *</label>
                    <input
                      type="text"
                      required
                      value={nombreReceptor}
                      onChange={(e) => {
                        setNombreReceptor(e.target.value);
                        setSelectedClientId('');
                      }}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">RFC receptor *</label>
                    <input
                      type="text"
                      maxLength={13}
                      required
                      value={rfcReceptor}
                      onChange={(e) => {
                        setRfcReceptor(e.target.value.toUpperCase());
                        setSelectedClientId('');
                      }}
                      className="w-full min-h-[40px] px-3 font-mono-tabular uppercase rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Régimen fiscal receptor</label>
                    <select
                      value={regimenReceptor}
                      onChange={(e) => setRegimenReceptor(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    >
                      <option value="">Selecciona régimen</option>
                      {SAT_REGIMENES_FISCALES.map((r) => (
                        <option key={r.code} value={r.label}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">CP Fiscal</label>
                      <input
                        type="text"
                        maxLength={5}
                        value={cpReceptor}
                        onChange={(e) => setCpReceptor(e.target.value.replace(/\D/g, ''))}
                        className="w-full min-h-[40px] px-3 font-mono-tabular rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Uso CFDI</label>
                      <select
                        value={usoCfdi}
                        onChange={(e) => setUsoCfdi(e.target.value)}
                        className="w-full min-h-[40px] px-2 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      >
                        {SAT_USOS_CFDI.map((u) => (
                          <option key={u.code} value={u.label}>
                            {u.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {!selectedClientId && nombreReceptor.trim() && (
                  <label className="inline-flex items-center gap-2 font-medium text-[#0E7A5F] dark:text-[#55D6B0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveAsNewReceptor}
                      onChange={(e) => setSaveAsNewReceptor(e.target.checked)}
                      className="w-4 h-4 accent-[#00D9C0]"
                    />
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Guardar este receptor en el catálogo de Clientes y Receptores</span>
                  </label>
                )}

                {receptorValidation.errors.length > 0 && rfcReceptor && (
                  <p className="text-[#B91C1C] dark:text-[#F87171]">
                    {receptorValidation.errors[0]}
                  </p>
                )}
              </div>

              {/* Comprobante details */}
              <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Tipo de comprobante</label>
                  <select
                    value={tipoComprobante}
                    onChange={(e) =>
                      setTipoComprobante(
                        e.target.value as 'Ingreso' | 'Egreso' | 'Complemento de pago'
                      )
                    }
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                  >
                    <option value="Ingreso">Ingreso (Factura)</option>
                    <option value="Egreso">Egreso (Nota de crédito)</option>
                    <option value="Complemento de pago">Complemento de pago (REP)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Método de pago</label>
                  <select
                    value={metodoPago}
                    onChange={(e) => setMetodoPago(e.target.value as 'PUE' | 'PPD')}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                  >
                    <option value="PUE">PUE - Pago en una sola exhibición</option>
                    <option value="PPD">PPD - Pago en parcialidades o diferido</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Forma de pago</label>
                  <select
                    value={formaPago}
                    onChange={(e) => setFormaPago(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                  >
                    <option>03 - Transferencia electrónica</option>
                    <option>01 - Efectivo</option>
                    <option>04 - Tarjeta de crédito</option>
                    <option>28 - Tarjeta de débito</option>
                    <option>99 - Por definir</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Concepto / Descripción *</label>
                  <input
                    type="text"
                    required
                    value={concepto}
                    onChange={(e) => setConcepto(e.target.value)}
                    placeholder="Ej. Servicios profesionales de asesoría comercial"
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Subtotal MXN *</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={subtotal}
                    onChange={(e) => setSubtotal(e.target.value)}
                    className="w-full min-h-[40px] px-3 font-mono-tabular rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-between gap-3">
              <div className="text-xs font-mono-tabular">
                Total estimado:{' '}
                <strong className="text-sm text-[#0E7A5F] dark:text-[#55D6B0]">
                  {formatCurrencyMXN(
                    tipoComprobante === 'Complemento de pago'
                      ? Number(subtotal || 0)
                      : Number(subtotal || 0) * 1.16
                  )}
                </strong>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingInvoice}
                  className="min-h-[42px] px-5 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0] disabled:opacity-50"
                >
                  {creatingInvoice ? 'Preparando...' : 'Preparar CFDI'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* CFDI Detail + Printable PDF Modal */}
      {selectedInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#F2F7F5] dark:bg-[#102B29] border-b border-[#D9E8E2] dark:border-[#1E4440] no-print">
              <div>
                <h2 className="font-display text-lg font-bold">
                  Comprobante CFDI {selectedInvoice.serie}-{selectedInvoice.folio}
                </h2>
                <p className="text-xs font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  UUID: {selectedInvoice.uuid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#172322]/65 dark:text-[#D9E8E2]/65">
                    {selectedInvoice.direction === 'Emitida' ? 'Emisor:' : 'Receptor:'}{' '}
                    {company.razonSocial} ({company.rfc})
                  </span>
                  <SemanticStatus status={selectedInvoice.estadoTimbrado} />
                </div>
                <div className="border-t border-[#D9E8E2] dark:border-[#1E4440] pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60">
                      {selectedInvoice.direction === 'Emitida' ? 'Cliente receptor' : 'Proveedor emisor'}
                    </p>
                    <p className="font-semibold text-sm mt-0.5">{selectedInvoice.nombreContraparte}</p>
                    <p className="font-mono-tabular mt-0.5">RFC: {selectedInvoice.rfcContraparte}</p>
                    {selectedInvoice.usoCfdi && (
                      <p className="text-[#172322]/65 dark:text-[#D9E8E2]/65 mt-0.5">
                        Uso CFDI: {selectedInvoice.usoCfdi}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60">Datos de pago</p>
                    <p className="font-medium mt-0.5">{selectedInvoice.formaPago}</p>
                    <p className="mt-0.5">
                      Método: {selectedInvoice.metodoPago} · Fecha:{' '}
                      {formatShortDate(selectedInvoice.fechaEmision)}
                    </p>
                    {selectedInvoice.relatedInvoiceLabel && (
                      <p className="text-[#0E7A5F] dark:text-[#55D6B0] mt-0.5">
                        Relacionado con: {selectedInvoice.relatedInvoiceLabel}
                      </p>
                    )}
                  </div>
                </div>
                <div className="border-t border-[#D9E8E2] dark:border-[#1E4440] pt-3 text-sm">
                  <p className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60">Concepto</p>
                  <p className="mt-0.5">{selectedInvoice.concepto}</p>
                </div>

                <div className="border-t border-[#D9E8E2] dark:border-[#1E4440] pt-3 flex flex-wrap justify-end gap-6 text-sm font-mono-tabular">
                  <div>
                    <span className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60 mr-2">
                      Subtotal:
                    </span>
                    <span>{formatCurrencyMXN(selectedInvoice.subtotal)}</span>
                  </div>
                  <div>
                    <span className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60 mr-2">
                      IVA:
                    </span>
                    <span>{formatCurrencyMXN(selectedInvoice.iva)}</span>
                  </div>
                  <div className="font-bold text-[#0E7A5F] dark:text-[#55D6B0]">
                    <span className="text-xs mr-2">Total:</span>
                    <span>{formatCurrencyMXN(selectedInvoice.total)}</span>
                  </div>
                </div>
              </div>

              {selectedInvoice.estadoTimbrado === 'Cancelado' && (
                <div className="p-3.5 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171]">
                  <p className="font-semibold">Comprobante cancelado</p>
                  <p className="mt-0.5">
                    Fecha: {formatShortDate(selectedInvoice.fechaCancelacion || '')} · Motivo:{' '}
                    {selectedInvoice.motivoCancelacion || 'Cancelación registrada'}
                  </p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-[#172322]/70 dark:text-[#D9E8E2]/70 mb-2">
                  Historial del comprobante
                </h3>
                <div className="space-y-2 text-xs">
                  {selectedInvoice.historial.map((ev, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between py-2 border-b border-[#D9E8E2] dark:border-[#1E4440] last:border-0"
                    >
                      <span>
                        <strong>{ev.label}</strong> · {ev.actor}
                      </span>
                      <span className="font-mono-tabular text-[#172322]/60 dark:text-[#D9E8E2]/60">
                        {ev.date}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {shareStatus && (
                <div className="p-2.5 rounded-lg bg-[#55D6B0]/15 text-[#0E7A5F] dark:text-[#55D6B0] text-xs font-medium">
                  {shareStatus}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 no-print">
                <button
                  type="button"
                  onClick={() => handleShareInvoice(selectedInvoice)}
                  className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartir</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const inv = selectedInvoice;
                    setSelectedInvoice(null);
                    handleOpenCreateModal(inv);
                  }}
                  className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Crear relacionada</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:bg-white dark:hover:bg-[#071A19]/60"
                >
                  <Printer className="w-4 h-4" />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => portalApi.downloadInvoiceXml(selectedInvoice.id)}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-xs hover:bg-[#55D6B0]"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar XML</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
