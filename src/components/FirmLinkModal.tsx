import React, { useEffect, useState } from 'react';
import {
  QrCode,
  Link2,
  CheckCircle2,
  AlertCircle,
  X,
  Building2,
  Unlink,
  ShieldCheck,
  History,
} from 'lucide-react';
import type { AccountingFirmLink } from '../types/portal';
import { portalApi } from '../lib/api';
import { SemanticStatus } from './StatusText';

interface FirmLinkModalProps {
  open: boolean;
  onClose: () => void;
  currentFirm: AccountingFirmLink;
  onLinked: (firm: AccountingFirmLink) => void;
}

/**
 * Deterministic crisp SVG QR illustration representing the firm invitation token.
 */
export const InvitationQrVisual: React.FC<{ code: string }> = ({ code }) => {
  const effectiveCode = code || 'FL-INDEPENDIENTE';
  const seed = effectiveCode.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const cells: Array<{ x: number; y: number }> = [];
  for (let row = 0; row < 11; row++) {
    for (let col = 0; col < 11; col++) {
      const inFinderTL = row < 3 && col < 3;
      const inFinderTR = row < 3 && col >= 8;
      const inFinderBL = row >= 8 && col < 3;
      if (inFinderTL || inFinderTR || inFinderBL) continue;
      if ((row * 13 + col * 7 + seed) % 3 === 0) {
        cells.push({ x: col * 8 + 10, y: row * 8 + 10 });
      }
    }
  }

  return (
    <svg viewBox="0 0 108 108" className="w-28 h-28 rounded-xl bg-white p-1.5 border border-[#D9E8E2] shrink-0">
      {/* Finder patterns */}
      <rect x="8" y="8" width="24" height="24" rx="4" fill="none" stroke="#071A19" strokeWidth="3.5" />
      <rect x="15" y="15" width="10" height="10" rx="2" fill="#00D9C0" />

      <rect x="76" y="8" width="24" height="24" rx="4" fill="none" stroke="#071A19" strokeWidth="3.5" />
      <rect x="83" y="15" width="10" height="10" rx="2" fill="#071A19" />

      <rect x="8" y="76" width="24" height="24" rx="4" fill="none" stroke="#071A19" strokeWidth="3.5" />
      <rect x="15" y="83" width="10" height="10" rx="2" fill="#071A19" />

      {cells.map((c, idx) => (
        <rect key={idx} x={c.x} y={c.y} width="6" height="6" rx="1.2" fill="#102B29" />
      ))}
    </svg>
  );
};

export const FirmLinkModal: React.FC<FirmLinkModalProps> = ({
  open,
  onClose,
  currentFirm,
  onLinked,
}) => {
  const [code, setCode] = useState(currentFirm.invitationCode || '');
  const [loading, setLoading] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCode(currentFirm.invitationCode || '');
      setConfirmUnlink(false);
      setError(null);
      setSuccess(null);
    }
  }, [open, currentFirm.invitationCode]);

  if (!open) return null;

  const isLinked = currentFirm.status === 'Vinculado' && Boolean(currentFirm.firmId);

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      setLoading(true);
      const updated = await portalApi.linkFirm(code);
      onLinked(updated);
      setConfirmUnlink(false);
      setSuccess(`Vinculación confirmada con ${updated.firmName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo vincular el código.');
    } finally {
      setLoading(false);
    }
  };

  const handleUnlink = async () => {
    setError(null);
    setSuccess(null);
    try {
      setLoading(true);
      const updated = await portalApi.unlinkFirm();
      onLinked(updated);
      setConfirmUnlink(false);
      setCode('');
      setSuccess(
        'Despacho desvinculado. Tus clientes, facturas, compras, recibos, gastos y documentos permanecen intactos.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo desvincular el despacho.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440]">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-5 h-5 text-[#00D9C0]" />
            <h2 className="font-display text-lg font-bold">Vinculación con despacho contable</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Current Status Banner */}
          <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-white dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47]">
            <InvitationQrVisual code={currentFirm.invitationCode} />
            <div className="space-y-1.5 text-center sm:text-left flex-1">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  {isLinked ? 'Despacho actualmente vinculado' : 'Estado de colaboración'}
                </span>
                <SemanticStatus status={currentFirm.status} />
              </div>
              <p className="font-display font-bold text-base">
                {isLinked ? currentFirm.firmName : 'Operación independiente (sin despacho)'}
              </p>
              <p className="text-sm text-[#0E7A5F] dark:text-[#55D6B0] font-medium">
                {isLinked
                  ? `${currentFirm.accountantName} · ${currentFirm.accountantEmail}`
                  : 'Puedes administrar tu negocio libremente y vincular un despacho cuando lo necesites.'}
              </p>
              {isLinked && (
                <p className="text-xs font-mono-tabular text-[#172322]/70 dark:text-[#D9E8E2]/70">
                  Código activo: {currentFirm.invitationCode} · Vinculado {currentFirm.linkedAt}
                </p>
              )}
            </div>
          </div>

          {/* Link / Switch Firm Form */}
          <form onSubmit={handleLink} className="space-y-3">
            <label htmlFor="firm-invite-code" className="block text-sm font-semibold">
              {isLinked
                ? 'Cambiar de despacho ingresando otro código de invitación'
                : 'Ingresar código de invitación de un despacho'}
            </label>
            <div className="flex gap-2">
              <input
                id="firm-invite-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Ej. FL-DESP-4829"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] font-mono-tabular text-sm focus:outline-none focus:ring-2 focus:ring-[#00D9C0]"
              />
              <button
                type="submit"
                disabled={loading || !code.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] disabled:opacity-60 whitespace-nowrap"
              >
                {loading ? 'Verificando...' : isLinked ? 'Actualizar vínculo' : 'Vincular'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70">
              <span>Códigos disponibles:</span>
              {['FL-DESP-4829', 'FL-NORT-9012', 'FL-BAJIO-3310'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setCode(sample)}
                  className="font-mono-tabular underline hover:text-[#00D9C0]"
                >
                  {sample}
                </button>
              ))}
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-[#55D6B0]/15 border border-[#55D6B0]/40 text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0]">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{success}</span>
              </div>
            )}
          </form>

          {/* Active Permissions Summary when linked */}
          {isLinked && currentFirm.permissions && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                <span>Permisos activos del despacho (configurables en Mi Perfil)</span>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] text-[#172322]/75 dark:text-[#D9E8E2]/75">
                {currentFirm.permissions.consultarDocumentos && (
                  <span className="px-2 py-0.5 rounded bg-[#55D6B0]/12 border border-[#55D6B0]/25">
                    Consultar documentos
                  </span>
                )}
                {currentFirm.permissions.revisarOcr && (
                  <span className="px-2 py-0.5 rounded bg-[#55D6B0]/12 border border-[#55D6B0]/25">
                    Revisar OCR
                  </span>
                )}
                {currentFirm.permissions.enviarSolicitudes && (
                  <span className="px-2 py-0.5 rounded bg-[#55D6B0]/12 border border-[#55D6B0]/25">
                    Enviar solicitudes
                  </span>
                )}
                {currentFirm.permissions.consultarClientesYFacturas && (
                  <span className="px-2 py-0.5 rounded bg-[#55D6B0]/12 border border-[#55D6B0]/25">
                    Clientes y CFDI
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Safe Non-Destructive Unlink */}
          {isLinked && (
            <div className="p-3.5 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] bg-white/60 dark:bg-[#071A19]/40 space-y-2.5">
              {!confirmUnlink ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-[#172322]/75 dark:text-[#D9E8E2]/75">
                    ¿Cambiarás de contador? Puedes desvincular este despacho sin perder tus datos.
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmUnlink(true)}
                    className="min-h-[36px] px-3 rounded-xl border border-[#DC2626]/35 text-[#B91C1C] dark:text-[#F87171] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#DC2626]/10 shrink-0"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Desvincular</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                    Confirmar desvinculación segura
                  </p>
                  <p className="text-xs text-[#172322]/75 dark:text-[#D9E8E2]/75">
                    El despacho dejará de acceder a tu empresa, pero conservarás intactos tu catálogo de clientes, facturas, compras, recibos, gastos y documentos.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmUnlink(false)}
                      className="min-h-[36px] px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleUnlink}
                      className="min-h-[36px] px-3.5 rounded-xl bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B]"
                    >
                      Confirmar desvinculación
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Linkage History */}
          {currentFirm.history && currentFirm.history.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#172322]/75 dark:text-[#D9E8E2]/75">
                <History className="w-3.5 h-3.5" />
                <span>Historial de vinculaciones</span>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]">
                {currentFirm.history.slice(-3).reverse().map((ev, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-1.5 rounded-lg bg-white/80 dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47]"
                  >
                    <span className="font-mono-tabular font-semibold">{ev.date}</span> ·{' '}
                    <strong>{ev.action}</strong> ({ev.firmName}) — {ev.detail}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-start gap-2.5 text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 pt-1">
            <Building2 className="w-4 h-4 text-[#C6A66B] shrink-0 mt-0.5" />
            <p>
              Tu empresa es propietaria de su información fiscal y documental. Únicamente el despacho autorizado vigente puede consultarla.
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-sm font-medium hover:bg-white dark:hover:bg-[#071A19]/60"
            >
              <QrCode className="w-4 h-4" />
              <span>Listo</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
