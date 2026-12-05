import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FileJson,
  History,
  Lock,
  Plus,
  RotateCcw,
  Unlock,
} from 'lucide-react';
import type {
  ClosingModuleKey,
  PeriodClosingRecord,
  PortalStateResponse,
} from '../types/portal';
import { portalApi } from '../lib/api';
import { formatCurrencyMXN, formatDateTime } from '../lib/formatters';
import { CLOSING_MODULE_LABELS } from '../services/periodClosingService';
import { PeriodClosingModal } from './PeriodClosingModal';

interface ArchivedPeriodsViewProps {
  state: PortalStateResponse;
  onRefresh: () => Promise<void>;
}

interface ArchivedRecordItem {
  module: ClosingModuleKey;
  id: string;
  label: string;
  date: string;
  amount?: number;
  reason?: string;
  closedPeriodLabel?: string;
}

export const ArchivedPeriodsView: React.FC<ArchivedPeriodsViewProps> = ({
  state,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<'periodos' | 'registros'>('periodos');
  const [selectedClosing, setSelectedClosing] = useState<PeriodClosingRecord | null>(null);
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [reopenMotivo, setReopenMotivo] = useState('');
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closingModalOpen, setClosingModalOpen] = useState(false);
  const [moduleFilter, setModuleFilter] = useState<'todos' | ClosingModuleKey>('todos');
  const [feedback, setFeedback] = useState<string | null>(null);

  const closings = state.periodClosings || [];

  const archivedRecords = useMemo<ArchivedRecordItem[]>(() => {
    const items: ArchivedRecordItem[] = [];
    state.expenses
      .filter((e) => e.archived)
      .forEach((e) =>
        items.push({
          module: 'gastos',
          id: e.id,
          label: `${e.concepto}${e.proveedor ? ` · ${e.proveedor}` : ''}`,
          date: e.fecha,
          amount: e.monto,
          reason: e.archivedReason,
          closedPeriodLabel: e.closedPeriodLabel,
        })
      );
    state.purchases
      .filter((p) => p.archived)
      .forEach((p) =>
        items.push({
          module: 'compras',
          id: p.id,
          label: `${p.proveedor} · ${p.concepto}`,
          date: p.fecha,
          amount: p.total,
          reason: p.archivedReason,
          closedPeriodLabel: p.closedPeriodLabel,
        })
      );
    state.receipts
      .filter((r) => r.archived)
      .forEach((r) =>
        items.push({
          module: 'recibos',
          id: r.id,
          label: `${r.cliente} · ${r.referencia}`,
          date: r.fechaPago,
          amount: r.monto,
          reason: r.archivedReason,
          closedPeriodLabel: r.closedPeriodLabel,
        })
      );
    state.invoices
      .filter((inv) => inv.archived)
      .forEach((inv) =>
        items.push({
          module: 'facturas',
          id: inv.id,
          label: `CFDI ${inv.serie}-${inv.folio} · ${inv.nombreContraparte}`,
          date: inv.fechaEmision.slice(0, 10),
          amount: inv.total,
          reason: inv.archivedReason,
          closedPeriodLabel: inv.closedPeriodLabel,
        })
      );
    state.documents
      .filter((d) => d.archived)
      .forEach((d) =>
        items.push({
          module: 'documentos',
          id: d.id,
          label: d.nombreArchivo,
          date: d.fechaSubida.slice(0, 10),
          reason: d.archivedReason,
          closedPeriodLabel: d.closedPeriodLabel,
        })
      );
    state.requests
      .filter((r) => r.archived)
      .forEach((r) =>
        items.push({
          module: 'solicitudes',
          id: r.id,
          label: r.titulo,
          date: r.fechaSolicitud.slice(0, 10),
          reason: r.archivedReason,
          closedPeriodLabel: r.closedPeriodLabel,
        })
      );
    return items.filter((i) => (moduleFilter === 'todos' ? true : i.module === moduleFilter));
  }, [state, moduleFilter]);

  const handleReopenSubmit = async (e: React.FormEvent, closingId: string) => {
    e.preventDefault();
    setReopenError(null);
    setBusy(true);
    try {
      const updated = await portalApi.reopenPeriod({
        closingId,
        motivo: reopenMotivo,
      });
      setReopeningId(null);
      setReopenMotivo('');
      setSelectedClosing(updated);
      setFeedback(`Periodo "${updated.periodLabel}" reabierto correctamente y auditado.`);
      await onRefresh();
    } catch (err) {
      setReopenError(err instanceof Error ? err.message : 'No se pudo reabrir el periodo.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreRecord = async (item: ArchivedRecordItem) => {
    setBusy(true);
    try {
      await portalApi.restoreArchivedRecords({
        module: item.module,
        recordIds: [item.id],
      });
      setFeedback(`Registro "${item.label}" restaurado a su vista operativa habitual.`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Periodos Archivados e Histórico
          </h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Consulta cierres administrativos, exporta resúmenes, reabre periodos con auditoría o restaura registros archivados.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setClosingModalOpen(true)}
          className="min-h-[42px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] inline-flex items-center gap-2 whitespace-nowrap self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo cierre de periodo</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-[#55D6B0]/15 border border-[#55D6B0]/40 text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('periodos')}
          className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
            subTab === 'periodos'
              ? 'bg-[#102B29] text-white dark:bg-[#00D9C0] dark:text-[#071A19]'
              : 'bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]'
          }`}
        >
          <Archive className="w-3.5 h-3.5" />
          <span>Periodos cerrados ({closings.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('registros')}
          className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
            subTab === 'registros'
              ? 'bg-[#102B29] text-white dark:bg-[#00D9C0] dark:text-[#071A19]'
              : 'bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Registros archivados ({archivedRecords.length})</span>
        </button>
      </div>

      {subTab === 'periodos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 space-y-3">
            {closings.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-8 text-center text-sm text-[#172322]/65 dark:text-[#D9E8E2]/65 space-y-2">
                <p>Aún no has ejecutado cierres de periodo en esta empresa.</p>
                <p className="text-xs">
                  Puedes cerrar un mes completo o módulos específicos desde aquí o desde cualquier sección operativa.
                </p>
              </div>
            ) : (
              closings.map((c) => {
                const isSelected = selectedClosing?.id === c.id;
                const isClosed = c.status === 'Cerrado';
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedClosing(c)}
                    className={`rounded-2xl bg-white dark:bg-[#102B29] border p-4 cursor-pointer transition-colors space-y-2.5 ${
                      isSelected
                        ? 'border-[#00D9C0]'
                        : 'border-[#D9E8E2] dark:border-[#1E4440] hover:border-[#00D9C0]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display font-bold text-base flex items-center gap-2">
                          {isClosed ? (
                            <Lock className="w-4 h-4 text-[#8F6F36] dark:text-[#C6A66B]" />
                          ) : (
                            <Unlock className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                          )}
                          <span>{c.periodLabel}</span>
                        </p>
                        <p className="text-xs font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65 mt-0.5">
                          {c.fechaInicio} a {c.fechaFin} · {c.summary.totalRecords} registro(s)
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          isClosed
                            ? 'text-[#8F6F36] dark:text-[#C6A66B]'
                            : 'text-[#0E7A5F] dark:text-[#55D6B0]'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>

                    <p className="text-xs text-[#172322]/75 dark:text-[#D9E8E2]/75">
                      Módulos: {c.modules.map((m) => CLOSING_MODULE_LABELS[m]).join(' · ')}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#D9E8E2]/70 dark:border-[#1E4440]/70 text-xs">
                      <span className="font-mono-tabular font-bold">
                        {formatCurrencyMXN(c.summary.totalOperaciones)}
                      </span>
                      <span className="text-[#172322]/60 dark:text-[#D9E8E2]/60">
                        Cerrado por {c.closedBy} · {formatDateTime(c.closedAt)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 space-y-4">
            {!selectedClosing ? (
              <div className="p-8 text-center text-sm text-[#172322]/65 dark:text-[#D9E8E2]/65">
                Selecciona un cierre de periodo para consultar su resumen financiero, historial de auditoría o ejecutar una reapertura controlada.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#D9E8E2] dark:border-[#1E4440]">
                  <div>
                    <h2 className="font-display text-lg font-bold">
                      {selectedClosing.periodLabel}
                    </h2>
                    <p className="text-xs font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      Estado: {selectedClosing.status} · ID {selectedClosing.id}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => portalApi.downloadPeriodSummaryCsv(selectedClosing)}
                      className="min-h-[34px] px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium inline-flex items-center gap-1.5 hover:border-[#00D9C0]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => portalApi.downloadPeriodSummaryJson(selectedClosing)}
                      className="min-h-[34px] px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium inline-flex items-center gap-1.5 hover:border-[#00D9C0]"
                    >
                      <FileJson className="w-3.5 h-3.5 text-[#C6A66B]" />
                      <span>JSON</span>
                    </button>
                    {selectedClosing.status === 'Cerrado' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReopeningId(selectedClosing.id);
                          setReopenError(null);
                        }}
                        className="min-h-[34px] px-3 rounded-xl border border-[#C6A66B]/50 text-xs font-semibold text-[#8F6F36] dark:text-[#C6A66B] inline-flex items-center gap-1.5"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Reabrir periodo</span>
                      </button>
                    )}
                  </div>
                </div>

                {reopeningId === selectedClosing.id && (
                  <form
                    onSubmit={(e) => handleReopenSubmit(e, selectedClosing.id)}
                    className="p-4 rounded-xl bg-[#C6A66B]/12 border border-[#C6A66B]/40 space-y-3 text-xs"
                  >
                    <p className="font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
                      Reapertura controlada de periodo (conserva el registro original y la auditoría)
                    </p>
                    <textarea
                      rows={2}
                      required
                      value={reopenMotivo}
                      onChange={(e) => setReopenMotivo(e.target.value)}
                      placeholder="Indica el motivo de reapertura (ej. Corrección de ticket o incorporación de factura tardía)..."
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                    />
                    {reopenError && (
                      <p className="text-[#B91C1C] dark:text-[#F87171]">{reopenError}</p>
                    )}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setReopeningId(null)}
                        className="px-3 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-4 py-1.5 rounded-lg bg-[#8F6F36] text-white font-semibold"
                      >
                        Confirmar reapertura
                      </button>
                    </div>
                  </form>
                )}

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60">
                    <span className="text-[#172322]/65 dark:text-[#D9E8E2]/65">Total movimientos</span>
                    <p className="font-mono-tabular font-bold text-sm mt-0.5">
                      {selectedClosing.summary.totalRecords}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60">
                    <span className="text-[#172322]/65 dark:text-[#D9E8E2]/65">Importe total</span>
                    <p className="font-mono-tabular font-bold text-sm mt-0.5">
                      {formatCurrencyMXN(selectedClosing.summary.totalOperaciones)}
                    </p>
                  </div>
                </div>

                {selectedClosing.note && (
                  <p className="text-xs text-[#172322]/80 dark:text-[#D9E8E2]/80">
                    <strong>Nota del cierre:</strong> {selectedClosing.note}
                  </p>
                )}

                {/* Included records */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold">
                    Registros incluidos ({selectedClosing.includedRecords.length})
                  </h3>
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#D9E8E2] dark:divide-[#1E4440] border border-[#D9E8E2] dark:border-[#1E4440] rounded-xl text-xs">
                    {selectedClosing.includedRecords.map((rec) => (
                      <div
                        key={`${rec.module}_${rec.recordId}`}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-medium truncate">{rec.label}</p>
                          <p className="text-[11px] font-mono-tabular text-[#172322]/60 dark:text-[#D9E8E2]/60">
                            {CLOSING_MODULE_LABELS[rec.module]} · {rec.date}
                            {rec.archivoNombre ? ` · ${rec.archivoNombre}` : ''}
                          </p>
                        </div>
                        {rec.amount !== undefined && (
                          <span className="font-mono-tabular font-semibold shrink-0">
                            {formatCurrencyMXN(rec.amount)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Audit log */}
                <div className="space-y-2 pt-2 border-t border-[#D9E8E2] dark:border-[#1E4440]">
                  <h3 className="text-xs font-bold flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                    <span>Historial de cierres, reaperturas y documentos tardíos</span>
                  </h3>
                  <div className="space-y-1.5 text-xs">
                    {selectedClosing.auditLog.map((ev) => (
                      <div key={ev.id} className="flex items-start justify-between gap-2">
                        <span>
                          <strong>{ev.actorName}</strong>: {ev.detail}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60 shrink-0">
                          {formatDateTime(ev.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {subTab === 'registros' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['todos', 'gastos', 'compras', 'recibos', 'facturas', 'documentos', 'solicitudes'] as const).map(
              (m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModuleFilter(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    moduleFilter === m
                      ? 'bg-[#102B29] text-white dark:bg-[#00D9C0] dark:text-[#071A19]'
                      : 'bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]'
                  }`}
                >
                  {m === 'todos' ? 'Todos' : CLOSING_MODULE_LABELS[m]}
                </button>
              )
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
            {archivedRecords.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#172322]/65 dark:text-[#D9E8E2]/65">
                No hay registros archivados en este filtro.
              </div>
            ) : (
              archivedRecords.map((item) => (
                <div
                  key={`${item.module}_${item.id}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold truncate">{item.label}</p>
                    <p className="text-xs font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      {CLOSING_MODULE_LABELS[item.module]} · {item.date}
                      {item.closedPeriodLabel ? ` · ${item.closedPeriodLabel}` : ''}
                      {item.reason ? ` · ${item.reason}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {item.amount !== undefined && (
                      <span className="font-mono-tabular font-bold text-sm">
                        {formatCurrencyMXN(item.amount)}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRestoreRecord(item)}
                      className="min-h-[34px] px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                      <span>Restaurar</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <PeriodClosingModal
        open={closingModalOpen}
        onClose={() => setClosingModalOpen(false)}
        onSuccess={onRefresh}
      />
    </div>
  );
};
