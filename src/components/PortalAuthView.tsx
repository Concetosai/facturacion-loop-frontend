import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, QrCode, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { InvitationQrVisual } from './FirmLinkModal';
import { portalApi } from '../lib/api';
import { loginWithGoogle, loginWithPassword, registerWithPassword } from '../lib/apiClient';

interface PortalAuthViewProps {
  defaultEmail: string;
  onAuthenticated: () => Promise<void>;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

const GOOGLE_CLIENT_ID =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ||
  '864965601259-b26510k6uhgqr9sj2bp49mp34bvv2hdc.apps.googleusercontent.com';

const GoogleSignInButton: React.FC<{
  onCredential: (credential: string) => void;
  disabled?: boolean;
}> = ({ onCredential, disabled }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;
  const [scriptError, setScriptError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const render = () => {
      if (!active) return;
      const container = containerRef.current;
      const google = window.google;
      if (!container || !google?.accounts?.id) {
        setScriptError('No se pudo cargar Google Sign-In. Revisa tu conexión.');
        return;
      }
      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (response.credential) callbackRef.current(response.credential);
        },
      });
      container.innerHTML = '';
      google.accounts.id.renderButton(container, {
        type: 'standard',
        theme: 'filled_black',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        logo_alignment: 'left',
        width: 300,
      });
    };

    if (window.google?.accounts?.id) {
      render();
      return () => {
        active = false;
      };
    }

    const existing = document.querySelector<HTMLScriptElement>('script[data-gsi-client]');
    if (existing) {
      const handleLoad = () => render();
      existing.addEventListener('load', handleLoad);
      return () => {
        active = false;
        existing.removeEventListener('load', handleLoad);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gsiClient = 'true';
    script.addEventListener('load', render);
    script.addEventListener('error', () =>
      setScriptError('No se pudo cargar Google Sign-In. Revisa tu conexión.')
    );
    document.head.appendChild(script);

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className={disabled ? 'pointer-events-none opacity-60' : undefined}
      />
      {scriptError && (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#F87171]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{scriptError}</span>
        </div>
      )}
    </div>
  );
};

export const PortalAuthView: React.FC<PortalAuthViewProps> = ({
  defaultEmail,
  onAuthenticated,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState(defaultEmail);
  const [regCompany, setRegCompany] = useState('');
  const [regRfc, setRegRfc] = useState('');
  const [regCode, setRegCode] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [loginEmail, setLoginEmail] = useState(defaultEmail);
  const [loginPassword, setLoginPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCredential = useCallback(
    async (credential: string) => {
      setError(null);
      setBusy(true);
      try {
        const result = await loginWithGoogle(credential);
        if (tab === 'register') {
          if (!regName.trim() || !regCompany.trim() || !regCode.trim()) {
            setError('Completa tu nombre, empresa y código de invitación del despacho.');
            return;
          }
          await portalApi.registerWithFirmCode({
            name: regName.trim(),
            email: regEmail.trim() || result.user.email,
            companyName: regCompany.trim(),
            rfc: regRfc.trim() || 'XAXX010101000',
            code: regCode.trim(),
          });
        }
        await onAuthenticated();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudo completar el acceso con Google.'
        );
      } finally {
        setBusy(false);
      }
    },
    [onAuthenticated, regCode, regCompany, regEmail, regName, regRfc, tab]
  );

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!loginEmail.trim() || !loginPassword) {
      setError('Ingresa tu correo y contraseña.');
      return;
    }
    setBusy(true);
    try {
      await loginWithPassword(loginEmail.trim(), loginPassword);
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!regName.trim() || !regEmail.trim() || !regCompany.trim()) {
      setError('Completa tu nombre, correo y empresa.');
      return;
    }
    if (regPassword.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setBusy(true);
    try {
      await registerWithPassword({
        name: regName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        password_confirmation: regPasswordConfirm,
        phone: regPhone.trim() || undefined,
        companyName: regCompany.trim(),
        rfc: regRfc.trim() || undefined,
        code: regCode.trim() || undefined,
      });
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la cuenta.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#071A19] text-[#F2F7F5] flex flex-col justify-center items-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden border border-[#1E4440] bg-[#102B29] shadow-2xl">
        {/* Left Branding Column */}
        <div className="lg:col-span-5 bg-[#071A19] p-7 sm:p-9 flex flex-col justify-between gap-8 border-b lg:border-b-0 lg:border-r border-[#1E4440]">
          <div className="space-y-6">
            <BrandLogo variant="horizontal" surface="dark" showSubtitle />
            <div className="space-y-2.5 pt-2">
              <h1 className="font-display text-2xl font-bold tracking-tight text-balance">
                Tu negocio y tu despacho contable, sincronizados.
              </h1>
              <p className="text-sm text-[#D9E8E2]/75 leading-relaxed">
                Consulta tus CFDI, registra compras y gastos, y comparte comprobantes al instante sin WhatsApp ni correos repetidos.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#102B29] border border-[#1E4440] flex items-center gap-4">
              <InvitationQrVisual code={regCode || 'FL-INVITACION'} />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-[#55D6B0] flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Invitación QR o Código</span>
                </p>
                <p className="text-[#D9E8E2]/80">
                  Escanea o ingresa el código que te compartió tu despacho contable para vincularte.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] tracking-[0.14em] font-semibold text-[#C6A66B]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>CONTROL. CONFIANZA. CRECIMIENTO.</span>
            </div>
          </div>
        </div>

        {/* Right Form Column */}
        <div className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-center">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#071A19] border border-[#1E4440] mb-6">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                tab === 'login' ? 'bg-[#00D9C0] text-[#071A19]' : 'text-[#D9E8E2]/75'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                tab === 'register' ? 'bg-[#00D9C0] text-[#071A19]' : 'text-[#D9E8E2]/75'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          {tab === 'login' ? (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold">Acceder al Portal del Empresario</h2>
                <p className="text-xs text-[#D9E8E2]/70 mt-0.5">
                  Ingresa con tu cuenta de Google o con tu correo y contraseña.
                </p>
              </div>
              <GoogleSignInButton onCredential={handleCredential} disabled={busy} />

              <div className="flex items-center gap-3 text-[11px] text-[#D9E8E2]/45">
                <span className="h-px flex-1 bg-[#244B47]" />
                <span>o ingresa con tu correo</span>
                <span className="h-px flex-1 bg-[#244B47]" />
              </div>

              <form onSubmit={handlePasswordLogin} className="space-y-3">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="correo@tuempresa.mx"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm"
                />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Contraseña"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] disabled:opacity-60"
                >
                  {busy ? 'Entrando…' : 'Entrar con correo'}
                </button>
              </form>

              {busy && (
                <p className="text-xs text-[#55D6B0] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Verificando tu cuenta…
                </p>
              )}
              {error && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#F87171]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              <p className="text-[11px] text-[#D9E8E2]/55 leading-relaxed">
                Usamos Google únicamente para validar tu identidad. No publicamos nada en tu cuenta.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div>
                <h2 className="font-display text-lg font-bold">Crear cuenta de empresario</h2>
                <p className="text-xs text-[#D9E8E2]/70 mt-0.5">
                  Regístrate con Google o con tu correo y vincula tu despacho con el código de invitación.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tu nombre *</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Ej. María Fernanda López"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Correo empresarial</label>
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="contacto@tuempresa.mx"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Nombre de tu empresa *</label>
                  <input
                    type="text"
                    required
                    value={regCompany}
                    onChange={(e) => setRegCompany(e.target.value)}
                    placeholder="Ej. Servicios del Centro S.A."
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">RFC</label>
                  <input
                    type="text"
                    value={regRfc}
                    onChange={(e) => setRegRfc(e.target.value.toUpperCase())}
                    placeholder="Ej. SCE200514KL9"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Teléfono</label>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="Ej. 5512345678"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Código de invitación del despacho</label>
                <input
                  type="text"
                  value={regCode}
                  onChange={(e) => setRegCode(e.target.value.toUpperCase())}
                  placeholder="Ej. FL-ABCD-4829"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#55D6B0]/60 text-sm font-mono-tabular"
                />
                <p className="mt-1.5 text-[11px] text-[#D9E8E2]/70">
                  Requerido para el registro con Google. Opcional si creas tu cuenta con correo.
                </p>
              </div>

              <div className="space-y-2">
                <GoogleSignInButton onCredential={handleCredential} disabled={busy} />
              </div>

              <div className="flex items-center gap-3 text-[11px] text-[#D9E8E2]/45">
                <span className="h-px flex-1 bg-[#244B47]" />
                <span>o crea tu cuenta con correo</span>
                <span className="h-px flex-1 bg-[#244B47]" />
              </div>

              <form onSubmit={handlePasswordRegister} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Contraseña (mín. 8)"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={regPasswordConfirm}
                    onChange={(e) => setRegPasswordConfirm(e.target.value)}
                    placeholder="Confirmar contraseña"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#071A19] border border-[#244B47] text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] disabled:opacity-60"
                >
                  {busy ? 'Creando cuenta…' : 'Crear cuenta con correo'}
                </button>
              </form>

              {busy && (
                <p className="text-xs text-[#55D6B0] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Procesando tu registro…
                </p>
              )}
              {error && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-xs text-[#F87171]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              <p className="text-[11px] text-[#D9E8E2]/55 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#55D6B0]" />
                Con Google usamos la misma cuenta de Google para validar tu registro. Con correo guardamos tu
                contraseña cifrada.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
