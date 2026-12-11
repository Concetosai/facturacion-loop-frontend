import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Info,
  Mail,
  MapPin,
  Phone,
  Plus,
  Power,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ClientRecord,
  InvoiceRecord,
  PortalDocument,
  ReceiptRecord,
  SaleRecord,
  UniversalFilterState,
  ViewMode,
} from '../types/portal';
import {
  escapeCsvCell,
  SAT_REGIMENES_FISCALES,
  SAT_USOS_CFDI,
  validateClientFiscalData,
} from '../lib/fiscalValidation';
import { formatCurrencyMXN, formatShortDate } from '../lib/formatters';
import { portalApi } from '../lib/api';
import {
  DEFAULT_UNIVERSAL_FILTER,
  filterClients,
} from '../services/universalFilterService';
import { SemanticStatus } from './StatusText';
import { ClientCsvImportModal } from './ClientCsvImportModal';
import { UniversalFilterBar } from './UniversalFilterBar';
import { ConfigurableTable, type TableColumn } from './ViewModeSwitcher';

interface ClientsViewProps {
  clients: ClientRecord[];
  invoices: InvoiceRecord[];
  sales: SaleRecord[];
  receipts: ReceiptRecord[];
  documents: PortalDocument[];
  satPacConnected: boolean;
  onRefresh: () => Promise<void>;
  onCreateInvoiceForClient: (client: ClientRecord) => void;
  onRegisterReceiptForClient: (client: ClientRecord) => void;
  onNavigateToDocument?: () => void;
  filterState?: UniversalFilterState;
  onFilterChange?: (next: UniversalFilterState) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  focusedRecordId?: string | null;
}

interface ClientFormState {
  id?: string;
  tipoPersona: 'Física' | 'Moral';
  nombreRazonSocial: string;
  nombreComercial: string;
  telefono: string;
  correo: string;
  direccion: string;
  ciudad: string;
  estado: string;
  codigoPostal: string;
  notasInternas: string;
  esReceptorFiscal: boolean;
  rfc: string;
  regimenFiscal: string;
  codigoPostalFiscal: string;
  usoCfdiHabitual: string;
  correoFacturacion: string;
  informacionAdicional: string;
  activo: boolean;
}

function createEmptyForm(esReceptorFiscal: boolean): ClientFormState {
  return {
    tipoPersona: 'Moral',
    nombreRazonSocial: '',
    nombreComercial: '',
    telefono: '',
    correo: '',
    direccion: '',
    ciudad: '',
    estado: '',
    codigoPostal: '',
    notasInternas: '',
    esReceptorFiscal,
    rfc: '',
    regimenFiscal: '601 - General de Ley Personas Morales',
    codigoPostalFiscal: '',
    usoCfdiHabitual: 'G03 - Gastos en general',
    correoFacturacion: '',
    informacionAdicional: '',
    activo: true,
  };
}

function clientToForm(c: ClientRecord): ClientFormState {
  return {
    id: c.id,
    tipoPersona: c.tipoPersona,
    nombreRazonSocial: c.nombreRazonSocial,
    nombreComercial: c.nombreComercial || '',
    telefono: c.telefono || '',
    correo: c.correo || '',
    direccion: c.direccion || '',
    ciudad: c.ciudad || '',
    estado: c.estado || '',
    codigoPostal: c.codigoPostal || '',
    notasInternas: c.notasInternas || '',
    esReceptorFiscal: c.esReceptorFiscal,
    rfc: c.rfc || '',
    regimenFiscal: c.regimenFiscal || '',
    codigoPostalFiscal: c.codigoPostalFiscal || '',
    usoCfdiHabitual: c.usoCfdiHabitual || 'G03 - Gastos en general',
    correoFacturacion: c.correoFacturacion || '',
    informacionAdicional: c.informacionAdicional || '',
    activo: c.activo,
  };
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  invoices,
  sales,
  receipts,
  documents,
  satPacConnected,
  onRefresh,
  onCreateInvoiceForClient,
  onRegisterReceiptForClient,
  onNavigateToDocument,
  filterState,
  onFilterChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  focusedRecordId,
}) => {
  const [localFilter, setLocalFilter] = useState<UniversalFilterState>(DEFAULT_UNIVERSAL_FILTER);
  const [localViewMode, setLocalViewMode] = useState<ViewMode>(() => portalApi.getViewMode('clientes'));
  const activeFilter = filterState || localFilter;
  const setActiveFilter = onFilterChange || setLocalFilter;
  const activeViewMode = controlledViewMode || localViewMode;
  const handleViewMode = (mode: ViewMode) => {
    setLocalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'warn'; msg: string } | null>(
    null
  );
  const [catalogView, setCatalogView] = useState<'clientes' | 'receptores'>('clientes');
  const [rfcDuplicate, setRfcDuplicate] = useState<
    Array<{ id: string; nombreRazonSocial: string }>
  >([]);

  // Modals
  const [formState, setFormState] = useState<ClientFormState | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState('');
  const [showImportModal, setShowImportModal] = useState(false);

  // Dossier modal
  const [selectedClient, setSelectedClient] = useState<ClientRecord | null>(null);
  const [dossierTab, setDossierTab] = useState<
    'resumen' | 'facturas' | 'ventas' | 'pagos' | 'documentos' | 'notas'
  >('resumen');
  const [showNewSaleForm, setShowNewSaleForm] = useState(false);
  const [saleConcepto, setSaleConcepto] = useState('');
  const [saleSubtotal, setSaleSubtotal] = useState('');
  const [saleEstadoPago, setSaleEstadoPago] = useState<'Pagada' | 'Pendiente de pago'>('Pendiente de pago');
  const [savingSale, setSavingSale] = useState(false);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);

  useEffect(() => {
    if (focusedRecordId) {
      const target = clients.find((c) => c.id === focusedRecordId);
      if (target) {
        setSelectedClient(target);
        setDossierTab('resumen');
      }
    }
  }, [focusedRecordId, clients]);

  // Aviso de RFC duplicado (no bloquea el guardado). Excluye RFC genéricos.
  useEffect(() => {
    const rfc = formState?.rfc?.trim().toUpperCase() || '';
    const isGeneric = rfc === 'XAXX010101000' || rfc === 'XEXX010101000';
    if (!formState || !formState.esReceptorFiscal || rfc.length < 12 || isGeneric) {
      setRfcDuplicate([]);
      return;
    }
    let active = true;
    portalApi
      .checkClientRfcDuplicate(rfc, formState.id)
      .then((res) => {
        if (active) setRfcDuplicate(res.duplicates || []);
      })
      .catch(() => {
        if (active) setRfcDuplicate([]);
      });
    return () => {
      active = false;
    };
  }, [formState?.rfc, formState?.id, formState?.esReceptorFiscal]);

  const summary = useMemo(() => {
    const total = clients.length;
    const completos = clients.filter(
      (c) => c.estadoRegistro === 'Receptor fiscal completo'
    ).length;
    const pendientes = clients.filter(
      (c) =>
        c.estadoRegistro === 'Receptor fiscal incompleto' ||
        c.estadoRegistro === 'Contacto comercial'
    ).length;
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const recientes = clients.filter(
      (c) => new Date(c.fechaRegistro).getTime() >= thirtyDaysAgo.getTime()
    ).length;
    return { total, completos, pendientes, recientes };
  }, [clients]);

  const commercialCount = useMemo(
    () => clients.filter((c) => !c.esReceptorFiscal).length,
    [clients]
  );
  const receptorCount = useMemo(
    () => clients.filter((c) => c.esReceptorFiscal).length,
    [clients]
  );

  const didInitCatalogView = useRef(false);
  useEffect(() => {
    if (didInitCatalogView.current) return;
    if (commercialCount > 0 || receptorCount > 0) {
      if (commercialCount === 0 && receptorCount > 0) {
        setCatalogView('receptores');
      }
      didInitCatalogView.current = true;
    }
  }, [commercialCount, receptorCount]);

  const viewClients = useMemo(
    () =>
      clients.filter((c) =>
        catalogView === 'receptores' ? c.esReceptorFiscal : !c.esReceptorFiscal
      ),
    [clients, catalogView]
  );

  const filteredClients = useMemo(
    () => filterClients(viewClients, activeFilter),
    [viewClients, activeFilter]
  );

  const clientUsos = useMemo(
    () => Array.from(new Set(clients.map((c) => c.usoCfdiHabitual || '').filter(Boolean))),
    [clients]
  );
  const clientLocations = useMemo(
    () =>
      Array.from(
        new Set(clients.map((c) => c.ciudad || c.estado || '').filter(Boolean))
      ),
    [clients]
  );

  const clientColumns = useMemo<TableColumn<ClientRecord>[]>(
    () => [
      {
        key: 'nombre',
        label: 'Cliente / Razón Social',
        sortable: true,
        sortValue: (c) => c.nombreRazonSocial,
        render: (c) => (
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00D9C0]/12 flex items-center justify-center shrink-0">
              {c.tipoPersona === 'Moral' ? (
                <Building2 className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
              ) : (
                <User className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
              )}
            </div>
            <div className="min-w-0">
              <p className="font-semibold truncate max-w-[240px]">{c.nombreRazonSocial}</p>
              <p className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60">
                Persona {c.tipoPersona}
                {c.nombreComercial ? ` · ${c.nombreComercial}` : ''}
                {!c.activo ? ' · Inactivo' : ''}
              </p>
            </div>
          </div>
        ),
      },
      {
        key: 'rfc',
        label: 'RFC y Régimen',
        sortable: true,
        sortValue: (c) => c.rfc || '',
        render: (c) => (
          <div>
            <p className="font-mono-tabular text-xs font-semibold">
              {c.rfc || 'Sin RFC capturado'}
            </p>
            <p className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60 truncate max-w-[200px]">
              {c.regimenFiscal ||
                (c.codigoPostalFiscal ? `CP ${c.codigoPostalFiscal}` : 'Solo contacto comercial')}
            </p>
          </div>
        ),
      },
      {
        key: 'contacto',
        label: 'Contacto',
        render: (c) => (
          <div className="text-xs">
            <p className="truncate max-w-[180px]">
              {c.correoFacturacion || c.correo || 'Sin correo'}
            </p>
            <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60 font-mono-tabular mt-0.5">
              {c.telefono || 'Sin teléfono'}
            </p>
          </div>
        ),
      },
      {
        key: 'estado',
        label: 'Estado del Registro',
        sortable: true,
        sortValue: (c) => c.estadoRegistro,
        render: (c) => <SemanticStatus status={c.estadoRegistro} />,
      },
    ],
    []
  );

  const liveValidation = useMemo(() => {
    if (!formState) return null;
    return validateClientFiscalData({
      tipoPersona: formState.tipoPersona,
      nombreRazonSocial: formState.nombreRazonSocial,
      rfc: formState.rfc,
      regimenFiscal: formState.regimenFiscal,
      codigoPostalFiscal: formState.codigoPostalFiscal,
      codigoPostal: formState.codigoPostal,
      usoCfdiHabitual: formState.usoCfdiHabitual,
      correoFacturacion: formState.correoFacturacion,
      correo: formState.correo,
      esReceptorFiscal: formState.esReceptorFiscal,
    });
  }, [formState]);

  const handleExportCatalog = () => {
    const headers = [
      'ID',
      'Tipo Persona',
      'Nombre / Razón Social',
      'Nombre Comercial',
      'RFC',
      'Régimen Fiscal',
      'CP Fiscal',
      'Uso CFDI',
      'Correo Facturación',
      'Teléfono',
      'Estado Registro',
      'Activo',
    ];
    const lines = filteredClients.map((c) =>
      [
        c.id,
        c.tipoPersona,
        c.nombreRazonSocial,
        c.nombreComercial || '',
        c.rfc || '',
        c.regimenFiscal || '',
        c.codigoPostalFiscal || c.codigoPostal || '',
        c.usoCfdiHabitual || '',
        c.correoFacturacion || c.correo || '',
        c.telefono || '',
        c.estadoRegistro,
        c.activo ? 'Activo' : 'Inactivo',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...lines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clientes_receptores_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setFeedback({
      type: 'ok',
      msg: `Catálogo descargado (${filteredClients.length} registros en formato CSV seguro).`,
    });
  };

  const handleDownloadClientDossier = (client: ClientRecord) => {
    const lines = [
      'FACTURACIONLOOP — FICHA DE CLIENTE / RECEPTOR FISCAL',
      '=====================================================',
      `Nombre o Razón Social: ${client.nombreRazonSocial}`,
      `Nombre Comercial: ${client.nombreComercial || 'N/A'}`,
      `Tipo de Persona: ${client.tipoPersona}`,
      `Estado del Registro: ${client.estadoRegistro}`,
      `RFC: ${client.rfc || 'No capturado'}`,
      `Régimen Fiscal: ${client.regimenFiscal || 'No capturado'}`,
      `Código Postal Fiscal: ${client.codigoPostalFiscal || client.codigoPostal || 'No capturado'}`,
      `Uso CFDI Habitual: ${client.usoCfdiHabitual || 'No especificado'}`,
      `Correo Facturación: ${client.correoFacturacion || client.correo || 'No capturado'}`,
      `Teléfono: ${client.telefono || 'No capturado'}`,
      `Dirección: ${[client.direccion, client.ciudad, client.estado].filter(Boolean).join(', ') || 'No capturada'}`,
      `Verificación: ${client.fuenteVerificacion || 'Validación estructural pendiente'}`,
      `Notas internas: ${client.notasInternas || 'Sin notas'}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ficha_${(client.rfc || client.nombreRazonSocial).replace(/[^a-zA-Z0-9_-]/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState) return;
    setFormError('');
    if (!formState.nombreRazonSocial.trim()) {
      setFormError('Captura el nombre completo o razón social del cliente.');
      return;
    }
    if (formState.esReceptorFiscal && liveValidation && liveValidation.errors.length > 0) {
      setFormError(liveValidation.errors[0]);
      return;
    }
    try {
      setSavingForm(true);
      const rfcClean = formState.rfc.trim().toUpperCase();
      const isGenericRfc = rfcClean === 'XAXX010101000' || rfcClean === 'XEXX010101000';
      let duplicates = 0;
      if (rfcClean && !isGenericRfc && rfcClean.length >= 12) {
        try {
          const dup = await portalApi.checkClientRfcDuplicate(rfcClean, formState.id);
          duplicates = dup.duplicates?.length || 0;
        } catch {
          duplicates = 0;
        }
      }
      const payload = {
        tipoPersona: formState.tipoPersona,
        nombreRazonSocial: formState.nombreRazonSocial.trim(),
        nombreComercial: formState.nombreComercial.trim() || undefined,
        telefono: formState.telefono.trim() || undefined,
        correo: formState.correo.trim() || undefined,
        direccion: formState.direccion.trim() || undefined,
        ciudad: formState.ciudad.trim() || undefined,
        estado: formState.estado.trim() || undefined,
        codigoPostal: formState.codigoPostal.trim() || undefined,
        notasInternas: formState.notasInternas.trim() || undefined,
        esReceptorFiscal: formState.esReceptorFiscal,
        rfc: formState.rfc.trim().toUpperCase() || undefined,
        regimenFiscal: formState.regimenFiscal || undefined,
        codigoPostalFiscal: formState.codigoPostalFiscal.trim() || undefined,
        usoCfdiHabitual: formState.usoCfdiHabitual || undefined,
        correoFacturacion: formState.correoFacturacion.trim() || undefined,
        informacionAdicional: formState.informacionAdicional.trim() || undefined,
        activo: formState.activo,
      };
      let baseMsg: string;
      if (formState.id) {
        const updated = await portalApi.updateClient(formState.id, payload);
        if (selectedClient?.id === updated.id) setSelectedClient(updated);
        baseMsg = `Cliente actualizado (${updated.estadoRegistro}).`;
      } else {
        const created = await portalApi.createClient(payload);
        baseMsg = `${created.nombreRazonSocial} guardado como ${created.estadoRegistro}.`;
      }
      setFeedback(
        duplicates > 0
          ? {
              type: 'warn',
              msg: `${baseMsg} Aviso: ya existe${duplicates > 1 ? 'n' : ''} ${duplicates} registro(s) con el RFC ${rfcClean}; se guardó de todas formas.`,
            }
          : { type: 'ok', msg: baseMsg }
      );
      setFormState(null);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible guardar el cliente.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleActive = async (client: ClientRecord) => {
    const updated = await portalApi.toggleClientStatus(client.id);
    if (selectedClient?.id === updated.id) setSelectedClient(updated);
    await onRefresh();
    setFeedback({
      type: 'ok',
      msg: updated.activo
        ? `${updated.nombreRazonSocial} fue reactivado en tu catálogo.`
        : `${updated.nombreRazonSocial} fue marcado como inactivo.`,
    });
  };

  const handleDeleteClient = async (client: ClientRecord) => {
    if (
      !window.confirm(
        `¿Eliminar a ${client.nombreRazonSocial}? Esta acción lo quitará del catálogo de clientes y receptores fiscales.`
      )
    ) {
      return;
    }
    try {
      setDeletingClientId(client.id);
      await portalApi.deleteClient(client.id);
      if (selectedClient?.id === client.id) setSelectedClient(null);
      await onRefresh();
      setFeedback({
        type: 'ok',
        msg: `${client.nombreRazonSocial} fue eliminado del catálogo.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'No fue posible eliminar el cliente.',
      });
    } finally {
      setDeletingClientId(null);
    }
  };

  const handleCreateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient || !saleConcepto.trim() || Number(saleSubtotal) <= 0) return;
    try {
      setSavingSale(true);
      await portalApi.createSale({
        clientId: selectedClient.id,
        concepto: saleConcepto,
        fecha: new Date().toISOString().slice(0, 10),
        subtotal: Number(saleSubtotal),
        estadoPago: saleEstadoPago,
      });
      setSaleConcepto('');
      setSaleSubtotal('');
      setShowNewSaleForm(false);
      await onRefresh();
      setFeedback({
        type: 'ok',
        msg: `Venta registrada para ${selectedClient.nombreComercial || selectedClient.nombreRazonSocial}.`,
      });
    } finally {
      setSavingSale(false);
    }
  };

  const dossierData = useMemo(() => {
    if (!selectedClient) return null;
    const clientInvoices = invoices.filter(
      (i) =>
        i.direction === 'Emitida' &&
        (i.clientId === selectedClient.id ||
          (selectedClient.rfc &&
            i.rfcContraparte.toUpperCase() === selectedClient.rfc.toUpperCase()))
    );
    const clientSales = sales.filter((s) => s.clientId === selectedClient.id);
    const clientReceipts = receipts.filter(
      (r) =>
        r.clientId === selectedClient.id ||
        r.cliente.toLowerCase() === selectedClient.nombreRazonSocial.toLowerCase()
    );
    const clientDocs = documents.filter(
      (d) =>
        d.linkedClientId === selectedClient.id ||
        (selectedClient.rfc && d.descripcion.toUpperCase().includes(selectedClient.rfc.toUpperCase()))
    );
    const validation = validateClientFiscalData(selectedClient);
    return { clientInvoices, clientSales, clientReceipts, clientDocs, validation };
  }, [selectedClient, invoices, sales, receipts, documents]);

  return (
    <div className="space-y-5">
      {/* Header & Main Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Clientes y Receptores Fiscales
          </h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Administra tus contactos comerciales, valida datos fiscales CFDI 4.0 y factura con un clic.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setCatalogView('clientes');
              setFormState(createEmptyForm(false));
            }}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-semibold hover:border-[#00D9C0] transition-colors"
          >
            <UserPlus className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
            <span>Nuevo cliente</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCatalogView('receptores');
              setFormState(createEmptyForm(true));
            }}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0] transition-colors"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Registrar receptor fiscal</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-semibold hover:border-[#00D9C0]"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#C6A66B]" />
            <span>Importar clientes</span>
          </button>
          <button
            type="button"
            onClick={handleExportCatalog}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-semibold hover:border-[#00D9C0]"
          >
            <Download className="w-4 h-4" />
            <span>Descargar catálogo</span>
          </button>
        </div>
      </div>

      {/* Dos vistas: Clientes (comercial) y Receptores fiscales */}
      <div
        className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]"
        role="tablist"
        aria-label="Vistas del catálogo"
      >
        <button
          type="button"
          role="tab"
          aria-selected={catalogView === 'clientes'}
          onClick={() => setCatalogView('clientes')}
          className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors ${
            catalogView === 'clientes'
              ? 'bg-[#00D9C0] text-[#071A19]'
              : 'text-[#172322]/70 dark:text-[#D9E8E2]/70 hover:text-[#0E7A5F] dark:hover:text-[#00D9C0]'
          }`}
        >
          Clientes ({commercialCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={catalogView === 'receptores'}
          onClick={() => setCatalogView('receptores')}
          className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors ${
            catalogView === 'receptores'
              ? 'bg-[#00D9C0] text-[#071A19]'
              : 'text-[#172322]/70 dark:text-[#D9E8E2]/70 hover:text-[#0E7A5F] dark:hover:text-[#00D9C0]'
          }`}
        >
          Receptores fiscales ({receptorCount})
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-4">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Total de clientes</p>
          <p className="font-mono-tabular text-2xl font-bold mt-1">{summary.total}</p>
          <p className="text-[11px] text-[#0E7A5F] dark:text-[#55D6B0] mt-1">
            Directorio comercial y fiscal
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-4">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
            Receptores fiscales completos
          </p>
          <p className="font-mono-tabular text-2xl font-bold mt-1 text-[#0E7A5F] dark:text-[#55D6B0]">
            {summary.completos}
          </p>
          <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60 mt-1">
            Listos para CFDI 4.0
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-4">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
            Pendientes de información
          </p>
          <p className="font-mono-tabular text-2xl font-bold mt-1 text-[#C6A66B]">
            {summary.pendientes}
          </p>
          <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60 mt-1">
            Comerciales o RFC incompleto
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-4">
          <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">Clientes recientes</p>
          <p className="font-mono-tabular text-2xl font-bold mt-1">{summary.recientes}</p>
          <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60 mt-1">
            Registrados últimos 30 días
          </p>
        </div>
      </div>

      {!satPacConnected && (
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-xs text-[#172322]/80 dark:text-[#D9E8E2]/80">
          <Info className="w-4 h-4 text-[#C6A66B] shrink-0 mt-0.5" />
          <p>
            <strong className="text-[#071A19] dark:text-[#F2F7F5]">
              Validación estructural CFDI 4.0 activa:
            </strong>{' '}
            FacturacionLoop verifica formato de RFC, compatibilidad de régimen fiscal, código postal de 5 dígitos y uso de CFDI en el navegador. La verificación de estatus activo ante el padrón del SAT se habilitará al conectar un PAC o e.firma en backend.
          </p>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-[#55D6B0]/15 border-[#55D6B0]/40 text-[#0E7A5F] dark:text-[#55D6B0]'
              : feedback.type === 'warn'
                ? 'bg-[#C6A66B]/15 border-[#C6A66B]/40 text-[#8A6D2F] dark:text-[#E7C77E]'
                : 'bg-[#DC2626]/10 border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : feedback.type === 'warn' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline">
            Cerrar
          </button>
        </div>
      )}

      {/* Universal Filter Bar & View Switcher */}
      <UniversalFilterBar
        moduleKey="clientes"
        filter={activeFilter}
        onChange={setActiveFilter}
        totalResults={filteredClients.length}
        viewMode={activeViewMode}
        onViewModeChange={handleViewMode}
        facets={{
          searchPlaceholder: 'Buscar por nombre, razón social, RFC, correo o teléfono...',
          operationTypes: { label: 'Tipo de persona', options: ['Moral', 'Física'] },
          statuses: {
            label: 'Estado del registro',
            options: [
              'Receptor fiscal completo',
              'Receptor fiscal incompleto',
              'Contacto comercial',
            ],
          },
          categories: { label: 'Uso CFDI habitual', options: clientUsos },
          establishments: { label: 'Ciudad / Estado', options: clientLocations },
          showArchivedToggle: true,
        }}
      />

      {/* Directory: Table vs Compact List */}
      {activeViewMode === 'tabla' ? (
        <ConfigurableTable
          moduleKey="clientes"
          rows={filteredClients}
          rowKey={(c) => c.id}
          columns={clientColumns}
          defaultSortKey="nombre"
          defaultSortDir="asc"
          emptyMessage={
            catalogView === 'clientes' && receptorCount > 0
              ? `No hay clientes comerciales. Tienes ${receptorCount} receptor(es) fiscal(es) en la pestaña «Receptores fiscales».`
              : catalogView === 'receptores' && commercialCount > 0
                ? `No hay receptores fiscales. Tienes ${commercialCount} cliente(s) comercial(es) en la pestaña «Clientes».`
                : 'No hay clientes o receptores que coincidan con tu filtro.'
          }
          onRowClick={(c) => {
            setSelectedClient(c);
            setDossierTab('resumen');
          }}
          renderActions={(c) => (
            <div className="inline-flex items-center gap-1.5">
              {c.estadoRegistro === 'Receptor fiscal completo' && c.activo && (
                <button
                  type="button"
                  onClick={() => onCreateInvoiceForClient(c)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#00D9C0]/15 text-[#0E7A5F] dark:text-[#55D6B0] border border-[#00D9C0]/30 text-xs font-semibold hover:bg-[#00D9C0]/25"
                  title="Crear factura CFDI para este receptor"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Facturar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setFormState(clientToForm(c))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedClient(c);
                  setDossierTab('resumen');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
              >
                <span>Ficha</span>
              </button>
              <button
                type="button"
                disabled={deletingClientId === c.id}
                onClick={() => handleDeleteClient(c)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium text-[#B91C1C] dark:text-[#F87171] hover:border-[#DC2626] disabled:opacity-50"
                title="Eliminar cliente o receptor fiscal"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          renderMobileCard={(c) => (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{c.nombreRazonSocial}</p>
                  <p className="text-xs font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65 mt-0.5">
                    {c.rfc || 'Sin RFC'} · Persona {c.tipoPersona}
                  </p>
                </div>
                <SemanticStatus status={c.estadoRegistro} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate max-w-[180px]">
                  {c.correoFacturacion || c.correo || c.telefono || 'Sin contacto'}
                </span>
                <div className="flex items-center gap-2">
                  {c.estadoRegistro === 'Receptor fiscal completo' && c.activo && (
                    <button
                      type="button"
                      onClick={() => onCreateInvoiceForClient(c)}
                      className="min-h-[40px] px-3 rounded-lg bg-[#00D9C0] text-[#071A19] text-xs font-semibold"
                    >
                      Facturar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClient(c);
                      setDossierTab('resumen');
                    }}
                    className="min-h-[40px] px-3 rounded-lg bg-[#102B29] text-[#F2F7F5] text-xs font-medium"
                  >
                    Ver ficha
                  </button>
                  <button
                    type="button"
                    disabled={deletingClientId === c.id}
                    onClick={() => handleDeleteClient(c)}
                    className="min-h-[40px] px-3 rounded-lg border border-[#DC2626]/40 text-[#B91C1C] dark:text-[#F87171] text-xs font-medium disabled:opacity-50"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </div>
          )}
        />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {filteredClients.length === 0 ? (
            <div className="p-10 text-center space-y-2.5">
              <UserCheck className="w-8 h-8 text-[#55D6B0] mx-auto" />
              <p className="font-display font-semibold">
                {catalogView === 'clientes' && receptorCount > 0
                  ? `Tienes ${receptorCount} receptor(es) fiscal(es) registrado(s)`
                  : catalogView === 'receptores' && commercialCount > 0
                    ? `Tienes ${commercialCount} cliente(s) comercial(es) registrado(s)`
                    : 'No hay clientes o receptores que coincidan con tu filtro'}
              </p>
              {catalogView === 'clientes' && receptorCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setCatalogView('receptores')}
                  className="text-xs font-semibold text-[#0E7A5F] dark:text-[#00D9C0] underline"
                >
                  Ver receptores fiscales
                </button>
              ) : catalogView === 'receptores' && commercialCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setCatalogView('clientes')}
                  className="text-xs font-semibold text-[#0E7A5F] dark:text-[#00D9C0] underline"
                >
                  Ver clientes comerciales
                </button>
              ) : (
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  Registra un nuevo cliente comercial, captura un receptor fiscal o importa un archivo CSV.
                </p>
              )}
            </div>
          ) : (
            filteredClients.map((c) => (
              <div
                key={c.id}
                onClick={() => {
                  setSelectedClient(c);
                  setDossierTab('resumen');
                }}
                className={`p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#F2F7F5]/65 dark:hover:bg-[#071A19]/40 cursor-pointer transition-colors ${
                  !c.activo ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#00D9C0]/12 flex items-center justify-center shrink-0 mt-0.5">
                    {c.tipoPersona === 'Moral' ? (
                      <Building2 className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                    ) : (
                      <User className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm truncate">{c.nombreRazonSocial}</p>
                      <SemanticStatus status={c.estadoRegistro} />
                    </div>
                    <p className="text-xs font-mono-tabular text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
                      {c.rfc || 'Sin RFC'} · Persona {c.tipoPersona}
                      {c.regimenFiscal ? ` · ${c.regimenFiscal}` : ''}
                    </p>
                    <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60 mt-0.5">
                      {c.correoFacturacion || c.correo || 'Sin correo'}
                      {c.telefono ? ` · ${c.telefono}` : ''}
                      {!c.activo ? ' · Inactivo' : ''}
                    </p>
                  </div>
                </div>
                <div
                  className="flex flex-wrap items-center justify-end gap-2 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {c.estadoRegistro === 'Receptor fiscal completo' && c.activo && (
                    <button
                      type="button"
                      onClick={() => onCreateInvoiceForClient(c)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#00D9C0]/15 text-[#0E7A5F] dark:text-[#55D6B0] border border-[#00D9C0]/30 text-xs font-semibold hover:bg-[#00D9C0]/25"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      <span>Facturar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFormState(clientToForm(c))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClient(c);
                      setDossierTab('resumen');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                  >
                    <span>Ficha</span>
                  </button>
                  <button
                    type="button"
                    disabled={deletingClientId === c.id}
                    onClick={() => handleDeleteClient(c)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium text-[#B91C1C] dark:text-[#F87171] hover:border-[#DC2626] disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Create / Edit Client Modal */}
      {formState && liveValidation && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveClient}
            className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440]">
              <div>
                <h2 className="font-display text-lg font-bold">
                  {formState.id
                    ? 'Editar cliente o receptor fiscal'
                    : formState.esReceptorFiscal
                    ? 'Registrar receptor fiscal (CFDI 4.0)'
                    : 'Nuevo cliente comercial'}
                </h2>
                <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                  Puedes guardar solo datos de contacto o completar los requisitos fiscales para facturar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormState(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              {formError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Datos generales */}
              <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                <h3 className="font-display text-sm font-bold">1. Datos generales y comerciales</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium mb-1">Tipo de persona *</label>
                    <select
                      value={formState.tipoPersona}
                      onChange={(e) => {
                        const tp = e.target.value as 'Física' | 'Moral';
                        const validReg = SAT_REGIMENES_FISCALES.find((r) =>
                          r.appliesTo.includes(tp)
                        );
                        setFormState((s) =>
                          s
                            ? {
                                ...s,
                                tipoPersona: tp,
                                regimenFiscal: validReg?.label || '',
                              }
                            : s
                        );
                      }}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    >
                      <option value="Moral">Persona Moral</option>
                      <option value="Física">Persona Física</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Nombre completo o Razón social *</label>
                    <input
                      type="text"
                      required
                      value={formState.nombreRazonSocial}
                      onChange={(e) =>
                        setFormState((s) =>
                          s ? { ...s, nombreRazonSocial: e.target.value } : s
                        )
                      }
                      placeholder="Ej. Servicios Técnicos del Centro S.A. de C.V."
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Nombre comercial (opcional)</label>
                    <input
                      type="text"
                      value={formState.nombreComercial}
                      onChange={(e) =>
                        setFormState((s) => (s ? { ...s, nombreComercial: e.target.value } : s))
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Teléfono</label>
                    <input
                      type="tel"
                      value={formState.telefono}
                      onChange={(e) =>
                        setFormState((s) => (s ? { ...s, telefono: e.target.value } : s))
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Correo electrónico</label>
                    <input
                      type="email"
                      value={formState.correo}
                      onChange={(e) =>
                        setFormState((s) => (s ? { ...s, correo: e.target.value } : s))
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Dirección comercial</label>
                    <input
                      type="text"
                      value={formState.direccion}
                      onChange={(e) =>
                        setFormState((s) => (s ? { ...s, direccion: e.target.value } : s))
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                    <div>
                      <label className="block font-medium mb-1">Ciudad</label>
                      <input
                        type="text"
                        value={formState.ciudad}
                        onChange={(e) =>
                          setFormState((s) => (s ? { ...s, ciudad: e.target.value } : s))
                        }
                        className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Estado</label>
                      <input
                        type="text"
                        value={formState.estado}
                        onChange={(e) =>
                          setFormState((s) => (s ? { ...s, estado: e.target.value } : s))
                        }
                        className="w-full min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1">CP comercial</label>
                      <input
                        type="text"
                        maxLength={5}
                        value={formState.codigoPostal}
                        onChange={(e) =>
                          setFormState((s) =>
                            s ? { ...s, codigoPostal: e.target.value.replace(/\D/g, '') } : s
                          )
                        }
                        className="w-full min-h-[38px] px-3 font-mono-tabular rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium mb-1">Notas internas</label>
                    <textarea
                      rows={2}
                      value={formState.notasInternas}
                      onChange={(e) =>
                        setFormState((s) => (s ? { ...s, notasInternas: e.target.value } : s))
                      }
                      className="w-full p-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                    />
                  </div>
                </div>
              </div>

              {/* Datos fiscales */}
              <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      2. Datos fiscales (Receptor CFDI 4.0)
                    </h3>
                    <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      Activa esta sección si emitirás facturas CFDI a este cliente.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formState.esReceptorFiscal}
                      onChange={(e) =>
                        setFormState((s) =>
                          s ? { ...s, esReceptorFiscal: e.target.checked } : s
                        )
                      }
                      className="w-4 h-4 accent-[#00D9C0]"
                    />
                    <span>Habilitar como receptor fiscal</span>
                  </label>
                </div>

                {formState.esReceptorFiscal && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-[#D9E8E2] dark:border-[#1E4440]">
                    <div>
                      <label className="block font-medium mb-1">RFC *</label>
                      <input
                        type="text"
                        maxLength={13}
                        value={formState.rfc}
                        onChange={(e) =>
                          setFormState((s) =>
                            s ? { ...s, rfc: e.target.value.toUpperCase() } : s
                          )
                        }
                        placeholder="12 caracteres Moral / 13 Física"
                        className="w-full min-h-[40px] px-3 font-mono-tabular uppercase rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      />
                    </div>
                    {rfcDuplicate.length > 0 && (
                      <div className="sm:col-span-2 flex items-start gap-2 p-2.5 rounded-xl bg-[#C6A66B]/12 border border-[#C6A66B]/35 text-[11px] text-[#8A6D2F] dark:text-[#E7C77E]">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          RFC ya registrado en: {rfcDuplicate.map((d) => d.nombreRazonSocial).join(', ')}. Puedes guardarlo de todas formas.
                        </span>
                      </div>
                    )}
                    <div>
                      <label className="block font-medium mb-1">Código postal fiscal *</label>
                      <input
                        type="text"
                        maxLength={5}
                        value={formState.codigoPostalFiscal}
                        onChange={(e) =>
                          setFormState((s) =>
                            s
                              ? { ...s, codigoPostalFiscal: e.target.value.replace(/\D/g, '') }
                              : s
                          )
                        }
                        placeholder="5 dígitos del domicilio fiscal"
                        className="w-full min-h-[40px] px-3 font-mono-tabular rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium mb-1">Régimen fiscal (SAT) *</label>
                      <select
                        value={formState.regimenFiscal}
                        onChange={(e) =>
                          setFormState((s) => (s ? { ...s, regimenFiscal: e.target.value } : s))
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      >
                        <option value="">Selecciona régimen fiscal</option>
                        {SAT_REGIMENES_FISCALES.filter((r) =>
                          r.appliesTo.includes(formState.tipoPersona)
                        ).map((r) => (
                          <option key={r.code} value={r.label}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Uso de CFDI habitual</label>
                      <select
                        value={formState.usoCfdiHabitual}
                        onChange={(e) =>
                          setFormState((s) =>
                            s ? { ...s, usoCfdiHabitual: e.target.value } : s
                          )
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      >
                        {SAT_USOS_CFDI.filter((u) =>
                          u.appliesTo.includes(formState.tipoPersona)
                        ).map((u) => (
                          <option key={u.code} value={u.label}>
                            {u.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1">Correo para envío de CFDI</label>
                      <input
                        type="email"
                        value={formState.correoFacturacion}
                        onChange={(e) =>
                          setFormState((s) =>
                            s ? { ...s, correoFacturacion: e.target.value } : s
                          )
                        }
                        placeholder="facturas@empresa.mx"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                      />
                    </div>
                  </div>
                )}

                {/* Live Validation Feedback */}
                <div className="p-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">Resultado de validación estructural</span>
                    <SemanticStatus status={liveValidation.estadoRegistro} />
                  </div>
                  {liveValidation.errors.length > 0 && (
                    <ul className="space-y-1 text-[#B91C1C] dark:text-[#F87171]">
                      {liveValidation.errors.map((err, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{err}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {liveValidation.verifiedChecks.length > 0 && (
                    <ul className="space-y-1 text-[#0E7A5F] dark:text-[#55D6B0]">
                      {liveValidation.verifiedChecks.map((chk, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{chk}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60">
                    La verificación comprueba formato y compatibilidad CFDI 4.0 localmente. La validación en vivo ante el padrón del SAT depende de conectar el servicio PAC en backend.
                  </p>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#D9E8E2] dark:border-[#1E4440] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setFormState(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="min-h-[42px] px-5 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0] disabled:opacity-50"
              >
                {savingForm ? 'Guardando...' : formState.id ? 'Guardar cambios' : 'Guardar registro'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Individual Client Dossier Modal */}
      {selectedClient && dossierData && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-4xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl overflow-hidden">
            {/* Dossier Header */}
            <div className="px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold truncate">
                    {selectedClient.nombreRazonSocial}
                  </h2>
                  <SemanticStatus status={selectedClient.estadoRegistro} />
                </div>
                <p className="text-xs font-mono-tabular text-[#172322]/65 dark:text-[#D9E8E2]/65 mt-0.5">
                  Persona {selectedClient.tipoPersona} · RFC: {selectedClient.rfc || 'No capturado'} · Alta: {formatShortDate(selectedClient.fechaRegistro)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedClient(null);
                  setShowNewSaleForm(false);
                }}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Action Bar */}
            <div className="px-6 py-3 bg-white/60 dark:bg-[#071A19]/40 border-b border-[#D9E8E2] dark:border-[#1E4440] flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFormState(clientToForm(selectedClient))}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-medium hover:border-[#00D9C0]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar información</span>
              </button>
              <button
                type="button"
                disabled={!selectedClient.activo}
                onClick={() => onCreateInvoiceForClient(selectedClient)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#00D9C0] text-[#071A19] text-xs font-semibold hover:bg-[#55D6B0] disabled:opacity-50"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Crear factura para este receptor</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDossierTab('ventas');
                  setShowNewSaleForm(true);
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-medium hover:border-[#00D9C0]"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                <span>Registrar venta</span>
              </button>
              <button
                type="button"
                onClick={() => onRegisterReceiptForClient(selectedClient)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-medium hover:border-[#00D9C0]"
              >
                <Receipt className="w-3.5 h-3.5 text-[#C6A66B]" />
                <span>Registrar pago</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadClientDossier(selectedClient)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-medium hover:border-[#00D9C0]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar ficha</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleActive(selectedClient)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-medium hover:border-[#DC2626]"
              >
                <Power className="w-3.5 h-3.5" />
                <span>{selectedClient.activo ? 'Desactivar' : 'Reactivar'}</span>
              </button>
              <button
                type="button"
                disabled={deletingClientId === selectedClient.id}
                onClick={() => handleDeleteClient(selectedClient)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] bg-white dark:bg-[#102B29] text-xs font-medium text-[#B91C1C] dark:text-[#F87171] hover:border-[#DC2626] disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar</span>
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-3 flex items-center gap-2 overflow-x-auto border-b border-[#D9E8E2] dark:border-[#1E4440]">
              {(
                [
                  { id: 'resumen', label: 'Datos generales y fiscales' },
                  { id: 'facturas', label: `Facturas (${dossierData.clientInvoices.length})` },
                  { id: 'ventas', label: `Ventas (${dossierData.clientSales.length})` },
                  { id: 'pagos', label: `Pagos (${dossierData.clientReceipts.length})` },
                  { id: 'documentos', label: `Documentos (${dossierData.clientDocs.length})` },
                  { id: 'notas', label: 'Notas' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDossierTab(t.id)}
                  className={`pb-2.5 px-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                    dossierTab === t.id
                      ? 'border-[#00D9C0] text-[#071A19] dark:text-[#00D9C0]'
                      : 'border-transparent text-[#172322]/60 dark:text-[#D9E8E2]/60'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              {dossierTab === 'resumen' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] space-y-2.5">
                    <h4 className="font-display text-sm font-bold">Datos comerciales y contacto</h4>
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                        <span>{selectedClient.correo || 'Sin correo comercial'}</span>
                      </p>
                      <p className="flex items-center gap-2 font-mono-tabular">
                        <Phone className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                        <span>{selectedClient.telefono || 'Sin teléfono'}</span>
                      </p>
                      <p className="flex items-start gap-2">
                        <MapPin className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0] mt-0.5 shrink-0" />
                        <span>
                          {[
                            selectedClient.direccion,
                            selectedClient.ciudad,
                            selectedClient.estado,
                            selectedClient.codigoPostal ? `CP ${selectedClient.codigoPostal}` : '',
                          ]
                            .filter(Boolean)
                            .join(', ') || 'Sin domicilio registrado'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] space-y-2.5">
                    <h4 className="font-display text-sm font-bold">Perfil fiscal CFDI 4.0</h4>
                    <div className="space-y-1.5">
                      <p>
                        <span className="text-[#172322]/60 dark:text-[#D9E8E2]/60">RFC:</span>{' '}
                        <strong className="font-mono-tabular">
                          {selectedClient.rfc || 'Pendiente'}
                        </strong>
                      </p>
                      <p>
                        <span className="text-[#172322]/60 dark:text-[#D9E8E2]/60">Régimen:</span>{' '}
                        <strong>{selectedClient.regimenFiscal || 'Pendiente'}</strong>
                      </p>
                      <p>
                        <span className="text-[#172322]/60 dark:text-[#D9E8E2]/60">CP Fiscal:</span>{' '}
                        <strong className="font-mono-tabular">
                          {selectedClient.codigoPostalFiscal || 'Pendiente'}
                        </strong>
                      </p>
                      <p>
                        <span className="text-[#172322]/60 dark:text-[#D9E8E2]/60">Uso CFDI:</span>{' '}
                        <strong>{selectedClient.usoCfdiHabitual || 'Por definir'}</strong>
                      </p>
                      <p>
                        <span className="text-[#172322]/60 dark:text-[#D9E8E2]/60">
                          Correo facturación:
                        </span>{' '}
                        <strong>
                          {selectedClient.correoFacturacion || selectedClient.correo || 'Pendiente'}
                        </strong>
                      </p>
                    </div>
                  </div>

                  {/* Verification Audit Box */}
                  <div className="md:col-span-2 p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-bold">
                        Estado de verificación fiscal
                      </h4>
                      <span className="text-[11px] font-mono-tabular text-[#172322]/60 dark:text-[#D9E8E2]/60">
                        {selectedClient.ultimaVerificacion
                          ? `Última revisión: ${formatShortDate(selectedClient.ultimaVerificacion)}`
                          : 'Sin revisión fiscal aún'}
                      </span>
                    </div>
                    <p className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
                      Fuente:{' '}
                      {selectedClient.fuenteVerificacion ||
                        'Solo contacto comercial (sin validación fiscal)'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <p className="font-semibold text-[#0E7A5F] dark:text-[#55D6B0] mb-1">
                          Datos capturados ({dossierData.validation.capturedFields.length})
                        </p>
                        <ul className="space-y-0.5 text-[#172322]/75 dark:text-[#D9E8E2]/75">
                          {dossierData.validation.capturedFields.map((f) => (
                            <li key={f}>• {f}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="font-semibold text-[#C6A66B] mb-1">
                          Datos pendientes ({dossierData.validation.pendingFields.length})
                        </p>
                        {dossierData.validation.pendingFields.length === 0 ? (
                          <p className="text-[#0E7A5F] dark:text-[#55D6B0]">
                            Expediente fiscal completo para timbrado CFDI 4.0.
                          </p>
                        ) : (
                          <ul className="space-y-0.5 text-[#172322]/75 dark:text-[#D9E8E2]/75">
                            {dossierData.validation.pendingFields.map((f) => (
                              <li key={f}>• {f}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {dossierTab === 'facturas' && (
                <div className="space-y-2.5">
                  {dossierData.clientInvoices.length === 0 ? (
                    <div className="p-6 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] text-center text-xs space-y-2">
                      <FileText className="w-6 h-6 text-[#55D6B0] mx-auto" />
                      <p>Aún no hay facturas emitidas vinculadas a este receptor.</p>
                    </div>
                  ) : (
                    dossierData.clientInvoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-mono-tabular font-semibold">
                            {inv.serie}-{inv.folio} · {inv.tipoComprobante || 'Ingreso'} ·{' '}
                            {formatShortDate(inv.fechaEmision)}
                          </p>
                          <p className="text-[#172322]/65 dark:text-[#D9E8E2]/65 mt-0.5">
                            {inv.concepto}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <SemanticStatus status={inv.estadoTimbrado} />
                          <span className="font-mono-tabular font-bold text-sm">
                            {formatCurrencyMXN(inv.total)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {dossierTab === 'ventas' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-display text-sm font-bold">Historial de ventas</h4>
                    <button
                      type="button"
                      onClick={() => setShowNewSaleForm((v) => !v)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#00D9C0] text-[#071A19] text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nueva venta</span>
                    </button>
                  </div>

                  {showNewSaleForm && (
                    <form
                      onSubmit={handleCreateSale}
                      className="p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#00D9C0]/40 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
                    >
                      <div className="sm:col-span-2">
                        <label className="block font-medium mb-1">Concepto de venta *</label>
                        <input
                          type="text"
                          required
                          value={saleConcepto}
                          onChange={(e) => setSaleConcepto(e.target.value)}
                          placeholder="Ej. Servicio de consultoría mensual"
                          className="w-full min-h-[38px] px-3 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Subtotal MXN *</label>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          required
                          value={saleSubtotal}
                          onChange={(e) => setSaleSubtotal(e.target.value)}
                          className="w-full min-h-[38px] px-3 font-mono-tabular rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                        />
                      </div>
                      <div>
                        <label className="block font-medium mb-1">Estado de pago</label>
                        <select
                          value={saleEstadoPago}
                          onChange={(e) =>
                            setSaleEstadoPago(e.target.value as 'Pagada' | 'Pendiente de pago')
                          }
                          className="w-full min-h-[38px] px-3 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47]"
                        >
                          <option value="Pendiente de pago">Pendiente de pago</option>
                          <option value="Pagada">Pagada</option>
                        </select>
                      </div>
                      <div className="sm:col-span-4 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowNewSaleForm(false)}
                          className="px-3 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={savingSale}
                          className="px-4 py-1.5 rounded-lg bg-[#00D9C0] text-[#071A19] font-semibold"
                        >
                          {savingSale ? 'Guardando...' : 'Guardar venta'}
                        </button>
                      </div>
                    </form>
                  )}

                  {dossierData.clientSales.length === 0 ? (
                    <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      No hay ventas registradas para este cliente.
                    </p>
                  ) : (
                    dossierData.clientSales.map((s) => (
                      <div
                        key={s.id}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold">{s.concepto}</p>
                          <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60 mt-0.5 font-mono-tabular">
                            Fecha: {formatShortDate(s.fecha)} · IVA: {formatCurrencyMXN(s.iva)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <SemanticStatus status={s.estadoPago} />
                          <span className="font-mono-tabular font-bold text-sm">
                            {formatCurrencyMXN(s.total)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {dossierTab === 'pagos' && (
                <div className="space-y-2.5">
                  {dossierData.clientReceipts.length === 0 ? (
                    <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      No hay pagos o comprobantes registrados para este cliente.
                    </p>
                  ) : (
                    dossierData.clientReceipts.map((r) => (
                      <div
                        key={r.id}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold">
                            {r.tipoRecibo || 'Recibo de pago'} · {r.referencia}
                          </p>
                          <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60 mt-0.5">
                            {r.concepto} · {formatShortDate(r.fechaPago)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <SemanticStatus status={r.estadoRevision} />
                          <span className="font-mono-tabular font-bold text-sm">
                            {formatCurrencyMXN(r.monto)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {dossierTab === 'documentos' && (
                <div className="space-y-2.5">
                  {dossierData.clientDocs.length === 0 ? (
                    <div className="p-6 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] text-center text-xs space-y-2">
                      <FolderOpen className="w-6 h-6 text-[#55D6B0] mx-auto" />
                      <p>No hay documentos relacionados directamente con este cliente.</p>
                      {onNavigateToDocument && (
                        <button
                          type="button"
                          onClick={onNavigateToDocument}
                          className="text-[#0E7A5F] dark:text-[#00D9C0] font-semibold underline"
                        >
                          Ir a Mis Documentos para vincular archivos
                        </button>
                      )}
                    </div>
                  ) : (
                    dossierData.clientDocs.map((d) => (
                      <div
                        key={d.id}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold">{d.nombreArchivo}</p>
                          <p className="text-[#172322]/60 dark:text-[#D9E8E2]/60">
                            {d.categoria} · {formatShortDate(d.fechaSubida)}
                          </p>
                        </div>
                        <SemanticStatus status={d.estado} />
                      </div>
                    ))
                  )}
                </div>
              )}

              {dossierTab === 'notas' && (
                <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/65 border border-[#D9E8E2] dark:border-[#244B47] text-xs space-y-2">
                  <h4 className="font-display text-sm font-bold">Notas internas y observaciones</h4>
                  <p>{selectedClient.notasInternas || 'Sin notas internas registradas.'}</p>
                  {selectedClient.informacionAdicional && (
                    <p className="text-[#172322]/70 dark:text-[#D9E8E2]/70 pt-2 border-t border-[#D9E8E2] dark:border-[#1E4440]">
                      Info adicional de facturación: {selectedClient.informacionAdicional}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {showImportModal && (
        <ClientCsvImportModal
          existingClients={clients}
          onClose={() => setShowImportModal(false)}
          onImported={async ({ createdCount, skippedDuplicates }) => {
            setShowImportModal(false);
            await onRefresh();
            setFeedback({
              type: 'ok',
              msg:
                skippedDuplicates > 0
                  ? `Se importaron ${createdCount} registro(s). Se omitieron ${skippedDuplicates} RFC duplicados.`
                  : `Se importaron ${createdCount} cliente(s) correctamente al catálogo.`,
            });
          }}
        />
      )}
    </div>
  );
};
