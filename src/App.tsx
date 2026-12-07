import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Database,
  FileText,
  FolderOpen,
  Headphones,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Receipt,
  Search,
  Settings,
  Shield,
  ShoppingCart,
  Sparkles,
  SunMoon,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  ClientRecord,
  CompanyFiscalProfile,
  DocumentCategory,
  GlobalSearchResultItem,
  ModuleViewKey,
  NavModuleId,
  PortalDocument,
  PortalStateResponse,
  UniversalFilterState,
  ViewMode,
} from './types/portal';
import { portalApi } from './lib/api';
import { DATA_MODE, isAuthenticated, logout } from './lib/apiClient';
import { DEFAULT_UNIVERSAL_FILTER } from './services/universalFilterService';
import { BrandLogo } from './components/BrandLogo';
import { DashboardView } from './components/DashboardView';
import { InvoicesView } from './components/InvoicesView';
import { ExpensesView, PurchasesView, ReceiptsView } from './components/OperationsViews';
import { ClientsView } from './components/ClientsView';
import { DocumentsView } from './components/DocumentsView';
import { MessagesView, RequestsView } from './components/MessagesAndRequestsViews';
import { ProfileView, SettingsView } from './components/ProfileAndSettingsViews';
import { DocumentUploadModal } from './components/DocumentUploadModal';
import { FirmLinkModal } from './components/FirmLinkModal';
import { PortalAuthView } from './components/PortalAuthView';
import { AccountantExtractedDocsView } from './components/AccountantExtractedDocsView';
import { GlobalSearch } from './components/GlobalSearch';
import { ArchivedPeriodsView } from './components/ArchivedPeriodsView';
import { SATView } from './components/SATView';

interface NavItem {
  id: NavModuleId;
  label: string;
  icon: React.FC<{ className?: string }>;
  group: 'principal' | 'comunicacion' | 'cuenta';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'inicio', label: 'Inicio', icon: Home, group: 'principal' },
  { id: 'facturas', label: 'Mis Facturas', icon: FileText, group: 'principal' },
  { id: 'compras', label: 'Mis Compras', icon: ShoppingCart, group: 'principal' },
  { id: 'recibos', label: 'Mis Recibos', icon: Receipt, group: 'principal' },
  { id: 'gastos', label: 'Mis Gastos', icon: Wallet, group: 'principal' },
  { id: 'clientes', label: 'Clientes y Receptores', icon: Users, group: 'principal' },
  { id: 'documentos', label: 'Mis Documentos', icon: FolderOpen, group: 'principal' },
  { id: 'archivo', label: 'Periodos archivados', icon: Archive, group: 'principal' },
  { id: 'mensajes', label: 'Mensajes', icon: MessageSquare, group: 'comunicacion' },
  { id: 'solicitudes', label: 'Solicitudes', icon: ClipboardList, group: 'comunicacion' },
  { id: 'contador_ocr', label: 'Documentos OCR (Contador)', icon: Sparkles, group: 'comunicacion' },
  { id: 'perfil', label: 'Mi Perfil y Empresa', icon: User, group: 'cuenta' },
  { id: 'configuracion', label: 'Configuración', icon: Settings, group: 'cuenta' },
];

export default function App() {
  const [state, setState] = useState<PortalStateResponse | null>(null);
  const [companies, setCompanies] = useState<CompanyFiscalProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(() => isAuthenticated());

  const [activeModule, setActiveModule] = useState<NavModuleId>('inicio');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [companyMenuOpen, setCompanyMenuOpen] = useState(false);

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadDefaultCategory, setUploadDefaultCategory] =
    useState<DocumentCategory>('Facturas de compra');
  const [replacingDoc, setReplacingDoc] = useState<PortalDocument | null>(null);
  const [firmModalOpen, setFirmModalOpen] = useState(false);
  const [focusedOcrDocId, setFocusedOcrDocId] = useState<string | null>(null);
  const [focusedRecord, setFocusedRecord] = useState<{
    module: NavModuleId;
    id: string;
    token: number;
  } | null>(null);
  const [filtersByModule, setFiltersByModule] = useState<
    Partial<Record<ModuleViewKey, UniversalFilterState>>
  >({});
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [preselectedClientForInvoice, setPreselectedClientForInvoice] =
    useState<ClientRecord | null>(null);
  const [preselectedClientForReceipt, setPreselectedClientForReceipt] =
    useState<ClientRecord | null>(null);

  const handleLogout = useCallback(async () => {
    await logout();
    setAuthenticated(false);
    setState(null);
    setCompanies([]);
    setActiveModule('inicio');
  }, []);

  const loadState = useCallback(async () => {
    try {
      const [data, companyList] = await Promise.all([
        portalApi.getState(),
        portalApi.getCompanies(),
      ]);
      setState(data);
      setCompanies(companyList);
    } catch (err) {
      if (err instanceof Error && /401|Unauthenticated/i.test(err.message)) {
        setAuthenticated(false);
        return;
      }
      console.error('No se pudo cargar el estado del portal', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    loadState();
  }, [authenticated, loadState]);

  useEffect(() => {
    if (!state) return;
    document.documentElement.classList.toggle('dark', state.preferences.themeMode === 'dark');
  }, [state?.preferences.themeMode]);

  const counts = useMemo(() => {
    if (!state) return { unreadMessages: 0, pendingRequests: 0, unreadNotifications: 0 };
    return {
      unreadMessages: state.conversations.reduce((acc, c) => acc + c.unreadCount, 0),
      pendingRequests: state.requests.filter((r) =>
        ['Pendiente', 'En proceso', 'Requiere corrección'].includes(r.estado)
      ).length,
      unreadNotifications: state.notifications.filter((n) => !n.leida).length,
    };
  }, [state]);

  const handleNavigate = (module: NavModuleId) => {
    setActiveModule(module);
    setMobileDrawerOpen(false);
    setNotificationsOpen(false);
    setCompanyMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getModuleFilter = (mod: ModuleViewKey): UniversalFilterState =>
    filtersByModule[mod] ||
    (mod === 'contador_ocr'
      ? { ...DEFAULT_UNIVERSAL_FILTER, includeArchived: true }
      : DEFAULT_UNIVERSAL_FILTER);

  const setModuleFilter = (mod: ModuleViewKey, next: UniversalFilterState) => {
    setFiltersByModule((prev) => ({ ...prev, [mod]: next }));
  };

  const getModuleViewMode = (mod: ModuleViewKey): ViewMode =>
    state?.viewPreferences?.[mod] || portalApi.getViewMode(mod);

  const handleModuleViewModeChange = async (mod: ModuleViewKey, mode: ViewMode) => {
    await portalApi.setViewMode(mod, mode);
    setState((prev) =>
      prev
        ? {
            ...prev,
            viewPreferences: {
              ...(prev.viewPreferences || {}),
              [mod]: mode,
            },
          }
        : prev
    );
  };

  const handleSelectGlobalResult = (item: GlobalSearchResultItem) => {
    const targetMod = item.targetModule;
    if (
      targetMod === 'facturas' ||
      targetMod === 'compras' ||
      targetMod === 'recibos' ||
      targetMod === 'gastos' ||
      targetMod === 'clientes' ||
      targetMod === 'documentos' ||
      targetMod === 'solicitudes' ||
      targetMod === 'contador_ocr'
    ) {
      const current = getModuleFilter(targetMod);
      const needsQueryNarrowing =
        targetMod === 'compras' ||
        targetMod === 'recibos' ||
        targetMod === 'documentos' ||
        targetMod === 'solicitudes';
      if (item.archived || needsQueryNarrowing) {
        setModuleFilter(targetMod, {
          ...current,
          includeArchived: item.archived ? true : current.includeArchived,
          query: needsQueryNarrowing ? item.title : current.query,
        });
      }
    }

    if (targetMod === 'contador_ocr') {
      setFocusedOcrDocId(item.id);
    } else if (
      targetMod === 'facturas' ||
      targetMod === 'gastos' ||
      targetMod === 'clientes'
    ) {
      setFocusedRecord({ module: targetMod, id: item.id, token: Date.now() });
    }

    handleNavigate(targetMod);
  };

  const handleOpenUpload = (category?: DocumentCategory) => {
    setReplacingDoc(null);
    setUploadDefaultCategory(category || 'Facturas de compra');
    setUploadModalOpen(true);
  };

  const handleReplaceDoc = (doc: PortalDocument) => {
    setReplacingDoc(doc);
    setUploadModalOpen(true);
  };

  const handleSwitchCompany = async (companyId: string) => {
    const nextState = await portalApi.switchCompany(companyId);
    setState(nextState);
    setCompanyMenuOpen(false);
  };

  const handleToggleTheme = async () => {
    if (!state) return;
    const nextMode = state.preferences.themeMode === 'dark' ? 'hybrid' : 'dark';
    const updated = await portalApi.updateSettings({ themeMode: nextMode });
    setState((prev) => (prev ? { ...prev, preferences: updated } : prev));
  };

  const handleOpenNotifications = async () => {
    const next = !notificationsOpen;
    setNotificationsOpen(next);
    setCompanyMenuOpen(false);
    if (next && counts.unreadNotifications > 0) {
      const updated = await portalApi.markNotificationsRead();
      setState((prev) => (prev ? { ...prev, notifications: updated } : prev));
    }
  };

  if (!authenticated) {
    return (
      <PortalAuthView
        defaultEmail={state?.user.email ?? ''}
        onAuthenticated={async () => {
          await loadState();
          setAuthenticated(true);
          setActiveModule('inicio');
        }}
      />
    );
  }

  if (loading || !state) {
    return (
      <div className="min-h-screen bg-[#071A19] text-[#F2F7F5] flex flex-col items-center justify-center p-6 gap-4">
        <BrandLogo variant="horizontal" surface="dark" showSubtitle />
        <p className="text-sm text-[#D9E8E2]/70">Cargando tu portal empresarial…</p>
      </div>
    );
  }

  const getBadgeCount = (id: NavModuleId): number => {
    if (id === 'mensajes') return counts.unreadMessages;
    if (id === 'solicitudes') return counts.pendingRequests;
    return 0;
  };

  const activeNavLabel = NAV_ITEMS.find((i) => i.id === activeModule)?.label || 'Inicio';

  return (
    <div className="min-h-screen bg-[#F2F7F5] dark:bg-[#071A19] text-[#071A19] dark:text-[#F2F7F5] flex flex-col lg:flex-row">
      {/* =====================================================================
          DESKTOP COLLAPSIBLE SIDEBAR (lg+)
         ===================================================================== */}
      <aside
        className={`hidden lg:flex flex-col justify-between shrink-0 bg-[#071A19] text-[#F2F7F5] border-r border-[#1E4440] transition-[width] duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-[78px]' : 'w-[264px]'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Logo header */}
          <div className="h-16 px-4 flex items-center justify-between border-b border-[#1E4440]">
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => handleNavigate('inicio')}
                className="mx-auto"
                aria-label="FacturacionLoop Inicio"
              >
                <BrandLogo variant="isotipo" surface="dark" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNavigate('inicio')}
                className="text-left"
              >
                <BrandLogo variant="compact" surface="dark" />
              </button>
            )}

            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                className="p-1.5 rounded-lg text-[#D9E8E2]/65 hover:text-white hover:bg-[#102B29]"
                aria-label="Contraer menú lateral"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
          </div>

          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="mx-auto mt-2 p-1.5 rounded-lg text-[#D9E8E2]/65 hover:text-white hover:bg-[#102B29]"
              aria-label="Expandir menú lateral"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Menú principal">
            {(['principal', 'comunicacion', 'cuenta'] as const).map((groupKey) => {
              const items = NAV_ITEMS.filter((n) => n.group === groupKey);
              return (
                <div key={groupKey} className="space-y-1">
                  {!sidebarCollapsed && (
                    <p className="px-3 pb-1 text-[11px] font-medium text-[#D9E8E2]/45">
                      {groupKey === 'principal'
                        ? 'Operación fiscal'
                        : groupKey === 'comunicacion'
                        ? 'Despacho contable'
                        : 'Empresario'}
                    </p>
                  )}
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = activeModule === item.id;
                    const count = getBadgeCount(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        title={sidebarCollapsed ? item.label : undefined}
                        className={`w-full min-h-[42px] flex items-center justify-between gap-3 px-3 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#102B29] text-[#00D9C0] border border-[#00D9C0]/35'
                            : item.id === 'gastos'
                              ? 'bg-orange-500/15 text-orange-500 border border-orange-500/30 hover:bg-orange-500/25 font-bold'
                              : 'text-[#D9E8E2]/80 hover:bg-[#102B29]/65 hover:text-[#F2F7F5] border border-transparent'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={`w-[18px] h-[18px] shrink-0 ${
                              active ? 'text-[#00D9C0]' : item.id === 'gastos' ? 'text-orange-500' : 'text-[#55D6B0]/80'
                            }`}
                          />
                          {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        </span>
                        {!sidebarCollapsed && count > 0 && (
                          <span className="font-mono-tabular text-xs font-bold text-[#00D9C0] shrink-0">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bottom Accountant Help + Logout */}
        <div className="p-3 border-t border-[#1E4440] space-y-2">
          {sidebarCollapsed ? (
            <>
              <button
                type="button"
                onClick={() =>
                  state.firm.status === 'Vinculado'
                    ? handleNavigate('mensajes')
                    : setFirmModalOpen(true)
                }
                className="w-full min-h-[42px] flex items-center justify-center rounded-xl bg-[#102B29] text-[#00D9C0] hover:border-[#55D6B0] border border-[#1E4440]"
                title={
                  state.firm.status === 'Vinculado'
                    ? 'Contacta a tu contador'
                    : 'Vincular despacho contable'
                }
              >
                <Headphones className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[40px] flex items-center justify-center rounded-xl text-[#D9E8E2]/70 hover:text-white hover:bg-[#102B29]"
                title="Cerrar sesión"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  state.firm.status === 'Vinculado'
                    ? handleNavigate('mensajes')
                    : setFirmModalOpen(true)
                }
                className="w-full text-left p-3 rounded-xl bg-[#102B29] border border-[#1E4440] hover:border-[#55D6B0]/60 transition-colors"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[#55D6B0]">
                  <Headphones className="w-4 h-4 shrink-0" />
                  <span>¿Necesitas ayuda?</span>
                </div>
                <p className="text-[11px] text-[#D9E8E2]/75 mt-1 leading-snug">
                  {state.firm.status === 'Vinculado'
                    ? `Escribe directo a ${state.firm.accountantName.split(' ').slice(0, 3).join(' ')}`
                    : 'Vincula un código de despacho cuando lo desees'}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setFirmModalOpen(true)}
                className="w-full min-h-[34px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-[#55D6B0] hover:bg-[#102B29]/70 transition-colors"
              >
                <Building2 className="w-4 h-4" />
                <span>Vincular código / despacho</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[36px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-[#D9E8E2]/75 hover:text-white hover:bg-[#102B29]/70 transition-colors"
              >
                <LogOut className="w-4 h-4 text-[#D9E8E2]/65" />
                <span>Cerrar sesión</span>
              </button>
            </>
          )}
        </div>
      </aside>

      {/* =====================================================================
          MOBILE 9:16 COMPACT TOP BAR + DRAWER (< lg)
         ===================================================================== */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-[#071A19] text-[#F2F7F5] border-b border-[#1E4440] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-[#102B29]"
            aria-label="Abrir menú"
          >
            <Menu className="w-5 h-5" />
          </button>
          <BrandLogo variant="compact" surface="dark" />
          {DATA_MODE === 'local' && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#C6A66B]/15 border border-[#C6A66B]/40 text-[9px] font-semibold text-[#E7C77E] whitespace-nowrap">
              <Database className="w-2.5 h-2.5" />
              Datos locales
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMobileSearchOpen(true)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[#102B29]"
            aria-label="Buscador global"
          >
            <Search className="w-4 h-4 text-[#00D9C0]" />
          </button>
          <button
            type="button"
            onClick={handleToggleTheme}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[#102B29]"
            aria-label="Cambiar apariencia"
          >
            <SunMoon className="w-4 h-4 text-[#D9E8E2]" />
          </button>
          <button
            type="button"
            onClick={handleOpenNotifications}
            className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[#102B29]"
            aria-label="Notificaciones"
          >
            <Bell className="w-4 h-4 text-[#D9E8E2]" />
            {counts.unreadNotifications > 0 && (
              <span className="absolute top-2.5 right-2.5 text-[9px] font-mono-tabular font-bold text-[#00D9C0]">
                {counts.unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('perfil')}
            className="min-h-[36px] min-w-[36px] rounded-full bg-[#102B29] border border-[#55D6B0]/60 text-xs font-bold text-[#00D9C0] flex items-center justify-center"
            aria-label="Mi Perfil"
          >
            {state.user.initials}
          </button>
        </div>
      </header>

      {mobileSearchOpen && (
        <GlobalSearch
          companyId={state.company.id}
          onSelectResult={handleSelectGlobalResult}
          mobileModalOpen={mobileSearchOpen}
          onCloseMobileModal={() => setMobileSearchOpen(false)}
        />
      )}

      {/* Mobile Slide-out Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#071A19]/75 backdrop-blur-sm"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative w-[285px] max-w-[85vw] bg-[#071A19] text-[#F2F7F5] h-full flex flex-col justify-between border-r border-[#1E4440] z-10">
            <div className="flex flex-col min-h-0 flex-1">
              <div className="h-14 px-4 flex items-center justify-between border-b border-[#1E4440]">
                <BrandLogo variant="compact" surface="dark" />
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[#102B29]"
                  aria-label="Cerrar menú"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Mobile Company Selector */}
              <div className="px-4 py-3 border-b border-[#1E4440] space-y-2">
                <p className="text-[11px] text-[#D9E8E2]/60">Empresa activa</p>
                <div className="space-y-1">
                  {companies.map((c) => {
                    const isActive = c.id === state.company.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSwitchCompany(c.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 ${
                          isActive
                            ? 'bg-[#102B29] text-[#00D9C0] border border-[#00D9C0]/40'
                            : 'text-[#D9E8E2]/80 hover:bg-[#102B29]/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{c.nombreComercial}</p>
                          <p className="font-mono-tabular text-[10px] opacity-75">{c.rfc}</p>
                        </div>
                        {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  const count = getBadgeCount(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-3 rounded-xl text-sm font-medium ${
                        active
                          ? 'bg-[#102B29] text-[#00D9C0] border border-[#00D9C0]/35'
                          : item.id === 'gastos'
                            ? 'bg-orange-500/15 text-orange-500 border border-orange-500/30 hover:bg-orange-500/25'
                            : 'text-[#D9E8E2]/85 hover:bg-[#102B29]/60'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className={`w-4 h-4 ${item.id === 'gastos' && !active ? 'text-orange-500' : 'text-[#55D6B0]'}`} />
                        <span>{item.label}</span>
                      </span>
                      {count > 0 && (
                        <span className="font-mono-tabular text-xs font-bold text-[#00D9C0]">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="p-3 border-t border-[#1E4440] space-y-2">
              <div className="text-xs text-[#D9E8E2]/70 px-1">
                <p className="font-semibold text-[#F2F7F5]">
                  {state.firm.status === 'Vinculado'
                    ? state.firm.firmName
                    : 'Operación independiente'}
                </p>
                <p className="mt-0.5">
                  {state.firm.status === 'Vinculado'
                    ? state.firm.accountantName
                    : 'Sin despacho vinculado'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  setFirmModalOpen(true);
                }}
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#244B47] text-xs font-medium text-[#55D6B0] flex items-center justify-center gap-2 hover:bg-[#102B29]"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Vincular código</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  void handleLogout();
                }}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#244B47] text-xs font-medium text-[#D9E8E2] flex items-center justify-center gap-2 hover:bg-[#102B29]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MAIN WORKSPACE AREA (Desktop Top Bar + Scrollable Viewport)
         ===================================================================== */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        {/* Desktop Top Header */}
        <header className="hidden lg:flex h-16 px-8 items-center justify-between gap-8 border-b border-[#D9E8E2] dark:border-[#1E4440] bg-white/85 dark:bg-[#071A19]/90 backdrop-blur-md sticky top-0 z-20">
          {/* Zone 1: Active Company Switcher + Section */}
          <div className="flex items-center gap-2.5 text-sm min-w-0 relative">
            <button
              type="button"
              onClick={() => {
                setCompanyMenuOpen((v) => !v);
                setNotificationsOpen(false);
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] transition-colors font-display font-bold truncate"
            >
              <Building2 className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0" />
              <span className="truncate">{state.company.nombreComercial}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-65 shrink-0" />
            </button>
            <span aria-hidden="true" className="text-[#172322]/35 dark:text-[#D9E8E2]/35">
              /
            </span>
            <span className="text-[#172322]/70 dark:text-[#D9E8E2]/75 whitespace-nowrap">
              {activeNavLabel}
            </span>
            {DATA_MODE === 'local' && (
              <span
                className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C6A66B]/15 border border-[#C6A66B]/40 text-[10px] font-semibold text-[#8A6D2F] dark:text-[#E7C77E] whitespace-nowrap"
                title="El panel usa el servidor local del proyecto (modo VITE_DATA_MODE=local)."
              >
                <Database className="w-3 h-3" />
                Datos locales
              </span>
            )}

            {companyMenuOpen && (
              <div className="absolute top-12 left-0 w-80 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] shadow-2xl p-2 z-40">
                <p className="px-3 py-1.5 text-[11px] font-semibold text-[#172322]/60 dark:text-[#D9E8E2]/60">
                  Cambiar empresa activa
                </p>
                {companies.map((c) => {
                  const isActive = c.id === state.company.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSwitchCompany(c.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors ${
                        isActive
                          ? 'bg-[#F2F7F5] dark:bg-[#071A19] text-[#0E7A5F] dark:text-[#00D9C0]'
                          : 'hover:bg-[#F2F7F5]/70 dark:hover:bg-[#071A19]/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{c.nombreComercial}</p>
                        <p className="font-mono-tabular text-[11px] opacity-70">{c.rfc}</p>
                      </div>
                      {isActive && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
                <div className="border-t border-[#D9E8E2] dark:border-[#1E4440] mt-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCompanyMenuOpen(false);
                      setFirmModalOpen(true);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] hover:bg-[#F2F7F5] dark:hover:bg-[#071A19]/60"
                  >
                    + Vincular con código o QR de despacho
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Zone 2: Intelligent Global Search */}
          <div className="flex-1 flex justify-center max-w-md">
            <GlobalSearch
              companyId={state.company.id}
              onSelectResult={handleSelectGlobalResult}
            />
          </div>

          {/* Zone 3: Utilities + Profile */}
          <div className="flex items-center gap-3 shrink-0 relative">
            <button
              type="button"
              onClick={handleToggleTheme}
              className="min-h-[38px] inline-flex items-center gap-2 px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0] transition-colors whitespace-nowrap"
              title="Alternar entre modo Híbrido y Oscuro Profundo"
            >
              <SunMoon className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
              <span>{state.preferences.themeMode === 'dark' ? 'Modo Oscuro' : 'Híbrido'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenNotifications}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0] transition-colors whitespace-nowrap"
              aria-label="Ver notificaciones"
            >
              <Bell className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
              <span>Alertas</span>
              {counts.unreadNotifications > 0 && (
                <span className="font-mono-tabular font-bold text-[#0E7A5F] dark:text-[#00D9C0]">
                  ({counts.unreadNotifications})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('perfil')}
              className="min-h-[38px] inline-flex items-center gap-2.5 pl-1.5 pr-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] transition-colors whitespace-nowrap"
            >
              <span className="w-7 h-7 rounded-lg bg-[#102B29] text-[#00D9C0] text-xs font-bold flex items-center justify-center">
                {state.user.initials}
              </span>
              <span className="text-xs font-semibold">
                {state.user.name.split(' ').slice(0, 2).join(' ')}
              </span>
            </button>
          </div>
        </header>

        {/* Notifications Popover */}
        {notificationsOpen && (
          <div className="fixed top-14 lg:top-16 right-4 lg:right-8 z-40 w-[calc(100vw-2rem)] sm:w-96 rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#D9E8E2] dark:border-[#1E4440]">
              <h2 className="font-display text-sm font-bold">Notificaciones del portal</h2>
              <button
                type="button"
                onClick={() => setNotificationsOpen(false)}
                className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 hover:underline"
              >
                Cerrar
              </button>
            </div>
            <div className="divide-y divide-[#D9E8E2] dark:divide-[#1E4440] max-h-80 overflow-y-auto">
              {state.notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleNavigate(n.targetModule)}
                  className="w-full text-left p-4 hover:bg-[#F2F7F5] dark:hover:bg-[#071A19]/60 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold">{n.titulo}</p>
                    <span className="text-[11px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55">
                      {n.fecha}
                    </span>
                  </div>
                  <p className="text-xs text-[#172322]/75 dark:text-[#D9E8E2]/75 mt-1">
                    {n.mensaje}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeModule === 'inicio' && (
            <DashboardView
              state={state}
              onNavigate={handleNavigate}
              onOpenUpload={() => handleOpenUpload()}
              onOpenFirmModal={() => setFirmModalOpen(true)}
            />
          )}

          {activeModule === 'facturas' && (
            <InvoicesView
              invoices={state.invoices}
              company={state.company}
              satPacConnected={state.integrationStatus.satPacConnected}
              clients={state.clients}
              documents={state.documents}
              actorName={state.user.name}
              preselectedClientForInvoice={preselectedClientForInvoice}
              onClearPreselectedClient={() => setPreselectedClientForInvoice(null)}
              onRefresh={loadState}
              onInvoiceImported={() => loadState()}
              filterState={getModuleFilter('facturas')}
              onFilterChange={(next) => setModuleFilter('facturas', next)}
              viewMode={getModuleViewMode('facturas')}
              onViewModeChange={(mode) => handleModuleViewModeChange('facturas', mode)}
              focusedRecordId={
                focusedRecord?.module === 'facturas' ? focusedRecord.id : null
              }
              onOpenArchivedPeriods={() => handleNavigate('archivo')}
            />
          )}

          {activeModule === 'compras' && (
            <PurchasesView
              purchases={state.purchases}
              invoices={state.invoices}
              documents={state.documents}
              actorName={state.user.name}
              onRefresh={loadState}
              onCreated={() => loadState()}
              filterState={getModuleFilter('compras')}
              onFilterChange={(next) => setModuleFilter('compras', next)}
              viewMode={getModuleViewMode('compras')}
              onViewModeChange={(mode) => handleModuleViewModeChange('compras', mode)}
              onOpenArchivedPeriods={() => handleNavigate('archivo')}
            />
          )}

          {activeModule === 'recibos' && (
            <ReceiptsView
              receipts={state.receipts}
              clients={state.clients}
              sales={state.sales}
              purchases={state.purchases}
              invoices={state.invoices}
              expenses={state.expenses}
              documents={state.documents}
              actorName={state.user.name}
              preselectedClientForReceipt={preselectedClientForReceipt}
              onClearPreselectedClient={() => setPreselectedClientForReceipt(null)}
              onRefresh={loadState}
              onCreated={() => loadState()}
              filterState={getModuleFilter('recibos')}
              onFilterChange={(next) => setModuleFilter('recibos', next)}
              viewMode={getModuleViewMode('recibos')}
              onViewModeChange={(mode) => handleModuleViewModeChange('recibos', mode)}
              onOpenArchivedPeriods={() => handleNavigate('archivo')}
            />
          )}

          {activeModule === 'gastos' && (
            <ExpensesView
              expenses={state.expenses}
              documents={state.documents}
              invoices={state.invoices}
              actorName={state.user.name}
              accountantName={state.firm.accountantName}
              onRefresh={loadState}
              onCreated={() => loadState()}
              filterState={getModuleFilter('gastos')}
              onFilterChange={(next) => setModuleFilter('gastos', next)}
              viewMode={getModuleViewMode('gastos')}
              onViewModeChange={(mode) => handleModuleViewModeChange('gastos', mode)}
              focusedRecordId={
                focusedRecord?.module === 'gastos' ? focusedRecord.id : null
              }
              onOpenArchivedPeriods={() => handleNavigate('archivo')}
            />
          )}

          {activeModule === 'clientes' && (
            <ClientsView
              clients={state.clients}
              invoices={state.invoices}
              sales={state.sales}
              receipts={state.receipts}
              documents={state.documents}
              satPacConnected={state.integrationStatus.satPacConnected}
              onRefresh={loadState}
              onCreateInvoiceForClient={(client) => {
                setPreselectedClientForInvoice(client);
                handleNavigate('facturas');
              }}
              onRegisterReceiptForClient={(client) => {
                setPreselectedClientForReceipt(client);
                handleNavigate('recibos');
              }}
              onNavigateToDocument={() => handleNavigate('documentos')}
              filterState={getModuleFilter('clientes')}
              onFilterChange={(next) => setModuleFilter('clientes', next)}
              viewMode={getModuleViewMode('clientes')}
              onViewModeChange={(mode) => handleModuleViewModeChange('clientes', mode)}
              focusedRecordId={
                focusedRecord?.module === 'clientes' ? focusedRecord.id : null
              }
            />
          )}

          {activeModule === 'documentos' && (
            <DocumentsView
              documents={state.documents}
              clients={state.clients}
              purchases={state.purchases}
              sales={state.sales}
              expenses={state.expenses}
              receipts={state.receipts}
              onRefresh={loadState}
              onOpenUpload={handleOpenUpload}
              onReplaceDoc={handleReplaceDoc}
              onInspectExtraction={(docId) => {
                setFocusedOcrDocId(docId);
                handleNavigate('contador_ocr');
              }}
              filterState={getModuleFilter('documentos')}
              onFilterChange={(next) => setModuleFilter('documentos', next)}
              viewMode={getModuleViewMode('documentos')}
              onViewModeChange={(mode) => handleModuleViewModeChange('documentos', mode)}
              onOpenArchivedPeriods={() => handleNavigate('archivo')}
            />
          )}

          {activeModule === 'archivo' && (
            <ArchivedPeriodsView state={state} onRefresh={loadState} />
          )}

          {activeModule === 'mensajes' && (
            <MessagesView
              conversations={state.conversations}
              firmStatus={state.firm.status}
              documents={state.documents}
              requests={state.requests}
              onOpenFirmModal={() => setFirmModalOpen(true)}
              onRefresh={loadState}
            />
          )}

          {activeModule === 'solicitudes' && (
            <RequestsView
              requests={state.requests}
              firmStatus={state.firm.status}
              onOpenFirmModal={() => setFirmModalOpen(true)}
              onRefresh={loadState}
              filterState={getModuleFilter('solicitudes')}
              onFilterChange={(next) => setModuleFilter('solicitudes', next)}
              viewMode={getModuleViewMode('solicitudes')}
              onViewModeChange={(mode) => handleModuleViewModeChange('solicitudes', mode)}
              onOpenArchivedPeriods={() => handleNavigate('archivo')}
            />
          )}

          {activeModule === 'contador_ocr' && (
            <AccountantExtractedDocsView
              key={focusedOcrDocId || 'default'}
              documents={state.documents}
              invoices={state.invoices}
              purchases={state.purchases}
              accountantName={state.firm.accountantName}
              initialDocId={focusedOcrDocId}
              onRefresh={loadState}
              filterState={getModuleFilter('contador_ocr')}
              onFilterChange={(next) => setModuleFilter('contador_ocr', next)}
              viewMode={getModuleViewMode('contador_ocr')}
              onViewModeChange={(mode) => handleModuleViewModeChange('contador_ocr', mode)}
              onOpenArchivedPeriods={() => handleNavigate('archivo')}
            />
          )}

          {activeModule === 'perfil' && (
            <ProfileView
              state={state}
              onRefresh={loadState}
              onOpenFirmModal={() => setFirmModalOpen(true)}
            />
          )}

          {activeModule === 'configuracion' && (
            <SettingsView state={state} onRefresh={loadState} />
          )}

          {activeModule === 'sat' && (
            <SATView
              companyId={state.company.id}
              userId={state.user.id}
              firm={state.firm}
              onRefresh={loadState}
            />
          )}
        </main>
      </div>

      {/* =====================================================================
          MOBILE 9:16 BOTTOM TAB BAR (Thumb-Zone Ergonomics)
         ===================================================================== */}
      <nav
        aria-label="Accesos principales móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#071A19]/95 backdrop-blur-md border-t border-[#1E4440] text-[#D9E8E2] grid grid-cols-5 items-center h-16 pb-safe"
      >
        <button
          type="button"
          onClick={() => handleNavigate('inicio')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeModule === 'inicio' ? 'text-[#00D9C0]' : 'text-[#D9E8E2]/70'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px] font-medium">Inicio</span>
        </button>

        <button
          type="button"
          onClick={() => handleNavigate('facturas')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeModule === 'facturas' ? 'text-[#00D9C0]' : 'text-[#D9E8E2]/70'
          }`}
        >
          <FileText className="w-5 h-5" />
          <span className="text-[10px] font-medium">Facturas</span>
        </button>

        <button
          type="button"
          onClick={() => handleOpenUpload()}
          className="min-h-[44px] flex flex-col items-center justify-center"
          aria-label="Subir documento"
        >
          <span className="w-11 h-11 rounded-2xl bg-[#00D9C0] text-[#071A19] flex items-center justify-center shadow-lg">
            <Plus className="w-6 h-6" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleNavigate('documentos')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeModule === 'documentos' ? 'text-[#00D9C0]' : 'text-[#D9E8E2]/70'
          }`}
        >
          <FolderOpen className="w-5 h-5" />
          <span className="text-[10px] font-medium">Documentos</span>
        </button>

        <button
          type="button"
          onClick={() => handleNavigate('mensajes')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeModule === 'mensajes' ? 'text-[#00D9C0]' : 'text-[#D9E8E2]/70'
          }`}
        >
          <MessageSquare className="w-5 h-5" />
          <span className="text-[10px] font-medium">Mensajes</span>
          {counts.unreadMessages > 0 && (
            <span className="absolute top-1.5 right-3 text-[9px] font-mono-tabular font-bold text-[#00D9C0]">
              {counts.unreadMessages}
            </span>
          )}
        </button>
      </nav>

      {/* Modals */}
      <DocumentUploadModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        defaultCategory={uploadDefaultCategory}
        replacingDoc={replacingDoc}
        onSuccess={() => loadState()}
      />

      <FirmLinkModal
        open={firmModalOpen}
        onClose={() => setFirmModalOpen(false)}
        currentFirm={state.firm}
        onLinked={() => loadState()}
      />
    </div>
  );
}