import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Crop,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileText,
  History,
  Info,
  Link2,
  MessageSquarePlus,
  RotateCw,
  Save,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ExpenseCategory,
  ExpenseRecord,
  InvoiceRecord,
  PortalDocument,
} from '../types/portal';
import { portalApi } from '../lib/api';
import { apiFetch } from '../lib/apiClient';
import {
  formatCurrencyMXN,
  formatDateTime,
  formatShortDate,
} from '../lib/formatters';
import {
  expenseRecordToDraft,
  type ExpenseAutoFillDraft,
} from '../services/expenseOcrProvider';
import { ConfidenceIndicator, SemanticStatus } from './StatusText';
import { PRIMARY_EXPENSE_CATEGORIES } from './ExpenseCaptureModal';

interface ExpenseDetailModalProps {
  expense: ExpenseRecord | null;
  documents: PortalDocument[];
  invoices: InvoiceRecord[];
  actorName: string;
  accountantName: string;
  onClose: () => void;
  onUpdated: (updated: ExpenseRecord) => void;
  onRefresh: () => Promise<void>;
}

const PAYMENT_FORMS = [
  'Tarjeta corporativa',
  'Tarjeta de crédito',
  'Tarjeta de débito',
  'Transferencia SPEI',
  'Cargo domiciliado',
  'Efectivo',
  'Efectivo caja chica',
  'Por definir',
];

const FIELD_LABELS: Record<string, string> = {
  tipoComprobante: 'Tipo de comprobante',
  concepto: 'Concepto',
  descripcionDetallada: 'Descripción detallada',
  folioTicket: 'Folio / ticket',
  numeroOperacion: 'Número de operación',
  numeroAutorizacion: 'No. autorización',
  referenciaPago: 'Referencia de pago',
  cajaTerminal: 'Caja / terminal',
  proveedor: 'Establecimiento',
  razonSocialEmisor: 'Razón social emisor',
  rfcEmisor: 'RFC emisor',
  sucursal: 'Sucursal',
  domicilio: 'Dirección completa',
  ciudad: 'Ciudad',
  estado: 'Estado',
  codigoPostal: 'Código postal',
  fecha: 'Fecha',
  hora: 'Hora',
  formaPago: 'Forma de pago',
  metodoPago: 'Método de pago',
  bancoInstitucion: 'Banco / institución',
  ultimos4Tarjeta: 'Tarjeta',
  subtotal: 'Subtotal',
  iva: 'IVA',
  ieps: 'IEPS',
  otrosImpuestos: 'Otros impuestos',
  descuento: 'Descuento',
  propina: 'Propina',
  monto: 'Total',
  montoPagado: 'Monto pagado',
  cambio: 'Cambio',
  uuid: 'UUID CFDI',
};

export const ExpenseDetailModal: React.FC<ExpenseDetailModalProps> = ({
  expense,
  documents,
  invoices,
  actorName,
  accountantName,
  onClose,
  onUpdated,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'resumen' | 'documento' | 'notas'>('resumen');
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<ExpenseAutoFillDraft | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Document viewer states
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null);
  const [thumbBlobUrl, setThumbBlobUrl] = useState<string | null>(null);
  const [thumbLoading, setThumbLoading] = useState<boolean>(false);
  const [thumbError, setThumbError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let currentObjectUrl: string | null = null;

    const rawEv = expense?.evidence as (Record<string, unknown> | null | undefined);
    let rawThumb = '';
    if (rawEv && typeof rawEv === 'object') {
      const ev = rawEv as Record<string, unknown>;
      const evThumb = typeof ev.thumbUrl === 'string' ? ev.thumbUrl.trim() : '';
      const evSecure = typeof ev.secureUrl === 'string' ? ev.secureUrl.trim() : '';
      const evPublicId = typeof ev.publicId === 'string' ? ev.publicId.trim() : '';
      const evFormat = typeof ev.format === 'string' ? ev.format.trim() : '';
      if (evThumb) {
        rawThumb = evThumb;
      } else if (evSecure) {
        rawThumb = evSecure;
      } else if (evPublicId) {
        const ext = evFormat ? `.${evFormat}` : '';
        rawThumb = `https://res.cloudinary.com/fdi2ldth/image/upload/w_200,h_200,c_thumb/${evPublicId}${ext}`;
      }
    }

    if (!rawThumb && expense?.documentoId) {
      const nombre = (expense.archivoNombre || '').toLowerCase();
      if (!nombre.endsWith('.xml')) {
        rawThumb = `/documents/${encodeURIComponent(expense.documentoId)}/download`;
      }
    }

    setThumbError(null);
    setThumbBlobUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return null;
    });

    if (!rawThumb || !expense) {
      setThumbLoading(false);
      return;
    }

    if (rawThumb.startsWith('data:') || rawThumb.startsWith('blob:')) {
      setThumbBlobUrl(rawThumb);
      setThumbLoading(false);
      return;
    }

    setThumbLoading(true);
    const isExternal = /^https?:\/\//i.test(rawThumb);
    const fetcher = isExternal ? fetch : apiFetch;
    fetcher(rawThumb)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) {
          URL.revokeObjectURL(URL.createObjectURL(blob));
          return;
        }
        const objUrl = URL.createObjectURL(blob);
        currentObjectUrl = objUrl;
        setThumbBlobUrl(objUrl);
        setThumbError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setThumbError(
            err instanceof Error ? err.message : 'No se pudo cargar la miniatura.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setThumbLoading(false);
      });

    return () => {
      cancelled = true;
      if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl);
      }
    };
  }, [expense?.id, expense?.evidence]);
  const [showOcrText, setShowOcrText] = useState(false);
  const [showJson, setShowJson] = useState(false);

  // Notes state
  const [noteRole, setNoteRole] = useState<'empresario' | 'contador'>('empresario');
  const [noteText, setNoteText] = useState('');
  const [noteProyecto, setNoteProyecto] = useState('');
  const [noteMotivo, setNoteMotivo] = useState('');
  const [noteArea, setNoteArea] = useState('');
  const [noteAutorizado, setNoteAutorizado] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Link & Accountant Review states
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [linkTarget, setLinkTarget] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (expense) {
      setActiveTab('resumen');
      setIsEditing(false);
      setDraft(expenseRecordToDraft(expense));
      setZoom(1);
      setRotation(0);
      setActiveFieldKey(null);
      setShowOcrText(false);
      setShowJson(false);
      setNoteText('');
      setNoteProyecto('');
      setNoteMotivo('');
      setNoteArea('');
      setNoteAutorizado('');
      setShowLinkBox(false);
      setLinkTarget('');
      setReviewComment('');
      setFeedback(null);
      setError(null);
    }
  }, [expense?.id]);

  const linkedDoc = useMemo(
    () => (expense?.documentoId ? documents.find((d) => d.id === expense.documentoId) : undefined),
    [documents, expense?.documentoId]
  );

  const storedFile = useMemo(
    () => portalApi.getStoredFilePreview(expense?.documentoId),
    [expense?.documentoId]
  );

  const linkOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string; docId?: string; invId?: string }> = [];
    invoices.forEach((inv) => {
      opts.push({
        value: `inv:${inv.id}`,
        invId: inv.id,
        label: `CFDI ${inv.serie}-${inv.folio} · ${inv.nombreContraparte} (${formatCurrencyMXN(inv.total)})`,
      });
    });
    documents.forEach((doc) => {
      if (doc.id !== expense?.documentoId) {
        opts.push({
          value: `doc:${doc.id}`,
          docId: doc.id,
          label: `Documento · ${doc.nombreArchivo} (${doc.categoria})`,
        });
      }
    });
    return opts;
  }, [invoices, documents, expense?.documentoId]);

  if (!expense) return null;

  const activeBbox = activeFieldKey ? expense.fieldConfidences?.[activeFieldKey]?.bbox : undefined;

  const isXmlFile = Boolean(
    storedFile?.mimeType.includes('xml') ||
      expense.archivoNombre?.toLowerCase().endsWith('.xml') ||
      linkedDoc?.tipoArchivo === 'XML'
  );
  const isPdfFile = Boolean(
    storedFile?.mimeType.includes('pdf') ||
      expense.archivoNombre?.toLowerCase().endsWith('.pdf') ||
      linkedDoc?.tipoArchivo === 'PDF'
  );
  const isImageFile = Boolean(storedFile && !isXmlFile && !isPdfFile);

  const ocrText =
    expense.ocrExtraction?.textoOcrCompleto || linkedDoc?.extraction?.textoOcrCompleto || '';
  const structuredJson =
    expense.ocrExtraction?.structuredJson || linkedDoc?.extraction?.structuredJson || null;

  const categoryChoices = PRIMARY_EXPENSE_CATEGORIES.includes(expense.categoria)
    ? PRIMARY_EXPENSE_CATEGORIES
    : [expense.categoria, ...PRIMARY_EXPENSE_CATEGORIES];

  const parseOptNum = (v: string): number | undefined => {
    const clean = v.trim();
    if (!clean) return undefined;
    const n = Number(clean);
    return Number.isFinite(n) ? n : undefined;
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setError(null);
    const numTotal = Number(draft.monto);
    if (!draft.concepto.trim() || !Number.isFinite(numTotal) || numTotal <= 0) {
      setError('El concepto y el monto total mayor a cero son obligatorios.');
      return;
    }

    try {
      setSavingEdit(true);
      const updated = await portalApi.updateExpense(
        expense.id,
        {
          concepto: draft.concepto.trim(),
          descripcionDetallada: draft.descripcionDetallada.trim() || undefined,
          tipoComprobante: draft.tipoComprobante.trim() || undefined,
          folioTicket: draft.folioTicket.trim() || undefined,
          numeroOperacion: draft.numeroOperacion.trim() || undefined,
          numeroAutorizacion: draft.numeroAutorizacion.trim() || undefined,
          referenciaPago: draft.referenciaPago.trim() || undefined,
          cajaTerminal: draft.cajaTerminal.trim() || undefined,
          proveedor: draft.proveedor.trim() || undefined,
          razonSocialEmisor: draft.razonSocialEmisor.trim() || undefined,
          rfcEmisor: draft.rfcEmisor.trim().toUpperCase() || undefined,
          sucursal: draft.sucursal.trim() || undefined,
          domicilio: draft.domicilio.trim() || undefined,
          ciudad: draft.ciudad.trim() || undefined,
          estado: draft.estado.trim() || undefined,
          codigoPostal: draft.codigoPostal.trim() || undefined,
          categoria: draft.categoria,
          fecha: draft.fecha,
          hora: draft.hora.trim() || undefined,
          formaPago: draft.formaPago,
          metodoPago: draft.metodoPago.trim() || undefined,
          bancoInstitucion: draft.bancoInstitucion.trim() || undefined,
          ultimos4Tarjeta: draft.ultimos4Tarjeta.trim() || undefined,
          subtotal: parseOptNum(draft.subtotal),
          iva: parseOptNum(draft.iva),
          ieps: parseOptNum(draft.ieps),
          otrosImpuestos: parseOptNum(draft.otrosImpuestos),
          retenciones: parseOptNum(draft.retenciones),
          impuestosIdentificados:
            parseOptNum(draft.impuestosIdentificados) ?? parseOptNum(draft.iva),
          descuento: parseOptNum(draft.descuento),
          propina: parseOptNum(draft.propina),
          monto: numTotal,
          uuid: draft.uuid.trim().toUpperCase() || undefined,
          serie: draft.serie.trim() || undefined,
          folioFiscal: draft.folioFiscal.trim() || undefined,
        },
        actorName.split(' ').slice(0, 2).join(' '),
        'empresario'
      );
      setIsEditing(false);
      setFeedback('Cambios guardados y registrados en el historial de modificaciones.');
      onUpdated(updated);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los cambios.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setError(null);
    try {
      setSavingNote(true);
      const author =
        noteRole === 'contador'
          ? accountantName || 'Contador del despacho'
          : actorName.split(' ').slice(0, 2).join(' ');
      const updated = await portalApi.addExpenseNote(expense.id, {
        authorRole: noteRole,
        authorName: author,
        proyecto: noteProyecto,
        motivo: noteMotivo,
        areaVehiculo: noteArea,
        autorizadoPor: noteAutorizado,
        texto: noteText,
      });
      setNoteText('');
      setNoteProyecto('');
      setNoteMotivo('');
      setNoteArea('');
      setNoteAutorizado('');
      setFeedback(
        noteRole === 'contador'
          ? 'Observación del contador agregada sin sobrescribir notas previas.'
          : 'Nota del empresario agregada al expediente del gasto.'
      );
      onUpdated(updated);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo agregar la nota.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleReviewAction = async (
    action: 'validar' | 'en_revision' | 'requiere_correccion'
  ) => {
    setError(null);
    try {
      setReviewBusy(true);
      const updated = await portalApi.reviewExpense(expense.id, {
        action,
        accountantName: accountantName || 'Despacho contable',
        comentario: reviewComment.trim() || undefined,
      });
      setReviewComment('');
      setFeedback(
        action === 'validar'
          ? 'Gasto validado por el despacho contable.'
          : action === 'en_revision'
          ? 'Gasto marcado en revisión contable.'
          : 'Se solicitó aclaración o corrección al empresario.'
      );
      onUpdated(updated);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la revisión.');
    } finally {
      setReviewBusy(false);
    }
  };

  const handleLinkSubmit = async () => {
    if (!linkTarget) return;
    const opt = linkOptions.find((o) => o.value === linkTarget);
    if (!opt) return;
    setError(null);
    try {
      const updated = await portalApi.linkExpenseRecord(expense.id, {
        linkedDocumentId: opt.docId,
        linkedInvoiceId: opt.invId,
        linkedRecordLabel: opt.label,
        actorName: actorName.split(' ').slice(0, 2).join(' '),
      });
      setShowLinkBox(false);
      setLinkTarget('');
      setFeedback(`Gasto relacionado con: ${opt.label}`);
      onUpdated(updated);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo relacionar el documento.');
    }
  };

  const addressLine = [
    expense.domicilio,
    [expense.calle, expense.colonia, expense.ciudad, expense.municipio, expense.estado]
      .filter(Boolean)
      .join(', '),
    expense.codigoPostal ? `CP ${expense.codigoPostal}` : '',
  ]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(' · ');

  const notes = expense.notasHistorial || [];
  const historyEvents = expense.historialModificaciones || [];
  const confidenceEntries = Object.entries(expense.fieldConfidences || {}).filter(
    ([, meta]) => meta.confidence !== 'no_identificado'
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-detail-title"
    >
      <div className="w-full sm:max-w-5xl max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 bg-white dark:bg-[#102B29]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="expense-detail-title" className="font-display text-lg font-bold truncate">
                {expense.concepto}
              </h2>
              <SemanticStatus status={expense.estadoRevision} />
              {expense.ocrExtraction && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#00D9C0]/15 border border-[#00D9C0]/40 text-[11px] font-semibold text-[#0E7A5F] dark:text-[#55D6B0]">
                  <Sparkles className="w-3 h-3" />
                  OCR estructurado
                </span>
              )}
            </div>
            <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
              {expense.proveedor ? `${expense.proveedor} · ` : ''}
              {expense.categoria} · {formatShortDate(expense.fecha)}
              {expense.hora ? ` ${expense.hora}` : ''} ·{' '}
              <span className="font-mono-tabular font-semibold">
                {formatCurrencyMXN(expense.monto)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsEditing((v) => !v);
                setDraft(expenseRecordToDraft(expense));
                setActiveTab('resumen');
              }}
              className="min-h-[36px] px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isEditing ? 'Cancelar edición' : 'Editar'}</span>
            </button>

            {expense.documentoId && (
              <button
                type="button"
                onClick={() => portalApi.downloadDocument(expense.documentoId!)}
                className="min-h-[36px] px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#172322]/70 dark:text-[#D9E8E2]/70 hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/50"
              aria-label="Cerrar ficha"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs + Quick Actions */}
        <div className="px-6 py-2.5 border-b border-[#D9E8E2] dark:border-[#1E4440] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[#F2F7F5] dark:bg-[#071A19]/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('resumen')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'resumen'
                  ? 'bg-[#102B29] dark:bg-[#00D9C0] text-white dark:text-[#071A19]'
                  : 'bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]'
              }`}
            >
              Ficha completa
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('documento')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'documento'
                  ? 'bg-[#102B29] dark:bg-[#00D9C0] text-white dark:text-[#071A19]'
                  : 'bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Comprobante y OCR</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notas')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'notas'
                  ? 'bg-[#102B29] dark:bg-[#00D9C0] text-white dark:text-[#071A19]'
                  : 'bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>
                Notas e historial ({notes.length} / {historyEvents.length})
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('notas')}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-[11px] font-semibold inline-flex items-center gap-1 hover:border-[#00D9C0]"
            >
              <MessageSquarePlus className="w-3 h-3" />
              <span>Agregar nota</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowLinkBox((v) => !v);
                setActiveTab('resumen');
              }}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-[11px] font-semibold inline-flex items-center gap-1 hover:border-[#00D9C0]"
            >
              <Link2 className="w-3 h-3" />
              <span>Relacionar documento</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notas')}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-[11px] font-semibold inline-flex items-center gap-1 hover:border-[#00D9C0]"
            >
              <History className="w-3 h-3" />
              <span>Consultar historial</span>
            </button>
          </div>
        </div>

        {/* Feedback / Error banners */}
        {(feedback || error) && (
          <div className="px-6 pt-3 shrink-0 space-y-2">
            {feedback && (
              <div className="p-3 rounded-xl bg-[#55D6B0]/15 border border-[#55D6B0]/40 text-xs text-[#0E7A5F] dark:text-[#55D6B0] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{feedback}</span>
              </div>
            )}
            {error && (
              <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
          {/* LINK DOCUMENT PANEL */}
          {showLinkBox && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/70 border border-[#55D6B0]/60 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-[#00D9C0]" />
                  <span>Relacionar con otro documento o CFDI</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLinkBox(false)}
                  className="text-xs opacity-70 hover:opacity-100"
                >
                  Cerrar
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={linkTarget}
                  onChange={(e) => setLinkTarget(e.target.value)}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                >
                  <option value="">Selecciona una factura CFDI o documento del portal...</option>
                  {linkOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!linkTarget}
                  onClick={handleLinkSubmit}
                  className="min-h-[40px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold disabled:opacity-50"
                >
                  Vincular
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: RESUMEN / EDIT */}
          {activeTab === 'resumen' && (
            <>
              {isEditing && draft ? (
                <form
                  onSubmit={handleSaveEdit}
                  className="p-5 rounded-2xl bg-white dark:bg-[#071A19]/70 border border-[#55D6B0]/60 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold">
                      Editar información del gasto
                    </h3>
                    <span className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      Todos los cambios quedan en el historial
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold mb-1">Concepto *</label>
                      <input
                        type="text"
                        required
                        value={draft.concepto}
                        onChange={(e) => setDraft({ ...draft, concepto: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Categoría</label>
                      <select
                        value={draft.categoria}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            categoria: e.target.value as ExpenseCategory['name'],
                          })
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                      >
                        {categoryChoices.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Establecimiento</label>
                      <input
                        type="text"
                        value={draft.proveedor}
                        onChange={(e) => setDraft({ ...draft, proveedor: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">RFC emisor</label>
                      <input
                        type="text"
                        value={draft.rfcEmisor}
                        onChange={(e) =>
                          setDraft({ ...draft, rfcEmisor: e.target.value.toUpperCase() })
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Folio / ticket</label>
                      <input
                        type="text"
                        value={draft.folioTicket}
                        onChange={(e) => setDraft({ ...draft, folioTicket: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Fecha *</label>
                      <input
                        type="date"
                        required
                        value={draft.fecha}
                        onChange={(e) => setDraft({ ...draft, fecha: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Forma de pago</label>
                      <select
                        value={
                          PAYMENT_FORMS.includes(draft.formaPago) ? draft.formaPago : 'Por definir'
                        }
                        onChange={(e) => setDraft({ ...draft, formaPago: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                      >
                        {PAYMENT_FORMS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Total (MXN) *</label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={draft.monto}
                        onChange={(e) => setDraft({ ...draft, monto: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Subtotal</label>
                      <input
                        type="number"
                        step="0.01"
                        value={draft.subtotal}
                        onChange={(e) => setDraft({ ...draft, subtotal: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">IVA</label>
                      <input
                        type="number"
                        step="0.01"
                        value={draft.iva}
                        onChange={(e) => setDraft({ ...draft, iva: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Sucursal</label>
                      <input
                        type="text"
                        value={draft.sucursal}
                        onChange={(e) => setDraft({ ...draft, sucursal: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold mb-1">Domicilio</label>
                      <input
                        type="text"
                        value={draft.domicilio}
                        onChange={(e) => setDraft({ ...draft, domicilio: e.target.value })}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">UUID CFDI</label>
                      <input
                        type="text"
                        value={draft.uuid}
                        onChange={(e) =>
                          setDraft({ ...draft, uuid: e.target.value.toUpperCase() })
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-sm font-mono-tabular"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="min-h-[40px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="min-h-[40px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingEdit ? 'Guardando...' : 'Guardar cambios'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {/* Fiscal & administrative notice */}
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] text-xs text-[#172322]/80 dark:text-[#D9E8E2]/80">
                    <Info className="w-4 h-4 text-[#C6A66B] shrink-0 mt-0.5" />
                    <p>
                      {expense.esCfdi || expense.uuid
                        ? 'Comprobante con estructura CFDI. La validez fiscal definitiva y acreditamiento corresponden al despacho contable y validación SAT.'
                        : 'Registro respaldado por comprobante comercial/ticket. Un ticket no sustituye un CFDI timbrado ni garantiza deducibilidad automática.'}
                    </p>
                  </div>

                  {/* Identificación + Establecimiento */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-2.5">
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#172322]/65 dark:text-[#D9E8E2]/65">
                        Identificación del gasto
                      </h3>
                      <dl className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs">
                        <div>
                          <dt className="text-[11px] opacity-65">Tipo comprobante</dt>
                          <dd className="font-semibold">
                            {expense.tipoComprobante || (expense.esCfdi ? 'CFDI' : 'Ticket / Comprobante')}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] opacity-65">Folio / ticket</dt>
                          <dd className="font-mono-tabular font-semibold">
                            {expense.folioTicket || 'No identificado'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] opacity-65">Fecha y hora</dt>
                          <dd className="font-mono-tabular">
                            {formatShortDate(expense.fecha)}
                            {expense.hora ? ` · ${expense.hora}` : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] opacity-65">Categoría administrativa</dt>
                          <dd className="font-semibold">{expense.categoria}</dd>
                        </div>
                        {expense.numeroOperacion && (
                          <div>
                            <dt className="text-[11px] opacity-65">No. operación</dt>
                            <dd className="font-mono-tabular">{expense.numeroOperacion}</dd>
                          </div>
                        )}
                        {expense.numeroAutorizacion && (
                          <div>
                            <dt className="text-[11px] opacity-65">No. autorización</dt>
                            <dd className="font-mono-tabular">{expense.numeroAutorizacion}</dd>
                          </div>
                        )}
                        {expense.referenciaPago && (
                          <div>
                            <dt className="text-[11px] opacity-65">Referencia</dt>
                            <dd className="font-mono-tabular">{expense.referenciaPago}</dd>
                          </div>
                        )}
                        {expense.cajaTerminal && (
                          <div>
                            <dt className="text-[11px] opacity-65">Caja / terminal</dt>
                            <dd className="font-mono-tabular">{expense.cajaTerminal}</dd>
                          </div>
                        )}
                      </dl>
                    </div>

                    <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-2.5">
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#172322]/65 dark:text-[#D9E8E2]/65">
                        Establecimiento y ubicación
                      </h3>
                      <dl className="space-y-2 text-xs">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <dt className="text-[11px] opacity-65">Nombre comercial</dt>
                            <dd className="font-semibold">
                              {expense.proveedor || 'No especificado'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] opacity-65">RFC emisor</dt>
                            <dd className="font-mono-tabular font-semibold">
                              {expense.rfcEmisor || 'No identificado'}
                            </dd>
                          </div>
                        </div>
                        {expense.razonSocialEmisor && (
                          <div>
                            <dt className="text-[11px] opacity-65">Razón social</dt>
                            <dd>{expense.razonSocialEmisor}</dd>
                          </div>
                        )}
                        {expense.sucursal && (
                          <div>
                            <dt className="text-[11px] opacity-65">Sucursal</dt>
                            <dd>{expense.sucursal}</dd>
                          </div>
                        )}
                        {addressLine && (
                          <div>
                            <dt className="text-[11px] opacity-65">Dirección</dt>
                            <dd>{addressLine}</dd>
                          </div>
                        )}
                        {expense.telefonoEmisor && (
                          <div>
                            <dt className="text-[11px] opacity-65">Teléfono</dt>
                            <dd className="font-mono-tabular">{expense.telefonoEmisor}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  </div>

                  {/* Detalle económico y pago */}
                  <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#172322]/65 dark:text-[#D9E8E2]/65">
                        Detalle económico y forma de pago
                      </h3>
                      <span className="text-xs font-mono-tabular font-semibold">
                        Moneda: {expense.moneda || 'MXN'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
                      <div className="p-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29]">
                        <p className="text-[10px] opacity-65">Subtotal</p>
                        <p className="font-mono-tabular font-semibold mt-0.5">
                          {expense.subtotal !== undefined
                            ? formatCurrencyMXN(expense.subtotal)
                            : '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29]">
                        <p className="text-[10px] opacity-65">IVA</p>
                        <p className="font-mono-tabular font-semibold mt-0.5">
                          {expense.iva !== undefined
                            ? formatCurrencyMXN(expense.iva)
                            : expense.impuestosIdentificados !== undefined
                            ? formatCurrencyMXN(expense.impuestosIdentificados)
                            : '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29]">
                        <p className="text-[10px] opacity-65">IEPS / Otros imp.</p>
                        <p className="font-mono-tabular font-semibold mt-0.5">
                          {expense.ieps || expense.otrosImpuestos
                            ? formatCurrencyMXN((expense.ieps || 0) + (expense.otrosImpuestos || 0))
                            : '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29]">
                        <p className="text-[10px] opacity-65">Descuento</p>
                        <p className="font-mono-tabular font-semibold mt-0.5">
                          {expense.descuento !== undefined
                            ? formatCurrencyMXN(expense.descuento)
                            : '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29]">
                        <p className="text-[10px] opacity-65">Propina</p>
                        <p className="font-mono-tabular font-semibold mt-0.5">
                          {expense.propina !== undefined
                            ? formatCurrencyMXN(expense.propina)
                            : '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#071A19] text-[#00D9C0]">
                        <p className="text-[10px] opacity-80">Total</p>
                        <p className="font-mono-tabular font-bold text-sm mt-0.5">
                          {formatCurrencyMXN(expense.monto)}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-[#D9E8E2]/60 dark:border-[#244B47]/60">
                      <div>
                        <span className="text-[11px] opacity-65 block">Forma de pago</span>
                        <span className="font-semibold">{expense.formaPago}</span>
                        {expense.metodoPago ? ` (${expense.metodoPago})` : ''}
                      </div>
                      <div>
                        <span className="text-[11px] opacity-65 block">Banco / Tarjeta</span>
                        <span className="font-mono-tabular">
                          {[expense.bancoInstitucion, expense.ultimos4Tarjeta]
                            .filter(Boolean)
                            .join(' · ') || 'No especificado'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] opacity-65 block">Pago y cambio</span>
                        <span className="font-mono-tabular">
                          {expense.montoPagado !== undefined
                            ? `Pagado: ${formatCurrencyMXN(expense.montoPagado)}`
                            : '—'}
                          {expense.cambio !== undefined
                            ? ` · Cambio: ${formatCurrencyMXN(expense.cambio)}`
                            : ''}
                        </span>
                      </div>
                    </div>

                    {expense.conceptosDetalle && expense.conceptosDetalle.length > 0 && (
                      <div className="pt-2 border-t border-[#D9E8E2]/60 dark:border-[#244B47]/60">
                        <p className="text-xs font-semibold mb-2">
                          Conceptos identificados ({expense.conceptosDetalle.length})
                        </p>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-left text-[11px] opacity-65 border-b border-[#D9E8E2] dark:border-[#244B47]">
                                <th className="py-1.5 pr-3">Descripción</th>
                                <th className="py-1.5 px-2 text-right">Cant.</th>
                                <th className="py-1.5 px-2 text-right">P. Unitario</th>
                                <th className="py-1.5 pl-2 text-right">Importe</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D9E8E2]/50 dark:divide-[#244B47]/50">
                              {expense.conceptosDetalle.map((c, i) => (
                                <tr key={i}>
                                  <td className="py-1.5 pr-3">{c.descripcion}</td>
                                  <td className="py-1.5 px-2 text-right font-mono-tabular">
                                    {c.cantidad ?? '—'}
                                  </td>
                                  <td className="py-1.5 px-2 text-right font-mono-tabular">
                                    {c.precioUnitario !== null && c.precioUnitario !== undefined
                                      ? formatCurrencyMXN(c.precioUnitario)
                                      : '—'}
                                  </td>
                                  <td className="py-1.5 pl-2 text-right font-mono-tabular font-semibold">
                                    {c.importe !== null && c.importe !== undefined
                                      ? formatCurrencyMXN(c.importe)
                                      : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Datos CFDI si existen + relación */}
                  {(expense.esCfdi || expense.uuid || expense.linkedRecordLabel) && (
                    <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {expense.uuid && (
                        <div className="sm:col-span-2">
                          <span className="text-[11px] opacity-65 block">UUID Fiscal</span>
                          <span className="font-mono-tabular font-semibold break-all">
                            {expense.uuid}
                          </span>
                        </div>
                      )}
                      {expense.emisorRegimen && (
                        <div>
                          <span className="text-[11px] opacity-65 block">Régimen emisor</span>
                          <span>{expense.emisorRegimen}</span>
                        </div>
                      )}
                      {expense.usoCfdi && (
                        <div>
                          <span className="text-[11px] opacity-65 block">Uso CFDI</span>
                          <span>{expense.usoCfdi}</span>
                        </div>
                      )}
                      {expense.linkedRecordLabel && (
                        <div className="sm:col-span-2 flex items-center gap-2 text-[#0E7A5F] dark:text-[#55D6B0] font-semibold">
                          <Link2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Relacionado con: {expense.linkedRecordLabel}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Revisión del despacho contable */}
                  <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#172322]/75 dark:text-[#D9E8E2]/75 flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-[#00D9C0]" />
                        <span>Revisión del despacho contable</span>
                      </h3>
                      {expense.revisadoPor && (
                        <span className="text-[11px] opacity-70">
                          Última revisión: {expense.revisadoPor}
                          {expense.fechaRevision ? ` · ${formatDateTime(expense.fechaRevision)}` : ''}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Comentario contable opcional al cambiar estatus..."
                        className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                      />
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={reviewBusy}
                          onClick={() => handleReviewAction('validar')}
                          className="min-h-[38px] px-3 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Validar gasto</span>
                        </button>
                        <button
                          type="button"
                          disabled={reviewBusy}
                          onClick={() => handleReviewAction('en_revision')}
                          className="min-h-[38px] px-3 rounded-xl bg-[#C6A66B]/20 border border-[#C6A66B]/40 text-[#8F6F36] dark:text-[#C6A66B] text-xs font-semibold"
                        >
                          En revisión
                        </button>
                        <button
                          type="button"
                          disabled={reviewBusy}
                          onClick={() => handleReviewAction('requiere_correccion')}
                          className="min-h-[38px] px-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171] text-xs font-semibold"
                        >
                          Solicitar aclaración
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {/* TAB 2: DOCUMENTACIÓN Y OCR */}
          {activeTab === 'documento' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 rounded-2xl bg-[#071A19] text-[#F2F7F5] border border-[#1E4440] overflow-hidden flex flex-col min-h-[280px]">
                  <div className="px-4 py-2.5 border-b border-[#1E4440] flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isXmlFile ? (
                        <FileCode2 className="w-3.5 h-3.5 text-[#00D9C0] shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-[#00D9C0] shrink-0" />
                      )}
                      <span className="truncate font-medium">
                        {expense.archivoNombre || 'Sin comprobante adjunto'}
                      </span>
                    </div>
                    {storedFile && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
                          }
                          className="p-1.5 rounded-lg bg-[#102B29] border border-[#244B47]"
                          title="Alejar"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))
                          }
                          className="p-1.5 rounded-lg bg-[#102B29] border border-[#244B47]"
                          title="Acercar"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRotation((r) => (r + 90) % 360)}
                          className="p-1.5 rounded-lg bg-[#102B29] border border-[#244B47]"
                          title="Rotar 90°"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 p-4 flex items-center justify-center overflow-auto">
                    {storedFile ? (
                      isXmlFile ? (
                        <pre className="w-full max-h-[360px] overflow-auto text-[11px] font-mono-tabular bg-[#102B29] p-3 rounded-xl border border-[#1E4440] whitespace-pre-wrap break-all">
                          {ocrText || 'Archivo XML resguardado.'}
                        </pre>
                      ) : isPdfFile ? (
                        <iframe
                          title={expense.archivoNombre || 'Comprobante PDF'}
                          src={storedFile.dataUrl}
                          className="w-full h-[340px] rounded-xl bg-white"
                        />
                      ) : (
                        <div
                          className="relative inline-block transition-transform duration-150"
                          style={{
                            transform: `scale(${zoom}) rotate(${rotation}deg)`,
                            transformOrigin: 'center center',
                          }}
                        >
                          <img
                            src={storedFile.dataUrl}
                            alt={expense.archivoNombre || 'Comprobante'}
                            className="max-w-full max-h-[360px] rounded-lg object-contain block"
                          />
                          {activeBbox && (
                            <div
                              className="absolute border-2 border-[#00D9C0] bg-[#00D9C0]/20 rounded pointer-events-none"
                              style={{
                                top: `${activeBbox[0] / 10}%`,
                                left: `${activeBbox[1] / 10}%`,
                                height: `${(activeBbox[2] - activeBbox[0]) / 10}%`,
                                width: `${(activeBbox[3] - activeBbox[1]) / 10}%`,
                              }}
                            />
                          )}
                        </div>
                      )
                        ) : thumbLoading ? (
                            <div className="text-center text-xs text-[#D9E8E2]/70 py-6">
                              Cargando miniatura del comprobante...
                            </div>
                          ) : thumbBlobUrl ? (
                            isPdfFile ? (
                              <iframe
                                title={expense.archivoNombre || 'Comprobante PDF'}
                                src={thumbBlobUrl}
                                className="w-full h-[340px] rounded-xl bg-white"
                              />
                            ) : (
                              <img
                                src={thumbBlobUrl}
                                alt={expense.archivoNombre || 'Comprobante'}
                                className="max-w-full max-h-[360px] rounded-lg border border-[#D9E8E2]/30 object-contain"
                              />
                            )
                          ) : thumbError ? (
                            <div className="text-center text-xs text-[#F87171] max-w-xs space-y-1">
                              <p>No se pudo mostrar la miniatura ({thumbError}).</p>
                              <p className="text-[#D9E8E2]/65">
                                Puedes abrir el comprobante completo desde el botón de evidencia.
                              </p>
                            </div>
                          ) : (
                          <div className="text-center space-y-2 text-xs text-[#D9E8E2]/70 max-w-xs">
                            <FileText className="w-8 h-8 mx-auto text-[#00D9C0]/70" />
                            <p>
                              {expense.archivoNombre
                                ? `Comprobante registrado: ${expense.archivoNombre}.`
                                : 'Este gasto fue capturado manualmente sin archivo adjunto.'}
                            </p>
                            {expense.documentoId && (
                              <button
                                type="button"
                                onClick={() => portalApi.downloadDocument(expense.documentoId!)}
                                className="px-3 py-1.5 rounded-lg bg-[#102B29] border border-[#00D9C0]/40 text-[#00D9C0] font-semibold inline-flex items-center gap-1.5"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Descargar respaldo</span>
                              </button>
                            )}
                          </div>
                        )}
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-3">
                  <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-2.5">
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#172322]/70 dark:text-[#D9E8E2]/70">
                      Confianza de extracción por campo
                    </h3>
                    {confidenceEntries.length === 0 ? (
                      <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                        Este registro no tiene métricas OCR por campo (captura manual o registro base).
                      </p>
                    ) : (
                      <div className="max-h-[260px] overflow-y-auto divide-y divide-[#D9E8E2]/60 dark:divide-[#244B47]/60 text-xs">
                        {confidenceEntries.map(([key, meta]) => (
                          <div key={key} className="py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold truncate">
                                {FIELD_LABELS[key] || key}
                              </p>
                              {meta.originalValue && (
                                <p className="text-[11px] opacity-70 truncate font-mono-tabular">
                                  OCR: {meta.originalValue}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <ConfidenceIndicator
                                confidence={meta.confidence}
                                score={meta.score}
                              />
                              {meta.bbox && isImageFile && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveFieldKey((curr) => (curr === key ? null : key))
                                  }
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 ${
                                    activeFieldKey === key
                                      ? 'bg-[#00D9C0] text-[#071A19] border-[#00D9C0]'
                                      : 'border-[#D9E8E2] dark:border-[#244B47]'
                                  }`}
                                >
                                  <Crop className="w-2.5 h-2.5" />
                                  <span>Ver</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {ocrText && (
                      <button
                        type="button"
                        onClick={() => setShowOcrText((v) => !v)}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{showOcrText ? 'Ocultar texto OCR' : 'Ver texto OCR completo'}</span>
                      </button>
                    )}
                    {structuredJson && (
                      <button
                        type="button"
                        onClick={() => setShowJson((v) => !v)}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>{showJson ? 'Ocultar JSON' : 'Ver JSON estructurado'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {showOcrText && ocrText && (
                <pre className="p-4 rounded-2xl bg-[#071A19] text-[#D9E8E2] text-xs font-mono-tabular whitespace-pre-wrap max-h-60 overflow-y-auto border border-[#1E4440]">
                  {ocrText}
                </pre>
              )}

              {showJson && structuredJson && (
                <pre className="p-4 rounded-2xl bg-[#071A19] text-[#55D6B0] text-xs font-mono-tabular whitespace-pre-wrap max-h-72 overflow-y-auto border border-[#1E4440]">
                  {JSON.stringify(structuredJson, null, 2)}
                </pre>
              )}
            </div>
          )}

          {/* TAB 3: NOTAS MULTI-AUTOR E HISTORIAL */}
          {activeTab === 'notas' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 space-y-4">
                <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold">
                      Notas del empresario y contador
                    </h3>
                    <span className="text-[11px] opacity-65">No se sobrescriben entre sí</span>
                  </div>

                  {notes.length === 0 ? (
                    <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 py-2">
                      Aún no hay notas registradas en este gasto.
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                      {notes.map((n) => {
                        const isAccountant = n.authorRole === 'contador';
                        return (
                          <div
                            key={n.id}
                            className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                              isAccountant
                                ? 'bg-[#C6A66B]/10 border-[#C6A66B]/40'
                                : 'bg-[#55D6B0]/10 border-[#55D6B0]/35'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold">
                                {isAccountant ? 'Despacho contable' : 'Empresario'} · {n.authorName}
                              </span>
                              <span className="text-[10px] opacity-70 font-mono-tabular">
                                {formatDateTime(n.createdAt)}
                              </span>
                            </div>
                            <p className="leading-relaxed">{n.texto}</p>
                            {(n.proyecto || n.motivo || n.areaVehiculo || n.autorizadoPor) && (
                              <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                                {n.proyecto && (
                                  <span className="px-2 py-0.5 rounded bg-white/70 dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47]">
                                    Proyecto: {n.proyecto}
                                  </span>
                                )}
                                {n.motivo && (
                                  <span className="px-2 py-0.5 rounded bg-white/70 dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47]">
                                    Motivo: {n.motivo}
                                  </span>
                                )}
                                {n.areaVehiculo && (
                                  <span className="px-2 py-0.5 rounded bg-white/70 dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47]">
                                    Área/Vehículo: {n.areaVehiculo}
                                  </span>
                                )}
                                {n.autorizadoPor && (
                                  <span className="px-2 py-0.5 rounded bg-white/70 dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47]">
                                    Autorizó: {n.autorizadoPor}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <form
                    onSubmit={handleAddNote}
                    className="pt-3 border-t border-[#D9E8E2] dark:border-[#244B47] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold">Agregar nueva nota</label>
                      <select
                        value={noteRole}
                        onChange={(e) => setNoteRole(e.target.value as 'empresario' | 'contador')}
                        className="px-2.5 py-1 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-[11px] font-semibold"
                      >
                        <option value="empresario">Como Empresario</option>
                        <option value="contador">Como Contador del despacho</option>
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Escribe una observación operativa o contable..."
                      className="w-full px-3 py-2 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={noteProyecto}
                        onChange={(e) => setNoteProyecto(e.target.value)}
                        placeholder="Proyecto (opcional)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-[11px]"
                      />
                      <input
                        type="text"
                        value={noteMotivo}
                        onChange={(e) => setNoteMotivo(e.target.value)}
                        placeholder="Motivo (opcional)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-[11px]"
                      />
                      <input
                        type="text"
                        value={noteArea}
                        onChange={(e) => setNoteArea(e.target.value)}
                        placeholder="Área / vehículo (opcional)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-[11px]"
                      />
                      <input
                        type="text"
                        value={noteAutorizado}
                        onChange={(e) => setNoteAutorizado(e.target.value)}
                        placeholder="Autorizado por (opcional)"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-[11px]"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingNote || !noteText.trim()}
                        className="min-h-[36px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] text-xs font-semibold disabled:opacity-50"
                      >
                        {savingNote ? 'Guardando...' : 'Agregar nota'}
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                  <h3 className="font-display text-sm font-bold flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#00D9C0]" />
                    <span>Historial de modificaciones</span>
                  </h3>
                  {historyEvents.length === 0 ? (
                    <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      Sin eventos de modificación registrados.
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
                      {[...historyEvents].reverse().map((ev) => (
                        <div
                          key={ev.id}
                          className="p-3 rounded-xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold">{ev.action}</span>
                            <span className="text-[10px] font-mono-tabular opacity-65">
                              {formatDateTime(ev.timestamp)}
                            </span>
                          </div>
                          <p className="text-[11px] opacity-80">
                            {ev.actor} ({ev.actorRole}) · {ev.detail}
                          </p>
                          {ev.changes && ev.changes.length > 0 && (
                            <ul className="mt-1.5 space-y-1 text-[11px] font-mono-tabular pt-1.5 border-t border-[#D9E8E2]/60 dark:border-[#244B47]/60">
                              {ev.changes.map((c, idx) => (
                                <li key={idx}>
                                  <span className="font-sans font-semibold">{c.label}:</span>{' '}
                                  <span className="line-through opacity-60">
                                    {c.before || 'vacío'}
                                  </span>{' '}
                                  → <span className="text-[#0E7A5F] dark:text-[#55D6B0]">{c.after || 'vacío'}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
