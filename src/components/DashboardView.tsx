import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  FolderUp,
  Info,
  MessageSquare,
  PlusCircle,
  Receipt,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Upload,
  Users,
} from 'lucide-react';
import type { NavModuleId, PortalStateResponse } from '../types/portal';
import { formatCurrencyCompact } from '../lib/formatters';
import { FinancialChart, type MonthlyPoint } from './FinancialChart';
import { SemanticStatus } from './StatusText';

interface DashboardViewProps {
  state: PortalStateResponse;
  onNavigate: (module: NavModuleId) => void;
  onOpenUpload: () => void;
  onOpenFirmModal: () => void;
}

const MONTH_LABELS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function getCalendarMonthIndex(value: string): number | null {
  const isoDate = /^(\d{4})-(\d{2})/.exec(value);
  if (isoDate) {
    const month = Number(isoDate[2]);
    return month >= 1 && month <= 12 ? Number(isoDate[1]) * 12 + month - 1 : null;
  }

  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime())
    ? null
    : parsedDate.getFullYear() * 12 + parsedDate.getMonth();
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  onNavigate,
  onOpenUpload,
  onOpenFirmModal,
}) => {
  const [period, setPeriod] = useState<'mes' | 'trimestre' | 'semestre'>('mes');

  const metrics = useMemo(() => {
    const issuedValid = state.invoices.filter(
      (i) => i.direction === 'Emitida' && i.estadoTimbrado !== 'Cancelado'
    );
    const totalIngresosPortal = issuedValid.reduce((acc, i) => acc + i.total, 0);
    const totalCompras = state.purchases.reduce((acc, p) => acc + p.total, 0);
    const totalGastos = state.expenses.reduce((acc, e) => acc + e.monto, 0);

    const pendingDocs = state.documents.filter((d) =>
      ['Recibido', 'Pendiente de revisión', 'En revisión', 'Requiere corrección'].includes(d.estado)
    );
    const validatedDocs = state.documents.filter((d) => d.estado === 'Validado');
    const docProgressPct =
      state.documents.length > 0
        ? Math.round((validatedDocs.length / state.documents.length) * 100)
        : 0;

    const pendingReceipts = state.receipts.filter((r) => r.estadoRevision !== 'Validado');
    const pendingRequests = state.requests.filter((r) =>
      ['Pendiente', 'En proceso', 'Requiere corrección'].includes(r.estado)
    );
    const unreadMessages = state.conversations.reduce((acc, c) => acc + c.unreadCount, 0);
    const activeClients = (state.clients || []).filter((c) => c.activo);
    const completeReceptors = activeClients.filter(
      (c) => c.estadoRegistro === 'Receptor fiscal completo'
    );

    return {
      invoicesCount: state.invoices.length,
      issuedValidCount: issuedValid.length,
      totalIngresosPortal,
      purchasesCount: state.purchases.length,
      totalCompras,
      expensesCount: state.expenses.length,
      totalGastos,
      pendingDocsCount: pendingDocs.length,
      correctionDocsCount: state.documents.filter((d) => d.estado === 'Requiere corrección').length,
      receiptsCount: state.receipts.length,
      pendingReceiptsCount: pendingReceipts.length,
      docProgressPct,
      validatedDocsCount: validatedDocs.length,
      totalDocsCount: state.documents.length,
      pendingRequestsCount: pendingRequests.length,
      unreadMessages,
      clientsCount: activeClients.length,
      completeReceptorsCount: completeReceptors.length,
    };
  }, [state]);

  const isFirmLinked = state.firm.status === 'Vinculado' && Boolean(state.firm.firmId);

  // Show the current month and recent months using records already in the portal.
  const chartData: MonthlyPoint[] = useMemo(() => {
    const currentDate = new Date();
    const currentMonthIndex = currentDate.getFullYear() * 12 + currentDate.getMonth();
    const firstMonthIndex = currentMonthIndex - 5;
    const totalsByMonth = new Map<number, { ingresos: number; egresos: number }>();
    for (let monthIndex = firstMonthIndex; monthIndex <= currentMonthIndex; monthIndex += 1) {
      totalsByMonth.set(monthIndex, { ingresos: 0, egresos: 0 });
    }

    const addToMonth = (date: string, key: 'ingresos' | 'egresos', amount: number) => {
      const monthIndex = getCalendarMonthIndex(date);
      if (monthIndex === null) return;
      const totals = totalsByMonth.get(monthIndex);
      if (totals) totals[key] += amount;
    };

    state.invoices.forEach((invoice) => {
      if (invoice.direction === 'Emitida' && invoice.estadoTimbrado !== 'Cancelado') {
        addToMonth(invoice.fechaEmision, 'ingresos', invoice.total);
      }
    });
    state.purchases.forEach((purchase) => addToMonth(purchase.fecha, 'egresos', purchase.total));
    state.expenses.forEach((expense) => addToMonth(expense.fecha, 'egresos', expense.monto));

    const fullSeries: MonthlyPoint[] = Array.from({ length: 6 }, (_, index) => {
      const monthIndex = firstMonthIndex + index;
      const month = monthIndex % 12;
      return {
        label: MONTH_LABELS[month],
        ...totalsByMonth.get(monthIndex)!,
      };
    });

    if (period === 'mes') return fullSeries.slice(-1);
    if (period === 'trimestre') return fullSeries.slice(-3);
    return fullSeries;
  }, [state.invoices, state.purchases, state.expenses, period]);

  const documentStatus =
    metrics.pendingRequestsCount > 0 ||
    metrics.pendingDocsCount > 0 ||
    metrics.validatedDocsCount < metrics.totalDocsCount
      ? 'Pendiente de revisión'
      : metrics.totalDocsCount === 0
      ? 'Sin documentos'
      : 'Validado';

  const firstName = state.user.name.split(' ')[0];
  const todayLabel = new Date().toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Executive Welcome Hero Band (Dark Petroleum surface creating signature contrast) */}
      <section className="rounded-2xl bg-[#071A19] dark:bg-[#102B29] text-[#F2F7F5] border border-[#1E4440] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1.5">
            <p className="text-xs text-[#55D6B0] font-medium tracking-wide">
              Portal del Empresario · {todayLabel}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              ¡Hola, {firstName}!
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#D9E8E2]/80">
              <span className="font-medium text-[#F2F7F5]">{state.company.nombreComercial}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">RFC {state.company.rfc}</span>
              <span aria-hidden="true">·</span>
              <span>
                {isFirmLinked
                  ? `Despacho: ${state.firm.firmName}`
                  : 'Operación independiente (sin despacho vinculado)'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenUpload}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Subir documento</span>
            </button>
            <button
              type="button"
              onClick={() => (isFirmLinked ? onNavigate('mensajes') : onOpenFirmModal())}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#244B47] bg-[#102B29] dark:bg-[#071A19] text-[#F2F7F5] font-medium text-sm hover:border-[#55D6B0]/60 transition-colors whitespace-nowrap"
            >
              <MessageSquare className="w-4 h-4 text-[#55D6B0]" />
              <span>{isFirmLinked ? 'Hablar con tu contador' : 'Vincular despacho'}</span>
              {isFirmLinked && metrics.unreadMessages > 0 && (
                <span className="font-mono-tabular text-xs font-bold text-[#00D9C0]">
                  ({metrics.unreadMessages})
                </span>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Quick Actions Strip (Thumb-friendly on mobile 9:16, crisp grid on desktop) */}
      <section aria-label="Acciones rápidas">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-sm font-semibold text-[#172322]/80 dark:text-[#D9E8E2]/85">
            Acciones rápidas
          </h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            {
              label: 'Subir documento',
              sub: 'Foto, PDF o XML',
              icon: FolderUp,
              accent: true,
              onClick: onOpenUpload,
            },
            {
              label: 'Registrar gasto',
              sub: 'Ticket o factura',
              icon: PlusCircle,
              onClick: () => onNavigate('gastos'),
            },
            {
              label: 'Consultar factura',
              sub: 'CFDI emitidos/recibidos',
              icon: FileText,
              onClick: () => onNavigate('facturas'),
            },
            {
              label: 'Registrar compra',
              sub: 'Proveedor y XML',
              icon: ShoppingCart,
              onClick: () => onNavigate('compras'),
            },
            {
              label: 'Enviar comprobante',
              sub: 'Recibo o transferencia',
              icon: Receipt,
              onClick: () => onNavigate('recibos'),
            },
            {
              label: 'Clientes y receptores',
              sub: `${metrics.clientsCount} activos · ${metrics.completeReceptorsCount} CFDI`,
              icon: Users,
              onClick: () => onNavigate('clientes'),
            },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className={`min-h-[76px] text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                  action.accent
                    ? 'bg-[#102B29] text-[#F2F7F5] border-[#00D9C0]/50 hover:border-[#00D9C0]'
                    : 'bg-white dark:bg-[#102B29] text-[#071A19] dark:text-[#F2F7F5] border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#55D6B0]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 ${
                    action.accent ? 'text-[#00D9C0]' : 'text-[#0E7A5F] dark:text-[#55D6B0]'
                  }`}
                />
                <div>
                  <p className="text-xs font-semibold leading-tight">{action.label}</p>
                  <p
                    className={`text-[11px] mt-0.5 leading-tight ${
                      action.accent
                        ? 'text-[#D9E8E2]/75'
                        : 'text-[#172322]/60 dark:text-[#D9E8E2]/65'
                    }`}
                  >
                    {action.sub}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 6 Indicator Cards */}
      <section aria-label="Indicadores principales" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('facturas')}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#55D6B0] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#172322]/70 dark:text-[#D9E8E2]/70">
              Mis facturas (CFDI en portal)
            </span>
            <FileText className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
          </div>
          <p className="font-display font-mono-tabular text-2xl font-bold mt-2">
            {metrics.invoicesCount}
          </p>
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/70 mt-1.5">
            {metrics.issuedValidCount} emitidas vigentes ·{' '}
            {formatCurrencyCompact(metrics.totalIngresosPortal)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('compras')}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#55D6B0] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#172322]/70 dark:text-[#D9E8E2]/70">
              Mis compras registradas
            </span>
            <ShoppingCart className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
          </div>
          <p className="font-display font-mono-tabular text-2xl font-bold mt-2">
            {formatCurrencyCompact(metrics.totalCompras)}
          </p>
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/70 mt-1.5">
            {metrics.purchasesCount} operaciones con proveedor
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('gastos')}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#55D6B0] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#172322]/70 dark:text-[#D9E8E2]/70">
              Total de gastos registrados
            </span>
            <Receipt className="w-4 h-4 text-[#C6A66B]" />
          </div>
          <p className="font-display font-mono-tabular text-2xl font-bold mt-2">
            {formatCurrencyCompact(metrics.totalGastos)}
          </p>
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/70 mt-1.5">
            {metrics.expensesCount} gastos capturados
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('documentos')}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#55D6B0] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#172322]/70 dark:text-[#D9E8E2]/70">
              Documentos pendientes
            </span>
            <FolderUp className="w-4 h-4 text-[#C6A66B]" />
          </div>
          <p className="font-display font-mono-tabular text-2xl font-bold mt-2">
            {metrics.pendingDocsCount}
          </p>
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/70 mt-1.5">
            {metrics.correctionDocsCount > 0
              ? `${metrics.correctionDocsCount} requiere corrección de tu parte`
              : metrics.pendingDocsCount > 0
              ? isFirmLinked
                ? 'En revisión por tu despacho contable'
                : 'Pendiente de revisión'
              : 'Sin documentos pendientes de revisión'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('clientes')}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#55D6B0] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#172322]/70 dark:text-[#D9E8E2]/70">
              Clientes y receptores CFDI
            </span>
            <Users className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
          </div>
          <p className="font-display font-mono-tabular text-2xl font-bold mt-2">
            {metrics.clientsCount}
          </p>
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/70 mt-1.5">
            {metrics.completeReceptorsCount} receptores fiscales completos · {metrics.receiptsCount} recibos
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('documentos')}
          className="text-left p-5 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#55D6B0] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#172322]/70 dark:text-[#D9E8E2]/70">
              Estado de documentación
            </span>
            <FileCheck2 className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
          </div>
          <p className="font-display font-mono-tabular text-2xl font-bold mt-2">
            {metrics.docProgressPct}%
          </p>
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/70 mt-1.5">
            {metrics.validatedDocsCount} de {metrics.totalDocsCount} documentos validados
          </p>
        </button>
      </section>

      {/* Main Split: Resumen Financiero + Estado Fiscal */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Financial Summary Chart */}
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="font-display text-lg font-bold">Resumen financiero</h2>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 mt-0.5">
                  Movimientos registrados en tu portal empresarial (MXN)
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]">
                {(
                  [
                    { id: 'mes', label: 'Este Mes' },
                    { id: 'trimestre', label: 'Trimestre' },
                    { id: 'semestre', label: '6 Meses' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPeriod(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      period === tab.id
                        ? 'bg-[#102B29] dark:bg-[#00D9C0] text-[#F2F7F5] dark:text-[#071A19]'
                        : 'text-[#172322]/70 dark:text-[#D9E8E2]/70 hover:text-[#071A19] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 pb-5 mb-5 border-b border-[#D9E8E2] dark:border-[#1E4440]">
              <div>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Ingresos (CFDI)</p>
                <p className="font-display font-mono-tabular text-lg sm:text-xl font-bold text-[#0E7A5F] dark:text-[#55D6B0] mt-0.5">
                  {formatCurrencyCompact(metrics.totalIngresosPortal)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Compras</p>
                <p className="font-display font-mono-tabular text-lg sm:text-xl font-bold mt-0.5">
                  {formatCurrencyCompact(metrics.totalCompras)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Gastos</p>
                <p className="font-display font-mono-tabular text-lg sm:text-xl font-bold text-[#8F6F36] dark:text-[#C6A66B] mt-0.5">
                  {formatCurrencyCompact(metrics.totalGastos)}
                </p>
              </div>
            </div>

            <FinancialChart data={chartData} />
          </div>
        </div>

        {/* Honest Estado Fiscal + Conexión Despacho */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                <h2 className="font-display text-lg font-bold">Estado fiscal y documental</h2>
              </div>
              <SemanticStatus status={documentStatus} />
            </div>

            <div className="space-y-3 text-sm divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
              <div className="flex items-center justify-between pt-1">
                <span className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                  CFDI procesados en portal
                </span>
                <span className="font-mono-tabular font-semibold">
                  {metrics.invoicesCount} comprobantes
                </span>
              </div>
              <div className="flex items-center justify-between pt-3">
                <span className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                  Revisión de documentos
                </span>
                <span className="font-mono-tabular font-semibold">
                  {metrics.validatedDocsCount}/{metrics.totalDocsCount} validados
                </span>
              </div>
              <div className="flex items-center justify-between pt-3">
                <span className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                  {isFirmLinked ? 'Solicitudes del despacho' : 'Solicitudes'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('solicitudes')}
                  className="font-mono-tabular font-semibold text-[#8F6F36] dark:text-[#C6A66B] hover:underline"
                >
                  {metrics.pendingRequestsCount} pendientes
                </button>
              </div>
              <div className="flex items-center justify-between pt-3">
                <span className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                  Comprobantes por corregir
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('documentos')}
                  className="font-mono-tabular font-semibold text-[#B91C1C] dark:text-[#F87171] hover:underline"
                >
                  {metrics.correctionDocsCount} archivo
                </button>
              </div>
            </div>

            {/* Honest SAT/PAC connection notice (never fakes SAT verification) */}
            <div className="p-3.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/75 border border-[#D9E8E2] dark:border-[#244B47] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
                <Info className="w-4 h-4 shrink-0" />
                <span>{state.integrationStatus.satPacLabel}</span>
              </div>
              <p className="text-xs leading-relaxed text-[#172322]/75 dark:text-[#D9E8E2]/75">
                {state.integrationStatus.satPacNotice}
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70">
              <ShieldCheck className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0" />
              <span>
                {isFirmLinked
                  ? 'Información resguardada para tu despacho'
                  : 'Información resguardada en tu portal'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('solicitudes')}
              className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] inline-flex items-center gap-1 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Ver requerimientos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Grid: Actividad Reciente + Mensajería + Conexión con el Despacho */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Activity */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold">Actividad reciente</h2>
            <button
              type="button"
              onClick={() => onNavigate('documentos')}
              className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] hover:underline whitespace-nowrap"
            >
              Ver historial
            </button>
          </div>

          <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
            {state.activities.slice(0, 5).map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => onNavigate(act.targetModule)}
                className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 hover:opacity-80 transition-opacity"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{act.titulo}</p>
                  <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate mt-0.5">
                    {act.detalle}
                  </p>
                </div>
                <span className="text-[11px] text-[#172322]/55 dark:text-[#D9E8E2]/55 whitespace-nowrap shrink-0 mt-0.5">
                  {act.fecha}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Messaging Preview */}
        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold">Mensajería</h2>
            <button
              type="button"
              onClick={() => onNavigate('mensajes')}
              className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] hover:underline whitespace-nowrap"
            >
              Abrir chat
            </button>
          </div>

          <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
            {state.conversations.map((conv) => {
              const lastMsg = conv.messages[conv.messages.length - 1];
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onNavigate('mensajes')}
                  className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 hover:opacity-85 transition-opacity"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold truncate">{conv.participantName}</p>
                      {conv.unreadCount > 0 && (
                        <span className="text-[11px] font-mono-tabular font-bold text-[#00D9C0]">
                          · {conv.unreadCount} nuevo{conv.unreadCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate mt-0.5">
                      {lastMsg?.text}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55 whitespace-nowrap shrink-0">
                    {conv.lastMessageAt}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Accounting Firm Connection Card */}
        <div className="lg:col-span-3 rounded-2xl bg-[#102B29] text-[#F2F7F5] border border-[#1E4440] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Building2 className="w-5 h-5 text-[#00D9C0]" />
              <SemanticStatus status={state.firm.status} />
            </div>
            <div>
              <p className="text-xs text-[#D9E8E2]/65">
                {isFirmLinked ? 'Tu despacho vinculado' : 'Colaboración contable'}
              </p>
              <h3 className="font-display text-sm font-bold mt-0.5 leading-snug">
                {isFirmLinked ? state.firm.firmName : 'Operación independiente'}
              </h3>
            </div>
            <div className="text-xs text-[#D9E8E2]/80 space-y-1">
              {isFirmLinked ? (
                <>
                  <p>
                    Contador asignado:{' '}
                    <strong className="text-white">{state.firm.accountantName}</strong>
                  </p>
                  <p className="font-mono-tabular text-[#55D6B0]">
                    Código: {state.firm.invitationCode}
                  </p>
                </>
              ) : (
                <p className="text-[#D9E8E2]/75 leading-relaxed">
                  Administra clientes, facturas, compras y gastos libremente. Vincula un despacho cuando estés listo.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#1E4440]">
            {isFirmLinked && (
              <button
                type="button"
                onClick={() => onNavigate('solicitudes')}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-xs hover:bg-[#55D6B0] transition-colors flex items-center justify-between"
              >
                <span>Solicitudes pendientes</span>
                <span className="font-mono-tabular font-bold">{metrics.pendingRequestsCount}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenFirmModal}
              className={`w-full min-h-[40px] px-3 py-2 rounded-xl font-medium text-xs transition-colors text-center ${
                isFirmLinked
                  ? 'border border-[#244B47] text-[#F2F7F5] hover:border-[#55D6B0]'
                  : 'bg-[#00D9C0] text-[#071A19] font-semibold hover:bg-[#55D6B0]'
              }`}
            >
              {isFirmLinked ? 'Código o QR de vinculación' : 'Vincular despacho contable'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
