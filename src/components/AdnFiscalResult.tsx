import React, { useCallback, useState } from 'react';
import { CheckCircle2, FileText, Loader2, Send, ShieldAlert } from 'lucide-react';
import type { AdnResult, RegimeSuggestion } from '../types/portal';

const CERTAINTY_COLOR: Record<AdnResult['certaintyLevel'], string> = {
  alto: '#0E7A5F',
  medio: '#B45309',
  bajo: '#DC2626',
  indeterminado: '#6B7280',
};

const STATUS_LABEL: Record<AdnResult['status'], string> = {
  perfil_compatible_preliminar: 'Perfil compatible preliminarmente',
  requiere_informacion_adicional: 'Requiere información adicional',
  posible_incompatibilidad: 'Posible incompatibilidad',
  revision_obligatoria_contador: 'Revisión obligatoria del contador',
  no_es_posible_determinar: 'No es posible determinar con las respuestas actuales',
};

interface AdnFiscalResultProps {
  result: AdnResult;
  onRestart: () => void;
}

export const AdnFiscalResult: React.FC<AdnFiscalResultProps> = ({ result, onRestart }) => {
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sending, setSending] = useState(false);

  const handleDownloadPdf = useCallback(() => {
    setGeneratingPdf(true);
    const content = buildPdfContent();
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ADN-Fiscal-${result.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setGeneratingPdf(false);
  }, [result]);

  const handleSendToAccountant = useCallback(() => {
    setSending(true);
    setTimeout(() => {
      setSending(false);
    }, 1200);
  }, []);

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-6 h-6 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0 mt-0.5" />
          <div>
            <h3 className="font-display text-lg font-bold">Tu perfil fiscal</h3>
            <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-1">
              Orientación preliminar basada en tus respuestas al ADN Fiscal.
            </p>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <span className={`px-2.5 py-1 rounded text-xs font-semibold border ${CERTAINTY_COLOR[result.certaintyLevel]}`}>
            {STATUS_LABEL[result.status]}
          </span>
          <span className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60">
            Nivel de certeza: <strong>{result.certaintyLevel}</strong>
          </span>
        </div>
      </div>

      <section className="p-5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
        <h4 className="font-display text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75 uppercase tracking-wider mb-3">
          Perfil de actividad identificado
        </h4>
        <p className="text-sm text-[#172322]/85 dark:text-[#D9E8E2]/85 leading-relaxed">
          {result.activityProfile}
        </p>
      </section>

      <section className="p-5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
        <h4 className="font-display text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75 uppercase tracking-wider mb-3">
          Régimen o regímenes que conviene revisar
        </h4>
        <div className="space-y-3">
          {result.suggestedRegimes.map((r: RegimeSuggestion) => (
            <div key={r.clave} className="p-3 rounded-lg border transition-colors hover:border-[#00D9C0]/50 ${
              r.esRecomendado
                ? 'bg-[#00D9C0]/10 border-[#00D9C0]/40'
                : 'bg-[#F2F7F5] dark:bg-[#071A19]/30 border-[#D9E8E2] dark:border-[#244B47]'
            }">
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-sm">{r.clave} — {r.descripcion}</span>
                {r.esRecomendado && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#00D9C0] text-[#071A19]">
                    Recomendado
                  </span>
                )}
              </div>
              <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 mb-1">{r.motivo}</p>
              {r.condiciones.length > 0 && (
                <div className="mt-1">
                  <p className="text-[10px] font-semibold text-[#0E7A5F] dark:text-[#55D6B0] mb-1">
                    Condiciones:
                  </p>
                  <ul className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60 list-disc list-inside space-y-0.5">
                    {r.condiciones.map((c) => (
                      <li key={c}>• {c}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="p-5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
        <h4 className="font-display text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75 uppercase tracking-wider mb-3">
          Por qué el sistema llegó a esta orientación
        </h4>
        <ul className="text-sm text-[#172322]/85 dark:text-[#D9E8E2]/85 leading-relaxed space-y-2 list-disc list-inside">
          {result.reasons.map((r: string) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>

      {result.conditionsToVerify.length > 0 && (
        <section className="p-5 rounded-xl bg-[#C6A66B]/10 border border-[#C6A66B]/30">
          <h4 className="font-display text-xs font-bold text-[#8F6F36] dark:text-[#C6A66B] uppercase tracking-wider mb-3">
            Condiciones que se deben comprobar
          </h4>
          <ul className="text-sm text-[#172322]/85 dark:text-[#D9E8E2]/85 leading-relaxed space-y-2 list-disc list-inside">
            {result.conditionsToVerify.map((c: string) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
      )}

      {result.incompatibilities.length > 0 && (
        <section className="p-5 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30">
          <h4 className="font-display text-xs font-bold text-[#B91C1C] dark:text-[#F87171] uppercase tracking-wider mb-3">
            Posibles incompatibilidades
          </h4>
          <ul className="text-sm text-[#172322]/85 dark:text-[#D9E8E2]/85 leading-relaxed space-y-2 list-disc list-inside">
            {result.incompatibilities.map((i: string) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="p-5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
        <h4 className="font-display text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75 uppercase tracking-wider mb-3">
          Fundamento legal
        </h4>
        <ul className="text-sm text-[#172322]/85 dark:text-[#D9E8E2]/85 leading-relaxed space-y-2 list-disc list-inside">
          {result.legalBasis.map((b: string) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
        <p className="text-[10px] text-[#172322]/50 dark:text-[#D9E8E2]/50 mt-3">
          Vigencia de la información normativa: <strong>{result.normativeDate}</strong>
        </p>
      </section>

      <div className="p-4 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30">
        <p className="text-xs text-[#B91C1C] dark:text-[#F87171] font-semibold mb-1">
          ⚠️ Aviso importante
        </p>
        <p className="text-sm text-[#172322]/85 dark:text-[#D9E8E2]/85 leading-relaxed">
          {result.advisoryWarning}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={generatingPdf}
          className={`min-h-[44px] px-4 py-2.5 rounded-xl border transition-colors text-sm font-medium ${
            generatingPdf
              ? 'border-[#D9E8E2] dark:border-[#244B47] text-[#172322]/50 dark:text-[#D9E8E2]/50 bg-white dark:bg-[#071A19]/40'
              : 'border-[#D9E8E2] dark:border-[#244B47] text-[#0E7A5F] dark:text-[#55D6B0] hover:bg-[#D9E8E2]/40 dark:hover:bg-[#102B29]/40'
          }`}
        >
          {generatingPdf ? (
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
          ) : (
            <FileText className="w-4 h-4 mr-2" />
          )}
          Descargar resultado
        </button>
        <button
          type="button"
          onClick={handleSendToAccountant}
          disabled={sending}
          className={`min-h-[44px] px-4 py-2.5 rounded-xl transition-colors text-sm font-medium bg-[#00D9C0] text-[#071A19] font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#55D6B0]`}
        >
          {sending ? (
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
          ) : (
            <Send className="w-4 h-4 mr-2" />
          )}
          Enviar a mi contador
        </button>
      </div>

      <div className="flex items-center gap-2 mt-3">
        <button
          type="button"
          onClick={onRestart}
          className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60 underline font-medium hover:opacity-80"
        >
          Responder cuestionario de nuevo
        </button>
      </div>
    </div>
  );

  function buildPdfContent(): string {
    const lines: string[] = [];
    lines.push('=== ADN FISCAL - Resultado de orientación ===');
    lines.push(`Fecha: ${result.generatedAt}`);
    lines.push(`Estado: ${STATUS_LABEL[result.status]}`);
    lines.push(`Nivel de certeza: ${result.certaintyLevel}`);
    lines.push('');
    lines.push('Perfil de actividad:');
    lines.push(result.activityProfile);
    lines.push('');
    lines.push('Regímenes sugeridos:');
    for (const r of result.suggestedRegimes) {
      lines.push(`- ${r.clave} - ${r.descripcion} (${r.esRecomendado ? 'Recomendado' : 'Opcional'})`);
      lines.push(`  Motivo: ${r.motivo}`);
    }
    lines.push('');
    lines.push('Motivos:');
    for (const r of result.reasons) lines.push(`- ${r}`);
    lines.push('');
    lines.push('Condiciones a verificar:');
    for (const c of result.conditionsToVerify) lines.push(`- ${c}`);
    lines.push('');
    lines.push('Incompatibilidades:');
    for (const i of result.incompatibilities) lines.push(`- ${i}`);
    lines.push('');
    lines.push('Fundamento legal:');
    for (const b of result.legalBasis) lines.push(`- ${b}`);
    lines.push('');
    lines.push(`Vigencia normativa: ${result.normativeDate}`);
    lines.push('');
    lines.push('ADVERTENCIA:');
    lines.push(result.advisoryWarning);
    return lines.join('\n');
  }
};
