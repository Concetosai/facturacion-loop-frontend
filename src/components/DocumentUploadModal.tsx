import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CopyCheck,
  Edit3,
  FileCode2,
  FileText,
  Layers,
  Loader2,
  RotateCw,
  Send,
  Sparkles,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  DocumentCategory,
  DocumentExtractionResult,
  DocumentProcessingEvent,
  ExtractedField,
  PortalDocument,
} from '../types/portal';
import { portalApi } from '../lib/api';
import {
  formatCurrencyMXN,
  formatFileSize,
  readFileAsBase64,
  readFileAsText,
} from '../lib/formatters';
import { ConfidenceIndicator } from './StatusText';

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Facturas de compra',
  'Tickets de compra',
  'Recibos de pago',
  'Comprobantes bancarios',
  'Gastos',
  'Estados de cuenta',
  'Nómina',
  'Facturas de servicios',
  'Notas de crédito',
  'Contratos',
  'Documentos fiscales',
  'Otros documentos',
];

const ANALYSIS_STAGES = [
  'Recibiendo documento...',
  'Identificando tipo de comprobante...',
  'Leyendo información...',
  'Extrayendo datos importantes...',
  'Organizando información...',
  'Verificando consistencia...',
  'Preparando documento para tu despacho...',
];

interface QueuedBatchItem {
  localId: string;
  file: File;
  base64Data: string;
  xmlRawText: string;
  categoria: DocumentCategory;
  descripcion: string;
  isXml: boolean;
  isPdf: boolean;
  extraction: DocumentExtractionResult | null;
  editableFields: ExtractedField[];
  confirmed: boolean;
  sent: boolean;
  error?: string;
}

interface DocumentUploadModalProps {
  open: boolean;
  onClose: () => void;
  defaultCategory?: DocumentCategory;
  replacingDoc?: PortalDocument | null;
  onSuccess: (doc: PortalDocument) => void;
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  open,
  onClose,
  defaultCategory = 'Facturas de compra',
  replacingDoc = null,
  onSuccess,
}) => {
  const [step, setStep] = useState<'select' | 'analyzing' | 'review'>('select');
  const [stageIndex, setStageIndex] = useState(0);
  const [analyzingFileLabel, setAnalyzingFileLabel] = useState('');

  const [batch, setBatch] = useState<QueuedBatchItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [categoria, setCategoria] = useState<DocumentCategory>(
    replacingDoc?.categoria || defaultCategory
  );
  const [descripcion, setDescripcion] = useState<string>(replacingDoc?.descripcion || '');

  const [isEditing, setIsEditing] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pageNum, setPageNum] = useState(1);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setCategoria(replacingDoc?.categoria || defaultCategory);
      setDescripcion(replacingDoc?.descripcion || '');
      setStep('select');
      setBatch([]);
      setActiveIdx(0);
      setIsEditing(true);
      setError(null);
      setDoneMessage(null);
      setZoom(1);
      setRotation(0);
      setPageNum(1);
    }
  }, [open, replacingDoc, defaultCategory]);

  if (!open) return null;

  const activeItem = batch[activeIdx] || null;

  const handleFilesPick = async (fileList: FileList | null) => {
    setError(null);
    if (!fileList || fileList.length === 0) return;

    const files = replacingDoc ? [fileList[0]] : Array.from(fileList);
    const added: QueuedBatchItem[] = [];

    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) {
        setError(`"${file.name}" supera el máximo permitido de 10 MB.`);
        continue;
      }
      try {
        const b64 = await readFileAsBase64(file);
        const isXml =
          file.name.toLowerCase().endsWith('.xml') || file.type.includes('xml');
        const isPdf =
          file.name.toLowerCase().endsWith('.pdf') || file.type.includes('pdf');
        const xmlRawText = isXml ? await readFileAsText(file) : '';
        added.push({
          localId: `${file.name}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          file,
          base64Data: b64,
          xmlRawText,
          categoria,
          descripcion,
          isXml,
          isPdf,
          extraction: null,
          editableFields: [],
          confirmed: false,
          sent: false,
        });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : `No se pudo leer "${file.name}".`
        );
      }
    }

    if (added.length > 0) {
      setBatch((prev) => (replacingDoc ? added : [...prev, ...added]));
    }
  };

  const updateItem = (localId: string, updater: (item: QueuedBatchItem) => QueuedBatchItem) => {
    setBatch((prev) => prev.map((it) => (it.localId === localId ? updater(it) : it)));
  };

  const runAnalysis = async () => {
    if (batch.length === 0) {
      setError('Selecciona al menos un archivo (PDF, XML o fotografía).');
      return;
    }
    setError(null);
    setStep('analyzing');

    const updatedBatch = [...batch];
    let anySuccess = false;

    for (let i = 0; i < updatedBatch.length; i++) {
      const item = updatedBatch[i];
      setAnalyzingFileLabel(
        updatedBatch.length > 1
          ? `${item.file.name} (${i + 1} de ${updatedBatch.length})`
          : item.file.name
      );
      setStageIndex(0);

      try {
        const result = await portalApi.analyzeDocument(
          {
            nombreArchivo: item.file.name,
            mimeType:
              item.file.type ||
              (item.isXml
                ? 'application/xml'
                : item.isPdf
                ? 'application/pdf'
                : 'image/jpeg'),
            base64Data: item.base64Data,
            categoria: item.categoria || categoria,
            xmlText: item.xmlRawText || undefined,
          },
          (idx) => setStageIndex(idx)
        );
        updatedBatch[i] = {
          ...item,
          categoria: item.categoria || categoria,
          descripcion: item.descripcion || descripcion,
          extraction: result,
          editableFields: result.fields,
          confirmed: false,
          error: undefined,
        };
        anySuccess = true;
      } catch (err) {
        updatedBatch[i] = {
          ...item,
          error:
            err instanceof Error
              ? err.message
              : 'No se pudo completar el análisis del documento.',
        };
      }
    }

    setBatch(updatedBatch);
    if (!anySuccess) {
      setStep('select');
      setError(
        updatedBatch[0]?.error ||
          'No se pudo analizar ningún documento. Puedes reintentar o enviarlo sin extracción.'
      );
      return;
    }

    const firstValid = updatedBatch.findIndex((x) => Boolean(x.extraction));
    setActiveIdx(firstValid >= 0 ? firstValid : 0);
    setIsEditing(true);
    setStep('review');
  };

  const handleFieldChange = (localId: string, key: string, nextValue: string) => {
    updateItem(localId, (item) => ({
      ...item,
      confirmed: false,
      editableFields: item.editableFields.map((f) => {
        if (f.key !== key) return f;
        return {
          ...f,
          value: nextValue === '' ? null : nextValue,
          editedByUser: nextValue !== (f.originalOcrValue ?? ''),
          confidence:
            nextValue === ''
              ? 'no_identificado'
              : nextValue !== (f.originalOcrValue ?? '')
              ? 'alta'
              : f.confidence,
          confidenceScore:
            nextValue === ''
              ? 0
              : nextValue !== (f.originalOcrValue ?? '')
              ? 1
              : f.confidenceScore,
        };
      }),
    }));
  };

  const sendSingleItemToFirm = async (
    item: QueuedBatchItem,
    withoutOcr = false
  ): Promise<PortalDocument> => {
    const now = new Date().toISOString();
    const finalExtraction: DocumentExtractionResult | undefined =
      !withoutOcr && item.extraction
        ? {
            ...item.extraction,
            fields: item.editableFields,
          }
        : undefined;

    const correctionsCount = item.editableFields.filter((f) => f.editedByUser).length;
    const history: DocumentProcessingEvent[] = [
      {
        timestamp: now,
        stage: 'Documento recibido',
        actor: 'Empresario',
        detail: `${item.file.name} (${formatFileSize(item.file.size)})`,
      },
    ];

    if (finalExtraction) {
      history.push({
        timestamp: finalExtraction.processedAt,
        stage: 'Procesamiento completado',
        actor: 'DocumentIntelligenceService',
        detail: `Tipo detectado: ${finalExtraction.recognizedType} (${finalExtraction.fields.filter((f) => f.value !== null).length} campos extraídos)`,
      });
      history.push({
        timestamp: now,
        stage: item.confirmed ? 'Enviado al despacho' : 'Datos pendientes de confirmación',
        actor: 'Empresario',
        detail:
          correctionsCount > 0
            ? `${correctionsCount} campo(s) corregido(s) por el empresario`
            : 'Sin modificaciones manuales',
      });
    }

    if (replacingDoc) {
      return portalApi.updateDocument(replacingDoc.id, {
        nombreArchivo: item.file.name,
        mimeType: item.file.type || 'application/octet-stream',
        base64Data: item.base64Data,
        descripcion: item.descripcion || descripcion,
        extraction: finalExtraction,
        processingHistory: history,
        confirmedByEntrepreneur: item.confirmed,
      });
    }

    return portalApi.uploadDocument({
      nombreArchivo: item.file.name,
      mimeType: item.file.type || 'application/octet-stream',
      base64Data: item.base64Data,
      categoria: item.categoria || categoria,
      descripcion: item.descripcion || descripcion,
      extraction: finalExtraction,
      processingHistory: history,
      confirmedByEntrepreneur: item.confirmed,
      processingStatus: finalExtraction
        ? item.confirmed
          ? 'Enviado al despacho'
          : 'Datos pendientes de confirmación'
        : 'Documento recibido',
    });
  };

  const handleSendActiveOrAll = async (sendAll: boolean, withoutOcr = false) => {
    setError(null);
    const targets = sendAll
      ? batch.filter((it) => !it.sent)
      : activeItem && !activeItem.sent
      ? [activeItem]
      : [];

    if (targets.length === 0) return;

    try {
      setSubmitting(true);
      let lastCreated: PortalDocument | null = null;
      for (const item of targets) {
        const saved = await sendSingleItemToFirm(item, withoutOcr);
        lastCreated = saved;
        updateItem(item.localId, (curr) => ({ ...curr, sent: true }));
      }
      if (lastCreated) {
        onSuccess(lastCreated);
      }

      const remaining = batch.filter(
        (b) => !targets.some((t) => t.localId === b.localId) && !b.sent
      );

      if (remaining.length === 0) {
        setDoneMessage(
          targets.length > 1
            ? `${targets.length} documentos y sus datos estructurados enviados al despacho.`
            : 'Archivo original y datos estructurados enviados a tu despacho contable.'
        );
        setTimeout(() => {
          onClose();
        }, 700);
      } else {
        const nextIdx = batch.findIndex((b) => b.localId === remaining[0].localId);
        if (nextIdx >= 0) setActiveIdx(nextIdx);
        setDoneMessage(`Enviado correctamente. Quedan ${remaining.length} pendiente(s) en el lote.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el documento.');
    } finally {
      setSubmitting(false);
    }
  };

  const sectionOrder: Array<{ id: ExtractedField['section']; title: string }> = [
    { id: 'identificacion', title: 'Identificación del comprobante' },
    { id: 'emisor_receptor', title: 'Emisor, receptor y datos fiscales' },
    { id: 'importes', title: 'Importes e impuestos' },
    { id: 'bancario', title: 'Datos bancarios (enmascarados)' },
    { id: 'adicional', title: 'Información adicional' },
  ];

  const pendingCount = batch.filter((b) => !b.sent).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div
        className={`w-full ${
          step === 'review' ? 'sm:max-w-6xl' : 'sm:max-w-xl'
        } max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl overflow-hidden transition-all`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440] shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#00D9C0] shrink-0" />
              <h2 id="upload-modal-title" className="font-display text-lg font-bold truncate">
                {step === 'review'
                  ? 'Asistente Documental: Revisión de datos'
                  : replacingDoc
                  ? 'Reemplazar comprobante con lectura inteligente'
                  : 'Subir documento para tu despacho'}
              </h2>
            </div>
            <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
              {step === 'review'
                ? 'Verifica consistencia, corrige si hace falta y confirma antes de enviar.'
                : 'Sube uno o varios archivos (PDF, XML o fotografías). FacturacionLoop extraerá y organizará la información.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#172322]/70 dark:text-[#D9E8E2]/70 hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/50 transition-colors shrink-0"
            aria-label="Cerrar ventana"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP 1: FILE SELECTION (MULTI-FILE + CAMERA) */}
        {step === 'select' && (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="space-y-2.5">
              <label className="block text-sm font-semibold">
                1. Selecciona tus archivos o toma una foto
              </label>
              <input
                ref={fileInputRef}
                type="file"
                multiple={!replacingDoc}
                accept=".pdf,.xml,.jpg,.jpeg,.png,.webp,application/pdf,text/xml,application/xml,image/*"
                onChange={(e) => handleFilesPick(e.target.files)}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => handleFilesPick(e.target.files)}
                className="hidden"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[50px] flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl border border-dashed border-[#55D6B0]/70 bg-white dark:bg-[#071A19]/60 hover:border-[#00D9C0] transition-colors text-sm font-medium"
                >
                  <Upload className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                  <span>
                    {replacingDoc
                      ? 'Elegir PDF, XML o imagen'
                      : 'Elegir PDF, XML o imágenes'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[50px] flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] bg-[#071A19] text-[#F2F7F5] hover:bg-[#102B29] transition-colors text-sm font-medium"
                >
                  <Camera className="w-4 h-4 text-[#00D9C0]" />
                  <span>Tomar foto con cámara</span>
                </button>
              </div>

              {batch.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Layers className="w-3.5 h-3.5 text-[#00D9C0]" />
                      {batch.length} archivo(s) preparado(s)
                    </span>
                    {!replacingDoc && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-[#0E7A5F] dark:text-[#55D6B0] font-semibold hover:underline"
                      >
                        + Agregar más
                      </button>
                    )}
                  </div>

                  <div className="max-h-40 overflow-y-auto space-y-2">
                    {batch.map((item) => (
                      <div
                        key={item.localId}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#071A19] border border-[#55D6B0]/50"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.isXml ? (
                            <FileCode2 className="w-4 h-4 text-[#00D9C0] shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-[#00D9C0] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{item.file.name}</p>
                            <p className="text-xs text-[#172322]/60 dark:text-[#D9E8E2]/60 tabular-nums">
                              {formatFileSize(item.file.size)} ·{' '}
                              {item.isXml
                                ? 'Parser XML CFDI 4.0'
                                : item.isPdf
                                ? 'PDF + Asistente OCR'
                                : 'OCR Inteligente IA'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setBatch((prev) =>
                              prev.filter((b) => b.localId !== item.localId)
                            )
                          }
                          className="text-xs font-medium text-[#B91C1C] dark:text-[#F87171] px-2 py-1 hover:underline shrink-0"
                        >
                          Quitar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {!replacingDoc && (
              <div className="space-y-1.5">
                <label htmlFor="doc-category" className="block text-sm font-semibold">
                  2. Tipo inicial de documento
                </label>
                <select
                  id="doc-category"
                  value={categoria}
                  onChange={(e) => {
                    const nextCat = e.target.value as DocumentCategory;
                    setCategoria(nextCat);
                    setBatch((prev) => prev.map((it) => ({ ...it, categoria: nextCat })));
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm focus:outline-none focus:ring-2 focus:ring-[#00D9C0]"
                >
                  {DOCUMENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60">
                  El Asistente Documental verificará el contenido real y te sugerirá ajustar si detecta otro tipo.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="doc-desc" className="block text-sm font-semibold">
                {replacingDoc ? '2. Nota para tu contador' : '3. Descripción breve (opcional)'}
              </label>
              <textarea
                id="doc-desc"
                rows={2}
                value={descripcion}
                onChange={(e) => {
                  const val = e.target.value;
                  setDescripcion(val);
                  setBatch((prev) => prev.map((it) => ({ ...it, descripcion: val })));
                }}
                placeholder="Ej. Ticket de gasolina camioneta reparto o estado de cuenta BBVA noviembre"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm focus:outline-none focus:ring-2 focus:ring-[#00D9C0]"
              />
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171] space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
                {batch.length > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleSendActiveOrAll(true, true)}
                      disabled={submitting}
                      className="underline font-semibold hover:opacity-80"
                    >
                      Enviar archivo(s) original(es) sin extracción OCR
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-sm font-medium"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={runAnalysis}
                disabled={batch.length === 0}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {batch.length > 1
                    ? `Analizar ${batch.length} documentos`
                    : 'Analizar documento'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: 7-STAGE INTELLIGENT PROCESSING */}
        {step === 'analyzing' && (
          <div className="p-8 sm:p-10 flex flex-col items-center justify-center text-center space-y-6 overflow-y-auto">
            <div className="w-16 h-16 rounded-2xl bg-[#102B29] border border-[#00D9C0]/50 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-[#00D9C0] animate-spin" />
            </div>

            <div className="space-y-1.5 max-w-md">
              <h3 className="font-display text-xl font-bold">
                Procesamiento inteligente en curso
              </h3>
              <p className="text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0] truncate">
                {analyzingFileLabel}
              </p>
              <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70">
                Verificando estructura, importes, duplicados y clasificación contextual para tu despacho.
              </p>
            </div>

            <div className="w-full max-w-md space-y-3 text-left">
              <div className="w-full h-2 rounded-full bg-[#D9E8E2] dark:bg-[#071A19] overflow-hidden">
                <div
                  className="h-full bg-[#00D9C0] transition-all duration-300"
                  style={{
                    width: `${Math.round(((stageIndex + 1) / ANALYSIS_STAGES.length) * 100)}%`,
                  }}
                />
              </div>

              <div className="space-y-1.5 pt-1">
                {ANALYSIS_STAGES.map((stageLabel, idx) => {
                  const isDone = idx < stageIndex;
                  const isCurrent = idx === stageIndex;
                  return (
                    <div
                      key={stageLabel}
                      className={`flex items-center justify-between text-xs px-3 py-2 rounded-xl border ${
                        isCurrent
                          ? 'bg-white dark:bg-[#071A19] border-[#00D9C0]/60 font-semibold'
                          : isDone
                          ? 'bg-[#55D6B0]/10 border-[#55D6B0]/30 text-[#0E7A5F] dark:text-[#55D6B0]'
                          : 'border-transparent opacity-50'
                      }`}
                    >
                      <span>{stageLabel}</span>
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : isCurrent ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00D9C0]" />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: TWO-COLUMN REVIEW (STACKED VERTICALLY ON MOBILE) */}
        {step === 'review' && activeItem && (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Batch tabs when > 1 file */}
            {batch.length > 1 && (
              <div className="px-4 py-2.5 border-b border-[#D9E8E2] dark:border-[#1E4440] bg-white dark:bg-[#071A19]/60 flex items-center gap-2 overflow-x-auto shrink-0">
                {batch.map((item, idx) => (
                  <button
                    key={item.localId}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
                      idx === activeIdx
                        ? 'bg-[#102B29] text-[#00D9C0] border-[#00D9C0]'
                        : 'bg-[#F2F7F5] dark:bg-[#071A19] border-[#D9E8E2] dark:border-[#244B47]'
                    }`}
                  >
                    {item.sent ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#55D6B0]" />
                    ) : item.error ? (
                      <AlertCircle className="w-3.5 h-3.5 text-[#F87171]" />
                    ) : null}
                    <span className="max-w-[140px] truncate">{item.file.name}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
              {/* LEFT COLUMN: Original Document Viewer */}
              <div className="lg:col-span-5 bg-[#071A19] text-[#F2F7F5] border-b lg:border-b-0 lg:border-r border-[#1E4440] flex flex-col min-h-[260px] lg:min-h-[480px]">
                <div className="px-4 py-2.5 border-b border-[#1E4440] flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                      className="p-1.5 rounded-lg bg-[#102B29] hover:border-[#00D9C0] border border-[#244B47]"
                      title="Alejar"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono-tabular px-1.5">{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                      className="p-1.5 rounded-lg bg-[#102B29] hover:border-[#00D9C0] border border-[#244B47]"
                      title="Acercar"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                      className="p-1.5 rounded-lg bg-[#102B29] hover:border-[#00D9C0] border border-[#244B47]"
                      title="Rotar 90°"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono-tabular">
                    <button
                      type="button"
                      onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                      className="p-1 rounded hover:bg-[#102B29]"
                      aria-label="Página anterior"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span>Pág. {pageNum}</span>
                    <button
                      type="button"
                      onClick={() => setPageNum((p) => p + 1)}
                      className="p-1 rounded hover:bg-[#102B29]"
                      aria-label="Página siguiente"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-auto p-4 flex items-center justify-center">
                  {activeItem.isXml ? (
                    <pre
                      className="w-full h-full max-h-[420px] overflow-auto text-[11px] font-mono-tabular text-[#D9E8E2] bg-[#102B29] p-3 rounded-xl border border-[#1E4440] whitespace-pre-wrap break-all"
                      style={{ fontSize: `${Math.round(11 * zoom)}px` }}
                    >
                      {activeItem.xmlRawText || activeItem.extraction?.textoOcrCompleto}
                    </pre>
                  ) : activeItem.isPdf ? (
                    <iframe
                      title={activeItem.file.name}
                      src={`${activeItem.base64Data}#page=${pageNum}`}
                      className="w-full h-[340px] lg:h-full min-h-[340px] rounded-xl bg-white"
                      style={{ transform: `rotate(${rotation}deg)` }}
                    />
                  ) : (
                    <div className="overflow-auto max-h-[420px] flex items-center justify-center">
                      <img
                        src={activeItem.base64Data}
                        alt={activeItem.file.name}
                        className="max-w-full rounded-lg shadow-lg transition-transform duration-150 object-contain"
                        style={{
                          transform: `scale(${zoom}) rotate(${rotation}deg)`,
                          transformOrigin: 'center center',
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT COLUMN: Extracted Data + Assistant Context */}
              <div className="lg:col-span-7 p-5 sm:p-6 space-y-5 overflow-y-auto">
                {activeItem.error || !activeItem.extraction ? (
                  <div className="p-5 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171] space-y-2">
                    <p className="font-semibold">
                      Error al procesar "{activeItem.file.name}"
                    </p>
                    <p>{activeItem.error}</p>
                    <button
                      type="button"
                      onClick={() => handleSendActiveOrAll(false, true)}
                      className="underline font-semibold"
                    >
                      Enviar archivo original sin extracción OCR
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Summary + Confidence */}
                    <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/70 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] text-[#172322]/60 dark:text-[#D9E8E2]/60">
                            Asistente Documental ·{' '}
                            {activeItem.extraction.engine === 'cfdi-xml-parser'
                              ? 'Parser CFDI 4.0'
                              : activeItem.extraction.engine === 'pdf-text-ocr'
                              ? 'Extractor PDF + OCR'
                              : activeItem.extraction.engine === 'tesseract-ocr'
                              ? 'OCR Tesseract'
                              : 'OCR Multimodal'}
                          </p>
                          <p className="font-display text-lg font-bold text-[#0E7A5F] dark:text-[#55D6B0]">
                            {activeItem.extraction.recognizedType}
                          </p>
                        </div>
                        <ConfidenceIndicator
                          confidence={activeItem.extraction.overallConfidence}
                          score={activeItem.extraction.overallConfidenceScore}
                        />
                      </div>

                      {activeItem.extraction.categoryMismatch && (
                        <div className="p-3 rounded-xl bg-[#C6A66B]/14 border border-[#C6A66B]/40 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 text-[#8F6F36] dark:text-[#C6A66B] shrink-0 mt-0.5" />
                            <span>
                              Clasificación sugerida:{' '}
                              <strong>
                                {activeItem.extraction.suggestedPortalCategory}
                              </strong>{' '}
                              (elegiste <strong>{activeItem.categoria}</strong>).
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(activeItem.localId, (curr) => ({
                                ...curr,
                                categoria:
                                  curr.extraction?.suggestedPortalCategory || curr.categoria,
                                extraction: curr.extraction
                                  ? { ...curr.extraction, categoryMismatch: false }
                                  : null,
                              }))
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#071A19] text-[#F2F7F5] font-semibold whitespace-nowrap shrink-0"
                          >
                            Usar {activeItem.extraction.suggestedPortalCategory}
                          </button>
                        </div>
                      )}

                      {/* Duplicate Alert */}
                      {(activeItem.extraction.assistant?.duplicates.length || 0) > 0 && (
                        <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171] space-y-1">
                          <p className="font-bold flex items-center gap-1.5">
                            <CopyCheck className="w-4 h-4 shrink-0" />
                            <span>Posible documento duplicado detectado</span>
                          </p>
                          {activeItem.extraction.assistant!.duplicates.map((dup, idx) => (
                            <p key={idx}>
                              • {dup.matchedLabel}: {dup.reason}
                            </p>
                          ))}
                        </div>
                      )}

                      {/* Arithmetic & Validation Alerts */}
                      {activeItem.extraction.assistant?.arithmeticChecks.map((chk) => (
                        <div
                          key={chk.id}
                          className={`p-2.5 rounded-xl border text-xs ${
                            chk.passed
                              ? 'bg-[#55D6B0]/10 border-[#55D6B0]/30 text-[#0E7A5F] dark:text-[#55D6B0]'
                              : 'bg-[#DC2626]/10 border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171]'
                          }`}
                        >
                          {chk.message}
                        </div>
                      ))}

                      {/* Missing critical fields */}
                      {(activeItem.extraction.assistant?.missingCriticalFields.length || 0) >
                        0 && (
                        <div className="p-2.5 rounded-xl bg-[#C6A66B]/14 border border-[#C6A66B]/35 text-xs text-[#8F6F36] dark:text-[#C6A66B]">
                          <strong>Campos pendientes de revisar:</strong>{' '}
                          {activeItem.extraction.assistant!.missingCriticalFields.join(', ')}
                        </div>
                      )}

                      {/* Related records & Expense/Module suggestion */}
                      {activeItem.extraction.assistant?.suggestedExpenseCategory && (
                        <p className="text-xs text-[#0E7A5F] dark:text-[#55D6B0] font-medium">
                          Sugerencia de categoría contable:{' '}
                          <strong>
                            {activeItem.extraction.assistant.suggestedExpenseCategory}
                          </strong>
                        </p>
                      )}

                      {(activeItem.extraction.assistant?.relatedRecords.length || 0) > 0 && (
                        <div className="text-xs space-y-0.5 text-[#172322]/80 dark:text-[#D9E8E2]/80">
                          <p className="font-semibold">Posible relación detectada:</p>
                          {activeItem.extraction.assistant!.relatedRecords.map((rel) => (
                            <p key={rel.id} className="text-[11px]">
                              • {rel.label} ({rel.matchReason})
                            </p>
                          ))}
                        </div>
                      )}

                      {/* Fiscal warnings */}
                      <div className="text-xs space-y-1 text-[#172322]/80 dark:text-[#D9E8E2]/80 pt-1 border-t border-[#D9E8E2] dark:border-[#1E4440]">
                        <p className="font-medium">
                          Estado fiscal:{' '}
                          <span className="font-semibold">
                            {activeItem.extraction.fiscalIntelligence.estadoValidacionSat}
                          </span>
                        </p>
                        {activeItem.extraction.fiscalIntelligence.advertencias.map(
                          (adv, idx) => (
                            <p
                              key={idx}
                              className="text-[11px] text-[#172322]/70 dark:text-[#D9E8E2]/70"
                            >
                              • {adv}
                            </p>
                          )
                        )}
                      </div>
                    </div>

                    {/* Editable Fields */}
                    {sectionOrder.map((sec) => {
                      const groupFields = activeItem.editableFields.filter(
                        (f) => f.section === sec.id
                      );
                      if (groupFields.length === 0) return null;
                      return (
                        <div key={sec.id} className="space-y-2.5">
                          <h3 className="font-display text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75 uppercase tracking-wider">
                            {sec.title}
                          </h3>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {groupFields.map((field) => (
                              <div
                                key={field.key}
                                className="p-3 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <label
                                    htmlFor={`field-${activeItem.localId}-${field.key}`}
                                    className="text-xs font-semibold truncate"
                                  >
                                    {field.label}
                                  </label>
                                  <ConfidenceIndicator
                                    confidence={field.confidence}
                                    score={field.confidenceScore}
                                  />
                                </div>

                                <input
                                  id={`field-${activeItem.localId}-${field.key}`}
                                  type="text"
                                  readOnly={!isEditing || activeItem.sent}
                                  value={field.value ?? ''}
                                  placeholder="Dato no identificado — capturar si aplica"
                                  onChange={(e) =>
                                    handleFieldChange(
                                      activeItem.localId,
                                      field.key,
                                      e.target.value
                                    )
                                  }
                                  className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg text-sm font-mono-tabular border transition-colors ${
                                    isEditing && !activeItem.sent
                                      ? 'bg-[#F2F7F5] dark:bg-[#102B29] border-[#D9E8E2] dark:border-[#244B47] focus:outline-none focus:ring-2 focus:ring-[#00D9C0]'
                                      : 'bg-transparent border-transparent px-0 font-semibold'
                                  }`}
                                />

                                <div className="flex items-center justify-between text-[10px] text-[#172322]/55 dark:text-[#D9E8E2]/55">
                                  <span>{field.regionHint || 'Extracción documental'}</span>
                                  {field.editedByUser && (
                                    <span className="text-[#0E7A5F] dark:text-[#55D6B0] font-semibold">
                                      Corregido por ti
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}

                    {/* Line items */}
                    {activeItem.extraction.conceptos.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="font-display text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75 uppercase tracking-wider">
                          Conceptos o productos detectados ({activeItem.extraction.conceptos.length})
                        </h3>
                        <div className="rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#D9E8E2] dark:border-[#244B47] text-[#172322]/65 dark:text-[#D9E8E2]/65">
                              <tr>
                                <th className="py-2 px-3">Descripción</th>
                                <th className="py-2 px-2 text-right">Cant.</th>
                                <th className="py-2 px-3 text-right">Importe</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D9E8E2] dark:divide-[#244B47]">
                              {activeItem.extraction.conceptos.map((c, idx) => (
                                <tr key={idx}>
                                  <td className="py-2 px-3">
                                    <p className="font-medium">{c.descripcion}</p>
                                    {c.claveProdServ && (
                                      <p className="text-[10px] font-mono-tabular opacity-65">
                                        Clave SAT: {c.claveProdServ}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono-tabular">
                                    {c.cantidad ?? '—'} {c.unidad || ''}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono-tabular font-semibold">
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

                    {/* Bank Statement Movements */}
                    {activeItem.extraction.movimientosBancarios.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="font-display text-xs font-bold text-[#172322]/75 dark:text-[#D9E8E2]/75 uppercase tracking-wider">
                          Movimientos bancarios detectados ({activeItem.extraction.movimientosBancarios.length})
                        </h3>
                        <div className="rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#D9E8E2] dark:border-[#244B47] text-[#172322]/65 dark:text-[#D9E8E2]/65">
                              <tr>
                                <th className="py-2 px-3">Fecha</th>
                                <th className="py-2 px-2">Descripción</th>
                                <th className="py-2 px-3 text-right">Importe</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D9E8E2] dark:divide-[#244B47]">
                              {activeItem.extraction.movimientosBancarios.map((m, idx) => (
                                <tr key={idx}>
                                  <td className="py-2 px-3 font-mono-tabular whitespace-nowrap">
                                    {m.fecha}
                                  </td>
                                  <td className="py-2 px-2">
                                    <p className="font-medium">{m.descripcion}</p>
                                    {m.referencia && (
                                      <p className="text-[10px] font-mono-tabular opacity-65">
                                        Ref: {m.referencia}
                                      </p>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono-tabular font-semibold">
                                    {m.tipo === 'deposito' ? '+' : '-'}
                                    {formatCurrencyMXN(m.importe)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {error && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171]">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {doneMessage && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-[#55D6B0]/15 border border-[#55D6B0]/40 text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{doneMessage}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer Action Bar */}
            <div className="px-6 py-4 border-t border-[#D9E8E2] dark:border-[#1E4440] bg-white dark:bg-[#071A19] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={runAnalysis}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                >
                  Volver a analizar
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditing((v) => !v)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium hover:border-[#00D9C0]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isEditing ? 'Finalizar edición' : 'Corregir información'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium text-[#172322]/70 dark:text-[#D9E8E2]/70 hover:underline"
                >
                  Cancelar
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {!activeItem.confirmed ? (
                  <button
                    type="button"
                    disabled={activeItem.sent}
                    onClick={() => {
                      updateItem(activeItem.localId, (c) => ({ ...c, confirmed: true }));
                      setIsEditing(false);
                    }}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#55D6B0] text-[#0E7A5F] dark:text-[#55D6B0] font-semibold text-xs hover:bg-[#55D6B0]/10 disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>Confirmar datos</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] px-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Datos confirmados</span>
                  </span>
                )}

                {batch.length > 1 && pendingCount > 1 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSendActiveOrAll(true, false)}
                    className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#00D9C0] text-[#0E7A5F] dark:text-[#00D9C0] font-semibold text-xs hover:bg-[#00D9C0]/10 disabled:opacity-60 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Enviar todos ({pendingCount})</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={submitting || activeItem.sent}
                  onClick={() => handleSendActiveOrAll(false, false)}
                  className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#00D9C0] text-[#071A19] font-semibold text-sm hover:bg-[#55D6B0] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {activeItem.sent
                      ? 'Enviado'
                      : submitting
                      ? 'Enviando...'
                      : 'Enviar al despacho'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
