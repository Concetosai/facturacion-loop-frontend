import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import type { PortalDocument } from '../types/portal';
import { portalApi } from '../lib/api';

interface ModuleSuggestionsBannerProps {
  targetModule: 'compras' | 'gastos' | 'facturas' | 'recibos';
  documents: PortalDocument[];
  actorName: string;
  onApplied: () => Promise<void>;
}

export const ModuleSuggestionsBanner: React.FC<ModuleSuggestionsBannerProps> = ({
  targetModule,
  documents,
  actorName,
  onApplied,
}) => {
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appliedLabel, setAppliedLabel] = useState<string | null>(null);

  const pendingSuggestions = useMemo(() => {
    return documents.flatMap((doc) => {
      if (!doc.extraction?.assistant?.moduleSuggestions) return [];
      const alreadyIntegrated = doc.integratedRecords?.some(
        (r) => r.module === targetModule
      );
      if (alreadyIntegrated) return [];
      const matching = doc.extraction.assistant.moduleSuggestions.find(
        (s) => s.targetModule === targetModule && !s.appliedRecordId
      );
      if (!matching) return [];
      return [{ doc, suggestion: matching }];
    });
  }, [documents, targetModule]);

  if (pendingSuggestions.length === 0 && !appliedLabel) return null;

  const handleApply = async (doc: PortalDocument, suggestionIndexCategory?: PortalDocument['extraction']) => {
    setError(null);
    setAppliedLabel(null);
    try {
      setApplyingId(doc.id);
      const res = await portalApi.integrateDocumentIntoModule(doc.id, {
        targetModule,
        actor: actorName,
        expenseCategory: suggestionIndexCategory?.assistant?.suggestedExpenseCategory,
      });
      setAppliedLabel(res.label);
      await onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo aplicar la sugerencia.');
    } finally {
      setApplyingId(null);
    }
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#00D9C0]/40 p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0]">
        <Sparkles className="w-4 h-4 shrink-0" />
        <span>
          Sugerencias del Asistente Documental ({pendingSuggestions.length} pendiente{pendingSuggestions.length === 1 ? '' : 's'} de autorizar)
        </span>
      </div>

      {appliedLabel && (
        <div className="flex items-center gap-2 text-xs text-[#0E7A5F] dark:text-[#55D6B0] font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Registro creado bajo tu autorización: {appliedLabel}</span>
        </div>
      )}

      {error && (
        <p className="text-xs text-[#B91C1C] dark:text-[#F87171]">{error}</p>
      )}

      <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
        {pendingSuggestions.slice(0, 3).map(({ doc, suggestion }) => (
          <div
            key={doc.id}
            className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="min-w-0 text-xs">
              <p className="font-semibold truncate">
                {doc.nombreArchivo} · {doc.extraction?.recognizedType}
              </p>
              <p className="text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
                {suggestion.reason}
              </p>
            </div>
            <button
              type="button"
              disabled={applyingId === doc.id}
              onClick={() => handleApply(doc, doc.extraction)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <span>{applyingId === doc.id ? 'Integrando...' : 'Autorizar y registrar'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
