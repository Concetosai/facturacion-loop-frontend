import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crop,
  FileCode2,
  FileText,
  Info,
  Loader2,
  Plus,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ArithmeticCheck,
  DocumentExtractionResult,
  EvidenceKind,
  ExpenseCategory,
  ExpenseDuplicateMatch,
  ExpenseFieldConfidenceMeta,
  ExpenseRecord,
  FieldConfidence,
} from '../types/portal';
import { getEmpresaId, portalApi } from '../lib/api';
import {
  formatCurrencyMXN,
  formatFileSize,
  readFileAsBase64,
  readFileAsText,
} from '../lib/formatters';
import {
  createEmptyExpenseDraft,
  defaultExpenseOcrProvider,
  EXPENSE_OCR_STAGES,
  type ExpenseAutoFillDraft,
  type ExpenseOcrAnalysisResult,
} from '../services/expenseOcrProvider';
import { ConfidenceIndicator } from './StatusText';
import { analyzeReceiptWithOllama } from '../lib/ollamaOcr';
import { logOcrDebug, normalizeDateToIso } from '../lib/receiptParser';

export const PRIMARY_EXPENSE_CATEGORIES: ExpenseCategory['name'][] = [
  'Transporte y gasolina',
  'Viáticos y alimentos',
  'Papelería y oficina',
  'Servicios y telefonía',
  'Renta y mantenimiento',
  'Otros',
];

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

interface ExpenseCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (expense: ExpenseRecord) => void;
  onInspectExistingExpense: (expenseId: string) => void;
}


const getEvidencePreviewUrl = (evidence: any, fallbackBase64?: string): string | undefined => {
  if (evidence?.secureUrl) return evidence.secureUrl;
  if (evidence?.publicId) {
    return `https://res.cloudinary.com/fdi2ldth/image/upload/${evidence.publicId}`;
  }
  return fallbackBase64;
};

export const ExpenseCaptureModal: React.FC<ExpenseCaptureModalProps> = ({
  open,
  onClose,
  onCreated,
  onInspectExistingExpense,
}) => {
  const [reviewStep, setReviewStep] = useState<1 | 2>(1);
  const [satDisclaimerAccepted, setSatDisclaimerAccepted] = useState<boolean>(() => {
    try { return localStorage.getItem('satDisclaimerAccepted') === 'true'; } catch { return false; }
  });
  const [showSatWarning, setShowSatWarning] = useState(false);
  const [step, setStep] = useState<'intake' | 'analyzing' | 'form'>('intake');
  const [stageIndex, setStageIndex] = useState(0);
  const [stageLabel, setStageLabel] = useState<string>(EXPENSE_OCR_STAGES[0]);

  const [file, setFile] = useState<File | null>(null);
  const [base64Data, setBase64Data] = useState<string>('');
  const [xmlText, setXmlText] = useState<string>('');
  const [ocrBanner, setOcrBanner] = useState<{
    type: 'success' | 'warning';
    text: string;
  } | null>(null);

  const [draft, setDraft] = useState<ExpenseAutoFillDraft>(createEmptyExpenseDraft);
  const [fieldConfidences, setFieldConfidences] = useState<
    Record<string, ExpenseFieldConfidenceMeta>
  >({});
  const [overallConfidence, setOverallConfidence] = useState<FieldConfidence | null>(null);
  const [overallScore, setOverallScore] = useState<number | undefined>(undefined);
  const [arithmeticChecks, setArithmeticChecks] = useState<ArithmeticCheck[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [fileHash, setFileHash] = useState<string | undefined>(undefined);
  const [extraction, setExtraction] = useState<DocumentExtractionResult | undefined>(undefined);

  // Notes metadata
  const [notasObservaciones, setNotasObservaciones] = useState('');
  const [proyecto, setProyecto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [areaVehiculo, setAreaVehiculo] = useState('');
  const [autorizadoPor, setAutorizadoPor] = useState('');

  // Preview & visual crop highlight
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null);

  // Expandable form sections
  const [openSections, setOpenSections] = useState({
    identificacion: true,
    establecimiento: true,
    desglose: true,
    fiscal: false,
    adicionales: false,
  });

  // Paneles colapsables en móvil (en escritorio lg: siempre visibles)
  const [mobileReceiptOpen, setMobileReceiptOpen] = useState(false);
  const [mobileAnalysisOpen, setMobileAnalysisOpen] = useState(false);
  const [mobileFooterOpen, setMobileFooterOpen] = useState(false);
  const [mobileFooterInfoOpen, setMobileFooterInfoOpen] = useState(true);

  // Save & duplicate states
  const [duplicates, setDuplicates] = useState<ExpenseDuplicateMatch[]>([]);
  const [showDuplicatePrompt, setShowDuplicatePrompt] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [evidenceWarning, setEvidenceWarning] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const formScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showSatWarning) {
      const timer = setTimeout(() => setShowSatWarning(false), 6000);
      return () => clearTimeout(timer);
    }
  }, [showSatWarning]);

  useEffect(() => {
    if (open) {
      setStep('intake');
      setReviewStep(1); // Reiniciar a Fase 1 al abrir
      setStageIndex(0);
      setStageLabel(EXPENSE_OCR_STAGES[0]);
      setFile(null);
      setBase64Data('');
      setXmlText('');
      setOcrBanner(null);
      setDraft(createEmptyExpenseDraft());
      setFieldConfidences({});
      setOverallConfidence(null);
      setOverallScore(undefined);
      setArithmeticChecks([]);
      setWarnings([]);
      setFileHash(undefined);
      setExtraction(undefined);
      setNotasObservaciones('');
      setProyecto('');
      setMotivo('');
      setAreaVehiculo('');
      setAutorizadoPor('');
      setZoom(1);
      setRotation(0);
      setActiveFieldKey(null);
      setMobileReceiptOpen(false);
      setMobileAnalysisOpen(false);
      setMobileFooterOpen(false);
      setMobileFooterInfoOpen(true);
      setDuplicates([]);
      setShowDuplicatePrompt(false);
      setError(null);
      setEvidenceWarning(null);
    }
  }, [open]);

  const isXml = Boolean(
    file && (file.name.toLowerCase().endsWith('.xml') || file.type.includes('xml'))
  );
  const isPdf = Boolean(
    file && (file.name.toLowerCase().endsWith('.pdf') || file.type.includes('pdf'))
  );
  const isImage = Boolean(file && !isXml && !isPdf);

  const activeBbox = useMemo(() => {
    if (!activeFieldKey) return undefined;
    return fieldConfidences[activeFieldKey]?.bbox;
  }, [activeFieldKey, fieldConfidences]);

  if (!open) return null;

  const updateDraft = <K extends keyof ExpenseAutoFillDraft>(
    key: K,
    value: ExpenseAutoFillDraft[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const runOcrForFile = async (
    pickedFile: File,
    b64: string,
    xmlContent: string
  ) => {
    setError(null);
    setStep('analyzing');
    setStageIndex(0);
    setStageLabel(EXPENSE_OCR_STAGES[0]);

    try {
      const mimeType =
        pickedFile.type ||
        (pickedFile.name.toLowerCase().endsWith('.xml')
          ? 'application/xml'
          : pickedFile.name.toLowerCase().endsWith('.pdf')
          ? 'application/pdf'
          : 'image/jpeg');

      let result: ExpenseOcrAnalysisResult;
      const pickedIsImage =
        pickedFile.type.startsWith('image/') ||
        /\.(jpe?g|png|webp|bmp|gif|tiff?)$/i.test(pickedFile.name);
      if (pickedIsImage) {
        // Para imágenes usamos primero el pipeline documental estructurado
        // (Gemini multimodal en el servidor propio). Si no está disponible,
        // caemos al endpoint Tesseract + parser robusto local.
        const hasUsefulDraft = (analysis: ExpenseOcrAnalysisResult | undefined) => {
          const draft = analysis?.draft;
          if (!draft) return false;
          return Boolean(
            draft.monto ||
              draft.fecha ||
              draft.rfcEmisor ||
              draft.concepto ||
              draft.proveedor ||
              analysis?.extraction?.textoOcrCompleto?.trim()
          );
        };

        let structured: ExpenseOcrAnalysisResult | undefined;
        try {
          structured = await defaultExpenseOcrProvider.analyzeReceipt(
            {
              nombreArchivo: pickedFile.name,
              mimeType,
              base64Data: b64,
            },
            (idx, label) => {
              setStageIndex(idx);
              setStageLabel(label);
            }
          );
        } catch (primaryErr) {
          console.warn(
            '[OCR] El pipeline estructurado falló; usando respaldo Tesseract (/ocr).',
            primaryErr
          );
          // Log diagnóstico detallado cuando el pipeline falla
          logOcrDebug('pipeline estructurado falló', {
            error: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
            hasBase64: !!b64,
            fileName: pickedFile.name,
          });
          structured = undefined;
        }

        if (hasUsefulDraft(structured)) {
          result = structured as ExpenseOcrAnalysisResult;
logOcrDebug('pipeline estructurado éxito', {
            engine: result.extraction?.engine,
            recognizedType: result.extraction?.recognizedType,
            textoOcrCompleto: result.extraction?.textoOcrCompleto,
            draftKeys: Object.keys(result.draft as unknown as Record<string, unknown>).filter(
              (k: string) => result.draft[k as keyof ExpenseAutoFillDraft] && String(result.draft[k as keyof ExpenseAutoFillDraft]).trim().length > 0
            ),
          });
        } else {
          console.warn(
            '[OCR] El pipeline estructurado no devolvió datos útiles; usando respaldo Tesseract (/ocr).'
          );
          // Log diagnóstico: qué campos faltan en el draft estructurado
          logOcrDebug('pipeline sin datos útiles', {
            hasStructured: !!structured,
            reason: structured
              ? Object.entries(structured?.draft).filter(
                  ([k, v]) => !v || String(v).trim() === ''
                ).length
              : 'no structured result',
          });
          setStageIndex(5);
          setStageLabel('Reintentando con OCR local...');
          result = await analyzeReceiptWithOllama(b64);
        }
      } else {
        // XML/PDF usan el proveedor documental (parser CFDI o texto embebido).
        result = await defaultExpenseOcrProvider.analyzeReceipt(
          {
            nombreArchivo: pickedFile.name,
            mimeType,
            base64Data: b64,
            xmlText: xmlContent || undefined,
          },
          (idx, label) => {
            setStageIndex(idx);
            setStageLabel(label);
          }
        );
      }

      logOcrDebug('resultado final de OCR', {
        file: pickedFile.name,
        rawText: result.extraction?.textoOcrCompleto,
        draft: result.draft,
        fields: result.extraction?.fields,
      });

      // Normalizar fechas del OCR a YYYY-MM-DD sin desplazar el día por zona horaria.
      const normalizedDraft = {
        ...result.draft,
        fecha: normalizeDateToIso(result.draft.fecha),
        fechaPago: normalizeDateToIso(result.draft.fechaPago),
        fechaVencimiento: normalizeDateToIso(result.draft.fechaVencimiento),
      };
      setDraft(normalizedDraft);
      setFieldConfidences(result.fieldConfidences);
      setOverallConfidence(result.overallConfidence);
      setOverallScore(result.overallConfidenceScore);
      setArithmeticChecks(result.arithmeticChecks);
      setWarnings(result.warnings);
      setFileHash(result.fileHash);
      setExtraction(result.extraction);
      setOpenSections((prev) => ({
        ...prev,
        fiscal: result.draft.esCfdi || Boolean(result.draft.uuid),
      }));
      setOcrBanner({
        type: 'success',
        text: 'Encontramos la información de tu comprobante. Revisa los datos antes de guardar.',
      });
      setStep('form');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No pudimos interpretar el comprobante automáticamente.';
      setDraft(createEmptyExpenseDraft());
      setFieldConfidences({});
      setOverallConfidence('no_identificado');
      setExtraction(undefined);
      setOcrBanner({
        type: 'warning',
        text: `${msg} Puedes completar los datos manualmente y conservar el archivo original.`,
      });
      setStep('form');
    }
  };

  const handleFilePicked = async (picked: File | null) => {
    if (!picked) return;
    setError(null);
    if (picked.size > 10 * 1024 * 1024) {
      setError(`El archivo "${picked.name}" supera el límite de 10 MB.`);
      return;
    }

    try {
      const b64 = await readFileAsBase64(picked);
      const xmlFlag =
        picked.name.toLowerCase().endsWith('.xml') || picked.type.includes('xml');
      const rawXml = xmlFlag ? await readFileAsText(picked) : '';
      setFile(picked);
      setBase64Data(b64);
      setXmlText(rawXml);
      await runOcrForFile(picked, b64, rawXml);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo leer el archivo seleccionado.'
      );
    }
  };

  const handleStartManual = () => {
    setFile(null);
    setBase64Data('');
    setXmlText('');
    setDraft(createEmptyExpenseDraft());
    setFieldConfidences({});
    setOverallConfidence(null);
    setOcrBanner(null);
    setStep('form');
  };

  const countEditedOcrFields = (): number => {
    let edited = 0;
    for (const [key, meta] of Object.entries(fieldConfidences)) {
      const orig = meta.originalValue ?? '';
      const curr = String((draft as unknown as Record<string, unknown>)[key] ?? '');
      if (orig !== '' && curr !== orig) edited += 1;
    }
    return edited;
  };

  const parseOptionalNum = (val: string): number | undefined => {
    const cleaned = val.trim();
    if (!cleaned) return undefined;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : undefined;
  };

  const performSave = async (bypassDuplicateCheck = false) => {
    setError(null);
    if (!satDisclaimerAccepted) {
      setError('Para guardar el gasto, primero debes marcar la casilla de confirmación del SAT (recuadro amarillo).');
      // Hacer scroll hacia arriba para que el usuario vea el recuadro rojo
      formScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const totalNum = Number(draft.monto);
    if (!draft.concepto.trim()) {
      setError('Captura un concepto para el gasto.');
      return;
    }
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setError('Captura un monto total mayor a cero.');
      return;
    }

    if (!bypassDuplicateCheck) {
      const foundDups = await portalApi.checkExpenseDuplicates({
        proveedor: draft.proveedor,
        rfcEmisor: draft.rfcEmisor,
        folioTicket: draft.folioTicket,
        fecha: draft.fecha,
        monto: totalNum,
        uuid: draft.uuid,
        fileHash,
      });
      if (foundDups.length > 0) {
        setDuplicates(foundDups);
        setShowDuplicatePrompt(true);
        return;
      }
    }

    try {
      setSaving(true);
      const editedFieldsCount = countEditedOcrFields();
      const created = await portalApi.createExpense({
        tipoComprobante: draft.tipoComprobante,
        concepto: draft.concepto,
        descripcionDetallada: draft.descripcionDetallada,
        tipoOperacion: draft.tipoOperacion,
        folioTicket: draft.folioTicket,
        numeroOperacion: draft.numeroOperacion,
        numeroAutorizacion: draft.numeroAutorizacion,
        referenciaPago: draft.referenciaPago,
        cajaTerminal: draft.cajaTerminal,
        proveedor: draft.proveedor,
        razonSocialEmisor: draft.razonSocialEmisor,
        rfcEmisor: draft.rfcEmisor,
        sucursal: draft.sucursal,
        domicilio: draft.domicilio,
        calle: draft.calle,
        colonia: draft.colonia,
        ciudad: draft.ciudad,
        municipio: draft.municipio,
        estado: draft.estado,
        codigoPostal: draft.codigoPostal,
        telefonoEmisor: draft.telefonoEmisor,
        categoria: draft.categoria,
        categoriaSugeridaOcr: draft.categoriaSugeridaOcr,
        fecha: draft.fecha || new Date().toISOString().slice(0, 10),
        hora: draft.hora,
        fechaPago: draft.fechaPago,
        fechaVencimiento: draft.fechaVencimiento,
        moneda: draft.moneda || 'MXN',
        formaPago: draft.formaPago,
        metodoPago: draft.metodoPago,
        bancoInstitucion: draft.bancoInstitucion,
        ultimos4Tarjeta: draft.ultimos4Tarjeta,
        conceptosDetalle: draft.conceptosDetalle,
        subtotal: parseOptionalNum(draft.subtotal),
        iva: parseOptionalNum(draft.iva),
        ieps: parseOptionalNum(draft.ieps),
        otrosImpuestos: parseOptionalNum(draft.otrosImpuestos),
        retenciones: parseOptionalNum(draft.retenciones),
        impuestosIdentificados:
          parseOptionalNum(draft.impuestosIdentificados) ?? parseOptionalNum(draft.iva),
        descuento: parseOptionalNum(draft.descuento),
        propina: parseOptionalNum(draft.propina),
        monto: totalNum,
        montoPagado: parseOptionalNum(draft.montoPagado),
        cambio: parseOptionalNum(draft.cambio),
        esCfdi: draft.esCfdi,
        uuid: draft.uuid,
        serie: draft.serie,
        folioFiscal: draft.folioFiscal,
        emisorRegimen: draft.emisorRegimen,
        receptorRfc: draft.receptorRfc,
        receptorNombre: draft.receptorNombre,
        usoCfdi: draft.usoCfdi,
        empleadoCajero: draft.empleadoCajero,
        mesa: draft.mesa,
        referenciasComerciales: draft.referenciasComerciales,
        observacionesImpresas: draft.observacionesImpresas,
        notasObservaciones,
        notaMeta: {
          proyecto,
          motivo,
          areaVehiculo,
          autorizadoPor,
        },
        ocrExtraction: extraction,
        fieldConfidences,
        fileHash,
        editedFieldsCount,
        archivoNombre: file?.name,
        mimeType: file?.type,
        base64Data: base64Data || undefined,
      });

      let saved = created;
      if (file && base64Data && !isXml) {
        try {
          const kind: EvidenceKind = isPdf ? 'invoice_pdf' : 'ticket_image';
          const rawCreated = created as unknown as Record<string, unknown>;
          const nested =
            rawCreated.data && typeof rawCreated.data === 'object'
              ? (rawCreated.data as Record<string, unknown>)
              : rawCreated.gasto && typeof rawCreated.gasto === 'object'
              ? (rawCreated.gasto as Record<string, unknown>)
              : rawCreated;
          const evidCompanyId = String(
            nested.companyId ??
              nested.empresa_id ??
              nested.company_id ??
              rawCreated.companyId ??
              rawCreated.empresa_id ??
              getEmpresaId() ??
              ''
          ).trim();
          const evidRecordId = String(
            nested.id ??
              nested.gasto_id ??
              nested.recordId ??
              rawCreated.id ??
              rawCreated.gasto_id ??
              ''
          ).trim();
          if (!evidCompanyId || !evidRecordId) {
            console.warn('[evidencias] companyId/recordId no disponibles, se omite adjunto.', {
              companyId: evidCompanyId,
              recordId: evidRecordId,
              keys: Object.keys(rawCreated),
            });
          } else {
            const evidence = await portalApi.uploadRecordEvidence({
              companyId: evidCompanyId,
              recordId: evidRecordId,
              kind,
              originalName: file.name,
              mimeType: file.type || 'application/octet-stream',
              base64Data,
            });
            saved = { ...created, evidence };
          }
        } catch (evidenceErr) {
          console.warn('[evidencias] No se pudo adjuntar la evidencia del gasto:', evidenceErr);
          setEvidenceWarning(
            evidenceErr instanceof Error
              ? `El gasto se guardó, pero no se pudo adjuntar la evidencia: ${evidenceErr.message}`
              : 'El gasto se guardó, pero no se pudo adjuntar la evidencia.'
          );
          // NO return: cerrar el modal de todas formas
        }
      }

      onCreated(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el gasto.');
    } finally {
      setSaving(false);
    }
  };

  const renderConfidenceMeta = (fieldKey: string) => {
    const meta = fieldConfidences[fieldKey];
    if (!meta || (!extraction && meta.confidence === 'no_identificado')) return null;
    return (
      <div className="flex items-center gap-1.5">
        <ConfidenceIndicator confidence={meta.confidence} score={meta.score} />
        {meta.bbox && isImage && (
          <button
            type="button"
            onClick={() => setActiveFieldKey((curr) => (curr === fieldKey ? null : fieldKey))}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium transition-colors ${
              activeFieldKey === fieldKey
                ? 'bg-[#00D9C0] text-[#071A19] border-[#00D9C0]'
                : 'border-[#D9E8E2] dark:border-[#244B47] text-[#0E7A5F] dark:text-[#55D6B0] hover:border-[#00D9C0]'
            }`}
            title="Resaltar zona en el comprobante"
          >
            <Crop className="w-2.5 h-2.5" />
            <span>Ver zona</span>
          </button>
        )}
      </div>
    );
  };

  const renderFieldInput = (
    key: keyof ExpenseAutoFillDraft,
    label: string,
    opts?: {
      type?: 'text' | 'number' | 'date' | 'time';
      required?: boolean;
      placeholder?: string;
      colSpan2?: boolean;
      mono?: boolean;
    }
  ) => {
    const k = String(key);
    const val = String(draft[key] ?? '');
    const isEmpty = val.trim() === '';

    return (
      <div className={opts?.colSpan2 ? 'sm:col-span-2 space-y-1' : 'space-y-1'}>
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label className="text-xs font-semibold text-[#172322]/85 dark:text-[#D9E8E2]/85">
            {label}
            {opts?.required ? ' *' : ''}
          </label>
          
          {/* Si el campo está vacío, mostramos el botón para autocompletar con "NO DISPONIBLE" */}
          {isEmpty ? (
            <button
              type="button"
              onClick={() => updateDraft(key, 'NO DISPONIBLE' as any)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium bg-gray-100 dark:bg-[#1E4440] text-gray-500 dark:text-[#D9E8E2]/70 border-gray-300 dark:border-[#244B47] hover:bg-gray-200 dark:hover:bg-[#244B47] hover:text-gray-700 dark:hover:text-[#F2F7F5] transition-colors cursor-pointer"
              title="Haz clic para confirmar que este dato no está disponible"
            >
              <span>No disponible</span>
            </button>
          ) : (
            renderConfidenceMeta(k)
          )}
        </div>
        <input
          type={opts?.type || 'text'}
          step={opts?.type === 'number' ? '0.01' : undefined}
          required={opts?.required}
          value={val}
          onFocus={() => {
            if (fieldConfidences[k]?.bbox) setActiveFieldKey(k);
          }}
          onChange={(e) => {
            let val = e.target.value;
            const keyStr = String(key).toLowerCase();
            if ((!opts?.type || opts.type === 'text') && !keyStr.includes('correo') && !keyStr.includes('email')) {
              val = val.toUpperCase();
            }
            updateDraft(key, val as ExpenseAutoFillDraft[typeof key]);
          }}
          placeholder={
            opts?.placeholder ||
            (extraction ? 'No identificado — capturar si aplica' : '')
          }
          className={`w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm focus:outline-none focus:ring-2 focus:ring-[#00D9C0] ${
            opts?.mono ? 'font-mono-tabular' : ''
          }`}
        />
      </div>
    );
  };

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#071A19]/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-capture-title"
    >
      <div
        className={`w-full ${
          step === 'form' && file ? 'sm:max-w-6xl' : step === 'form' ? 'sm:max-w-3xl' : 'sm:max-w-xl'
        } max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F2F7F5] dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#1E4440] text-[#071A19] dark:text-[#F2F7F5] shadow-2xl overflow-hidden transition-all`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D9E8E2] dark:border-[#1E4440] shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#00D9C0] shrink-0" />
              <h2 id="expense-capture-title" className="font-display text-lg font-bold truncate">
                {step === 'intake'
                  ? 'Registrar nuevo gasto con OCR inteligente'
                  : step === 'analyzing'
                  ? 'Asistente de captura contable'
                  : 'Revisar y guardar gasto'}
              </h2>
            </div>
            <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 mt-0.5">
              {step === 'intake'
                ? 'Toma una foto al ticket o sube un PDF/XML para rellenar automáticamente el formulario.'
                : step === 'analyzing'
                ? 'Estamos leyendo e interpretando tu comprobante...'
                : 'Verifica o corrige cualquier dato extraído, agrega notas y guarda tu gasto.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#172322]/70 dark:text-[#D9E8E2]/70 hover:bg-[#D9E8E2]/60 dark:hover:bg-[#071A19]/50 shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.xml,.jpg,.jpeg,.png,.webp,application/pdf,text/xml,application/xml,image/*"
          onChange={(e) => {
            handleFilePicked(e.target.files?.[0] || null);
            e.target.value = '';
          }}
          className="hidden"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            handleFilePicked(e.target.files?.[0] || null);
            e.target.value = '';
          }}
          className="hidden"
        />

        {/* STEP 1: INTAKE */}
        {step === 'intake' && (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[124px] p-5 rounded-2xl bg-[#071A19] text-[#F2F7F5] border border-[#1E4440] hover:border-[#00D9C0] transition-colors flex flex-col items-center justify-center text-center gap-2.5"
              >
                <div className="w-11 h-11 rounded-xl bg-[#102B29] border border-[#00D9C0]/40 flex items-center justify-center">
                  <Camera className="w-5 h-5 text-[#00D9C0]" />
                </div>
                <div>
                  <p className="font-display font-bold text-sm">Tomar fotografía al ticket</p>
                  <p className="text-[11px] text-[#D9E8E2]/70 mt-0.5">
                    Usa la cámara de tu teléfono o equipo
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[124px] p-5 rounded-2xl bg-white dark:bg-[#071A19]/70 border border-dashed border-[#55D6B0]/70 hover:border-[#00D9C0] transition-colors flex flex-col items-center justify-center text-center gap-2.5"
              >
                <div className="w-11 h-11 rounded-xl bg-[#55D6B0]/15 flex items-center justify-center">
                  <Upload className="w-5 h-5 text-[#0E7A5F] dark:text-[#55D6B0]" />
                </div>
                <div>
                  <p className="font-display font-bold text-sm">Subir PDF, XML o imagen</p>
                  <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65 mt-0.5">
                    Tickets, recibos, facturas o comprobantes
                  </p>
                </div>
              </button>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#071A19]/50 border border-[#D9E8E2] dark:border-[#244B47] text-xs space-y-1.5 text-[#172322]/80 dark:text-[#D9E8E2]/80">
              <p className="font-semibold text-[#071A19] dark:text-[#F2F7F5] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#00D9C0]" />
                <span>Autocaptura contable inteligente</span>
              </p>
              <p>
                Identificamos establecimiento, RFC, folio, fecha, conceptos, impuestos, forma de pago y categoría sugerida para rellenar tu formulario automáticamente. Si subes un XML CFDI, damos prioridad a su estructura oficial.
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#D9E8E2] dark:border-[#1E4440]">
              <button
                type="button"
                onClick={handleStartManual}
                className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] hover:underline"
              >
                Capturar gasto manualmente sin comprobante →
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl border border-[#D9E8E2] dark:border-[#244B47] text-xs font-medium"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: 8-STAGE ANIMATED ANALYSIS */}
        {step === 'analyzing' && (
          <div className="p-8 sm:p-10 flex flex-col items-center justify-center text-center space-y-6 overflow-y-auto">
            <div className="w-16 h-16 rounded-2xl bg-[#102B29] border border-[#00D9C0]/50 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-[#00D9C0] animate-spin" />
            </div>

            <div className="space-y-1 max-w-md">
              <h3 className="font-display text-xl font-bold">{stageLabel}</h3>
              {file && (
                <p className="text-xs font-medium text-[#0E7A5F] dark:text-[#55D6B0] truncate">
                  {file.name} ({formatFileSize(file.size)})
                </p>
              )}
              <p className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70">
                Extrayendo campos estructurados para autocompletar tu formulario de gasto.
              </p>
            </div>

            <div className="w-full max-w-md space-y-3 text-left">
              <div className="flex items-center gap-3 w-full">
                <div className="flex-1 h-2 rounded-full bg-[#D9E8E2] dark:bg-[#071A19] overflow-hidden">
                  <div
                    className="h-full bg-[#00D9C0] transition-all duration-300"
                    style={{
                      width: `${Math.round(((stageIndex + 1) / EXPENSE_OCR_STAGES.length) * 100)}%`,
                    }}
                  />
                </div>
                <span className="text-xs font-mono-tabular font-bold text-[#00D9C0]">
                  {Math.round(((stageIndex + 1) / EXPENSE_OCR_STAGES.length) * 100)}%
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                {EXPENSE_OCR_STAGES.map((label, idx) => {
                  const isDone = idx < stageIndex;
                  const isCurrent = idx === stageIndex;
                  return (
                    <div
                      key={label}
                      className={`flex items-center justify-between text-xs px-3 py-2 rounded-xl border ${
                        isCurrent
                          ? 'bg-white dark:bg-[#071A19] border-[#00D9C0]/60 font-semibold'
                          : isDone
                          ? 'bg-[#55D6B0]/10 border-[#55D6B0]/30 text-[#0E7A5F] dark:text-[#55D6B0]'
                          : 'border-transparent opacity-50'
                      }`}
                    >
                      <span className="truncate">{label}</span>
                      {isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : isCurrent ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00D9C0] shrink-0" />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: REVIEW & EDITABLE AUTO-FILLED FORM */}
        {step === 'form' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              performSave(false);
            }}
            className="flex-1 min-h-0 flex flex-col"
          >
            <div
              ref={formScrollRef}
              className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12"
            >
              {/* LEFT: Original Comprobante Viewer */}
              {file && (
                <div className="lg:col-span-5 bg-[#071A19] text-[#F2F7F5] border-b lg:border-b-0 lg:border-r border-[#1E4440] flex flex-col">
                  {/* Toggle de comprobante (solo móvil; en lg: siempre expandido) */}
                  <button
                    type="button"
                    onClick={() => setMobileReceiptOpen((v) => !v)}
                    className="lg:hidden w-full flex items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-[#D9E8E2] border-b border-[#1E4440]"
                    aria-expanded={mobileReceiptOpen}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {isXml ? (
                        <FileCode2 className="w-4 h-4 text-[#00D9C0] shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#00D9C0] shrink-0" />
                      )}
                      <span className="truncate">
                        {mobileReceiptOpen ? 'Ocultar comprobante' : 'Ver comprobante original'}
                      </span>
                    </span>
                    {mobileReceiptOpen ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>

                  <div
                    className={`${
                      mobileReceiptOpen ? 'flex' : 'hidden'
                    } lg:flex flex-1 flex-col min-h-[260px]`}
                  >
                  <div className="px-4 py-2.5 border-b border-[#1E4440] flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isXml ? (
                        <FileCode2 className="w-3.5 h-3.5 text-[#00D9C0] shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-[#00D9C0] shrink-0" />
                      )}
                      <span className="truncate font-medium">{file.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                        className="p-1.5 rounded-lg bg-[#102B29] border border-[#244B47] hover:border-[#00D9C0]"
                        title="Alejar"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                        className="p-1.5 rounded-lg bg-[#102B29] border border-[#244B47] hover:border-[#00D9C0]"
                        title="Acercar"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRotation((r) => (r + 90) % 360)}
                        className="p-1.5 rounded-lg bg-[#102B29] border border-[#244B47] hover:border-[#00D9C0]"
                        title="Rotar 90°"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-auto p-4 flex items-start justify-center">
                    {isXml ? (
                      <pre
                        className="w-full h-full max-h-[420px] overflow-auto text-[11px] font-mono-tabular text-[#D9E8E2] bg-[#102B29] p-3 rounded-xl border border-[#1E4440] whitespace-pre-wrap break-all"
                        style={{ fontSize: `${Math.round(11 * zoom)}px` }}
                      >
                        {xmlText || extraction?.textoOcrCompleto}
                      </pre>
                    ) : isPdf ? (
                      <iframe
                        title={file.name}
                        src={getEvidencePreviewUrl((draft as any).evidence, base64Data) || base64Data}
                        className="w-full h-[320px] lg:h-full min-h-[340px] rounded-xl bg-white"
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
                          src={getEvidencePreviewUrl((draft as any).evidence, base64Data) || base64Data}
                          alt={file.name}
                          className="max-w-full rounded-lg shadow-lg object-contain block"
                        />
                        {activeBbox && (
                          <div
                            className="absolute border-2 border-[#00D9C0] bg-[#00D9C0]/20 rounded pointer-events-none shadow-[0_0_0_2px_rgba(7,26,25,0.65)]"
                            style={{
                              top: `${activeBbox[0] / 10}%`,
                              left: `${activeBbox[1] / 10}%`,
                              height: `${(activeBbox[2] - activeBbox[0]) / 10}%`,
                              width: `${(activeBbox[3] - activeBbox[1]) / 10}%`,
                            }}
                          />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="px-4 py-2.5 border-t border-[#1E4440] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#D9E8E2]/70">
                      {activeBbox
                        ? 'Zona resaltada en el comprobante'
                        : 'El comprobante original se conservará al guardar'}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[#00D9C0] font-semibold hover:underline"
                    >
                      Cambiar archivo
                    </button>
                  </div>
                  </div>
                </div>
              )}

              {/* RIGHT: Auto-filled Editable Expense Form */}
              <div
                className={`${
                  file ? 'lg:col-span-7' : 'lg:col-span-12'
                } min-w-0 p-5 sm:p-6 pb-10 sm:pb-12 space-y-5 lg:overflow-y-auto`}
              >
                {/* Banners de análisis OCR y contexto fiscal (colapsables en móvil) */}
                {(ocrBanner || arithmeticChecks.length > 0 || warnings.length > 0) && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setMobileAnalysisOpen((v) => !v)}
                      className="lg:hidden w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] text-xs font-semibold"
                      aria-expanded={mobileAnalysisOpen}
                    >
                      <span className="flex items-center gap-1.5">
                        {ocrBanner?.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-[#0E7A5F] dark:text-[#55D6B0]" />
                        ) : (
                          <Info className="w-4 h-4 text-[#8F6F36] dark:text-[#C6A66B]" />
                        )}
                        <span>Resumen del análisis OCR</span>
                        {(warnings.length > 0 || arithmeticChecks.some((c) => !c.passed)) && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
                        )}
                      </span>
                      {mobileAnalysisOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    <div className={`${mobileAnalysisOpen ? 'block' : 'hidden'} lg:block space-y-3`}>
                      {ocrBanner && (
                        <div
                          className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            ocrBanner.type === 'success'
                              ? 'bg-[#55D6B0]/15 border-[#55D6B0]/45 text-[#0E7A5F] dark:text-[#55D6B0]'
                              : 'bg-[#C6A66B]/14 border-[#C6A66B]/40 text-[#8F6F36] dark:text-[#C6A66B]'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            {ocrBanner.type === 'success' ? (
                              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            )}
                            <div>
                              <p className="font-semibold">{ocrBanner.text}</p>
                              <p className="opacity-85 mt-0.5">
                                Los campos no detectados permanecen vacíos para evitar suposiciones. Un ticket no sustituye un CFDI timbrado ante el SAT.
                              </p>
                            </div>
                          </div>
                          {overallConfidence && overallConfidence !== 'no_identificado' && (
                            <ConfidenceIndicator confidence={overallConfidence} score={overallScore} />
                          )}
                        </div>
                      )}

                      {arithmeticChecks.length > 0 && (
                        <div className="space-y-1.5">
                          {arithmeticChecks.map((chk) => (
                            <div
                              key={chk.id}
                              className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                                chk.passed
                                  ? 'bg-[#55D6B0]/10 border-[#55D6B0]/30 text-[#0E7A5F] dark:text-[#55D6B0]'
                                  : 'bg-[#DC2626]/10 border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171]'
                              }`}
                            >
                              {chk.passed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              )}
                              <span>{chk.message}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {warnings.length > 0 && (
                        <div className="p-3 rounded-xl bg-white dark:bg-[#071A19]/50 border border-[#D9E8E2] dark:border-[#244B47] text-[11px] text-[#172322]/75 dark:text-[#D9E8E2]/75 space-y-1">
                          <p className="font-semibold flex items-center gap-1.5 text-[#8F6F36] dark:text-[#C6A66B]">
                            <Info className="w-3.5 h-3.5" />
                            <span>Contexto fiscal</span>
                          </p>
                          {warnings.map((w, i) => (
                            <p key={i}>• {w}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                
                {/* Leyenda del SAT y Checkbox (solo si no se ha aceptado) */}
                {!satDisclaimerAccepted && (<div className={`p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border space-y-3 shadow-sm transition-all duration-300 ${error && !satDisclaimerAccepted ? 'border-red-500 ring-2 ring-red-500/50 animate-pulse' : 'border-amber-300 dark:border-amber-600/50'}`}>
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-6 h-6 text-amber-600 dark:text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-base text-amber-800 dark:text-amber-400">
                        Requisito para deducir tu gasto ante el SAT
                      </p>
                      <p className="text-sm text-amber-900/90 dark:text-amber-200/90 mt-1 leading-relaxed">
                        Para que tu despacho contable pueda deducir este gasto (y te genere un beneficio fiscal), es indispensable llenar correctamente los datos principales. Si faltan datos, el gasto no será válido para el SAT.
                      </p>
                    </div>
                  </div>
                  
                  <label className="flex items-start gap-2.5 cursor-pointer p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                    <input
                      type="checkbox"
                      checked={satDisclaimerAccepted}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSatDisclaimerAccepted(checked);
                        try { localStorage.setItem('satDisclaimerAccepted', String(checked)); } catch {}
                        if (checked) setShowSatWarning(true);
                      }}
                      className="mt-0.5 w-4 h-4 text-[#00D9C0] rounded border-gray-300 focus:ring-[#00D9C0]"
                    />
                    <span className="text-sm font-bold text-amber-900 dark:text-amber-100">
                      Confirmo que he leído y entiendo que estos son los datos mínimos requeridos por el SAT para que mi gasto sea deducible.
                    </span>
                  </label>
                </div>)}

                {/* Alerta Naranja al aceptar */}
                {showSatWarning && (
                  <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-[400px] z-[100] p-4 rounded-xl bg-orange-500 text-white shadow-2xl flex items-start gap-3 animate-in fade-in slide-in-from-bottom-5 border border-orange-600">
                    <AlertTriangle className="w-6 h-6 text-white shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-sm">¡Atención!</p>
                      <p className="text-xs mt-1 opacity-90">Si dejas campos vacíos, el sistema marcará este gasto como "No deducible". Asegúrate de que el monto y el concepto coincidan con tu ticket.</p>
                    </div>
                    <button type="button" onClick={() => setShowSatWarning(false)} className="ml-auto text-white/70 hover:text-white transition-colors">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                )}

{!file && (
                  <div className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] text-xs">
                    <span>¿Quieres adjuntar fotografía o PDF para lectura automática?</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#071A19] text-[#00D9C0] font-semibold inline-flex items-center gap-1"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Foto</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg border border-[#55D6B0] font-semibold inline-flex items-center gap-1"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Archivo</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* SECTION 1: DATOS PRINCIPALES (FASE 1) */}
                {reviewStep === 1 && (
                <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-3.5">
                  <h3 className="font-display text-sm font-bold">Datos principales del gasto</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {renderFieldInput('concepto', 'Concepto del gasto', {
                      required: true,
                      colSpan2: true,
                      placeholder: 'Ej. Carga de gasolina unidad reparto o consumo viaje',
                    })}

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <label className="text-xs font-semibold">Categoría sugerida *</label>
                        {extraction && draft.categoriaSugeridaOcr === draft.categoria && (
                          <span className="text-[10px] font-semibold text-[#0E7A5F] dark:text-[#55D6B0]">
                            Sugerida por OCR
                          </span>
                        )}
                      </div>
                      <select
                        value={draft.categoria}
                        onChange={(e) =>
                          updateDraft('categoria', e.target.value as ExpenseCategory['name'])
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                      >
                        {PRIMARY_EXPENSE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <label className="text-xs font-semibold">Forma de pago *</label>
                        {renderConfidenceMeta('formaPago')}
                      </div>
                      <select
                        value={
                          PAYMENT_FORMS.includes(draft.formaPago) ? draft.formaPago : 'Por definir'
                        }
                        onChange={(e) => updateDraft('formaPago', e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm"
                      >
                        {PAYMENT_FORMS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    {renderFieldInput('monto', 'Monto total (MXN)', {
                      type: 'number',
                      required: true,
                      mono: true,
                      placeholder: '0.00',
                    })}

                    {renderFieldInput('fecha', 'Fecha de emisión', {
                      type: 'date',
                      required: true,
                      mono: true,
                    })}

                    {renderFieldInput('proveedor', 'Establecimiento / Nombre comercial', {
                      placeholder: 'Ej. Gasolinera Mobil, OXXO, Office Depot',
                    })}

                    {renderFieldInput('rfcEmisor', 'RFC del emisor', {
                      mono: true,
                      placeholder: '12 o 13 caracteres (si aparece)',
                    })}
                  </div>
                </div>
                )}

                {/* FASE 2: DETALLES */}
                {reviewStep === 2 && (
                <>
                {/* SECTION 2: IDENTIFICACIÓN Y OPERACIÓN */}
                <div className="rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('identificacion')}
                    className="w-full px-4 py-3 flex items-center justify-between text-left font-display text-xs font-bold uppercase tracking-wider text-[#172322]/75 dark:text-[#D9E8E2]/75"
                  >
                    <span>Identificación de operación, folio y pago</span>
                    {openSections.identificacion ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {openSections.identificacion && (
                    <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border-t border-[#D9E8E2]/60 dark:border-[#244B47]/60 pt-3">
                      {renderFieldInput('tipoComprobante', 'Tipo de comprobante')}
                      {renderFieldInput('folioTicket', 'Folio o número de ticket', { mono: true })}
                      {renderFieldInput('hora', 'Hora', { type: 'time', mono: true })}
                      {renderFieldInput('numeroOperacion', 'Número de operación', { mono: true })}
                      {renderFieldInput('numeroAutorizacion', 'No. de autorización', { mono: true })}
                      {renderFieldInput('referenciaPago', 'Referencia de pago', { mono: true })}
                      {renderFieldInput('cajaTerminal', 'Caja o terminal', { mono: true })}
                      {renderFieldInput('bancoInstitucion', 'Banco o institución')}
                      {renderFieldInput('ultimos4Tarjeta', 'Tarjeta (últimos 4)', {
                        mono: true,
                        placeholder: '•••• 1234',
                      })}
                      {renderFieldInput('metodoPago', 'Método de pago')}
                      {renderFieldInput('moneda', 'Moneda', { mono: true })}
                      {renderFieldInput('tipoOperacion', 'Tipo de operación')}
                    </div>
                  )}
                </div>

                {/* SECTION 3: ESTABLECIMIENTO Y UBICACIÓN */}
                <div className="rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('establecimiento')}
                    className="w-full px-4 py-3 flex items-center justify-between text-left font-display text-xs font-bold uppercase tracking-wider text-[#172322]/75 dark:text-[#D9E8E2]/75"
                  >
                    <span>Establecimiento y ubicación</span>
                    {openSections.establecimiento ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {openSections.establecimiento && (
                    <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#D9E8E2]/60 dark:border-[#244B47]/60 pt-3">
                      {renderFieldInput('razonSocialEmisor', 'Razón social del emisor')}
                      {renderFieldInput('sucursal', 'Sucursal')}
                      {renderFieldInput('domicilio', 'Dirección completa', { colSpan2: true })}
                      {renderFieldInput('calle', 'Calle y número')}
                      {renderFieldInput('colonia', 'Colonia')}
                      {renderFieldInput('ciudad', 'Ciudad')}
                      {renderFieldInput('municipio', 'Municipio / Alcaldía')}
                      {renderFieldInput('estado', 'Estado')}
                      {renderFieldInput('codigoPostal', 'Código postal', { mono: true })}
                      {renderFieldInput('telefonoEmisor', 'Teléfono del comercio', { mono: true })}
                    </div>
                  )}
                </div>

                {/* SECTION 4: DESGLOSE ECONÓMICO Y CONCEPTOS */}
                <div className="rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('desglose')}
                    className="w-full px-4 py-3 flex items-center justify-between text-left font-display text-xs font-bold uppercase tracking-wider text-[#172322]/75 dark:text-[#D9E8E2]/75"
                  >
                    <span>Desglose económico y conceptos</span>
                    {openSections.desglose ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {openSections.desglose && (
                    <div className="px-4 pb-4 space-y-4 border-t border-[#D9E8E2]/60 dark:border-[#244B47]/60 pt-3">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {renderFieldInput('subtotal', 'Subtotal', { type: 'number', mono: true })}
                        {renderFieldInput('iva', 'IVA', { type: 'number', mono: true })}
                        {renderFieldInput('ieps', 'IEPS', { type: 'number', mono: true })}
                        {renderFieldInput('otrosImpuestos', 'Otros impuestos', {
                          type: 'number',
                          mono: true,
                        })}
                        {renderFieldInput('retenciones', 'Retenciones', {
                          type: 'number',
                          mono: true,
                        })}
                        {renderFieldInput('descuento', 'Descuentos', {
                          type: 'number',
                          mono: true,
                        })}
                        {renderFieldInput('propina', 'Propina', { type: 'number', mono: true })}
                        {renderFieldInput('montoPagado', 'Monto pagado', {
                          type: 'number',
                          mono: true,
                        })}
                        {renderFieldInput('cambio', 'Cambio', { type: 'number', mono: true })}
                      </div>

                      {/* Conceptos / Productos detectados */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold">
                            Conceptos o productos ({draft.conceptosDetalle.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft('conceptosDetalle', [
                                ...draft.conceptosDetalle,
                                { descripcion: '', cantidad: 1, precioUnitario: 0, importe: 0 },
                              ])
                            }
                            className="text-xs font-semibold text-[#0E7A5F] dark:text-[#55D6B0] inline-flex items-center gap-1 hover:underline"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Agregar concepto</span>
                          </button>
                        </div>

                        {draft.conceptosDetalle.length > 0 && (
                          <div className="space-y-2">
                            {draft.conceptosDetalle.map((item, idx) => (
                              <div
                                key={idx}
                                className="grid grid-cols-12 gap-2 items-center p-2 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47]"
                              >
                                <input
                                  type="text"
                                  value={item.descripcion}
                                  onChange={(e) => {
                                    const next = [...draft.conceptosDetalle];
                                    next[idx] = { ...next[idx], descripcion: e.target.value };
                                    updateDraft('conceptosDetalle', next);
                                  }}
                                  placeholder="Descripción del artículo o servicio"
                                  className="col-span-6 px-2 py-1.5 rounded-lg bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                                />
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.cantidad ?? ''}
                                  onChange={(e) => {
                                    const next = [...draft.conceptosDetalle];
                                    next[idx] = {
                                      ...next[idx],
                                      cantidad: e.target.value ? Number(e.target.value) : null,
                                    };
                                    updateDraft('conceptosDetalle', next);
                                  }}
                                  placeholder="Cant."
                                  className="col-span-2 px-2 py-1.5 rounded-lg bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-xs font-mono-tabular text-right"
                                />
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.importe ?? ''}
                                  onChange={(e) => {
                                    const next = [...draft.conceptosDetalle];
                                    next[idx] = {
                                      ...next[idx],
                                      importe: e.target.value ? Number(e.target.value) : null,
                                    };
                                    updateDraft('conceptosDetalle', next);
                                  }}
                                  placeholder="Importe"
                                  className="col-span-3 px-2 py-1.5 rounded-lg bg-white dark:bg-[#102B29] border border-[#D9E8E2] dark:border-[#244B47] text-xs font-mono-tabular text-right"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraft(
                                      'conceptosDetalle',
                                      draft.conceptosDetalle.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="col-span-1 flex justify-center text-[#B91C1C] dark:text-[#F87171]"
                                  aria-label="Quitar concepto"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* SECTION 5: DATOS FISCALES CFDI */}
                <div className="rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('fiscal')}
                    className="w-full px-4 py-3 flex items-center justify-between text-left font-display text-xs font-bold uppercase tracking-wider text-[#172322]/75 dark:text-[#D9E8E2]/75"
                  >
                    <span>
                      Datos fiscales CFDI {draft.esCfdi || draft.uuid ? '(detectados)' : '(opcional)'}
                    </span>
                    {openSections.fiscal ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {openSections.fiscal && (
                    <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#D9E8E2]/60 dark:border-[#244B47]/60 pt-3">
                      {renderFieldInput('uuid', 'UUID fiscal', { colSpan2: true, mono: true })}
                      {renderFieldInput('serie', 'Serie', { mono: true })}
                      {renderFieldInput('folioFiscal', 'Folio fiscal', { mono: true })}
                      {renderFieldInput('emisorRegimen', 'Régimen fiscal emisor')}
                      {renderFieldInput('usoCfdi', 'Uso CFDI')}
                      {renderFieldInput('receptorRfc', 'RFC receptor', { mono: true })}
                      {renderFieldInput('receptorNombre', 'Nombre receptor')}
                    </div>
                  )}
                </div>

                {/* SECTION 6: DATOS ADICIONALES */}
                <div className="rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('adicionales')}
                    className="w-full px-4 py-3 flex items-center justify-between text-left font-display text-xs font-bold uppercase tracking-wider text-[#172322]/75 dark:text-[#D9E8E2]/75"
                  >
                    <span>Descripción detallada y datos impresos adicionales</span>
                    {openSections.adicionales ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  {openSections.adicionales && (
                    <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#D9E8E2]/60 dark:border-[#244B47]/60 pt-3">
                      {renderFieldInput('descripcionDetallada', 'Descripción detallada del gasto', {
                        colSpan2: true,
                      })}
                      {renderFieldInput('empleadoCajero', 'Empleado / cajero')}
                      {renderFieldInput('mesa', 'Mesa')}
                      {renderFieldInput('referenciasComerciales', 'Referencias comerciales')}
                      {renderFieldInput('observacionesImpresas', 'Notas impresas en comprobante')}
                    </div>
                  )}
                </div>

                {/* SECTION 7: NOTAS Y OBSERVACIONES DEL EMPRESARIO */}
                <div className="p-4 rounded-2xl bg-white dark:bg-[#071A19]/60 border border-[#D9E8E2] dark:border-[#244B47] space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-bold">Notas y observaciones</h3>
                    <p className="text-[11px] text-[#172322]/65 dark:text-[#D9E8E2]/65">
                      Agrega contexto administrativo para tu control o para tu contador (proyecto, motivo, vehículo o área).
                    </p>
                  </div>
                  <textarea
                    rows={2}
                    value={notasObservaciones}
                    onChange={(e) => setNotasObservaciones(e.target.value.toUpperCase())}
                    placeholder="Ej. Viáticos de visita a cliente en Querétaro; autorizado por dirección."
                    className="w-full px-3 py-2 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-sm focus:outline-none focus:ring-2 focus:ring-[#00D9C0]"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={proyecto}
                      onChange={(e) => setProyecto(e.target.value.toUpperCase())}
                      placeholder="Proyecto relacionado (opcional)"
                      className="min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                    />
                    <input
                      type="text"
                      value={motivo}
                      onChange={(e) => setMotivo(e.target.value.toUpperCase())}
                      placeholder="Motivo del gasto (opcional)"
                      className="min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                    />
                    <input
                      type="text"
                      value={areaVehiculo}
                      onChange={(e) => setAreaVehiculo(e.target.value.toUpperCase())}
                      placeholder="Área o vehículo (opcional)"
                      className="min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                    />
                    <input
                      type="text"
                      value={autorizadoPor}
                      onChange={(e) => setAutorizadoPor(e.target.value.toUpperCase())}
                      placeholder="Autorizado por (opcional)"
                      className="min-h-[38px] px-3 rounded-xl bg-[#F2F7F5] dark:bg-[#071A19] border border-[#D9E8E2] dark:border-[#244B47] text-xs"
                    />
                  </div>
                </div>
                </>
                )}

                {/* Duplicate Alert Prompt */}
                {showDuplicatePrompt && duplicates.length > 0 && (
                  <div className="p-4 rounded-2xl bg-[#C6A66B]/16 border border-[#C6A66B] space-y-3 text-xs">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-[#8F6F36] dark:text-[#C6A66B] shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold text-sm text-[#8F6F36] dark:text-[#C6A66B]">
                          Este comprobante podría estar registrado anteriormente. ¿Deseas revisar el registro existente?
                        </p>
                        {duplicates.map((d) => (
                          <div
                            key={d.id}
                            className="p-2.5 rounded-xl bg-white/80 dark:bg-[#071A19]/80 border border-[#C6A66B]/40 flex items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-semibold">
                                {d.source === 'purchase' ? 'Compra: ' : ''}
                                {d.label}
                              </p>
                              <p className="opacity-75">
                                {d.reason}
                                {d.fecha ? ` · ${d.fecha}` : ''}
                                {d.monto ? ` · ${formatCurrencyMXN(d.monto)}` : ''}
                              </p>
                            </div>
                            {d.source !== 'purchase' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectExistingExpense(d.id);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#071A19] text-[#00D9C0] font-semibold whitespace-nowrap shrink-0"
                              >
                                Revisar existente
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowDuplicatePrompt(false)}
                        className="px-3 py-1.5 rounded-lg border border-[#D9E8E2] dark:border-[#244B47] font-medium"
                      >
                        Seguir editando
                      </button>
                      <button
                        type="button"
                        onClick={() => performSave(true)}
                        disabled={saving}
                        className="px-4 py-1.5 rounded-lg bg-[#8F6F36] text-white font-semibold"
                      >
                        Guardar de todas formas
                      </button>
                    </div>
                  </div>
                )}

                {evidenceWarning && (
                  <div className="p-3 rounded-xl bg-[#8F6F36]/10 border border-[#8F6F36]/30 text-xs text-[#8F6F36] dark:text-[#C6A66B] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{evidenceWarning}</span>
                  </div>
                )}

                {error && (
                  <div className="p-3 rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs text-[#B91C1C] dark:text-[#F87171]">
                    {error}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="border-t border-[#D9E8E2] dark:border-[#1E4440] bg-white dark:bg-[#102B29] shrink-0">
              {/* Barra disparadora del footer completo (solo móvil) */}
              <button
                type="button"
                onClick={() => setMobileFooterOpen((v) => !v)}
                className="lg:hidden w-full flex items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[#071A19] dark:text-[#F2F7F5]"
                aria-expanded={mobileFooterOpen}
              >
                <span className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-[#00D9C0]/15 text-[#0E7A5F] dark:text-[#55D6B0] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                  <span>{mobileFooterOpen ? 'Ocultar acciones' : 'Acciones y guardado'}</span>
                </span>
                {mobileFooterOpen ? (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                )}
              </button>

              <div
                className={`${
                  mobileFooterOpen ? 'flex' : 'hidden'
                } lg:flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 px-4 sm:px-6 py-3 sm:py-4`}
              >
                {/* Aviso del despacho contable: colapsable en móvil */}
                <div className="text-xs text-[#172322]/70 dark:text-[#D9E8E2]/70 lg:max-w-md">
                  <button
                    type="button"
                    onClick={() => setMobileFooterInfoOpen((v) => !v)}
                    className="lg:hidden flex items-center gap-1.5 font-semibold text-[#172322]/75 dark:text-[#D9E8E2]/75"
                    aria-expanded={mobileFooterInfoOpen}
                  >
                    <Info className="w-3.5 h-3.5 shrink-0" />
                    <span>Información para tu despacho contable</span>
                    {mobileFooterInfoOpen ? (
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>
                  <p className={`${mobileFooterInfoOpen ? 'block mt-1.5' : 'hidden'} lg:block lg:mt-0`}>
                    El comprobante original y los datos extraídos quedarán disponibles para tu despacho contable.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-row sm:justify-end gap-2 sm:gap-3 w-full lg:w-auto">
                  <button type="button" onClick={onClose} className="order-3 sm:order-none px-4 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
                    Cancelar
                  </button>
                  {reviewStep === 1 ? (
                    <>
                      <button type="button" onClick={() => setReviewStep(2)} className="order-2 sm:order-none px-4 py-2.5 text-sm font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 dark:bg-teal-900/30 dark:text-teal-400 dark:border-teal-800">
                        + Añadir Detalles Fiscales
                      </button>
                      <button type="submit" disabled={!satDisclaimerAccepted || saving} className={`order-1 col-span-2 px-6 py-2.5 text-sm font-bold rounded-lg transition-all ${!satDisclaimerAccepted || saving ? 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed opacity-70' : 'bg-[#00D9C0] text-[#071A19] hover:bg-[#00E5CC] shadow-[0_0_15px_rgba(0,217,192,0.4)]'}`}>
                        Guardar Gasto ✓
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => setReviewStep(1)} className="order-2 sm:order-none px-4 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
                        ← Volver a Datos Básicos
                      </button>
                      <button type="submit" disabled={!satDisclaimerAccepted || saving} className={`order-1 col-span-2 px-6 py-2.5 text-sm font-bold rounded-lg transition-all ${!satDisclaimerAccepted || saving ? 'bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed opacity-70' : 'bg-[#00D9C0] text-[#071A19] hover:bg-[#00E5CC] shadow-[0_0_15px_rgba(0,217,192,0.4)]'}`}>
                        Guardar Gasto ✓
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};