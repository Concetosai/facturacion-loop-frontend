import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronRight, Loader2 } from 'lucide-react';
import type { AdnAnswerRecord } from '../types/portal.ts';
import { portalApi } from '../lib/api';
import { ADN_QUESTIONS, getNextQuestionId } from '../services/sat/adnQuestions.ts';

interface AdnFiscalQuestionnaireProps {
  assessmentId: string;
  answers: AdnAnswerRecord[];
  onComplete: () => void;
}

const BLOCK_LABELS: Record<string, string> = {
  A: 'Tu situación jurídica',
  B: 'Ingresos y actividad',
  C: 'Cómo te pagan',
  D: 'Ingresos anuales',
  E: 'Condiciones especiales',
};

export const AdnFiscalQuestionnaire: React.FC<AdnFiscalQuestionnaireProps> = ({
  assessmentId,
  answers: initialAnswers,
  onComplete,
}) => {
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [currentQuestionId, setCurrentQuestionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const map: Record<string, unknown> = {};
    for (const a of initialAnswers) map[a.questionId] = a.value;
    setAnswers(map);
    let questionId: string | null = ADN_QUESTIONS[0]?.id ?? null;
    while (questionId && map[questionId] !== undefined) {
      questionId = getNextQuestionId(questionId, map);
    }
    setCurrentQuestionId(questionId);
  }, [initialAnswers]);

  const currentQuestion = ADN_QUESTIONS.find((q) => q.id === currentQuestionId);
  const answeredCount = Object.keys(answers).length;
  const totalRelevant = ADN_QUESTIONS.filter((q) => q.showWhen?.(answers) ?? true).length;
  const progress = totalRelevant > 0 ? Math.round((answeredCount / totalRelevant) * 100) : 0;

  const isOptionSelected = useCallback((value: unknown) => {
    const current = answers[currentQuestionId ?? ''];
    if (Array.isArray(current)) return (current as unknown[]).includes(value);
    return current === value;
  }, [answers, currentQuestionId]);

  const toggleOption = useCallback((value: unknown) => {
    const current = answers[currentQuestionId ?? ''];
    if (Array.isArray(current)) {
      const next = (current as unknown[]).includes(value)
        ? (current as unknown[]).filter((v) => v !== value)
        : [...(current as unknown[]), value];
      setAnswers((prev) => ({ ...prev, [currentQuestionId ?? '']: next }));
    } else {
      setAnswers((prev) => ({ ...prev, [currentQuestionId ?? '']: value }));
    }
  }, [answers, currentQuestionId]);

  const isQuestionRequired = currentQuestion?.required ?? false;
  const hasAnswer = currentQuestionId ? answers[currentQuestionId] !== undefined : false;
  const canContinue = !isQuestionRequired || hasAnswer;

  const goBack = useCallback(() => {
    const idx = ADN_QUESTIONS.findIndex((q) => q.id === currentQuestionId);
    if (idx <= 0) return;
    const prev = ADN_QUESTIONS[idx - 1];
    if (prev.showWhen?.(answers) ?? true) setCurrentQuestionId(prev.id);
  }, [answers, currentQuestionId]);

  const handleContinue = async () => {
    if (!currentQuestion || !canContinue) return;
    const currentValue = answers[currentQuestion.id];
    setLoading(true);
    setError(null);
    try {
      await portalApi.answerAdnQuestion({ assessmentId, questionId: currentQuestion.id, value: currentValue });
    } catch {
      setError('No se pudo guardar tu respuesta. Intenta de nuevo.');
      setLoading(false);
      return;
    }
    const nextId = getNextQuestionId(currentQuestion.id, answers);
    if (!nextId) { setSubmitted(true); onComplete(); return; }
    setCurrentQuestionId(nextId);
    setLoading(false);
  };

  if (loading && !currentQuestion) {
    return (<div className="flex h-full flex-col items-center justify-center gap-3"><Loader2 className="w-8 h-8 text-[#00D9C0] animate-spin" /><p className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60">Cargando cuestionario…</p></div>);
  }
  if (submitted) {
    return (<div className="flex h-full flex-col items-center justify-center text-center p-6"><div className="w-16 h-16 rounded-full bg-[#55D6B0]/15 border border-[#55D6B0]/40 flex items-center justify-center mb-4"><CheckCircle2 className="w-8 h-8 text-[#0E7A5F] dark:text-[#55D6B0]" /></div><h3 className="font-display text-lg font-bold mb-2">¡Cuestionario completado!</h3><p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 max-w-md">Tus respuestas se han guardado. Generando tu perfil fiscal…</p><button type="button" onClick={() => setSubmitted(false)} className="mt-6 min-h-[40px] px-5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-sm font-medium text-[#0E7A5F] dark:text-[#55D6B0] hover:bg-[#D9E8E2]/40 dark:hover:bg-[#102B29]/40">Ver resultado</button></div>);
  }
  if (!currentQuestion) {
    return (<div className="flex h-full flex-col items-center justify-center text-center p-6"><p className="text-sm text-[#172322]/60 dark:text-[#D9E8E2]/60">No hay más preguntas.</p><button type="button" onClick={onComplete} className="mt-4 min-h-[40px] px-5 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0]">Ver resultado</button></div>);
  }

  const blockLabel = BLOCK_LABELS[currentQuestion.block] || currentQuestion.block;

  return (
    <div className="h-full flex flex-col">
      <div className="px-6 py-3 border-b border-[#D9E8E2] dark:border-[#1E4440] bg-[#F2F7F5] dark:bg-[#071A19]/40 shrink-0">
        <div className="flex items-center justify-between mb-2 text-xs font-semibold text-[#172322]/70 dark:text-[#D9E8E2]/70"><span>{blockLabel}</span><span>{progress}% completado</span></div>
        <div className="w-full h-2 rounded-full bg-[#D9E8E2] dark:bg-[#071A19] overflow-hidden"><div className="h-full bg-[#00D9C0] transition-all duration-300" style={{ width: `${progress}%` }} /></div>
      </div>
      <div className="flex-1 overflow-y-auto p-6 sm:p-8">
        <div className="max-w-xl mx-auto">
          <div className="p-5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-5">
            <div>
              <p className="text-xs font-semibold text-[#172322]/60 dark:text-[#D9E8E2]/60 mb-1 uppercase tracking-wider">Pregunta {ADN_QUESTIONS.findIndex((q) => q.id === currentQuestion.id) + 1} de {ADN_QUESTIONS.length}</p>
              <h3 className="font-display text-lg font-bold text-[#071A19] dark:text-[#F2F7F5] leading-snug">{currentQuestion.question}</h3>
            </div>
            {error && (<div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171]">{error}</div>)}
            <div className="space-y-2">
              {currentQuestion.options.map((opt) => {
                const selected = isOptionSelected(opt.value);
                return (<button key={opt.id} type="button" role="radio" aria-checked={selected} onClick={() => toggleOption(opt.value)} className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl border transition-colors text-left ${selected ? 'bg-[#00D9C0]/15 border-[#00D9C0] text-[#071A19] font-semibold shadow-sm' : 'bg-white dark:bg-[#071A19]/40 border-[#D9E8E2] dark:border-[#244B47] text-[#172322]/85 dark:text-[#D9E8E2]/85 hover:border-[#00D9C0]/50'}`}><span className={`flex shrink-0 items-center justify-center w-5 h-5 rounded-full ${selected ? 'bg-[#071A19] border-2 border-[#071A19]' : 'border-2 border-[#D9E8E2] dark:border-[#244B47]'}`}>{selected && (<CheckCircle2 className="w-2.5 h-2.5 text-[#00D9C0]" fill="none" stroke="currentColor" strokeWidth="3" />)}</span><div><span className="font-medium">{opt.label}</span>{opt.description && (<p className="text-[11px] text-[#172322]/50 dark:text-[#D9E8E2]/50 mt-0.5">{opt.description}</p>)}</div></button>);
              })}
            </div>
            <p className="text-[11px] text-[#172322]/50 dark:text-[#D9E8E2]/50 mt-1">Selecciona la opción que mejor describa tu situación. Puedes cambiar tu respuesta antes de continuar.</p>
          </div>
        </div>
      </div>
      <div className="px-6 py-4 border-t border-[#D9E8E2] dark:border-[#1E4440] bg-[#F2F7F5] dark:bg-[#071A19]/40 shrink-0 flex items-center justify-between gap-3">
        <button type="button" onClick={goBack} disabled={!ADN_QUESTIONS.some((q, i) => q.id === currentQuestion.id && i > 0)} className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"><ArrowLeft className="w-4 h-4 mr-2" /> Atrás</button>
        <button type="button" onClick={handleContinue} disabled={!canContinue || loading} className={`min-h-[40px] px-6 py-2 rounded-xl text-sm font-medium transition-colors ${canContinue ? 'bg-[#00D9C0] text-[#071A19] font-bold shadow-sm hover:bg-[#55D6B0] disabled:opacity-50 disabled:cursor-not-allowed' : 'border border-[#D9E8E2] dark:border-[#244B47] text-[#172322]/50 dark:text-[#D9E8E2]/50 bg-white dark:bg-[#071A19]/40 disabled:opacity-50'}`}>{loading ? (<Loader2 className="w-4 h-4 animate-spin mr-2" />) : null}{Boolean(getNextQuestionId(currentQuestion.id, answers)) ? 'Continuar' : 'Finalizar'}{Boolean(getNextQuestionId(currentQuestion.id, answers)) && (<ChevronRight className="w-4 h-4 ml-2" />)}</button>
      </div>
    </div>
  );
};
