import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  Info,
  MessageSquare,
  Plus,
  Receipt,
  Search,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import type {
  ClientRecord,
  EvidenceMetadata,
  ExpenseDuplicateMatch,
  ExpenseRecord,
  InvoiceRecord,
  PortalDocument,
  PurchaseRecord,
  ReceiptRecord,
  ReceiptType,
  SaleRecord,
  UniversalFilterState,
  ViewMode,
} from '../types/portal';
import { portalApi } from '../lib/api';
import {
  formatCurrencyCompact,
  formatCurrencyMXN,
  formatShortDate,
  readFileAsBase64,
} from '../lib/formatters';
import {
  DEFAULT_UNIVERSAL_FILTER,
  filterExpenses,
  filterPurchases,
  filterReceipts,
} from '../services/universalFilterService';
import { SemanticStatus } from './StatusText';
import { ModuleSuggestionsBanner } from './ModuleSuggestionsBanner';
import { ExpenseCaptureModal, PRIMARY_EXPENSE_CATEGORIES } from './ExpenseCaptureModal';
import { ExpenseDetailModal } from './ExpenseDetailModal';
import { UniversalFilterBar } from './UniversalFilterBar';
import { ConfigurableTable, type TableColumn } from './ViewModeSwitcher';
import { PeriodClosingModal } from './PeriodClosingModal';

/* ----------------------------------------------------------------------------
 * Evidencias. Botón único que pide una URL firmada bajo demanda y abre el
 * comprobante en una pestaña nueva. Solo aparece si el registro tiene evidencia.
 * --------------------------------------------------------------------------*/
const EvidenceButton: React.FC<{
  evidence?: EvidenceMetadata | null;
  compact?: boolean;
}> = ({ evidence, compact }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!evidence?.publicId) return null;
  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={async () => {
          setLoading(true);
          setError(null);
          try {
            await portalApi.openEvidence(evidence);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo abrir la evidencia.');
          } finally {
            setLoading(false);
          }
        }}
        disabled={loading}
        className="min-h-[34px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-60"
        title="Ver evidencia adjunta"
      >
        <Eye className="w-3.5 h-3.5" />
        {!compact && <span>{loading ? 'Abriendo…' : 'Ver evidencia'}</span>}
      </button>
      {error && (
        <span className="text-[10px] text-[#B91C1C] dark:text-[#F87171] max-w-[160px]">{error}</span>
      )}
    </span>
  );
};

/* ============================================================================
 * 03. MIS COMPRAS
 * ==========================================================================*/
interface PurchasesViewProps {
  purchases: PurchaseRecord[];
  invoices?: InvoiceRecord[];
  documents?: PortalDocument[];
  actorName?: string;
  onRefresh?: () => Promise<void>;
  onCreated: (purchase: PurchaseRecord) => void;
  filterState?: UniversalFilterState;
  onFilterChange?: (next: UniversalFilterState) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  onOpenArchivedPeriods?: () => void;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  purchases,
  invoices = [],
  documents,
  actorName,
  onRefresh,
  onCreated,
  filterState,
  onFilterChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  onOpenArchivedPeriods,
}) => {
  const [localFilter, setLocalFilter] = useState<UniversalFilterState>(DEFAULT_UNIVERSAL_FILTER);
  const [localViewMode, setLocalViewMode] = useState<ViewMode>(() => portalApi.getViewMode('compras'));
  const activeFilter = filterState || localFilter;
  const setActiveFilter = onFilterChange || setLocalFilter;
  const activeViewMode = controlledViewMode || localViewMode;
  const handleViewMode = (mode: ViewMode) => {
    setLocalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const [closingModalOpen, setClosingModalOpen] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [proveedor, setProveedor] = useState('');
  const [rfcProveedor, setRfcProveedor] = useState('');
  const [concepto, setConcepto] = useState('');
  const [productosServicios, setProductosServicios] = useState('');
  const [categoria, setCategoria] = useState('Equipamiento y oficina');
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [metodoPago, setMetodoPago] = useState('Transferencia SPEI');
  const [total, setTotal] = useState('');
  const [linkedInvoiceId, setLinkedInvoiceId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<ExpenseDuplicateMatch[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const receivedInvoices = useMemo(
    () => invoices.filter((i) => i.direction === 'Recibida'),
    [invoices]
  );

  const filteredPurchases = useMemo(
    () => filterPurchases(purchases, activeFilter),
    [purchases, activeFilter]
  );

  const purchaseCategories = useMemo(
    () => Array.from(new Set(purchases.map((p) => p.categoria).filter(Boolean))),
    [purchases]
  );
  const purchasePayments = useMemo(
    () => Array.from(new Set(purchases.map((p) => p.metodoPago).filter(Boolean))),
    [purchases]
  );
  const purchaseVendors = useMemo(
    () => Array.from(new Set(purchases.map((p) => p.proveedor).filter(Boolean))),
    [purchases]
  );

  const totalSum = useMemo(
    () => filteredPurchases.reduce((acc, p) => acc + p.total, 0),
    [filteredPurchases]
  );

  const handleLinkCfdi = async (purchaseId: string, invoiceId: string) => {
    const inv = receivedInvoices.find((i) => i.id === invoiceId);
    if (!inv) return;
    await portalApi.linkPurchaseRecord(purchaseId, {
      linkedInvoiceId: inv.id,
      linkedInvoiceLabel: `CFDI ${inv.serie}-${inv.folio} (${inv.rfcContraparte})`,
    });
    if (onRefresh) await onRefresh();
  };

  const purchaseColumns = useMemo<TableColumn<PurchaseRecord>[]>(
    () => [
      {
        key: 'fecha',
        label: 'Fecha',
        sortable: true,
        sortValue: (p) => p.fecha,
        render: (p) => (
          <span className="font-mono-tabular text-xs">{formatShortDate(p.fecha)}</span>
        ),
      },
      {
        key: 'proveedor',
        label: 'Proveedor / Concepto',
        sortable: true,
        sortValue: (p) => p.proveedor,
        render: (p) => (
          <div className="max-w-[260px]">
            <p className="font-semibold text-xs truncate">{p.proveedor}</p>
            <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate">
              {p.concepto}
            </p>
            {p.rfcProveedor && (
              <p className="text-[10px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55">
                RFC {p.rfcProveedor}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'categoria',
        label: 'Categoría / Origen',
        sortable: true,
        sortValue: (p) => p.categoria,
        render: (p) => (
          <div className="space-y-0.5 text-xs">
            <p className="truncate max-w-[160px]">{p.categoria}</p>
            <SemanticStatus status={p.origen || 'Manual'} />
          </div>
        ),
      },
      {
        key: 'pago',
        label: 'Forma de pago',
        defaultHidden: false,
        sortable: true,
        sortValue: (p) => p.metodoPago,
        render: (p) => (
          <div className="text-xs">
            <p>{p.metodoPago}</p>
            {p.linkedInvoiceLabel && (
              <p className="text-[11px] text-[#0E7A5F] dark:text-[#55D6B0] truncate max-w-[160px]">
                {p.linkedInvoiceLabel}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'estado',
        label: 'Comprobante',
        sortable: true,
        sortValue: (p) => p.estadoComprobante,
        render: (p) => (
          <div className="space-y-0.5">
            <SemanticStatus status={p.estadoComprobante} />
            {p.archived && (
              <p className="text-[10px] text-[#8F6F36] dark:text-[#C6A66B] font-medium">
                {p.closedPeriodLabel || 'Archivado'}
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
        sortValue: (p) => p.total,
        render: (p) => (
          <span className="font-mono-tabular font-bold text-sm">
            {formatCurrencyMXN(p.total)}
          </span>
        ),
      },
    ],
    []
  );

  const performSave = async (bypassDuplicateCheck: boolean) => {
    setError(null);
    if (!bypassDuplicateCheck) {
      try {
        const foundDups = await portalApi.checkExpenseDuplicates({
          proveedor,
          rfcEmisor: rfcProveedor,
          fecha,
          monto: Number(total),
        });
        if (foundDups.length > 0) {
          setDuplicateWarning(foundDups);
          return;
        }
      } catch {
        // El aviso no debe bloquear el registro si la verificación falla.
      }
    }
    setDuplicateWarning([]);
    try {
      setSaving(true);
      let base64Data: string | undefined;
      if (file) base64Data = await readFileAsBase64(file);
      const matchedInv = receivedInvoices.find((i) => i.id === linkedInvoiceId);
      const created = await portalApi.createPurchase({
        proveedor,
        rfcProveedor,
        concepto,
        productosServicios,
        categoria,
        fecha,
        metodoPago,
        total: Number(total),
        origen: matchedInv ? 'CFDI recibido' : 'Manual',
        linkedInvoiceId: matchedInv?.id,
        linkedInvoiceLabel: matchedInv
          ? `CFDI ${matchedInv.serie}-${matchedInv.folio}`
          : undefined,
        archivoNombre: file?.name,
        mimeType: file?.type,
        base64Data,
      });
      onCreated(created);
      setProveedor('');
      setRfcProveedor('');
      setConcepto('');
      setProductosServicios('');
      setLinkedInvoiceId('');
      setTotal('');
      setFile(null);
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la compra.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performSave(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Mis Compras</h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Registra compras manuales o vincula CFDI recibidos de proveedores sin duplicar información.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 text-white hover:bg-orange-600 font-semibold text-sm hover:bg-[#55D6B0] transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{showForm ? 'Ocultar formulario' : 'Registrar compra'}</span>
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Total en compras (vista)</p>
          <p className="font-display font-mono-tabular text-xl font-bold mt-1">
            {formatCurrencyCompact(totalSum)}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">CFDI recibidos vinculados</p>
          <p className="font-display font-mono-tabular text-xl font-bold mt-1">
            {filteredPurchases.filter((p) => p.origen === 'CFDI recibido').length} / {filteredPurchases.length}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Con factura adjunta</p>
          <p className="font-display font-mono-tabular text-xl font-bold text-[#0E7A5F] dark:text-[#55D6B0] mt-1">
            {filteredPurchases.filter((p) => p.estadoComprobante === 'Factura adjunta').length}
          </p>
        </div>
      </div>

      {/* Universal Filter Bar & View Switcher */}
      <UniversalFilterBar
        moduleKey="compras"
        filter={activeFilter}
        onChange={setActiveFilter}
        totalResults={filteredPurchases.length}
        viewMode={activeViewMode}
        onViewModeChange={handleViewMode}
        facets={{
          searchPlaceholder: 'Buscar proveedor, RFC, concepto, monto o CFDI vinculado...',
          categories: { label: 'Categoría', options: purchaseCategories },
          operationTypes: { label: 'Origen', options: ['Manual', 'CFDI recibido'] },
          paymentMethods: { label: 'Forma de pago', options: purchasePayments },
          statuses: {
            label: 'Comprobante',
            options: ['Factura adjunta', 'Solo ticket', 'Sin comprobante'],
          },
          establishments: { label: 'Proveedor', options: purchaseVendors },
          showArchivedToggle: true,
        }}
        onOpenPeriodClosing={() => setClosingModalOpen(true)}
        onOpenArchivedPeriods={onOpenArchivedPeriods}
      />

      {documents && onRefresh && (
        <ModuleSuggestionsBanner
          targetModule="compras"
          documents={documents}
          actorName={actorName || 'Empresario'}
          onApplied={onRefresh}
        />
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#55D6B0]/60 p-5 sm:p-6 space-y-4"
        >
          <h2 className="font-display text-base font-bold">Nueva compra a proveedor</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Proveedor *</label>
              <input
                type="text"
                required
                value={proveedor}
                onChange={(e) => setProveedor(e.target.value)}
                placeholder="Ej. Papelera del Centro S.A."
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">RFC del proveedor (opcional)</label>
              <input
                type="text"
                value={rfcProveedor}
                onChange={(e) => setRfcProveedor(e.target.value.toUpperCase())}
                placeholder="Ej. PCE990101AB1"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Monto total (MXN) *</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Concepto de la compra *</label>
              <input
                type="text"
                required
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder="Describe qué compraste para tu negocio"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Categoría</label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              >
                <option>Equipamiento y oficina</option>
                <option>Mercancía / Inventario</option>
                <option>Tecnología y software</option>
                <option>Mantenimiento e infraestructura</option>
                <option>Servicios profesionales</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Productos o servicios (detalle)</label>
              <input
                type="text"
                value={productosServicios}
                onChange={(e) => setProductosServicios(e.target.value)}
                placeholder="Ej. 2 monitores 27'' + cableado"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Fecha</label>
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Forma de pago</label>
              <select
                value={metodoPago}
                onChange={(e) => setMetodoPago(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              >
                <option>Transferencia SPEI</option>
                <option>Tarjeta empresarial</option>
                <option>Efectivo</option>
                <option>Cheque nominativo</option>
              </select>
            </div>
            {receivedInvoices.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">
                  Vincular con CFDI recibido existente (opcional)
                </label>
                <select
                  value={linkedInvoiceId}
                  onChange={(e) => {
                    setLinkedInvoiceId(e.target.value);
                    const inv = receivedInvoices.find((i) => i.id === e.target.value);
                    if (inv) {
                      if (!proveedor) setProveedor(inv.nombreContraparte);
                      if (!rfcProveedor) setRfcProveedor(inv.rfcContraparte);
                      if (!concepto) setConcepto(inv.concepto);
                      if (!total) setTotal(String(inv.total));
                    }
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                >
                  <option value="">Registro manual independiente</option>
                  {receivedInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.serie}-{inv.folio} · {inv.nombreContraparte} ({formatCurrencyMXN(inv.total)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">Factura o ticket (PDF, XML, foto)</label>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.xml,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full min-h-[42px] px-3 rounded-xl border border-dashed border-[#55D6B0] text-xs font-medium flex items-center justify-center gap-2 hover:bg-[#F2F7F5] dark:hover:bg-[#071A19]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span className="truncate">{file ? file.name : 'Adjuntar comprobante'}</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-xs text-[#B91C1C] dark:text-[#F87171]">
              <AlertCircle className="w-4 h-4" />
              <span>{error}</span>
            </div>
          )}

          {duplicateWarning.length > 0 && (
            <div className="p-3 rounded-2xl bg-[#C6A66B]/16 border border-[#C6A66B] space-y-2 text-xs">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[#8F6F36] dark:text-[#C6A66B] shrink-0 mt-0.5" />
                <p className="font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
                  Posible duplicado con un registro existente (gasto o compra). Puedes guardar de todas formas.
                </p>
              </div>
              {duplicateWarning.map((d) => (
                <p key={d.id} className="opacity-80">
                  {d.source === 'purchase' ? 'Compra' : 'Gasto'}: {d.label} — {d.reason}
                </p>
              ))}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDuplicateWarning([])}
                  className="px-3 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] font-medium"
                >
                  Seguir editando
                </button>
                <button
                  type="button"
                  onClick={() => void performSave(true)}
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-[#8F6F36] text-white font-semibold"
                >
                  Guardar de todas formas
                </button>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[42px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-sm font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 rounded-xl bg-orange-500 text-white hover:bg-orange-600 font-semibold text-sm hover:bg-[#55D6B0]"
            >
              {saving ? 'Guardando...' : 'Guardar compra'}
            </button>
          </div>
        </form>
      )}

      {/* History: Table vs Compact List */}
      {activeViewMode === 'tabla' ? (
        <ConfigurableTable
          moduleKey="compras"
          rows={filteredPurchases}
          rowKey={(p) => p.id}
          columns={purchaseColumns}
          defaultSortKey="fecha"
          defaultSortDir="desc"
          emptyMessage="No hay compras que coincidan con los filtros seleccionados."
          renderActions={(p) => (
            <div className="inline-flex items-center gap-1.5">
              {!p.linkedInvoiceId && receivedInvoices.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) handleLinkCfdi(p.id, e.target.value);
                  }}
                  aria-label="Vincular CFDI recibido"
                  className="min-h-[30px] px-2 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-[11px]"
                >
                  <option value="">Vincular CFDI...</option>
                  {receivedInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.serie}-{inv.folio} ({formatCurrencyMXN(inv.total)})
                    </option>
                  ))}
                </select>
              )}
              {p.documentoId && (
                <button
                  type="button"
                  onClick={() => portalApi.downloadDocument(p.documentoId!)}
                  className="p-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0]"
                  title="Descargar comprobante"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
          renderMobileCard={(p) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{p.proveedor}</p>
                  <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 truncate">
                    {p.concepto} · {formatShortDate(p.fecha)}
                  </p>
                </div>
                <span className="font-mono-tabular font-bold text-sm shrink-0">
                  {formatCurrencyMXN(p.total)}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SemanticStatus status={p.estadoComprobante} />
                {p.documentoId && (
                  <button
                    type="button"
                    onClick={() => portalApi.downloadDocument(p.documentoId!)}
                    className="text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar</span>
                  </button>
                )}
              </div>
            </div>
          )}
        />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {filteredPurchases.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#172322]/65 dark:text-[#D9E8E2]/65">
              Aún no tienes compras en este filtro.
            </div>
          ) : (
            filteredPurchases.map((p) => (
              <div
                key={p.id}
                className="p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <ShoppingCart className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm truncate">{p.proveedor}</p>
                      <SemanticStatus status={p.origen || 'Manual'} />
                      {p.archived && (
                        <span className="text-[11px] font-medium text-[#8F6F36] dark:text-[#C6A66B]">
                          · {p.closedPeriodLabel || 'Archivado'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
                      {p.concepto} · {p.categoria} · {formatShortDate(p.fecha)}
                    </p>
                    {p.productosServicios && (
                      <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60 mt-0.5">
                        Detalle: {p.productosServicios}
                      </p>
                    )}
                    <p className="text-[11px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55 mt-0.5">
                      RFC {p.rfcProveedor} · {p.metodoPago}
                      {p.linkedInvoiceLabel ? ` · ${p.linkedInvoiceLabel}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
                  {!p.linkedInvoiceId && receivedInvoices.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) handleLinkCfdi(p.id, e.target.value);
                      }}
                      aria-label="Vincular CFDI recibido"
                      className="min-h-[34px] px-2 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-[11px]"
                    >
                      <option value="">Vincular CFDI...</option>
                      {receivedInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.serie}-{inv.folio} ({formatCurrencyMXN(inv.total)})
                        </option>
                      ))}
                    </select>
                  )}
                  <SemanticStatus status={p.estadoComprobante} />
                  <span className="font-mono-tabular font-bold text-sm">
                    {formatCurrencyMXN(p.total)}
                  </span>
                  <EvidenceButton evidence={p.evidence} />
                  {p.documentoId && (
                    <button
                      type="button"
                      onClick={() => portalApi.downloadDocument(p.documentoId!)}
                      className="p-2 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0]"
                      title="Descargar comprobante"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <PeriodClosingModal
        open={closingModalOpen}
        defaultModule="compras"
        availableCategories={purchaseCategories}
        onClose={() => setClosingModalOpen(false)}
        onSuccess={async () => {
          if (onRefresh) await onRefresh();
        }}
      />
    </div>
  );
};

/* ============================================================================
 * 04. MIS RECIBOS
 * ==========================================================================*/
interface ReceiptsViewProps {
  receipts: ReceiptRecord[];
  clients?: ClientRecord[];
  sales?: SaleRecord[];
  purchases?: PurchaseRecord[];
  invoices?: InvoiceRecord[];
  expenses?: ExpenseRecord[];
  documents?: PortalDocument[];
  actorName?: string;
  preselectedClientForReceipt?: ClientRecord | null;
  onClearPreselectedClient?: () => void;
  onRefresh?: () => Promise<void>;
  onCreated: (receipt: ReceiptRecord) => void;
  filterState?: UniversalFilterState;
  onFilterChange?: (next: UniversalFilterState) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  onOpenArchivedPeriods?: () => void;
}

const RECEIPT_TYPES: ReceiptType[] = [
  'Recibo de pago',
  'Comprobante bancario',
  'Complemento de pago CFDI',
  'Otro documento de pago',
];

export const ReceiptsView: React.FC<ReceiptsViewProps> = ({
  receipts,
  clients = [],
  sales = [],
  purchases = [],
  invoices = [],
  expenses = [],
  documents,
  actorName,
  preselectedClientForReceipt,
  onClearPreselectedClient,
  onRefresh,
  onCreated,
  filterState,
  onFilterChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  onOpenArchivedPeriods,
}) => {
  const [localFilter, setLocalFilter] = useState<UniversalFilterState>(DEFAULT_UNIVERSAL_FILTER);
  const [localViewMode, setLocalViewMode] = useState<ViewMode>(() => portalApi.getViewMode('recibos'));
  const activeFilter = filterState || localFilter;
  const setActiveFilter = onFilterChange || setLocalFilter;
  const activeViewMode = controlledViewMode || localViewMode;
  const handleViewMode = (mode: ViewMode) => {
    setLocalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const [closingModalOpen, setClosingModalOpen] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [tipoRecibo, setTipoRecibo] = useState<ReceiptType>('Recibo de pago');
  const [clientId, setClientId] = useState('');
  const [cliente, setCliente] = useState('');
  const [concepto, setConcepto] = useState('');
  const [fechaPago, setFechaPago] = useState(new Date().toISOString().slice(0, 10));
  const [cuentaBancaria, setCuentaBancaria] = useState('BBVA Empresarial ··4821');
  const [referencia, setReferencia] = useState('');
  const [monto, setMonto] = useState('');
  const [linkTarget, setLinkTarget] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (preselectedClientForReceipt) {
      setClientId(preselectedClientForReceipt.id);
      setCliente(preselectedClientForReceipt.nombreRazonSocial);
      setShowForm(true);
      onClearPreselectedClient?.();
    }
  }, [preselectedClientForReceipt]);

  const filtered = useMemo(
    () => filterReceipts(receipts, activeFilter),
    [receipts, activeFilter]
  );

  const receiptAccounts = useMemo(
    () => Array.from(new Set(receipts.map((r) => r.cuentaBancaria).filter(Boolean))),
    [receipts]
  );
  const receiptCounterparties = useMemo(
    () => Array.from(new Set(receipts.map((r) => r.cliente).filter(Boolean))),
    [receipts]
  );

  const linkableOptions = useMemo(() => {
    const opts: Array<{ value: string; type: 'venta' | 'compra' | 'factura' | 'gasto'; id: string; label: string }> = [];
    invoices.forEach((i) =>
      opts.push({
        value: `factura:${i.id}`,
        type: 'factura',
        id: i.id,
        label: `Factura ${i.serie}-${i.folio} · ${i.nombreContraparte}`,
      })
    );
    sales.forEach((s) =>
      opts.push({
        value: `venta:${s.id}`,
        type: 'venta',
        id: s.id,
        label: `Venta · ${s.concepto} (${formatCurrencyMXN(s.total)})`,
      })
    );
    purchases.forEach((p) =>
      opts.push({
        value: `compra:${p.id}`,
        type: 'compra',
        id: p.id,
        label: `Compra · ${p.proveedor} (${formatCurrencyMXN(p.total)})`,
      })
    );
    expenses.forEach((e) =>
      opts.push({
        value: `gasto:${e.id}`,
        type: 'gasto',
        id: e.id,
        label: `Gasto · ${e.concepto}`,
      })
    );
    return opts;
  }, [invoices, sales, purchases, expenses]);

  const receiptColumns = useMemo<TableColumn<ReceiptRecord>[]>(
    () => [
      {
        key: 'fechaPago',
        label: 'Fecha de pago',
        sortable: true,
        sortValue: (r) => r.fechaPago,
        render: (r) => (
          <span className="font-mono-tabular text-xs">{formatShortDate(r.fechaPago)}</span>
        ),
      },
      {
        key: 'cliente',
        label: 'Contraparte / Concepto',
        sortable: true,
        sortValue: (r) => r.cliente,
        render: (r) => (
          <div className="max-w-[240px]">
            <p className="font-semibold text-xs truncate">{r.cliente}</p>
            <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate">
              {r.concepto}
            </p>
          </div>
        ),
      },
      {
        key: 'tipo',
        label: 'Tipo de documento',
        sortable: true,
        sortValue: (r) => r.tipoRecibo || 'Recibo de pago',
        render: (r) => (
          <span className="text-xs">{r.tipoRecibo || 'Recibo de pago'}</span>
        ),
      },
      {
        key: 'referencia',
        label: 'Cuenta / Referencia',
        sortable: true,
        sortValue: (r) => r.referencia,
        render: (r) => (
          <div className="text-xs">
            <p className="truncate max-w-[160px]">{r.cuentaBancaria}</p>
            <p className="font-mono-tabular text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60">
              {r.referencia}
            </p>
          </div>
        ),
      },
      {
        key: 'estado',
        label: 'Conciliación',
        sortable: true,
        sortValue: (r) => r.estadoRevision,
        render: (r) => (
          <div className="space-y-0.5">
            <SemanticStatus status={r.estadoRevision} />
            {r.archived && (
              <p className="text-[10px] text-[#8F6F36] dark:text-[#C6A66B] font-medium">
                {r.closedPeriodLabel || 'Archivado'}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'monto',
        label: 'Monto',
        align: 'right',
        sortable: true,
        sortValue: (r) => r.monto,
        render: (r) => (
          <span className="font-mono-tabular font-bold text-sm">
            {formatCurrencyMXN(r.monto)}
          </span>
        ),
      },
    ],
    []
  );

  const pendingCount = filtered.filter((r) => r.estadoRevision !== 'Validado').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      setSaving(true);
      let base64Data: string | undefined;
      if (file) base64Data = await readFileAsBase64(file);
      const matchedLink = linkableOptions.find((o) => o.value === linkTarget);
      const created = await portalApi.createReceipt({
        cliente,
        clientId: clientId || undefined,
        tipoRecibo,
        concepto,
        fechaPago,
        cuentaBancaria,
        referencia,
        monto: Number(monto),
        linkedEntityType: matchedLink?.type,
        linkedEntityId: matchedLink?.id,
        linkedEntityLabel: matchedLink?.label,
        archivoNombre: file?.name,
        mimeType: file?.type,
        base64Data,
      });
      onCreated(created);
      setCliente('');
      setClientId('');
      setConcepto('');
      setReferencia('');
      setMonto('');
      setLinkTarget('');
      setFile(null);
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el recibo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Mis Recibos y Pagos</h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Separa recibos de pago, comprobantes bancarios y complementos CFDI de pago (REP), y vincúlalos a tus operaciones.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 text-white hover:bg-orange-600 font-semibold text-sm hover:bg-[#55D6B0] transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{showForm ? 'Cerrar' : 'Registrar pago / recibo'}</span>
        </button>
      </div>

      {/* Explicit Fiscal Distinction Notice */}
      <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-xs text-[#172322]/80 dark:text-[#D9E8E2]/80">
        <Info className="w-4 h-4 text-[#C6A66B] shrink-0 mt-0.5" />
        <p>
          <strong className="text-[#071A19] dark:text-[#F2F7F5]">Aviso fiscal:</strong> Los comprobantes bancarios (SPEI, depósitos o tickets de transferencia) acreditan el movimiento financiero, pero <strong>no equivalen a un Complemento de Pago CFDI (REP)</strong> ante el SAT.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Pagos y comprobantes (vista)</p>
          <p className="font-display font-mono-tabular text-xl font-bold mt-1">
            {formatCurrencyCompact(filtered.reduce((acc, r) => acc + r.monto, 0))}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Pendientes de conciliación</p>
          <p className="font-display font-mono-tabular text-xl font-bold text-[#8F6F36] dark:text-[#C6A66B] mt-1">
            {pendingCount}
          </p>
        </div>
      </div>

      {/* Universal Filter Bar */}
      <UniversalFilterBar
        moduleKey="recibos"
        filter={activeFilter}
        onChange={setActiveFilter}
        totalResults={filtered.length}
        viewMode={activeViewMode}
        onViewModeChange={handleViewMode}
        facets={{
          searchPlaceholder: 'Buscar cliente, concepto, referencia bancaria o monto...',
          categories: { label: 'Tipo de comprobante', options: RECEIPT_TYPES },
          paymentMethods: { label: 'Cuenta bancaria', options: receiptAccounts },
          statuses: {
            label: 'Estado de conciliación',
            options: ['Validado', 'Pendiente de revisión', 'En revisión'],
          },
          establishments: { label: 'Cliente / Contraparte', options: receiptCounterparties },
          showArchivedToggle: true,
        }}
        onOpenPeriodClosing={() => setClosingModalOpen(true)}
        onOpenArchivedPeriods={onOpenArchivedPeriods}
      />

      {documents && onRefresh && (
        <ModuleSuggestionsBanner
          targetModule="recibos"
          documents={documents}
          actorName={actorName || 'Empresario'}
          onApplied={onRefresh}
        />
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#55D6B0]/60 p-5 sm:p-6 space-y-4"
        >
          <h2 className="font-display text-base font-bold">Registrar recibo o comprobante de pago</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Tipo de documento</label>
              <select
                value={tipoRecibo}
                onChange={(e) => setTipoRecibo(e.target.value as ReceiptType)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              >
                <option value="Recibo de pago">Recibo de pago</option>
                <option value="Comprobante bancario">Comprobante bancario (SPEI/depósito)</option>
                <option value="Complemento de pago CFDI">Complemento de pago CFDI (REP)</option>
                <option value="Otro documento de pago">Otro documento de pago</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Cliente o contraparte *</label>
              {clients.length > 0 ? (
                <div className="space-y-1.5">
                  <select
                    value={clientId}
                    onChange={(e) => {
                      const c = clients.find((item) => item.id === e.target.value);
                      setClientId(e.target.value);
                      if (c) setCliente(c.nombreRazonSocial);
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                  >
                    <option value="">Escribir manualmente o elegir cliente...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombreRazonSocial}
                      </option>
                    ))}
                  </select>
                  {!clientId && (
                    <input
                      type="text"
                      required
                      value={cliente}
                      onChange={(e) => setCliente(e.target.value)}
                      placeholder="Nombre del cliente"
                      className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                    />
                  )}
                </div>
              ) : (
                <input
                  type="text"
                  required
                  value={cliente}
                  onChange={(e) => setCliente(e.target.value)}
                  placeholder="Ej. Comercializadora del Valle"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Monto (MXN) *</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Fecha de pago</label>
              <input
                type="date"
                value={fechaPago}
                onChange={(e) => setFechaPago(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Cuenta bancaria</label>
              <input
                type="text"
                value={cuentaBancaria}
                onChange={(e) => setCuentaBancaria(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Referencia o clave de rastreo</label>
              <input
                type="text"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
                placeholder="Ej. SPEI-9948210"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Vincular con operación (opcional)</label>
              <select
                value={linkTarget}
                onChange={(e) => setLinkTarget(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              >
                <option value="">Sin vinculación específica</option>
                {linkableOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Concepto</label>
              <input
                type="text"
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder="Ej. Pago de factura A-141"
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Adjuntar PDF/XML/imagen</label>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.xml,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full min-h-[42px] px-3 rounded-xl border border-dashed border-[#55D6B0] text-xs font-medium flex items-center justify-center gap-2"
              >
                <Upload className="w-3.5 h-3.5" />
                <span className="truncate">{file ? file.name : 'Adjuntar comprobante'}</span>
              </button>
            </div>
          </div>

          {error && <p className="text-xs text-[#B91C1C] dark:text-[#F87171]">{error}</p>}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[42px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 rounded-xl bg-orange-500 text-white hover:bg-orange-600 font-semibold text-sm hover:bg-[#55D6B0]"
            >
              {saving ? 'Guardando...' : 'Registrar recibo'}
            </button>
          </div>
        </form>
      )}

      {activeViewMode === 'tabla' ? (
        <ConfigurableTable
          moduleKey="recibos"
          rows={filtered}
          rowKey={(r) => r.id}
          columns={receiptColumns}
          defaultSortKey="fechaPago"
          defaultSortDir="desc"
          emptyMessage="No hay recibos ni comprobantes de pago que coincidan con tus filtros."
          renderActions={(r) => (
            <div className="inline-flex items-center gap-1.5">
              {!r.linkedEntityId && linkableOptions.length > 0 && (
                <select
                  defaultValue=""
                  onChange={async (e) => {
                    const opt = linkableOptions.find((o) => o.value === e.target.value);
                    if (opt) {
                      await portalApi.linkReceiptRecord(r.id, {
                        linkedEntityType: opt.type,
                        linkedEntityId: opt.id,
                        linkedEntityLabel: opt.label,
                      });
                      if (onRefresh) await onRefresh();
                    }
                  }}
                  aria-label="Vincular recibo a operación"
                  className="min-h-[30px] px-2 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-[11px] max-w-[160px]"
                >
                  <option value="">Relacionar...</option>
                  {linkableOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
              {r.documentoId && (
                <button
                  type="button"
                  onClick={() => portalApi.downloadDocument(r.documentoId!)}
                  className="p-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0]"
                  title="Descargar comprobante"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
          renderMobileCard={(r) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{r.cliente}</p>
                  <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 truncate">
                    {r.concepto} · {formatShortDate(r.fechaPago)}
                  </p>
                </div>
                <span className="font-mono-tabular font-bold text-sm shrink-0">
                  {formatCurrencyMXN(r.monto)}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SemanticStatus status={r.estadoRevision} />
                {r.documentoId && (
                  <button
                    type="button"
                    onClick={() => portalApi.downloadDocument(r.documentoId!)}
                    className="text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0] inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar</span>
                  </button>
                )}
              </div>
            </div>
          )}
        />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#172322]/65 dark:text-[#D9E8E2]/65">
              No hay comprobantes en este filtro.
            </div>
          ) : (
            filtered.map((r) => (
              <div
                key={r.id}
                className="p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Receipt className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm truncate">{r.cliente}</p>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]">
                        {r.tipoRecibo || 'Recibo de pago'}
                      </span>
                      {r.archived && (
                        <span className="text-[11px] font-medium text-[#8F6F36] dark:text-[#C6A66B]">
                          · {r.closedPeriodLabel || 'Archivado'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 truncate mt-0.5">
                      {r.concepto} · {r.cuentaBancaria} · {formatShortDate(r.fechaPago)}
                    </p>
                    <p className="text-[11px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55 mt-0.5">
                      Ref: {r.referencia}
                      {r.linkedEntityLabel ? ` · Vinculado: ${r.linkedEntityLabel}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
                  {!r.linkedEntityId && linkableOptions.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={async (e) => {
                        const opt = linkableOptions.find((o) => o.value === e.target.value);
                        if (opt) {
                          await portalApi.linkReceiptRecord(r.id, {
                            linkedEntityType: opt.type,
                            linkedEntityId: opt.id,
                            linkedEntityLabel: opt.label,
                          });
                          if (onRefresh) await onRefresh();
                        }
                      }}
                      aria-label="Vincular recibo a operación"
                      className="min-h-[34px] px-2 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-[11px] max-w-[180px]"
                    >
                      <option value="">Relacionar operación...</option>
                      {linkableOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <SemanticStatus status={r.estadoRevision} />
                  <span className="font-mono-tabular font-bold text-sm">{formatCurrencyMXN(r.monto)}</span>
                  <EvidenceButton evidence={r.evidence} />
                  {r.documentoId && (
                    <button
                      type="button"
                      onClick={() => portalApi.downloadDocument(r.documentoId!)}
                      className="p-2 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0]"
                      title="Descargar comprobante"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <PeriodClosingModal
        open={closingModalOpen}
        defaultModule="recibos"
        availableCategories={RECEIPT_TYPES}
        onClose={() => setClosingModalOpen(false)}
        onSuccess={async () => {
          if (onRefresh) await onRefresh();
        }}
      />
    </div>
  );
};

/* ============================================================================
 * 05. MIS GASTOS
 * ==========================================================================*/
interface ExpensesViewProps {
  expenses: ExpenseRecord[];
  documents?: PortalDocument[];
  invoices?: InvoiceRecord[];
  actorName?: string;
  accountantName?: string;
  onRefresh?: () => Promise<void>;
  onCreated: (expense: ExpenseRecord) => void;
  filterState?: UniversalFilterState;
  onFilterChange?: (next: UniversalFilterState) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  focusedRecordId?: string | null;
  onOpenArchivedPeriods?: () => void;
}

export const EXPENSE_CATEGORIES: ExpenseRecord['categoria'][] = PRIMARY_EXPENSE_CATEGORIES;

function getReceiptBadge(exp: ExpenseRecord): {
  label: string;
  cls: string;
} {
  const name = (exp.archivoNombre || '').toLowerCase();
  if (exp.esCfdi || name.endsWith('.xml')) {
    return {
      label: 'Con XML/CFDI',
      cls: 'text-[#0E7A5F] dark:text-[#55D6B0] bg-[#55D6B0]/12 border-[#55D6B0]/30',
    };
  }
  if (name.endsWith('.pdf')) {
    return {
      label: 'Con PDF',
      cls: 'text-[#0E7A5F] dark:text-[#55D6B0] bg-[#55D6B0]/12 border-[#55D6B0]/30',
    };
  }
  if (exp.archivoNombre || exp.documentoId) {
    return {
      label: 'Con ticket/foto',
      cls: 'text-[#8F6F36] dark:text-[#C6A66B] bg-[#C6A66B]/14 border-[#C6A66B]/35',
    };
  }
  return {
    label: 'Sin comprobante',
    cls: 'text-[#172322]/65 dark:text-[#D9E8E2]/65 bg-[#172322]/5 dark:bg-[#071A19] border-[#D9E8E2] dark:border-[#244B47]',
  };
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  expenses,
  documents = [],
  invoices = [],
  actorName = 'Empresario',
  accountantName = 'Despacho contable',
  onRefresh,
  onCreated,
  filterState,
  onFilterChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  focusedRecordId,
  onOpenArchivedPeriods,
}) => {
  const [localFilter, setLocalFilter] = useState<UniversalFilterState>(DEFAULT_UNIVERSAL_FILTER);
  const [localViewMode, setLocalViewMode] = useState<ViewMode>(() => portalApi.getViewMode('gastos'));
  const activeFilter = filterState || localFilter;
  const setActiveFilter = onFilterChange || setLocalFilter;
  const activeViewMode = controlledViewMode || localViewMode;
  const handleViewMode = (mode: ViewMode) => {
    setLocalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const [closingModalOpen, setClosingModalOpen] = useState(false);

  const [captureModalOpen, setCaptureModalOpen] = useState(false);
  const [selectedExpenseId, setSelectedExpenseId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingExpense, setDeletingExpense] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (focusedRecordId) {
      const match = expenses.find((e) => e.id === focusedRecordId);
      if (match) setSelectedExpenseId(match.id);
    }
  }, [focusedRecordId, expenses]);

  const filterCategories = useMemo(() => {
    const list: ExpenseRecord['categoria'][] = [...EXPENSE_CATEGORIES];
    expenses.forEach((e) => {
      if (e.categoria && !list.includes(e.categoria)) {
        list.push(e.categoria);
      }
    });
    return list;
  }, [expenses]);

  const expensePayments = useMemo(
    () => Array.from(new Set(expenses.map((e) => e.formaPago).filter(Boolean))),
    [expenses]
  );
  const expenseVendors = useMemo(
    () =>
      Array.from(
        new Set(expenses.map((e) => e.proveedor || e.razonSocialEmisor || '').filter(Boolean))
      ),
    [expenses]
  );

  const filtered = useMemo(
    () => filterExpenses(expenses, activeFilter),
    [expenses, activeFilter]
  );

  const selectedExpense = useMemo(
    () => expenses.find((e) => e.id === selectedExpenseId) || null,
    [expenses, selectedExpenseId]
  );

  const totalPeriodo = useMemo(() => filtered.reduce((acc, e) => acc + e.monto, 0), [filtered]);

  const expenseToDelete = useMemo(
    () => expenses.find((e) => e.id === pendingDeleteId) || null,
    [expenses, pendingDeleteId]
  );

  const requestDeleteExpense = (expenseId: string) => {
    setDeleteError(null);
    setPendingDeleteId(expenseId);
  };

  const confirmDeleteExpense = async () => {
    if (!pendingDeleteId) return;
    setDeletingExpense(true);
    setDeleteError(null);
    try {
      await portalApi.deleteExpense(pendingDeleteId);
      if (selectedExpenseId === pendingDeleteId) setSelectedExpenseId(null);
      setPendingDeleteId(null);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'No se pudo eliminar el gasto. Intenta de nuevo.'
      );
    } finally {
      setDeletingExpense(false);
    }
  };

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach((e) => {
      map.set(e.categoria, (map.get(e.categoria) || 0) + e.monto);
    });
    return Array.from(map.entries())
      .map(([name, sum]) => ({ name, sum }))
      .sort((a, b) => b.sum - a.sum);
  }, [filtered]);

  const expenseColumns = useMemo<TableColumn<ExpenseRecord>[]>(
    () => [
      {
        key: 'fecha',
        label: 'Fecha',
        sortable: true,
        sortValue: (e) => e.fecha,
        render: (e) => (
          <span className="font-mono-tabular text-xs">{formatShortDate(e.fecha)}</span>
        ),
      },
      {
        key: 'concepto',
        label: 'Concepto / Comercio',
        sortable: true,
        sortValue: (e) => e.concepto,
        render: (e) => (
          <div className="max-w-[250px]">
            <p className="font-semibold text-xs truncate">{e.concepto}</p>
            <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate">
              {e.proveedor || e.razonSocialEmisor || 'Establecimiento s/n'}
              {e.folioTicket ? ` · Folio ${e.folioTicket}` : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'categoria',
        label: 'Categoría',
        sortable: true,
        sortValue: (e) => e.categoria,
        render: (e) => <span className="text-xs">{e.categoria}</span>,
      },
      {
        key: 'pago',
        label: 'Forma de pago',
        sortable: true,
        sortValue: (e) => e.formaPago,
        render: (e) => <span className="text-xs">{e.formaPago}</span>,
      },
      {
        key: 'comprobante',
        label: 'Respaldo',
        defaultHidden: true,
        render: (e) => {
          const badge = getReceiptBadge(e);
          return <span className="text-xs font-medium">{badge.label}</span>;
        },
      },
      {
        key: 'estado',
        label: 'Revisión',
        sortable: true,
        sortValue: (e) => e.estadoRevision,
        render: (e) => (
          <div className="space-y-0.5">
            <SemanticStatus status={e.estadoRevision} />
            {e.archived && (
              <p className="text-[10px] text-[#8F6F36] dark:text-[#C6A66B] font-medium">
                {e.closedPeriodLabel || 'Archivado'}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'monto',
        label: 'Monto',
        align: 'right',
        sortable: true,
        sortValue: (e) => e.monto,
        render: (e) => (
          <span className="font-mono-tabular font-bold text-sm">
            {formatCurrencyMXN(e.monto)}
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Mis Gastos</h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Registra tickets, recibos o facturas con lectura inteligente OCR y comparte respaldo estructurado con tu despacho.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCaptureModalOpen(true)}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 text-white hover:bg-orange-600 font-semibold text-sm hover:bg-[#55D6B0] transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Registrar nuevo gasto</span>
        </button>
      </div>

      {/* Administrative category disclaimer */}
      <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-xs text-[#172322]/80 dark:text-[#D9E8E2]/80">
        <Info className="w-4 h-4 text-[#C6A66B] shrink-0 mt-0.5" />
        <p>
          <strong className="text-[#071A19] dark:text-[#F2F7F5]">Control administrativo y fiscal:</strong> El asistente OCR agiliza la captura, pero un ticket no sustituye un CFDI timbrado ni determina deducibilidad automática; tu contador siempre valida cada gasto.
        </p>
      </div>

      {/* Universal Filter Bar & View Switcher */}
      <UniversalFilterBar
        moduleKey="gastos"
        filter={activeFilter}
        onChange={setActiveFilter}
        totalResults={filtered.length}
        viewMode={activeViewMode}
        onViewModeChange={handleViewMode}
        facets={{
          searchPlaceholder: 'Buscar comercio, concepto, RFC, folio, notas o monto...',
          categories: { label: 'Categoría', options: filterCategories },
          paymentMethods: { label: 'Forma de pago', options: expensePayments },
          reviewStatuses: {
            label: 'Revisión contable',
            options: ['Validado', 'Pendiente de revisión', 'En revisión', 'Requiere corrección'],
          },
          establishments: { label: 'Comercio / Emisor', options: expenseVendors },
          showArchivedToggle: true,
        }}
        onOpenPeriodClosing={() => setClosingModalOpen(true)}
        onOpenArchivedPeriods={onOpenArchivedPeriods}
      />

      {/* Compact Category totals & Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 flex flex-col justify-between gap-3">
          <div>
            <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
              Total en vista ({filtered.length} {filtered.length === 1 ? 'gasto' : 'gastos'})
            </p>
            <p className="font-display font-mono-tabular text-2xl font-bold mt-1">
              {formatCurrencyMXN(totalPeriodo)}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#D9E8E2] dark:border-[#1E4440] text-xs">
            <div>
              <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60">Validados</p>
              <p className="font-mono-tabular font-bold text-[#0E7A5F] dark:text-[#55D6B0]">
                {filtered.filter((e) => e.estadoRevision === 'Validado').length}
              </p>
            </div>
            <div>
              <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60">Con XML / PDF</p>
              <p className="font-mono-tabular font-bold">
                {
                  filtered.filter(
                    (e) =>
                      e.esCfdi ||
                      (e.archivoNombre || '').toLowerCase().endsWith('.xml') ||
                      (e.archivoNombre || '').toLowerCase().endsWith('.pdf')
                  ).length
                }
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 space-y-3">
          <h3 className="font-display text-sm font-bold">Distribución por categoría</h3>

          {categoryBreakdown.length === 0 ? (
            <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 pt-2">
              Sin gastos registrados en el filtro seleccionado.
            </p>
          ) : (
            <div className="space-y-2.5">
              {categoryBreakdown.slice(0, 4).map((cat) => {
                const pct = totalPeriodo > 0 ? Math.round((cat.sum / totalPeriodo) * 100) : 0;
                return (
                  <div key={cat.name} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium">{cat.name}</span>
                      <span className="font-mono-tabular">
                        {formatCurrencyMXN(cat.sum)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F2F7F5] dark:bg-[#071A19] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#00D9C0]"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {documents && onRefresh && (
        <ModuleSuggestionsBanner
          targetModule="gastos"
          documents={documents}
          actorName={actorName}
          onApplied={onRefresh}
        />
      )}

      {/* Enhanced Expense List or Table */}
      {activeViewMode === 'tabla' ? (
        <ConfigurableTable
          moduleKey="gastos"
          rows={filtered}
          rowKey={(e) => e.id}
          columns={expenseColumns}
          defaultSortKey="fecha"
          defaultSortDir="desc"
          emptyMessage="No hay gastos que coincidan con tu búsqueda o filtros."
          onRowClick={(exp) => setSelectedExpenseId(exp.id)}
          renderActions={(exp) => (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedExpenseId(exp.id)}
                className="min-h-[30px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] text-xs font-semibold inline-flex items-center gap-1"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Ficha</span>
              </button>
              <EvidenceButton evidence={exp.evidence} compact />
              {exp.documentoId && (
                <button
                  type="button"
                  onClick={() => portalApi.downloadDocument(exp.documentoId!)}
                  className="p-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0]"
                  title="Descargar comprobante"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => requestDeleteExpense(exp.id)}
                className="p-1.5 rounded-lg border border-[#E7C4C4] dark:border-[#4B2626] text-[#B23A3A] dark:text-[#E58C8C] hover:border-[#D8443C] hover:text-[#D8443C]"
                title="Eliminar gasto"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          renderMobileCard={(exp) => (
            <div className="space-y-2" onClick={() => setSelectedExpenseId(exp.id)}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{exp.concepto}</p>
                  <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 truncate">
                    {exp.proveedor || exp.categoria} · {formatShortDate(exp.fecha)}
                  </p>
                </div>
                <span className="font-mono-tabular font-bold text-sm shrink-0">
                  {formatCurrencyMXN(exp.monto)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <SemanticStatus status={exp.estadoRevision} />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedExpenseId(exp.id);
                  }}
                  className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0]"
                >
                  Ver ficha →
                </button>
                <EvidenceButton evidence={exp.evidence} compact />
              </div>
            </div>
          )}
        />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70">
                No hay gastos que coincidan con tu búsqueda o filtros.
              </p>
              <button
                type="button"
                onClick={() => setCaptureModalOpen(true)}
                className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] hover:underline"
              >
                Registrar nuevo gasto con ticket o comprobante →
              </button>
            </div>
          ) : (
            filtered.map((exp) => {
              const receiptBadge = getReceiptBadge(exp);
              const locationParts = [exp.sucursal, exp.ciudad || exp.estado].filter(Boolean).join(', ');
              const notesCount = exp.notasHistorial?.length || 0;
              return (
                <div
                  key={exp.id}
                  onClick={() => setSelectedExpenseId(exp.id)}
                  className="p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#F2F7F5]/65 dark:hover:bg-[#071A19]/40 cursor-pointer transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Wallet className="w-5 h-5 text-[#C6A66B] shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-sm truncate">{exp.concepto}</p>
                        {exp.ocrExtraction && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#00D9C0]/12 border border-[#00D9C0]/30 text-[10px] font-semibold text-[#0E7A5F] dark:text-[#55D6B0]">
                            <Sparkles className="w-2.5 h-2.5" />
                            OCR
                          </span>
                        )}
                        {notesCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-[10px] font-medium">
                            <MessageSquare className="w-2.5 h-2.5" />
                            {notesCount}
                          </span>
                        )}
                        {exp.archived && (
                          <span className="text-[11px] font-medium text-[#8F6F36] dark:text-[#C6A66B]">
                            · {exp.closedPeriodLabel || 'Archivado'}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-[#172322]/75 dark:text-[#D9E8E2]/75">
                        {exp.proveedor ? `${exp.proveedor} · ` : ''}
                        {exp.categoria} · {exp.formaPago} · {formatShortDate(exp.fecha)}
                      </p>

                      <p className="text-[11px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55 flex flex-wrap gap-x-2">
                        {exp.rfcEmisor && <span>RFC: {exp.rfcEmisor}</span>}
                        {exp.folioTicket && <span>Folio: {exp.folioTicket}</span>}
                        {locationParts && <span className="font-sans">Ubicación: {locationParts}</span>}
                        {exp.impuestosIdentificados !== undefined && (
                          <span>Impuestos: {formatCurrencyMXN(exp.impuestosIdentificados)}</span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between lg:justify-end gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${receiptBadge.cls}`}
                    >
                      {receiptBadge.label}
                    </span>
                    <SemanticStatus status={exp.estadoRevision} />
                    <span className="font-mono-tabular font-bold text-sm min-w-[88px] text-right">
                      {formatCurrencyMXN(exp.monto)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedExpenseId(exp.id)}
                      className="min-h-[34px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] text-xs font-semibold inline-flex items-center gap-1"
                      title="Abrir ficha detallada del gasto"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver ficha</span>
                    </button>
                    <EvidenceButton evidence={exp.evidence} />
                    {exp.documentoId && (
                      <button
                        type="button"
                        onClick={() => portalApi.downloadDocument(exp.documentoId!)}
                        className="p-2 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0]"
                        title="Descargar comprobante"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => requestDeleteExpense(exp.id)}
                      className="p-2 rounded-lg border border-[#E7C4C4] dark:border-[#4B2626] text-[#B23A3A] dark:text-[#E58C8C] hover:border-[#D8443C] hover:text-[#D8443C]"
                      title="Eliminar gasto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Auto-Capture OCR Modal */}
      <ExpenseCaptureModal
        open={captureModalOpen}
        onClose={() => setCaptureModalOpen(false)}
        onCreated={async (created) => {
          onCreated(created);
          if (onRefresh) await onRefresh();
        }}
        onInspectExistingExpense={(existingId) => setSelectedExpenseId(existingId)}
      />

      {/* Full Expense Detail Sheet Modal */}
      <ExpenseDetailModal
        expense={selectedExpense}
        documents={documents}
        invoices={invoices}
        actorName={actorName}
        accountantName={accountantName}
        onClose={() => setSelectedExpenseId(null)}
        onUpdated={() => {
          // State refreshes via onRefresh below
        }}
        onRefresh={async () => {
          if (onRefresh) await onRefresh();
        }}
      />

      <PeriodClosingModal
        open={closingModalOpen}
        defaultModule="gastos"
        availableCategories={filterCategories}
        onClose={() => setClosingModalOpen(false)}
        onSuccess={async () => {
          if (onRefresh) await onRefresh();
        }}
      />

      {pendingDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => {
            if (!deletingExpense) {
              setPendingDeleteId(null);
              setDeleteError(null);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[#FBE9E9] dark:bg-[#3A1F1F] text-[#B23A3A] dark:text-[#E58C8C] shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold text-[#071A19] dark:text-[#F2F7F5]">
                  Eliminar gasto
                </h3>
                <p className="text-sm text-[#172322]/75 dark:text-[#D9E8E2]/75 mt-1">
                  ¿Seguro que quieres eliminar
                  {expenseToDelete?.concepto ? (
                    <strong> «{expenseToDelete.concepto}»</strong>
                  ) : (
                    ' este gasto'
                  )}
                  ? Esta acción no se puede deshacer.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-[#FBE9E9] dark:bg-[#3A1F1F] text-xs text-[#B23A3A] dark:text-[#E58C8C]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingDeleteId(null);
                  setDeleteError(null);
                }}
                disabled={deletingExpense}
                className="min-h-[40px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-sm font-semibold disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDeleteExpense}
                disabled={deletingExpense}
                className="min-h-[40px] px-4 rounded-xl bg-[#D8443C] text-white text-sm font-semibold hover:bg-[#B23A3A] disabled:opacity-50 inline-flex items-center gap-2"
              >
                {deletingExpense ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                    Eliminando…
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    Eliminar
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
