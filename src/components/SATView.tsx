import React, { useCallback, useEffect, useState } from 'react';
import { Shield, Sparkles } from 'lucide-react';
import type { NavModuleId, SatNavModuleId } from '../types/portal';
import { portalApi } from '../lib/api';
import { AdnFiscalQuestionnaire } from './AdnFiscalQuestionnaire';
import { AdnFiscalResult } from './AdnFiscalResult';

interface SATViewProps {
  companyId: string;
  userId: string;
  firm: { firmName: string; accountantName: string; accountantRole: string };
  onRefresh: () => void;
}

const TABS: Array<{ id: SatNavModuleId; label: string }> = [
  { id: 'adn_fiscal', label: 'ADN Fiscal' },
  { id: 'regimen_fiscal', label: 'Mi Régimen' },
  { id: 'documentos_sat', label: 'Documentos SAT' },
  { id: 'obligaciones', label: 'Mis Obligaciones' },
  { id: 'guias_tramites', label: 'Guías y Trámites' },
  { id: 'avisos_contador', label: 'Avisos de mi contador' },
];

export const SATView: React.FC<SATViewProps> = ({
  companyId,
  userId,
  firm,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<SatNavModuleId>('adn_fiscal');
  const [satState, setSatState] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeAssessmentId, setActiveAssessmentId] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(false);

  useEffect(() => {
    loadSatState();
  }, [companyId]);

  const loadSatState = async () => {
    try {
      setLoading(true);
      const data = await portalApi.getSatState();
      setSatState(data);
      const latest = (data?.assessments || [])
        .slice()
        .sort((a: any, b: any) => (a.startedAt || '').localeCompare(b.startedAt || ''))
        .pop();
      setActiveAssessmentId(latest?.id ?? null);
      setShowResult(latest?.status === 'completado');
    } catch (err) {
      setError('No se pudo cargar el módulo SAT. Intenta de nuevo.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleStartAdn = async () => {
    try {
      const data = await portalApi.startAdnAssessment();
      const refreshedState = await portalApi.getSatState();
      const assessment = refreshedState.assessments?.find(
        (item: any) => item.id === data.assessmentId,
      );
      if (!assessment) throw new Error('La evaluación creada no apareció en el estado SAT.');
      setSatState(refreshedState);
      setActiveAssessmentId(assessment.id);
      setShowResult(false);
    } catch (err) {
      setError('No se pudo iniciar el cuestionario ADN Fiscal.');
      console.error(err);
    }
  };

  const handleResetAdn = async () => {
    try {
      await portalApi.resetAdnAssessment();
      setActiveAssessmentId(null);
      setShowResult(false);
      await loadSatState();
    } catch (err) {
      setError('No se pudo reiniciar el cuestionario.');
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-[#172322]/60 dark:text-[#D9E8E2]/60">Cargando SAT — Mi Guía Fiscal…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center">
        <div className="p-4 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171] inline-block">
          {error}
        </div>
        <button
          type="button"
          onClick={loadSatState}
          className="mt-4 text-xs text-[#0E7A5F] dark:text-[#55D6B0] underline font-semibold hover:opacity-80"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const assessments = satState?.assessments || [];
  const latestAssessment = assessments.find((a: any) => a.id === activeAssessmentId);
  const completedResult = latestAssessment?.status === 'completado' ? latestAssessment.result : null;

  return (
    <div className="h-full flex flex-col">
      {/* Encabezado */}
      <div className="px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440] bg-[#F2F7F5] dark:bg-[#071A19]/40 shrink-0">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0" />
          <h2 className="font-display text-lg font-bold">SAT — Mi Guía Fiscal</h2>
        </div>
        <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
          Entiende tu situación fiscal, conoce tus obligaciones y mantén organizada tu información.
        </p>
      </div>

      {/* Pestañas internas */}
      <div className="flex gap-1 px-6 py-2 overflow-x-auto shrink-0 border-b border-[#D9E8E2] dark:border-[#1E4440] bg-[#F2F7F5] dark:bg-[#071A19]/40 scrollbar-hide">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id as SatNavModuleId);
              if (tab.id === 'adn_fiscal') setShowResult(false);
            }}
            className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors shrink-0 whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-[#00D9C0] text-[#071A19] font-bold shadow-sm'
                : 'text-[#172322]/60 dark:text-[#D9E8E2]/60 hover:bg-[#D9E8E2]/40 dark:hover:bg-[#102B29]/40'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Contenido */}
      <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
        {activeTab === 'adn_fiscal' && (
          <section>
            {showResult && completedResult ? (
              <AdnFiscalResult result={completedResult} onRestart={handleResetAdn} />
            ) : (
              <>
                <div className="p-5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#00D9C0] shrink-0" />
                    <h3 className="font-display text-lg font-bold">Descubre tu ADN Fiscal</h3>
                  </div>
                  <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70">
                    Contesta algunas preguntas sobre tu actividad y descubre qué perfiles fiscales
                    podrían corresponder a tu situación.
                  </p>
                  {latestAssessment && latestAssessment.status === 'en_progreso' && (
                    <div className="flex items-center justify-between p-3 rounded-lg bg-[#55D6B0]/10 border border-[#55D6B0]/30 text-xs">
                      <span className="text-[#0E7A5F] dark:text-[#55D6B0] font-medium">
                        Tienes un cuestionario en progreso. Continúa donde lo dejaste.
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowResult(false)}
                        className="underline font-semibold hover:opacity-80"
                      >
                        Continuar cuestionario
                      </button>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      onClick={handleStartAdn}
                      disabled={!!latestAssessment && latestAssessment.status === 'en_progreso'}
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Iniciar cuestionario</span>
                    </button>
                    {latestAssessment && latestAssessment.status === 'completado' && !showResult && (
                      <button
                        type="button"
                        onClick={() => setShowResult(true)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-sm font-medium text-[#0E7A5F] dark:text-[#55D6B0] hover:bg-[#D9E8E2]/40 dark:hover:bg-[#102B29]/40"
                      >
                        Ver resultado
                      </button>
                    )}
                  </div>
                </div>

                {latestAssessment && latestAssessment.status === 'en_progreso' && (
                  <AdnFiscalQuestionnaire
                    assessmentId={latestAssessment.id}
                    answers={latestAssessment.answers || []}
                    onComplete={() => {
                      setShowResult(true);
                      onRefresh();
                    }}
                  />
                )}
              </>
            )}
          </section>
        )}

        {activeTab === 'regimen_fiscal' && (
          <section>
            <div className="p-5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
              <h3 className="font-display text-lg font-bold mb-3">Mi Régimen Registrado</h3>
              <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70">
                Tu empresa está registrada bajo el régimen: <strong>Consulta tu Constancia de Situación Fiscal</strong>.{' '}
                <span className="text-[#0E7A5F] dark:text-[#55D6B0] font-semibold">
                  Compara este régimen con el resultado de tu ADN Fiscal.
                </span>
              </p>
            </div>
          </section>
        )}

        {activeTab === 'documentos_sat' && (
          <section>
            <div className="p-5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
              <h3 className="font-display text-lg font-bold mb-3">Documentos SAT</h3>
              <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70">
                Consulta y descarga los documentos fiscales enviados por tu contador y los relacionados con el SAT.
              </p>
              <div className="mt-4 text-xs text-[#172322]/50 dark:text-[#D9E8E2]/50">
                Próximamente: bandeja documental del contador dentro de SAT — Mi Guía Fiscal.
              </div>
            </div>
          </section>
        )}

        {activeTab === 'obligaciones' && (
          <section>
            <div className="p-5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
              <h3 className="font-display text-lg font-bold mb-3">Mis Obligaciones</h3>
              <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70">
                Aquí encontrarás un resumen de tus obligaciones fiscales según tu régimen identificado.
              </p>
            </div>
          </section>
        )}

        {activeTab === 'guias_tramites' && (
          <section>
            <div className="p-5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
              <h3 className="font-display text-lg font-bold mb-3">Guías y Trámites</h3>
              <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70">
                Busca trámites del SAT y consulta guías paso a paso validadas por tu despacho contable.
              </p>
            </div>
          </section>
        )}

        {activeTab === 'avisos_contador' && (
          <section>
            <div className="p-5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]">
              <h3 className="font-display text-lg font-bold mb-3">Avisos de mi contador</h3>
              <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70">
                Comunicados y requerimientos de {firm.accountantName} ({firm.accountantRole}).
              </p>
              <div className="mt-4 space-y-2">
                {satState?.notifications?.slice(0, 5).map((n: any) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#071A19] text-xs"
                  >
                    <p className="font-semibold">{n.titulo}</p>
                    <p className="text-[11px] text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-1">{n.mensaje}</p>
                    <p className="text-[10px] text-[#172322]/50 dark:text-[#D9E8E2]/50 mt-1">{n.fecha}</p>
                  </div>
                ))}
                {satState?.notifications?.length === 0 && (
                  <p className="text-xs text-[#172322]/50 dark:text-[#D9E8E2]/50 mt-2">
                    No hay avisos pendientes de tu contador.
                  </p>
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );


};
