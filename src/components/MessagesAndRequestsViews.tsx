import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Paperclip,
  Send,
  Upload,
  AlertCircle,
  Link2,
  CheckSquare,
  History,
} from 'lucide-react';
import type {
  AccountantRequest,
  AccountingFirmLink,
  ConversationThread,
  PortalDocument,
  RequestStatus,
  UniversalFilterState,
  ViewMode,
} from '../types/portal';
import { portalApi } from '../lib/api';
import { readFileAsBase64 } from '../lib/formatters';
import {
  DEFAULT_UNIVERSAL_FILTER,
  filterRequests,
} from '../services/universalFilterService';
import { SemanticStatus } from './StatusText';
import { UniversalFilterBar } from './UniversalFilterBar';
import { ConfigurableTable, type TableColumn } from './ViewModeSwitcher';
import { PeriodClosingModal } from './PeriodClosingModal';

/* ============================================================================
 * 08. MENSAJES
 * ==========================================================================*/
interface MessagesViewProps {
  conversations: ConversationThread[];
  firmStatus?: AccountingFirmLink['status'];
  documents?: PortalDocument[];
  requests?: AccountantRequest[];
  onOpenFirmModal?: () => void;
  onRefresh: () => Promise<void>;
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  conversations,
  firmStatus,
  documents = [],
  requests = [],
  onOpenFirmModal,
  onRefresh,
}) => {
  const [selectedId, setSelectedId] = useState<string>(conversations[0]?.id || '');
  const [text, setText] = useState('');
  const [relatedRefLabel, setRelatedRefLabel] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isUnlinked = firmStatus === 'Sin despacho vinculado';
  const activeConv = conversations.find((c) => c.id === selectedId) || conversations[0];

  useEffect(() => {
    if (activeConv && activeConv.unreadCount > 0) {
      portalApi.markConversationRead(activeConv.id).then(() => onRefresh()).catch(() => {});
    }
  }, [activeConv?.id]);

  const refOptions = useMemo(() => {
    const items: string[] = [];
    requests.forEach((r) => items.push(`Solicitud: ${r.titulo}`));
    documents.slice(0, 10).forEach((d) => items.push(`Documento: ${d.nombreArchivo}`));
    return items;
  }, [requests, documents]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || isUnlinked) return;
    setError(null);
    try {
      setSending(true);
      let base64Data: string | undefined;
      if (attachment) base64Data = await readFileAsBase64(attachment);
      await portalApi.sendMessage({
        conversationId: activeConv.id,
        text,
        attachmentName: attachment?.name,
        mimeType: attachment?.type,
        base64Data,
        relatedRefLabel: relatedRefLabel || undefined,
      });
      setText('');
      setRelatedRefLabel('');
      setAttachment(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Mensajes</h1>
        <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
          Comunicación directa, ordenada y vinculada a documentos o solicitudes de tu despacho contable.
        </p>
      </div>

      {isUnlinked && (
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#C6A66B]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            <p className="font-semibold text-[#8F6F36] dark:text-[#C6A66B]">
              Sin despacho contable vinculado actualmente
            </p>
            <p className="text-[#172322]/75 dark:text-[#D9E8E2]/75">
              Conservas el historial de mensajes anteriores en solo lectura. Vincula un código de invitación para reanudar comunicación directa.
            </p>
          </div>
          {onOpenFirmModal && (
            <button
              type="button"
              onClick={onOpenFirmModal}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-xs hover:bg-[#55D6B0] inline-flex items-center gap-1.5 shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Vincular despacho</span>
            </button>
          )}
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[520px]">
        {/* Threads list */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#D9E8E2] dark:border-[#1E4440] divide-y divide-[#D9E8E2] dark:divide-[#1E4440]">
          {conversations.length === 0 ? (
            <div className="p-6 text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
              No hay conversaciones activas en esta empresa.
            </div>
          ) : (
            conversations.map((conv) => {
              const isSelected = conv.id === activeConv?.id;
              const last = conv.messages[conv.messages.length - 1];
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected
                      ? 'bg-[#F2F7F5] dark:bg-[#071A19]/80'
                      : 'hover:bg-[#F2F7F5]/60 dark:hover:bg-[#071A19]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sm truncate">{conv.participantName}</p>
                    <span className="text-[11px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55 shrink-0">
                      {conv.lastMessageAt}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#0E7A5F] dark:text-[#55D6B0] mt-0.5">
                    {conv.participantRole}
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate">
                      {last?.text}
                    </p>
                    {conv.unreadCount > 0 && (
                      <span className="text-[11px] font-mono-tabular font-bold text-[#00D9C0] shrink-0">
                        ({conv.unreadCount})
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Active chat */}
        {activeConv && (
          <div className="lg:col-span-8 flex flex-col justify-between">
            <div className="px-5 py-3.5 border-b border-[#D9E8E2] dark:border-[#1E4440]">
              <p className="font-display font-bold text-sm">{activeConv.participantName}</p>
              <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65">
                {activeConv.participantRole}
              </p>
            </div>

            <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[380px]">
              {activeConv.messages.map((msg) => {
                const isMine = msg.senderType === 'empresario';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                        isMine
                          ? 'bg-[#102B29] text-[#F2F7F5] dark:bg-[#00D9C0] dark:text-[#071A19]'
                          : 'bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]'
                      }`}
                    >
                      {msg.relatedRefLabel && (
                        <p className="text-[10px] font-semibold opacity-80 mb-1 flex items-center gap-1">
                          <Link2 className="w-3 h-3" />
                          <span>{msg.relatedRefLabel}</span>
                        </p>
                      )}
                      <p className="leading-relaxed">{msg.text}</p>
                      {msg.attachmentName && (
                        <div className="mt-2 pt-2 border-t border-current/15 flex items-center gap-1.5 text-xs font-medium">
                          <Paperclip className="w-3.5 h-3.5" />
                          <span>{msg.attachmentName}</span>
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] font-mono-tabular text-[#172322]/55 dark:text-[#D9E8E2]/55 mt-1 px-1">
                      {msg.senderName} · {msg.timestamp}
                    </span>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleSend}
              className="p-4 border-t border-[#D9E8E2] dark:border-[#1E4440] space-y-2"
            >
              {refOptions.length > 0 && !isUnlinked && (
                <div className="flex items-center gap-2">
                  <Link2 className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0" />
                  <select
                    value={relatedRefLabel}
                    onChange={(e) => setRelatedRefLabel(e.target.value)}
                    className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                  >
                    <option value="">Referenciar documento o solicitud (opcional)</option>
                    {refOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {attachment && (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#F2F7F5] dark:bg-[#071A19] text-xs">
                  <span className="truncate">Adjunto: {attachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="text-[#B91C1C] dark:text-[#F87171] font-medium ml-2"
                  >
                    Quitar
                  </button>
                </div>
              )}
              {error && <p className="text-xs text-[#B91C1C] dark:text-[#F87171]">{error}</p>}
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.xml,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUnlinked}
                  onClick={() => fileRef.current?.click()}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#D9E8E2] dark:border-[#244B47] hover:border-[#00D9C0] disabled:opacity-50"
                  title="Adjuntar archivo"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  disabled={isUnlinked}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={
                    isUnlinked
                      ? 'Vincula un despacho para enviar mensajes nuevos'
                      : 'Escribe un mensaje a tu despacho contable...'
                  }
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm focus:outline-none focus:ring-2 focus:ring-[#00D9C0] disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={sending || isUnlinked}
                  className="min-h-[44px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">Enviar</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 09. SOLICITUDES DEL DESPACHO
 * ==========================================================================*/
interface RequestsViewProps {
  requests: AccountantRequest[];
  firmStatus?: AccountingFirmLink['status'];
  onOpenFirmModal?: () => void;
  onRefresh: () => Promise<void>;
  filterState?: UniversalFilterState;
  onFilterChange?: (next: UniversalFilterState) => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  onOpenArchivedPeriods?: () => void;
}

export const RequestsView: React.FC<RequestsViewProps> = ({
  requests,
  firmStatus,
  onOpenFirmModal,
  onRefresh,
  filterState,
  onFilterChange,
  viewMode: controlledViewMode,
  onViewModeChange,
  onOpenArchivedPeriods,
}) => {
  const [localFilter, setLocalFilter] = useState<UniversalFilterState>(DEFAULT_UNIVERSAL_FILTER);
  const [localViewMode, setLocalViewMode] = useState<ViewMode>(() => portalApi.getViewMode('solicitudes'));
  const activeFilter = filterState || localFilter;
  const setActiveFilter = onFilterChange || setLocalFilter;
  const activeViewMode = controlledViewMode || localViewMode;
  const handleViewMode = (mode: ViewMode) => {
    setLocalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const [closingModalOpen, setClosingModalOpen] = useState(false);

  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isUnlinked = firmStatus === 'Sin despacho vinculado';

  const filteredRequests = useMemo(
    () => filterRequests(requests, activeFilter),
    [requests, activeFilter]
  );

  const reqCategories = useMemo(
    () => Array.from(new Set(requests.map((r) => r.categoriaSugerida).filter(Boolean))),
    [requests]
  );

  const reqSolicitors = useMemo(
    () => Array.from(new Set(requests.map((r) => r.solicitadoPor).filter(Boolean))),
    [requests]
  );

  const reqColumns = useMemo<TableColumn<AccountantRequest>[]>(
    () => [
      {
        key: 'titulo',
        label: 'Solicitud',
        sortable: true,
        sortValue: (r) => r.titulo,
        render: (r) => (
          <div className="max-w-[280px]">
            <p className="font-semibold text-xs truncate">{r.titulo}</p>
            <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 truncate">
              {r.categoriaSugerida} · {r.solicitadoPor}
            </p>
          </div>
        ),
      },
      {
        key: 'fechaLimite',
        label: 'Fecha límite',
        sortable: true,
        sortValue: (r) => r.fechaLimite,
        render: (r) => (
          <span className="font-mono-tabular text-xs">{r.fechaLimite}</span>
        ),
      },
      {
        key: 'prioridad',
        label: 'Prioridad',
        sortable: true,
        sortValue: (r) => r.prioridad,
        render: (r) => <span className="text-xs font-medium">{r.prioridad}</span>,
      },
      {
        key: 'estado',
        label: 'Estado',
        sortable: true,
        sortValue: (r) => r.estado,
        render: (r) => <SemanticStatus status={r.estado} />,
      },
    ],
    []
  );

  const handleRespond = async (e: React.FormEvent, reqId: string) => {
    e.preventDefault();
    setError(null);
    try {
      setSubmitting(true);
      let base64Data: string | undefined;
      if (file) base64Data = await readFileAsBase64(file);
      await portalApi.respondRequest(reqId, {
        respuesta,
        archivoNombre: file?.name,
        mimeType: file?.type,
        base64Data,
      });
      setRespondingId(null);
      setRespuesta('');
      setFile(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al enviar respuesta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeStatus = async (reqId: string, nextStatus: RequestStatus) => {
    await portalApi.updateRequestStatus(reqId, nextStatus);
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Solicitudes del Contador</h1>
          <p className="text-sm text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
            Requerimientos específicos enviados por tu despacho con checklist documental e historial de seguimiento.
          </p>
        </div>
      </div>

      {isUnlinked && (
        <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#C6A66B]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#172322]/80 dark:text-[#D9E8E2]/80">
            Actualmente no tienes un despacho contable vinculado. Puedes consultar solicitudes históricas o vincular un despacho nuevo.
          </p>
          {onOpenFirmModal && (
            <button
              type="button"
              onClick={onOpenFirmModal}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-xs hover:bg-[#55D6B0] inline-flex items-center gap-1.5 shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Vincular despacho</span>
            </button>
          )}
        </div>
      )}

      {/* Universal Filter Bar & View Switcher */}
      <UniversalFilterBar
        moduleKey="solicitudes"
        filter={activeFilter}
        onChange={setActiveFilter}
        totalResults={filteredRequests.length}
        viewMode={activeViewMode}
        onViewModeChange={handleViewMode}
        onOpenPeriodClosing={() => setClosingModalOpen(true)}
        onOpenArchivedPeriods={onOpenArchivedPeriods}
        facets={{
          searchPlaceholder: 'Buscar solicitud, descripción, contador o entregable...',
          categories: { label: 'Categoría', options: reqCategories },
          operationTypes: { label: 'Prioridad', options: ['Alta', 'Normal'] },
          statuses: {
            label: 'Estado',
            options: [
              'Pendiente',
              'En proceso',
              'Atendida',
              'Requiere corrección',
              'Cerrada',
              'Respondida',
              'Validada',
            ],
          },
          responsables: { label: 'Solicitado por', options: reqSolicitors },
        }}
      />

      {activeViewMode === 'tabla' ? (
        <ConfigurableTable
          moduleKey="solicitudes"
          rows={filteredRequests}
          rowKey={(r) => r.id}
          columns={reqColumns}
          defaultSortKey="fechaLimite"
          defaultSortDir="desc"
          emptyMessage="No hay solicitudes que coincidan con el filtro seleccionado."
          renderActions={(req) => (
            <button
              type="button"
              onClick={() => {
                handleViewMode('lista');
                setRespondingId(req.id);
              }}
              className="min-h-[32px] px-2.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] text-xs font-semibold hover:border-[#00D9C0]"
            >
              Ver / Responder
            </button>
          )}
        />
      ) : (
      <div className="space-y-4">
        {filteredRequests.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-8 text-center text-sm text-[#172322]/65 dark:text-[#D9E8E2]/65">
            No hay solicitudes en este estado.
          </div>
        ) : (
          filteredRequests.map((req) => {
            const isOpen = respondingId === req.id;
            const canRespond = ['Pendiente', 'En proceso', 'Requiere corrección'].includes(
              req.estado
            );
            return (
              <div
                key={req.id}
                className="rounded-2xl bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <ClipboardList className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="font-display font-bold text-base">{req.titulo}</h2>
                      <p className="text-xs text-[#172322]/65 dark:text-[#D9E8E2]/65 mt-0.5">
                        Solicitado por {req.solicitadoPor} · Fecha límite sugerida:{' '}
                        <span className="font-mono-tabular font-semibold">{req.fechaLimite}</span> ·
                        Categoría: {req.categoriaSugerida}
                      </p>
                    </div>
                  </div>
                  <SemanticStatus status={req.estado} size="md" />
                </div>

                <p className="text-sm text-[#172322]/85 dark:text-[#D9E8E2]/85 leading-relaxed">
                  {req.descripcion}
                </p>

                {req.documentosSolicitados && req.documentosSolicitados.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47] space-y-1.5">
                    <p className="text-[11px] font-semibold flex items-center gap-1.5">
                      <CheckSquare className="w-3.5 h-3.5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                      <span>Lista de entregables solicitados</span>
                    </p>
                    <ul className="space-y-1 text-xs text-[#172322]/80 dark:text-[#D9E8E2]/80 list-disc list-inside">
                      {req.documentosSolicitados.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {req.respuestaEmpresario && (
                  <div className="p-3.5 rounded-xl bg-[#55D6B0]/12 border border-[#55D6B0]/30 text-xs space-y-1">
                    <p className="font-semibold text-[#0E7A5F] dark:text-[#55D6B0] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Tu respuesta enviada</span>
                    </p>
                    <p>{req.respuestaEmpresario}</p>
                    {req.archivoRespuestaNombre && (
                      <p className="font-mono-tabular">Archivo adjunto: {req.archivoRespuestaNombre}</p>
                    )}
                  </div>
                )}

                {req.historial && req.historial.length > 0 && (
                  <div className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 space-y-1 pt-1">
                    <p className="font-semibold flex items-center gap-1">
                      <History className="w-3 h-3" />
                      <span>Historial de seguimiento</span>
                    </p>
                    {req.historial.map((h, idx) => (
                      <p key={idx}>
                        <span className="font-mono-tabular">{h.date}</span> · <strong>{h.actor}</strong>: {h.detail}
                      </p>
                    ))}
                  </div>
                )}

                {canRespond && !isOpen && (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRespondingId(req.id);
                        setError(null);
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-xs hover:bg-[#55D6B0]"
                    >
                      Responder y adjuntar documento
                    </button>
                    {req.estado === 'Pendiente' && (
                      <button
                        type="button"
                        onClick={() => handleChangeStatus(req.id, 'En proceso')}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
                      >
                        Marcar En proceso
                      </button>
                    )}
                  </div>
                )}

                {req.estado === 'Atendida' && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => handleChangeStatus(req.id, 'Cerrada')}
                      className="min-h-[36px] px-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
                    >
                      Cerrar solicitud
                    </button>
                  </div>
                )}

                {isOpen && (
                  <form
                    onSubmit={(e) => handleRespond(e, req.id)}
                    className="pt-3 border-t border-[#D9E8E2] dark:border-[#1E4440] space-y-3"
                  >
                    <textarea
                      rows={2}
                      value={respuesta}
                      onChange={(e) => setRespuesta(e.target.value)}
                      placeholder="Escribe una confirmación o aclaración para tu contador..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                    />
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".pdf,.xml,.jpg,.jpeg,.png,.webp"
                      onChange={(e) => setFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="min-h-[40px] px-3.5 rounded-xl border border-dashed border-[#55D6B0] text-xs font-medium inline-flex items-center gap-2"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{file ? file.name : 'Adjuntar PDF, XML o foto'}</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setRespondingId(null)}
                          className="min-h-[40px] px-3.5 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="min-h-[40px] px-4 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-xs hover:bg-[#55D6B0]"
                        >
                          {submitting ? 'Enviando...' : 'Enviar respuesta'}
                        </button>
                      </div>
                    </div>
                    {error && (
                      <div className="flex items-center gap-1.5 text-xs text-[#B91C1C] dark:text-[#F87171]">
                        <AlertCircle className="w-4 h-4" />
                        <span>{error}</span>
                      </div>
                    )}
                  </form>
                )}
              </div>
            );
          })
        )}
      </div>
      )}

      <PeriodClosingModal
        open={closingModalOpen}
        defaultModule="solicitudes"
        availableCategories={reqCategories}
        onClose={() => setClosingModalOpen(false)}
        onSuccess={onRefresh}
      />
    </div>
  );
};
