import React, { useState } from 'react';
import {
  Archive,
  Calendar,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ModuleViewKey,
  TemporalFilterPreset,
  UniversalFilterState,
  ViewMode,
} from '../types/portal';
import {
  countActiveFilters,
  DEFAULT_UNIVERSAL_FILTER,
  resolveTemporalRange,
} from '../services/universalFilterService';
import { ViewModeSwitcher } from './ViewModeSwitcher';

export interface FilterFacetsConfig {
  searchPlaceholder?: string;
  categories?: { label?: string; options: string[] };
  operationTypes?: { label?: string; options: string[] };
  paymentMethods?: { label?: string; options: string[] };
  statuses?: { label?: string; options: string[] };
  reviewStatuses?: { label?: string; options: string[] };
  establishments?: { label?: string; options: string[] };
  responsables?: { label?: string; options: string[] };
  showArchivedToggle?: boolean;
}

interface UniversalFilterBarProps {
  moduleKey: ModuleViewKey;
  filter: UniversalFilterState;
  onChange: (next: UniversalFilterState) => void;
  totalResults: number;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  facets?: FilterFacetsConfig;
  onOpenPeriodClosing?: () => void;
  onOpenArchivedPeriods?: () => void;
  hideViewSwitcher?: boolean;
}

const TEMPORAL_OPTIONS: Array<{ value: TemporalFilterPreset; label: string }> = [
  { value: 'todos', label: 'Todas las fechas' },
  { value: 'hoy', label: 'Hoy' },
  { value: 'ultimos_7', label: 'Últimos 7 días' },
  { value: 'ultimos_30', label: 'Últimos 30 días' },
  { value: 'esta_semana', label: 'Esta semana' },
  { value: 'este_mes', label: 'Este mes' },
  { value: 'mes_anterior', label: 'Mes anterior' },
  { value: 'anio_actual', label: 'Año actual' },
  { value: 'personalizado', label: 'Periodo personalizado' },
];

export const UniversalFilterBar: React.FC<UniversalFilterBarProps> = ({
  moduleKey,
  filter,
  onChange,
  totalResults,
  viewMode,
  onViewModeChange,
  facets,
  onOpenPeriodClosing,
  onOpenArchivedPeriods,
  hideViewSwitcher = false,
}) => {
  const [expanded, setExpanded] = useState(false);
  const activeCount = countActiveFilters(filter);
  const resolvedRange =
    filter.preset !== 'todos'
      ? resolveTemporalRange(filter.preset, filter.fechaInicio, filter.fechaFin)
      : null;

  const update = (patch: Partial<UniversalFilterState>) => {
    onChange({ ...filter, ...patch });
  };

  const handleReset = () => {
    onChange({ ...DEFAULT_UNIVERSAL_FILTER });
  };

  const hasAdvancedFacets = Boolean(
    facets?.categories?.options.length ||
      facets?.operationTypes?.options.length ||
      facets?.paymentMethods?.options.length ||
      facets?.statuses?.options.length ||
      facets?.reviewStatuses?.options.length ||
      facets?.establishments?.options.length ||
      facets?.responsables?.options.length ||
      facets?.showArchivedToggle !== false
  );

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-3.5 space-y-3">
      {/* Primary compact row */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[#172322]/45 dark:text-[#D9E8E2]/45 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={filter.query}
            onChange={(e) => update({ query: e.target.value })}
            placeholder={
              facets?.searchPlaceholder || 'Buscar por concepto, RFC, folio o referencia...'
            }
            className="w-full min-h-[38px] pl-9 pr-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs focus:outline-none focus:ring-2 focus:ring-[#00D9C0]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date preset */}
          <div className="inline-flex items-center gap-1.5 px-2.5 min-h-[38px] rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]">
            <Calendar className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0" />
            <select
              aria-label="Periodo de tiempo"
              value={filter.preset}
              onChange={(e) =>
                update({ preset: e.target.value as TemporalFilterPreset })
              }
              className="bg-transparent text-xs font-medium focus:outline-none"
            >
              {TEMPORAL_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-white dark:bg-[#071A19]"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {hasAdvancedFacets && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                expanded || activeCount > 0
                  ? 'border-[#00D9C0] bg-[#00D9C0]/10 text-[#0E7A5F] dark:text-[#55D6B0]'
                  : 'border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filtros</span>
              {activeCount > 0 && (
                <span className="font-mono-tabular font-bold">({activeCount})</span>
              )}
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {activeCount > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[38px] px-2.5 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium text-[#172322]/75 dark:text-[#D9E8E2]/75 hover:border-[#00D9C0] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar</span>
            </button>
          )}

          {!hideViewSwitcher && (
            <ViewModeSwitcher
              moduleKey={moduleKey}
              value={viewMode}
              onChange={onViewModeChange}
            />
          )}
        </div>
      </div>

      {/* Custom Date Range row when selected */}
      {filter.preset === 'personalizado' && (
        <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-[#D9E8E2]/70 dark:border-[#1E4440]/70 text-xs">
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[#172322]/70 dark:text-[#D9E8E2]/70">Desde:</span>
            <input
              type="date"
              value={filter.fechaInicio}
              onChange={(e) => update({ fechaInicio: e.target.value })}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] font-mono-tabular text-xs"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[#172322]/70 dark:text-[#D9E8E2]/70">Hasta:</span>
            <input
              type="date"
              value={filter.fechaFin}
              onChange={(e) => update({ fechaFin: e.target.value })}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] font-mono-tabular text-xs"
            />
          </label>
        </div>
      )}

      {/* Collapsible Advanced Facets */}
      {expanded && hasAdvancedFacets && (
        <div className="pt-2.5 border-t border-[#D9E8E2] dark:border-[#1E4440] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {facets?.categories && facets.categories.options.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {facets.categories.label || 'Categoría'}
              </label>
              <select
                value={filter.categoria}
                onChange={(e) => update({ categoria: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
              >
                <option value="">Todas</option>
                {facets.categories.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {facets?.operationTypes && facets.operationTypes.options.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {facets.operationTypes.label || 'Tipo de operación'}
              </label>
              <select
                value={filter.tipoOperacion}
                onChange={(e) => update({ tipoOperacion: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
              >
                <option value="">Todos</option>
                {facets.operationTypes.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {facets?.paymentMethods && facets.paymentMethods.options.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {facets.paymentMethods.label || 'Forma de pago'}
              </label>
              <select
                value={filter.formaPago}
                onChange={(e) => update({ formaPago: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
              >
                <option value="">Todas</option>
                {facets.paymentMethods.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {facets?.statuses && facets.statuses.options.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {facets.statuses.label || 'Estado'}
              </label>
              <select
                value={filter.estado}
                onChange={(e) => update({ estado: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
              >
                <option value="">Todos</option>
                {facets.statuses.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {facets?.reviewStatuses && facets.reviewStatuses.options.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {facets.reviewStatuses.label || 'Revisión contable'}
              </label>
              <select
                value={filter.estadoRevisionContable}
                onChange={(e) => update({ estadoRevisionContable: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
              >
                <option value="">Todos</option>
                {facets.reviewStatuses.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {facets?.establishments && facets.establishments.options.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {facets.establishments.label || 'Empresa / establecimiento'}
              </label>
              <select
                value={filter.establecimiento}
                onChange={(e) => update({ establecimiento: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
              >
                <option value="">Todos</option>
                {facets.establishments.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {facets?.responsables && facets.responsables.options.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {facets.responsables.label || 'Usuario responsable'}
              </label>
              <select
                value={filter.responsable}
                onChange={(e) => update({ responsable: e.target.value })}
                className="w-full min-h-[36px] px-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
              >
                <option value="">Todos</option>
                {facets.responsables.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          )}

          {facets?.showArchivedToggle !== false && (
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filter.includeArchived}
                  onChange={(e) => update({ includeArchived: e.target.checked })}
                  className="accent-[#00D9C0]"
                />
                <span className="font-medium text-[#172322]/85 dark:text-[#D9E8E2]/85">
                  Mostrar archivados / cerrados
                </span>
              </label>
            </div>
          )}
        </div>
      )}

      {/* Summary & Period Closing Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-tabular font-semibold text-[#071A19] dark:text-[#F2F7F5]">
            {totalResults} registro{totalResults === 1 ? '' : 's'} encontrado{totalResults === 1 ? '' : 's'}
          </span>
          {resolvedRange && (resolvedRange.startDate || resolvedRange.endDate) && (
            <span className="font-mono-tabular">
              · Rango: {resolvedRange.startDate || '…'} a {resolvedRange.endDate || '…'}
            </span>
          )}
          {filter.includeArchived && (
            <span className="text-[#8F6F36] dark:text-[#C6A66B] font-medium">
              · Incluye archivo histórico
            </span>
          )}
        </div>

        {(onOpenPeriodClosing || onOpenArchivedPeriods) && (
          <div className="flex flex-wrap items-center gap-2">
            {onOpenPeriodClosing && (
              <button
                type="button"
                onClick={onOpenPeriodClosing}
                className="min-h-[30px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] text-[#0E7A5F] dark:text-[#55D6B0] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Archive className="w-3 h-3" />
                <span>Cierre / Archivo de periodo</span>
              </button>
            )}
            {onOpenArchivedPeriods && (
              <button
                type="button"
                onClick={onOpenArchivedPeriods}
                className="min-h-[30px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] font-medium inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Ver periodos archivados</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
