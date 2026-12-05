import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  LayoutList,
  Table2,
} from 'lucide-react';
import type { ModuleViewKey, ViewMode } from '../types/portal';
import { portalApi } from '../lib/api';

interface ViewModeSwitcherProps {
  moduleKey: ModuleViewKey;
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
}

export const ViewModeSwitcher: React.FC<ViewModeSwitcherProps> = ({
  moduleKey,
  value,
  onChange,
}) => {
  const handleSelect = (mode: ViewMode) => {
    if (mode === value) return;
    onChange(mode);
    portalApi.setViewMode(moduleKey, mode).catch(() => {});
  };

  return (
    <div
      role="group"
      aria-label="Cambiar vista entre lista y tabla"
      className="inline-flex items-center rounded-xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] p-0.5 shrink-0"
    >
      <button
        type="button"
        onClick={() => handleSelect('lista')}
        aria-pressed={value === 'lista'}
        className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
          value === 'lista'
            ? 'bg-[#102B29] text-[#F2F7F5] dark:bg-[#00D9C0] dark:text-[#071A19]'
            : 'text-[#172322]/75 dark:text-[#D9E8E2]/75 hover:text-[#071A19] dark:hover:text-white'
        }`}
      >
        <LayoutList className="w-3.5 h-3.5" />
        <span>Lista</span>
      </button>
      <button
        type="button"
        onClick={() => handleSelect('tabla')}
        aria-pressed={value === 'tabla'}
        className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
          value === 'tabla'
            ? 'bg-[#102B29] text-[#F2F7F5] dark:bg-[#00D9C0] dark:text-[#071A19]'
            : 'text-[#172322]/75 dark:text-[#D9E8E2]/75 hover:text-[#071A19] dark:hover:text-white'
        }`}
      >
        <Table2 className="w-3.5 h-3.5" />
        <span>Tabla</span>
      </button>
    </div>
  );
};

export interface TableColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  sortable?: boolean;
  defaultHidden?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

interface ConfigurableTableProps<T> {
  moduleKey: string;
  rows: T[];
  rowKey: (row: T) => string;
  columns: TableColumn<T>[];
  defaultSortKey?: string;
  defaultSortDir?: 'asc' | 'desc';
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  renderActions?: (row: T) => React.ReactNode;
  renderMobileCard?: (row: T) => React.ReactNode;
}

const COL_STORAGE_PREFIX = 'fl_table_cols_v1_';

export function ConfigurableTable<T>({
  moduleKey,
  rows,
  rowKey,
  columns,
  defaultSortKey,
  defaultSortDir = 'desc',
  emptyMessage = 'No hay registros que coincidan con los filtros actuales.',
  onRowClick,
  renderActions,
  renderMobileCard,
}: ConfigurableTableProps<T>) {
  const [sortKey, setSortKey] = useState<string>(defaultSortKey || '');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [colMenuOpen, setColMenuOpen] = useState(false);

  const [hiddenCols, setHiddenCols] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(`${COL_STORAGE_PREFIX}${moduleKey}`);
      if (saved) return JSON.parse(saved) as string[];
    } catch {
      // ignore
    }
    return columns.filter((c) => c.defaultHidden).map((c) => c.key);
  });

  useEffect(() => {
    setPage(1);
  }, [rows.length, pageSize]);

  const toggleColumn = (key: string) => {
    setHiddenCols((prev) => {
      const next = prev.includes(key)
        ? prev.filter((k) => k !== key)
        : prev.length < columns.length - 1
        ? [...prev, key]
        : prev;
      try {
        localStorage.setItem(`${COL_STORAGE_PREFIX}${moduleKey}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenCols.includes(c.key)),
    [columns, hiddenCols]
  );

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    const getVal = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = getVal(a);
      const vb = getVal(b);
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb), 'es-MX');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-8 text-center text-sm text-[#172322]/65 dark:text-[#D9E8E2]/65">
        {emptyMessage}
      </div>
    );
  }

  const startIdx = (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, sortedRows.length);

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] overflow-hidden">
      {/* Table utility bar */}
      <div className="px-4 py-2.5 border-b border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-between gap-3 text-xs">
        <span className="font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65">
          Mostrando {startIdx}–{endIdx} de {sortedRows.length}
        </span>

        <div className="flex items-center gap-2 relative">
          <select
            aria-label="Filas por página"
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="min-h-[32px] px-2 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs font-mono-tabular"
          >
            <option value={10}>10 / pág</option>
            <option value={25}>25 / pág</option>
            <option value={50}>50 / pág</option>
          </select>

          <button
            type="button"
            onClick={() => setColMenuOpen((v) => !v)}
            className="min-h-[32px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
          >
            <Columns3 className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <span>Columnas</span>
          </button>

          {colMenuOpen && (
            <div className="absolute right-0 top-10 z-30 w-56 rounded-xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] shadow-xl p-2 space-y-1">
              <div className="px-2 py-1 flex items-center justify-between border-b border-[#D9E8E2] dark:border-[#1E4440]">
                <span className="text-[11px] font-semibold">Columnas visibles</span>
                <button
                  type="button"
                  onClick={() => setColMenuOpen(false)}
                  className="text-[11px] text-[#0E7A5F] dark:text-[#55D6B0] hover:underline"
                >
                  Listo
                </button>
              </div>
              {columns.map((col) => {
                const checked = !hiddenCols.includes(col.key);
                return (
                  <label
                    key={col.key}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#F2F7F5] dark:hover:bg-[#071A19]/60 cursor-pointer text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleColumn(col.key)}
                      className="accent-[#00D9C0]"
                    />
                    <span className="truncate">{col.label}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Mobile card fallback */}
      {renderMobileCard && (
        <div className="md:hidden divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {pagedRows.map((row) => (
            <div key={rowKey(row)} className="p-4">
              {renderMobileCard(row)}
            </div>
          ))}
        </div>
      )}

      {/* Desktop / Tablet horizontal table */}
      <div className={`${renderMobileCard ? 'hidden md:block' : 'block'} overflow-x-auto`}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#D9E8E2] dark:border-[#1E4440] bg-[#F2F7F5]/75 dark:bg-[#071A19]/50 text-[11px] font-semibold text-[#172322]/70 dark:text-[#D9E8E2]/70">
              {visibleColumns.map((col) => (
                <th
                  key={col.key}
                  className={`py-3 px-4 whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.sortable && col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className={`inline-flex items-center gap-1 hover:text-[#071A19] dark:hover:text-white ${
                        col.align === 'right' ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{col.label}</span>
                      {sortKey === col.key ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="w-3 h-3 text-[#00D9C0]" />
                        ) : (
                          <ArrowDown className="w-3 h-3 text-[#00D9C0]" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-45" />
                      )}
                    </button>
                  ) : (
                    <span>{col.label}</span>
                  )}
                </th>
              ))}
              {renderActions && (
                <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440] text-sm">
            {pagedRows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={`${
                  onRowClick ? 'cursor-pointer' : ''
                } hover:bg-[#F2F7F5]/65 dark:hover:bg-[#071A19]/45 transition-colors`}
              >
                {visibleColumns.map((col) => (
                  <td
                    key={col.key}
                    className={`py-3 px-4 align-middle ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {col.render(row)}
                  </td>
                ))}
                {renderActions && (
                  <td
                    className="py-3 px-4 align-middle text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderActions(row)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="px-4 py-2.5 border-t border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-between text-xs">
          <span className="font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65">
            Página {safePage} de {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[32px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] inline-flex items-center gap-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[32px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] inline-flex items-center gap-1 disabled:opacity-40"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
