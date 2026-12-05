import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CalendarCheck2,
  CheckCircle2,
  Layers,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ClosingModuleKey, PeriodClosingPreview } from '../types/portal';
import { portalApi } from '../lib/api';
import { formatCurrencyMXN } from '../lib/formatters';
import {
  ALL_CLOSING_MODULES,
  CLOSING_MODULE_LABELS,
} from '../services/periodClosingService';

interface PeriodClosingModalProps {
  open: boolean;
  defaultModule?: ClosingModuleKey;
  availableCategories?: string[];
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

const MONTH_OPTIONS = [
  { value: 1, label: 'Enero' },
  { value: 2, label: 'Febrero' },
  { value: 3, label: 'Marzo' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Mayo' },
  { value: 6, label: 'Junio' },
  { value: 7, label: 'Julio' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Septiembre' },
  { value: 10, label: 'Octubre' },
  { value: 11, label: 'Noviembre' },
  { value: 12, label: 'Diciembre' },
  { value: 0, label: 'Rango personalizado' },
];

export const PeriodClosingModal: React.FC<PeriodClosingModalProps> = ({
  open,
  defaultModule,
  availableCategories = [],
  onClose,
  onSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<'cierre' | 'criterio'>('cierre');

  // Tab 1: Cierre de periodo (3 steps)
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(11);
  const [fechaInicio, setFechaInicio] = useState('2026-11-01');
  const [fechaFin, setFechaFin] = useState('2026-11-30');
  const [selectedModules, setSelectedModules] = useState<ClosingModuleKey[]>(
    defaultModule ? [defaultModule] : ['gastos', 'compras', 'recibos']
  );
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<PeriodClosingPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tab 2: Archivar por criterios (no elimina, solo oculta/archiva)
  const [critModule, setCritModule] = useState<ClosingModuleKey>(defaultModule || 'gastos');
  const [critCategory, setCritCategory] = useState('');
  const [critStatus, setCritStatus] = useState('');
  const [critVendor, setCritVendor] = useState('');
  const [critStart, setCritStart] = useState('');
  const [critEnd, setCritEnd] = useState('');
  const [critReason, setCritReason] = useState('Archivo administrativo de orden operativo');
  const [critResultMsg, setCritResultMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStep(1);
      setPreview(null);
      setError(null);
      setCritResultMsg(null);
      if (defaultModule) {
        setSelectedModules([defaultModule]);
        setCritModule(defaultModule);
      }
    }
  }, [open, defaultModule]);

  if (!open) return null;

  const toggleModule = (mod: ClosingModuleKey) => {
    setSelectedModules((prev) =>
      prev.includes(mod)
        ? prev.length > 1
          ? prev.filter((m) => m !== mod)
          : prev
        : [...prev, mod]
    );
  };

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleLoadPreview = async () => {
    setError(null);
    setLoadingPreview(true);
    try {
      const p = await portalApi.previewPeriodClosing({
        year,
        month,
        fechaInicio: month === 0 ? fechaInicio : undefined,
        fechaFin: month === 0 ? fechaFin : undefined,
        modules: selectedModules,
        categories: selectedCategories,
      });
      setPreview(p);
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el resumen del periodo.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmClose = async () => {
    setError(null);
    setExecuting(true);
    try {
      await portalApi.executePeriodClosing({
        year,
        month,
        fechaInicio: month === 0 ? fechaInicio : undefined,
        fechaFin: month === 0 ? fechaFin : undefined,
        modules: selectedModules,
        categories: selectedCategories,
        note,
      });
      await onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar el cierre.');
    } finally {
      setExecuting(false);
    }
  };

  const handleArchiveByCriteria = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCritResultMsg(null);
    if (!critCategory && !critStatus && !critVendor.trim() && !critStart && !critEnd) {
      setError('Selecciona al menos un criterio (categoría, estado, establecimiento o fechas).');
      return;
    }
    setExecuting(true);
    try {
      const res = await portalApi.archiveRecords({
        module: critModule,
        reason: critReason,
        categoria: critCategory || undefined,
        estado: critStatus || undefined,
        establecimiento: critVendor.trim() || undefined,
        fechaInicio: critStart || undefined,
        fechaFin: critEnd || undefined,
      });
      setCritResultMsg(
        `${res.archivedCount} registro(s) archivado(s) administrativamente. Puedes consultarlos o restaurarlos en "Periodos archivados".`
      );
      await onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al archivar registros.');
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071A19]/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Archive className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <div>
              <h2 className="font-display text-lg font-bold">
                Cierre de Periodo y Archivo Histórico
              </h2>
              <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                Cierra meses operativos o archiva por categoría sin eliminar comprobantes ni afectar al despacho.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-[#F2F7F5] dark:hover:bg-[#071A19]"
            aria-label="Cerrar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-3 pb-2 border-b border-[#D9E8E2] dark:border-[#1E4440] flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('cierre');
              setError(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              activeTab === 'cierre'
                ? 'bg-[#102B29] text-white dark:bg-[#00D9C0] dark:text-[#071A19]'
                : 'border border-[#D9E8E2] dark:border-[#244B47]'
            }`}
          >
            <CalendarCheck2 className="w-3.5 h-3.5" />
            <span>Cierre de periodo / mes</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('criterio');
              setError(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              activeTab === 'criterio'
                ? 'bg-[#102B29] text-white dark:bg-[#00D9C0] dark:text-[#071A19]'
                : 'border border-[#D9E8E2] dark:border-[#244B47]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Ocultar / Archivar por criterio</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {activeTab === 'cierre' && (
            <>
              {/* Step Indicator */}
              <div className="flex items-center gap-2 text-xs font-medium">
                {[
                  { n: 1, label: '1. Alcance' },
                  { n: 2, label: '2. Resumen previo' },
                  { n: 3, label: '3. Confirmación' },
                ].map((s) => (
                  <span
                    key={s.n}
                    className={`px-2.5 py-1 rounded-lg ${
                      step === s.n
                        ? 'bg-[#00D9C0]/20 text-[#0E7A5F] dark:text-[#00D9C0] font-bold'
                        : step > s.n
                        ? 'text-[#0E7A5F] dark:text-[#55D6B0]'
                        : 'text-[#172322]/45 dark:text-[#D9E8E2]/45'
                    }`}
                  >
                    {s.label}
                  </span>
                ))}
              </div>

              {step === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <label className="font-semibold">Mes o periodo</label>
                      <select
                        value={month}
                        onChange={(e) => setMonth(Number(e.target.value))}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
                      >
                        {MONTH_OPTIONS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="font-semibold">Año</label>
                      <select
                        value={year}
                        onChange={(e) => setYear(Number(e.target.value))}
                        disabled={month === 0}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] disabled:opacity-50 font-mono-tabular"
                      >
                        {[2025, 2026, 2027].map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {month === 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="space-y-1">
                        <label className="font-semibold">Fecha inicial</label>
                        <input
                          type="date"
                          value={fechaInicio}
                          onChange={(e) => setFechaInicio(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] font-mono-tabular"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="font-semibold">Fecha final</label>
                        <input
                          type="date"
                          value={fechaFin}
                          onChange={(e) => setFechaFin(e.target.value)}
                          className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] font-mono-tabular"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <label className="font-semibold">Módulos a incluir (cierre parcial o completo)</label>
                      <button
                        type="button"
                        onClick={() => setSelectedModules([...ALL_CLOSING_MODULES])}
                        className="text-[11px] font-semibold text-[#0E7A5F] dark:text-[#55D6B0] hover:underline"
                      >
                        Seleccionar todos
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {ALL_CLOSING_MODULES.map((mod) => {
                        const checked = selectedModules.includes(mod);
                        return (
                          <label
                            key={mod}
                            className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                              checked
                                ? 'border-[#00D9C0] bg-[#00D9C0]/10 font-semibold'
                                : 'border-[#D9E8E2] dark:border-[#244B47]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleModule(mod)}
                              className="accent-[#00D9C0]"
                            />
                            <span className="truncate">{CLOSING_MODULE_LABELS[mod]}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {availableCategories.length > 0 && (
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <label className="font-semibold">
                          Filtrar por categorías específicas (opcional)
                        </label>
                        {selectedCategories.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedCategories([])}
                            className="text-[11px] text-[#0E7A5F] dark:text-[#55D6B0] hover:underline"
                          >
                            Incluir todas
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {availableCategories.map((cat) => {
                          const active = selectedCategories.includes(cat);
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => toggleCategory(cat)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                                active
                                  ? 'bg-[#102B29] text-white border-[#102B29] dark:bg-[#00D9C0] dark:text-[#071A19] dark:border-[#00D9C0] font-semibold'
                                  : 'border-[#D9E8E2] dark:border-[#244B47]'
                              }`}
                            >
                              {cat}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47] text-xs text-[#172322]/75 dark:text-[#D9E8E2]/75 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0 mt-0.5" />
                    <span>
                      <strong>Cierre administrativo operativo:</strong> ordena y archiva la vista habitual del empresario. No elimina archivos ni bloquea la consulta del despacho contable ni el cierre fiscal oficial.
                    </span>
                  </div>
                </div>
              )}

              {step === 2 && preview && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/75 border border-[#D9E8E2] dark:border-[#244B47] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-display font-bold text-sm">{preview.periodLabel}</p>
                      <p className="font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65">
                        {preview.fechaInicio} a {preview.fechaFin} ·{' '}
                        {preview.modules.map((m) => CLOSING_MODULE_LABELS[m]).join(', ')}
                      </p>
                    </div>
                    <span className="font-mono-tabular font-bold text-base text-[#0E7A5F] dark:text-[#00D9C0]">
                      {preview.summary.totalRecords} movimiento(s)
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47]">
                      <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">Total operaciones</p>
                      <p className="font-mono-tabular font-bold text-sm mt-0.5">
                        {formatCurrencyMXN(preview.summary.totalOperaciones)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47]">
                      <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">Gastos / Compras</p>
                      <p className="font-mono-tabular font-bold text-sm mt-0.5">
                        {formatCurrencyMXN(preview.summary.totalGastos)} / {formatCurrencyMXN(preview.summary.totalCompras)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47]">
                      <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">Recibos / Facturas</p>
                      <p className="font-mono-tabular font-bold text-sm mt-0.5">
                        {formatCurrencyMXN(preview.summary.totalRecibos)} / {formatCurrencyMXN(preview.summary.totalFacturas)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47]">
                      <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">Documentos adjuntos</p>
                      <p className="font-mono-tabular font-bold text-sm mt-0.5">
                        {preview.summary.attachedDocuments} (Sin OCR: {preview.summary.unprocessedOcrDocuments})
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47]">
                      <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">Registros pendientes</p>
                      <p className="font-mono-tabular font-bold text-sm mt-0.5">
                        {preview.summary.pendingRecords}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47]">
                      <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">Duplicados / Obs.</p>
                      <p className="font-mono-tabular font-bold text-sm mt-0.5">
                        {preview.summary.possibleDuplicates} / {preview.summary.recordsWithObservations}
                      </p>
                    </div>
                  </div>

                  {preview.warnings.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-[#C6A66B]/14 border border-[#C6A66B]/40 text-xs space-y-1">
                      <p className="font-semibold text-[#8F6F36] dark:text-[#C6A66B] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Advertencias previas al cierre</span>
                      </p>
                      {preview.warnings.map((w, idx) => (
                        <p key={idx} className="text-[#172322]/85 dark:text-[#D9E8E2]/85">
                          • {w}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {step === 3 && preview && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#C6A66B]/12 border border-[#C6A66B]/45 space-y-2">
                    <p className="text-sm font-semibold text-[#071A19] dark:text-[#F2F7F5]">
                      Vas a cerrar el periodo seleccionado. Los registros dejarán de aparecer en la vista operativa habitual y permanecerán disponibles en el archivo histórico.
                    </p>
                    <p className="text-xs text-[#172322]/75 dark:text-[#D9E8E2]/75">
                      Periodo: <strong>{preview.periodLabel}</strong> · {preview.summary.totalRecords} registro(s) incluidos · Total operaciones {formatCurrencyMXN(preview.summary.totalOperaciones)}.
                    </p>
                  </div>

                  <div className="space-y-1 text-xs">
                    <label className="font-semibold">Nota o referencia del cierre (opcional)</label>
                    <textarea
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Ej. Cierre operativo mensual revisado antes de entrega al despacho."
                      className="w-full px-3 py-2 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'criterio' && (
            <form onSubmit={handleArchiveByCriteria} className="space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47] text-[#172322]/80 dark:text-[#D9E8E2]/80">
                <strong>Archivar u ocultar no elimina información:</strong> solo mueve los registros que cumplan tus criterios fuera de la vista operativa habitual y puedes restaurarlos en cualquier momento desde el archivo histórico.
              </div>

              {critResultMsg && (
                <div className="p-3 rounded-xl bg-[#55D6B0]/15 border border-[#55D6B0]/40 text-[#0E7A5F] dark:text-[#55D6B0] flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{critResultMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold">Módulo</label>
                  <select
                    value={critModule}
                    onChange={(e) => setCritModule(e.target.value as ClosingModuleKey)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
                  >
                    {ALL_CLOSING_MODULES.map((m) => (
                      <option key={m} value={m}>
                        {CLOSING_MODULE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Categoría (opcional)</label>
                  <input
                    type="text"
                    value={critCategory}
                    onChange={(e) => setCritCategory(e.target.value)}
                    placeholder="Ej. Viáticos y alimentos, Papelería..."
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Estado (opcional)</label>
                  <input
                    type="text"
                    value={critStatus}
                    onChange={(e) => setCritStatus(e.target.value)}
                    placeholder="Ej. Validado, Cancelado, Cerrada..."
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Establecimiento / Proveedor / Cliente</label>
                  <input
                    type="text"
                    value={critVendor}
                    onChange={(e) => setCritVendor(e.target.value)}
                    placeholder="Ej. Office Depot"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Fecha inicial</label>
                  <input
                    type="date"
                    value={critStart}
                    onChange={(e) => setCritStart(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] font-mono-tabular"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold">Fecha final</label>
                  <input
                    type="date"
                    value={critEnd}
                    onChange={(e) => setCritEnd(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] font-mono-tabular"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold">Motivo de archivo / ocultamiento</label>
                <input
                  type="text"
                  required
                  value={critReason}
                  onChange={(e) => setCritReason(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] font-medium"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={executing}
                  className="min-h-[40px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold hover:bg-[#55D6B0] disabled:opacity-50"
                >
                  {executing ? 'Archivando...' : 'Ocultar y archivar registros'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer for Cierre tab */}
        {activeTab === 'cierre' && (
          <div className="px-6 py-4 border-t border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-between gap-3">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                  className="min-h-[40px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
                >
                  Atrás
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
              >
                Cancelar
              </button>

              {step === 1 && (
                <button
                  type="button"
                  disabled={loadingPreview}
                  onClick={handleLoadPreview}
                  className="min-h-[40px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0]"
                >
                  {loadingPreview ? 'Calculando resumen...' : 'Continuar al resumen'}
                </button>
              )}

              {step === 2 && preview && (
                <button
                  type="button"
                  disabled={preview.summary.totalRecords === 0}
                  onClick={() => setStep(3)}
                  className="min-h-[40px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0] disabled:opacity-50"
                >
                  Continuar a confirmación
                </button>
              )}

              {step === 3 && (
                <button
                  type="button"
                  disabled={executing}
                  onClick={handleConfirmClose}
                  className="min-h-[40px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0] disabled:opacity-50"
                >
                  {executing ? 'Cerrando periodo...' : 'Confirmar cierre de periodo'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
