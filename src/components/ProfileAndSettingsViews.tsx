import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  KeyRound,
  MonitorSmartphone,
  QrCode,
  Save,
  Shield,
  SunMoon,
  AlertCircle,
  Users,
  UserPlus,
  Lock,
  History,
} from 'lucide-react';
import type {
  CollaboratorUser,
  FirmPermissions,
  PortalStateResponse,
} from '../types/portal';
import { portalApi } from '../lib/api';
import {
  SAT_REGIMENES_FISCALES,
  validateClientFiscalData,
} from '../lib/fiscalValidation';
import { BrandLogo } from './BrandLogo';
import { InvitationQrVisual } from './FirmLinkModal';
import { SemanticStatus } from './StatusText';

/* ============================================================================
 * 11. MI PERFIL Y EMPRESA
 * ==========================================================================*/
interface ProfileViewProps {
  state: PortalStateResponse;
  onRefresh: () => Promise<void>;
  onOpenFirmModal: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  state,
  onRefresh,
  onOpenFirmModal,
}) => {
  const [name, setName] = useState(state.user.name);
  const [email, setEmail] = useState(state.user.email);
  const [phone, setPhone] = useState(state.user.phone);
  const [tipoPersona, setTipoPersona] = useState<'Persona Moral' | 'Persona Física'>(
    state.company.tipoPersona || 'Persona Moral'
  );
  const [razonSocial, setRazonSocial] = useState(state.company.razonSocial);
  const [nombreComercial, setNombreComercial] = useState(state.company.nombreComercial);
  const [rfc, setRfc] = useState(state.company.rfc);
  const [regimenFiscal, setRegimenFiscal] = useState(state.company.regimenFiscal);
  const [codigoPostal, setCodigoPostal] = useState(state.company.codigoPostal);
  const [domicilioFiscal, setDomicilioFiscal] = useState(state.company.domicilioFiscal);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [fiscalError, setFiscalError] = useState<string | null>(null);

  const companyValidation = useMemo(
    () =>
      validateClientFiscalData({
        tipoPersona: tipoPersona === 'Persona Moral' ? 'Moral' : 'Física',
        nombreRazonSocial: razonSocial,
        rfc,
        regimenFiscal,
        codigoPostalFiscal: codigoPostal,
        esReceptorFiscal: true,
      }),
    [tipoPersona, razonSocial, rfc, regimenFiscal, codigoPostal]
  );

  const isFirmLinked = state.firm.status === 'Vinculado' && Boolean(state.firm.firmId);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    setFiscalError(null);
    if (companyValidation.errors.length > 0) {
      setFiscalError(companyValidation.errors[0]);
      return;
    }
    setSaving(true);
    try {
      await portalApi.updateProfile({
        user: { name, email, phone },
        company: {
          tipoPersona,
          razonSocial,
          nombreComercial,
          rfc,
          regimenFiscal,
          codigoPostal,
          domicilioFiscal,
        },
      });
      await onRefresh();
      setSavedMsg('Información personal y datos fiscales de la empresa actualizados.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFirmPermission = async (key: keyof FirmPermissions, value: boolean) => {
    await portalApi.updateFirmPermissions({ [key]: value });
    await onRefresh();
  };

  const permissions = state.firm.permissions || {
    consultarDocumentos: true,
    revisarOcr: true,
    enviarSolicitudes: true,
    realizarObservaciones: true,
    consultarClientesYFacturas: true,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Mi Perfil y Empresa</h1>
        <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
          Administra tus datos personales, identidad fiscal CFDI 4.0 de la empresa y permisos de acceso del despacho contable.
        </p>
      </div>

      {/* Linked Accounting Firm Card */}
      <section className="rounded-2xl bg-[#102B29] text-[#F2F7F5] border border-[#1E4440] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <InvitationQrVisual code={state.firm.invitationCode} />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <Building2 className="w-4 h-4 text-[#00D9C0]" />
                <span className="text-xs text-[#55D6B0] font-semibold">
                  {isFirmLinked ? 'Despacho Contable Vinculado' : 'Operación independiente'}
                </span>
                <SemanticStatus status={state.firm.status} />
              </div>
              <h2 className="font-display text-lg font-bold">
                {isFirmLinked ? state.firm.firmName : 'Sin despacho contable vinculado'}
              </h2>
              <p className="text-sm text-[#D9E8E2]/85">
                {isFirmLinked ? (
                  <>
                    Contador asignado: <strong>{state.firm.accountantName}</strong> (
                    {state.firm.accountantEmail})
                  </>
                ) : (
                  'Tu negocio opera de forma autónoma. Puedes vincular un código o QR cuando decidas colaborar con un contador.'
                )}
              </p>
              {isFirmLinked && (
                <p className="text-xs font-mono-tabular text-[#D9E8E2]/65">
                  Código de invitación: {state.firm.invitationCode} · Vinculado desde{' '}
                  {state.firm.linkedAt}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenFirmModal}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] shrink-0"
          >
            <QrCode className="w-4 h-4" />
            <span>{isFirmLinked ? 'Gestionar vinculación' : 'Vincular despacho'}</span>
          </button>
        </div>

        {/* Firm Permissions & Linkage History */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-4 border-t border-[#1E4440]">
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#55D6B0]">
              Permisos de acceso autorizados al despacho
            </p>
            <div className="space-y-2 text-xs">
              {[
                { key: 'consultarDocumentos' as const, label: 'Consultar mis documentos y expedientes' },
                { key: 'revisarOcr' as const, label: 'Revisar y editar extracciones en Documentos OCR' },
                { key: 'enviarSolicitudes' as const, label: 'Enviar solicitudes de comprobantes y mensajes' },
                { key: 'realizarObservaciones' as const, label: 'Agregar observaciones contables y validaciones' },
                { key: 'consultarClientesYFacturas' as const, label: 'Consultar catálogo de clientes y CFDI' },
              ].map((item) => (
                <label
                  key={item.key}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#071A19]/60 border border-[#1E4440] ${
                    !isFirmLinked ? 'opacity-50' : 'cursor-pointer'
                  }`}
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    disabled={!isFirmLinked}
                    checked={permissions[item.key]}
                    onChange={(e) => handleToggleFirmPermission(item.key, e.target.checked)}
                    className="w-4 h-4 accent-[#00D9C0]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#55D6B0]">
              <History className="w-3.5 h-3.5" />
              <span>Bitácora de vinculaciones</span>
            </div>
            <div className="space-y-2 max-h-[210px] overflow-y-auto text-xs">
              {(state.firm.history || []).length === 0 ? (
                <p className="text-[#D9E8E2]/60">Sin eventos registrados aún.</p>
              ) : (
                [...(state.firm.history || [])]
                  .reverse()
                  .map((ev, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-[#071A19]/60 border border-[#1E4440] space-y-0.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#F2F7F5]">{ev.action}</span>
                        <span className="font-mono-tabular text-[11px] text-[#D9E8E2]/60">
                          {ev.date}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#55D6B0]">{ev.firmName}</p>
                      <p className="text-[11px] text-[#D9E8E2]/75">{ev.detail}</p>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      </section>

      <form
        onSubmit={handleSave}
        className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-6"
      >
        <div className="space-y-4">
          <h2 className="font-display text-base font-bold">Datos del empresario</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre completo</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Correo electrónico</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Teléfono</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-[#D9E8E2] dark:border-[#1E4440] pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold">Datos fiscales de la empresa</h2>
            <span className="text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0]">
              {companyValidation.isValidForCfdi
                ? 'Estructura CFDI 4.0 válida'
                : 'Revisar consistencia fiscal'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Tipo de persona</label>
              <select
                value={tipoPersona}
                onChange={(e) =>
                  setTipoPersona(e.target.value as 'Persona Moral' | 'Persona Física')
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              >
                <option value="Persona Moral">Persona Moral</option>
                <option value="Persona Física">Persona Física</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Razón social</label>
              <input
                type="text"
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">RFC</label>
              <input
                type="text"
                value={rfc}
                onChange={(e) => setRfc(e.target.value.toUpperCase())}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre comercial</label>
              <input
                type="text"
                value={nombreComercial}
                onChange={(e) => setNombreComercial(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Código postal fiscal</label>
              <input
                type="text"
                maxLength={5}
                value={codigoPostal}
                onChange={(e) => setCodigoPostal(e.target.value.replace(/\D/g, '').slice(0, 5))}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Régimen fiscal (SAT)</label>
              <select
                value={regimenFiscal}
                onChange={(e) => setRegimenFiscal(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              >
                {SAT_REGIMENES_FISCALES.filter((r) =>
                  r.appliesTo.includes(tipoPersona === 'Persona Moral' ? 'Moral' : 'Física')
                ).map((r) => (
                  <option key={r.code} value={r.label}>
                    {r.label}
                  </option>
                ))}
                {!SAT_REGIMENES_FISCALES.some((r) => r.label === regimenFiscal) && (
                  <option value={regimenFiscal}>{regimenFiscal}</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Domicilio fiscal</label>
              <input
                type="text"
                value={domicilioFiscal}
                onChange={(e) => setDomicilioFiscal(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
          </div>

          {companyValidation.errors.length > 0 && (
            <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171] space-y-1">
              {companyValidation.errors.map((err, idx) => (
                <p key={idx} className="flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{err}</span>
                </p>
              ))}
            </div>
          )}
        </div>

        {fiscalError && (
          <div className="flex items-center gap-2 text-xs font-medium text-[#B91C1C] dark:text-[#F87171]">
            <AlertCircle className="w-4 h-4" />
            <span>{fiscalError}</span>
          </div>
        )}

        {savedMsg && (
          <div className="flex items-center gap-2 text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0]">
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0]"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Guardando...' : 'Guardar cambios'}</span>
          </button>
        </div>
      </form>

      {/* Official FacturacionLoop Brand System Preview */}
      <section className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">Identidad gráfica FacturacionLoop</h2>
            <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
              Versiones oficiales integradas en el portal sobre superficies oscuras y claras.
            </p>
          </div>
          <span className="text-[11px] font-semibold tracking-[0.14em] text-[#8F6F36] dark:text-[#C6A66B]">
            CONTROL. CONFIANZA. CRECIMIENTO.
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#071A19] border border-[#1E4440] flex flex-col justify-between gap-3">
            <span className="text-[11px] text-[#D9E8E2]/60">Versión horizontal (fondo oscuro)</span>
            <BrandLogo variant="horizontal" surface="dark" showSubtitle />
          </div>
          <div className="p-4 rounded-xl bg-[#F2F7F5] border border-[#D9E8E2] flex flex-col justify-between gap-3">
            <span className="text-[11px] text-[#172322]/65">Versión compacta (fondo claro)</span>
            <BrandLogo variant="compact" surface="light" />
          </div>
          <div className="p-4 rounded-xl bg-[#102B29] border border-[#1E4440] flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#D9E8E2]/70">Isotipo independiente</span>
            <BrandLogo variant="isotipo" surface="dark" />
          </div>
        </div>
      </section>
    </div>
  );
};

/* ============================================================================
 * 12. CONFIGURACIÓN
 * ==========================================================================*/
interface SettingsViewProps {
  state: PortalStateResponse;
  onRefresh: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ state, onRefresh }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [collabName, setCollabName] = useState('');
  const [collabEmail, setCollabEmail] = useState('');
  const [collabRole, setCollabRole] = useState<CollaboratorUser['role']>('Facturación');
  const [collabAdding, setCollabAdding] = useState(false);

  const handleTogglePref = async (
    key:
      | 'notifyNewRequests'
      | 'notifyDocumentUpdates'
      | 'notifyMessages'
      | 'notifyWeeklyDigest'
      | 'shareNewXmlAutomatically'
      | 'requireConfirmBeforeOcrIntegrate'
      | 'showFiscalWarnings',
    val: boolean
  ) => {
    await portalApi.updateSettings({ [key]: val });
    await onRefresh();
  };

  const handleThemeChange = async (mode: 'hybrid' | 'dark') => {
    await portalApi.updateSettings({ themeMode: mode });
    await onRefresh();
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    try {
      const res = await portalApi.updatePassword({ currentPassword, newPassword });
      setPwMsg({ ok: true, text: res.message });
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setPwMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.',
      });
    }
  };

  const handleAddCollaborator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collabName.trim() || !collabEmail.trim()) return;
    setCollabAdding(true);
    try {
      await portalApi.addCollaborator({
        name: collabName,
        email: collabEmail,
        role: collabRole,
      });
      setCollabName('');
      setCollabEmail('');
      await onRefresh();
    } finally {
      setCollabAdding(false);
    }
  };

  const handleRevokeSession = async (id: string) => {
    await portalApi.revokeSession(id);
    await onRefresh();
  };

  const collaborators = state.collaborators || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Configuración</h1>
        <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
          Preferencias visuales, notificaciones, colaboradores internos, privacidad documental OCR y control de sesiones.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Theme & Appearance */}
        <section className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <SunMoon className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <h2 className="font-display text-base font-bold">Apariencia del portal</h2>
          </div>
          <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70">
            Elige entre el modo Híbrido (barra ejecutiva oscura + área clara de lectura) o el modo Oscuro Ejecutivo completo.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleThemeChange('hybrid')}
              className={`min-h-[52px] p-3 rounded-xl border text-left text-xs font-semibold transition-colors ${
                state.preferences.themeMode === 'hybrid'
                  ? 'border-[#00D9C0] bg-[#55D6B0]/12 text-[#071A19] dark:text-[#F2F7F5]'
                  : 'border-[#D9E8E2] dark:border-[#244B47]'
              }`}
            >
              <p>Híbrido Ejecutivo</p>
              <p className="font-normal opacity-70 mt-0.5">Oscuro + blanco suave</p>
            </button>
            <button
              type="button"
              onClick={() => handleThemeChange('dark')}
              className={`min-h-[52px] p-3 rounded-xl border text-left text-xs font-semibold transition-colors ${
                state.preferences.themeMode === 'dark'
                  ? 'border-[#00D9C0] bg-[#071A19] text-[#F2F7F5]'
                  : 'border-[#D9E8E2] dark:border-[#244B47]'
              }`}
            >
              <p>Oscuro Profundo</p>
              <p className="font-normal opacity-70 mt-0.5">Verde petróleo nocturno</p>
            </button>
          </div>
        </section>

        {/* Notifications */}
        <section className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <h2 className="font-display text-base font-bold">Preferencias de notificaciones</h2>
          </div>

          <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440] text-sm">
            {[
              {
                key: 'notifyNewRequests' as const,
                label: 'Nuevas solicitudes del contador',
              },
              {
                key: 'notifyDocumentUpdates' as const,
                label: 'Cambios de estado en mis documentos',
              },
              {
                key: 'notifyMessages' as const,
                label: 'Mensajes nuevos del despacho',
              },
              {
                key: 'notifyWeeklyDigest' as const,
                label: 'Resumen semanal por correo',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between py-3 first:pt-0 last:pb-0 cursor-pointer"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={state.preferences[item.key]}
                  onChange={(e) => handleTogglePref(item.key, e.target.checked)}
                  className="w-4 h-4 accent-[#00D9C0]"
                />
              </label>
            ))}
          </div>
        </section>

        {/* Document & OCR Privacy Controls */}
        <section className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <h2 className="font-display text-base font-bold">Privacidad documental y OCR</h2>
          </div>
          <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440] text-sm">
            <label className="flex items-center justify-between gap-3 py-3 first:pt-0 cursor-pointer">
              <div>
                <p className="font-medium">Compartir XML y CFDI nuevos con el despacho vinculado</p>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  Aplica únicamente cuando existe un despacho contable autorizado vigente.
                </p>
              </div>
              <input
                type="checkbox"
                checked={state.preferences.shareNewXmlAutomatically ?? true}
                onChange={(e) =>
                  handleTogglePref('shareNewXmlAutomatically', e.target.checked)
                }
                className="w-4 h-4 accent-[#00D9C0] shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-3 py-3 cursor-pointer">
              <div>
                <p className="font-medium">Confirmar datos OCR antes de integrar en módulos</p>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  Requiere revisión del empresario o contador antes de crear compras o gastos.
                </p>
              </div>
              <input
                type="checkbox"
                checked={state.preferences.requireConfirmBeforeOcrIntegrate ?? true}
                onChange={(e) =>
                  handleTogglePref('requireConfirmBeforeOcrIntegrate', e.target.checked)
                }
                className="w-4 h-4 accent-[#00D9C0] shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-3 py-3 last:pb-0 cursor-pointer">
              <div>
                <p className="font-medium">Mostrar alertas de consistencia fiscal CFDI 4.0</p>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  Destaca receptores incompletos y documentos sin comprobante fiscal.
                </p>
              </div>
              <input
                type="checkbox"
                checked={state.preferences.showFiscalWarnings ?? true}
                onChange={(e) => handleTogglePref('showFiscalWarnings', e.target.checked)}
                className="w-4 h-4 accent-[#00D9C0] shrink-0"
              />
            </label>
          </div>
        </section>

        {/* Internal Collaborators & Permissions */}
        <section className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <h2 className="font-display text-base font-bold">Colaboradores de tu empresa</h2>
          </div>
          <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70">
            Controla qué miembros de tu equipo pueden gestionar clientes, emitir facturas o subir comprobantes.
          </p>

          <form onSubmit={handleAddCollaborator} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              required
              value={collabName}
              onChange={(e) => setCollabName(e.target.value)}
              placeholder="Nombre completo"
              className="min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
            />
            <input
              type="email"
              required
              value={collabEmail}
              onChange={(e) => setCollabEmail(e.target.value)}
              placeholder="correo@empresa.mx"
              className="min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
            />
            <div className="flex gap-1.5">
              <select
                value={collabRole}
                onChange={(e) => setCollabRole(e.target.value as CollaboratorUser['role'])}
                className="flex-1 min-h-[38px] px-2 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
              >
                <option value="Facturación">Facturación</option>
                <option value="Operación">Operación</option>
                <option value="Administrador">Administrador</option>
                <option value="Solo lectura">Solo lectura</option>
              </select>
              <button
                type="submit"
                disabled={collabAdding}
                className="min-h-[38px] px-3 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-xs inline-flex items-center gap-1 hover:bg-[#55D6B0]"
                title="Agregar colaborador"
              >
                <UserPlus className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

          <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440] text-xs">
            {collaborators.map((col) => (
              <div key={col.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {col.name}{' '}
                    <span className="font-normal text-[#0E7A5F] dark:text-[#55D6B0]">
                      · {col.role}
                    </span>
                  </p>
                  <p className="text-[#172322]/65 dark:text-[#D9E8E2]/65">{col.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={col.canEmitInvoices}
                      onChange={async (e) => {
                        await portalApi.toggleCollaborator(col.id, {
                          canEmitInvoices: e.target.checked,
                        });
                        await onRefresh();
                      }}
                      className="accent-[#00D9C0]"
                    />
                    <span>Facturar</span>
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      await portalApi.toggleCollaborator(col.id, { active: !col.active });
                      await onRefresh();
                    }}
                    className={`px-2 py-1 rounded-lg border font-medium ${
                      col.active
                        ? 'border-[#55D6B0]/40 text-[#0E7A5F] dark:text-[#55D6B0]'
                        : 'border-[#D9E8E2] dark:border-[#244B47] opacity-65'
                    }`}
                  >
                    {col.active ? 'Activo' : 'Inactivo'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Password update */}
        <section className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <h2 className="font-display text-base font-bold">Seguridad y contraseña</h2>
          </div>
          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Contraseña actual</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Nueva contraseña (mínimo 8 caracteres)
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
              />
            </div>
            {pwMsg && (
              <div
                className={`flex items-center gap-2 text-xs ${
                  pwMsg.ok
                    ? 'text-[#0E7A5F] dark:text-[#55D6B0]'
                    : 'text-[#B91C1C] dark:text-[#F87171]'
                }`}
              >
                {pwMsg.ok ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertCircle className="w-4 h-4" />
                )}
                <span>{pwMsg.text}</span>
              </div>
            )}
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0]"
            >
              Actualizar contraseña
            </button>
          </form>
        </section>

        {/* Active Sessions */}
        <section className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <MonitorSmartphone className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <h2 className="font-display text-base font-bold">Sesiones activas</h2>
          </div>

          <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
            {state.sessions.map((ses) => (
              <div
                key={ses.id}
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-medium">{ses.device}</p>
                  <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                    {ses.location} · {ses.lastActive}
                  </p>
                </div>
                {ses.current ? (
                  <span className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0]">
                    Este equipo
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRevokeSession(ses.id)}
                    className="text-xs font-semibold text-[#B91C1C] dark:text-[#F87171] hover:underline"
                  >
                    Cerrar sesión
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
