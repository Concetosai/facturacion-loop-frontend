import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Loader2, Search, X } from 'lucide-react';
import type { GlobalSearchResponse, GlobalSearchResultItem } from '../types/portal';
import { portalApi } from '../lib/api';
import { formatCurrencyMXN } from '../lib/formatters';

interface GlobalSearchProps {
  onSelectResult: (item: GlobalSearchResultItem) => void;
  companyId: string;
  mobileModalOpen?: boolean;
  onCloseMobileModal?: () => void;
}

function HighlightedText({
  text,
  terms,
}: {
  text: string;
  terms: string[];
}) {
  if (!terms || terms.length === 0 || !text) return <>{text}</>;
  const escaped = terms
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return <>{text}</>;

  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, idx) =>
        regex.test(part) ? (
          <mark
            key={idx}
            className="bg-[#00D9C0]/30 text-[#071A19] dark:text-[#F2F7F5] rounded px-0.5 font-semibold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export const GlobalSearch: React.FC<GlobalSearchProps> = ({
  onSelectResult,
  companyId,
  mobileModalOpen = false,
  onCloseMobileModal,
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'results' | 'empty' | 'error'>('idle');
  const [response, setResponse] = useState<GlobalSearchResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut Ctrl+K / Cmd+K
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
        onCloseMobileModal?.();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCloseMobileModal]);

  // Close desktop dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced instant predictive search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setStatus('idle');
      setResponse(null);
      return;
    }

    let cancelled = false;
    setStatus('loading');
    setErrorMsg(null);

    const timer = setTimeout(async () => {
      try {
        const res = await portalApi.globalSearch(trimmed, true);
        if (cancelled) return;
        setResponse(res);
        setStatus(res.totalMatches > 0 ? 'results' : 'empty');
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Error al consultar el buscador.');
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, companyId]);

  const handleChoose = (item: GlobalSearchResultItem) => {
    setOpen(false);
    setQuery('');
    onCloseMobileModal?.();
    onSelectResult(item);
  };

  const renderDropdownContent = () => (
    <div className="space-y-2">
      {response && response.intent.labels.length > 0 && (
        <div className="px-3 pt-2 pb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#0E7A5F] dark:text-[#55D6B0]">
          <span className="font-semibold">Interpretación:</span>
          {response.intent.labels.map((lbl) => (
            <span
              key={lbl}
              className="px-2 py-0.5 rounded-md bg-[#00D9C0]/14 font-mono-tabular font-medium"
            >
              {lbl}
            </span>
          ))}
        </div>
      )}

      {status === 'loading' && (
        <div className="p-5 flex items-center justify-center gap-2 text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70">
          <Loader2 className="w-4 h-4 animate-spin text-[#00D9C0]" />
          <span>Buscando en facturas, compras, gastos, documentos y clientes…</span>
        </div>
      )}

      {status === 'error' && (
        <div className="p-4 flex items-center gap-2 text-xs text-[#B91C1C] dark:text-[#F87171]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg || 'Error de búsqueda.'}</span>
        </div>
      )}

      {status === 'empty' && (
        <div className="p-5 text-center text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 space-y-1">
          <p className="font-semibold">Sin resultados para “{query.trim()}”</p>
          <p>
            Prueba buscar por concepto, RFC, folio, establecimiento, mes o importe (ej. “gasolina noviembre” o “compras mayores a 5000”).
          </p>
        </div>
      )}

      {status === 'results' && response && (
        <div className="max-h-[420px] overflow-y-auto divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {response.groups.map((grp) => (
            <div key={grp.key} className="py-1.5">
              <div className="px-3.5 py-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#172322]/55 dark:text-[#D9E8E2]/55">
                <span>{grp.label}</span>
                <span className="font-mono-tabular">{grp.items.length}</span>
              </div>
              {grp.items.map((item) => (
                <button
                  key={`${item.group}_${item.id}`}
                  type="button"
                  onClick={() => handleChoose(item)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#F2F7F5] dark:hover:bg-[#071A19]/75 transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-semibold truncate">
                      <HighlightedText text={item.title} terms={item.matchedTerms} />
                    </p>
                    <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate">
                      <HighlightedText text={item.subtitle} terms={item.matchedTerms} />
                      {item.folioOrRef ? ` · ${item.folioOrRef}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-0.5">
                    {item.amount !== undefined && (
                      <p className="text-xs font-mono-tabular font-bold">
                        {formatCurrencyMXN(item.amount)}
                      </p>
                    )}
                    <p className="text-[10px] font-mono-tabular text-[#172322]/60 dark:text-[#D9E8E2]/60 flex items-center justify-end gap-1">
                      {item.date && <span>{item.date}</span>}
                      {item.status && <span>· {item.status}</span>}
                      <ArrowRight className="w-3 h-3 text-[#00D9C0]" />
                    </p>
                  </div>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // Mobile modal overlay
  if (mobileModalOpen) {
    return (
      <div className="lg:hidden fixed inset-0 z-50 bg-[#071A19]/80 backdrop-blur-sm p-4 flex flex-col">
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] shadow-2xl overflow-hidden">
          <div className="p-3 border-b border-[#D9E8E2] dark:border-[#1E4440] flex items-center gap-2">
            <Search className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0" />
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar facturas, gastos, tickets, clientes..."
              className="flex-1 bg-transparent text-sm focus:outline-none"
            />
            <button
              type="button"
              onClick={onCloseMobileModal}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl"
              aria-label="Cerrar buscador"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {query.trim().length < 2 ? (
            <div className="p-4 text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 space-y-1">
              <p className="font-semibold">Búsqueda rápida inteligente</p>
              <p>Ejemplos: “gasolina noviembre”, “ticket 8542”, “compras mayores a 5000”, “recibo de teléfono”.</p>
            </div>
          ) : (
            renderDropdownContent()
          )}
        </div>
      </div>
    );
  }

  // Desktop inline header search
  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative">
        <Search className="w-4 h-4 text-[#172322]/45 dark:text-[#D9E8E2]/45 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Buscar facturas, gastos, tickets, clientes… (Ctrl+K)"
          className="w-full min-h-[38px] pl-9 pr-8 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-xs focus:outline-none focus:ring-2 focus:ring-[#00D9C0]"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setStatus('idle');
            }}
            aria-label="Limpiar búsqueda"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#172322]/50 dark:text-[#D9E8E2]/50 hover:text-[#071A19] dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && query.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-11 z-50 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] shadow-2xl overflow-hidden">
          {renderDropdownContent()}
        </div>
      )}
    </div>
  );
};
