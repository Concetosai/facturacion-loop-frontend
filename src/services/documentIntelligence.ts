import crypto from 'crypto';
import type {
  DocumentCategory,
  DocumentExtractionResult,
} from '../types/portal.ts';
import { ConfidenceAnalyzer } from './intelligence/ConfidenceAnalyzer.ts';
import { DataExtractor } from './intelligence/DataExtractor.ts';
import { DataNormalizer } from './intelligence/DataNormalizer.ts';
import { DataValidator } from './intelligence/DataValidator.ts';
import {
  DocumentAssistant,
  type PortalContextSnapshot,
} from './intelligence/DocumentAssistant.ts';
import { DocumentClassifier } from './intelligence/DocumentClassifier.ts';
import { DocumentTypeDetector } from './intelligence/DocumentTypeDetector.ts';
import { GeminiOcrProvider, type OcrProvider } from './intelligence/OCRProcessor.ts';
import { OllamaOcrProvider } from './intelligence/OllamaOcrProvider.ts';
import { StructuredOutputBuilder } from './intelligence/StructuredOutputBuilder.ts';

export interface AnalyzeDocumentInput {
  nombreArchivo: string;
  mimeType: string;
  base64Data: string;
  selectedCategory: DocumentCategory;
  fileHash?: string;
  currentDocumentId?: string;
  context?: PortalContextSnapshot;
}

export class DocumentIntelligenceService {
  private readonly ocrProcessor: OcrProvider;
  private readonly dataExtractor: DataExtractor;

  constructor(provider?: OcrProvider) {
    const geminiKey = typeof process !== 'undefined' && process.env.GEMINI_API_KEY;
    if (provider) {
      this.ocrProcessor = provider;
    } else if (geminiKey) {
      this.ocrProcessor = new GeminiOcrProvider();
    } else {
      this.ocrProcessor = new OllamaOcrProvider();
    }
    this.dataExtractor = new DataExtractor(this.ocrProcessor);
  }

  static computeSha256(buffer: Uint8Array): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  async analyzeDocument(
    input: AnalyzeDocumentInput,
    onStage?: (stageIndex: number) => void
  ): Promise<DocumentExtractionResult> {
    // Stage 0: Recibiendo documento...
    onStage?.(0);
    const cleanBase64 = input.base64Data.includes(',')
      ? input.base64Data.split(',')[1]
      : input.base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    const fileHash = input.fileHash || DocumentIntelligenceService.computeSha256(buffer);

    // Stage 1: Identificando tipo de comprobante...
    onStage?.(1);
    const inspection = DocumentTypeDetector.inspect(
      input.nombreArchivo,
      input.mimeType,
      buffer
    );
    if (!inspection.isValidMagicSignature) {
      throw new Error(inspection.rejectionReason || 'Archivo inválido o corrupto.');
    }

    // Stage 2 & 3: Leyendo información... / Extrayendo datos importantes...
    onStage?.(2);
    const raw = await this.dataExtractor.extract({
      nombreArchivo: input.nombreArchivo,
      base64Data: input.base64Data,
      buffer,
      selectedCategory: input.selectedCategory,
      inspection,
    });
    onStage?.(3);

    // Stage 4: Organizando información...
    onStage?.(4);
    const normalizedFields = DataNormalizer.normalizeFields(raw.fields);
    const scored = ConfidenceAnalyzer.analyzeFields(normalizedFields);
    const suggestedPortalCategory = DocumentClassifier.mapTypeToPortalCategory(
      raw.recognizedType
    );
    const categoryMismatch = !DocumentClassifier.categoriesMatch(
      input.selectedCategory,
      suggestedPortalCategory
    );

    // Stage 5: Verificando consistencia...
    onStage?.(5);
    const validation = DataValidator.validate(
      raw.recognizedType,
      scored.fields,
      raw.conceptos,
      raw.movimientosBancarios
    );

    const hasInconsistencies =
      validation.arithmeticChecks.some((c) => !c.passed) ||
      validation.formatWarnings.length > 0;

    const structuredJson = StructuredOutputBuilder.build({
      recognizedType: raw.recognizedType,
      overallConfidence: scored.overallConfidence,
      fields: scored.fields,
      conceptos: raw.conceptos,
      movimientos: raw.movimientosBancarios,
      hasInconsistencies,
    });

    // Stage 6: Preparando documento para tu despacho...
    onStage?.(6);
    const assistant = DocumentAssistant.buildInsights({
      fileHash,
      currentDocumentId: input.currentDocumentId,
      recognizedType: raw.recognizedType,
      suggestedCategory: suggestedPortalCategory,
      structured: structuredJson,
      validation,
      ocrText: raw.textoOcrCompleto,
      context: input.context,
    });

    const warnings = [...raw.advertencias];
    if (raw.recognizedType === 'Ticket de compra') {
      if (!warnings.some((w) => w.toLowerCase().includes('cfdi'))) {
        warnings.push(
          'Un ticket de compra no sustituye a un CFDI timbrado para deducción fiscal.'
        );
      }
    }
    if (raw.recognizedType === 'Comprobante bancario') {
      if (!warnings.some((w) => w.toLowerCase().includes('complemento'))) {
        warnings.push(
          'Un comprobante bancario no equivale automáticamente a un complemento de pago CFDI.'
        );
      }
    }
    if (!warnings.some((w) => w.toLowerCase().includes('contador'))) {
      warnings.push(
        'La validación fiscal ante el SAT y la decisión contable final corresponden al contador.'
      );
    }

    return {
      engine: raw.engine,
      recognizedType: raw.recognizedType,
      suggestedPortalCategory,
      categoryMismatch,
      overallConfidence: scored.overallConfidence,
      overallConfidenceScore: scored.overallScore,
      fileHash,
      textoOcrCompleto: raw.textoOcrCompleto,
      fields: scored.fields,
      conceptos: raw.conceptos,
      movimientosBancarios: raw.movimientosBancarios,
      structuredJson,
      assistant,
      fiscalIntelligence: {
        esCfdi: raw.esCfdi,
        estadoValidacionSat: raw.esCfdi
          ? 'Pendiente de verificar ante el SAT'
          : 'No aplica (no es CFDI)',
        notaFiscal: raw.esCfdi
          ? raw.engine === 'cfdi-xml-parser'
            ? 'XML CFDI leído con parser estructural. Requiere consulta SAT/PAC para confirmar vigencia.'
            : 'Comprobante identificado como factura/CFDI por OCR. La vigencia ante el SAT requiere verificación fiscal.'
          : 'Documento procesado por inteligencia documental. No constituye un CFDI ni genera asiento contable automático.',
        advertencias: warnings,
      },
      processedAt: new Date().toISOString(),
    };
  }
}
