import type {
  BankStatementMovement,
  DocumentCategory,
  ExtractedConceptItem,
  ExtractedField,
  RecognizedDocumentType,
} from '../../types/portal.ts';
import type { FileInspectionResult } from './DocumentTypeDetector.ts';
import { PDFTextExtractor } from './PDFTextExtractor.ts';
import { XMLParser } from './XMLParser.ts';
import type { OcrProvider } from './OCRProcessor.ts';

export interface RawExtractionEnvelope {
  engine: 'cfdi-xml-parser' | 'pdf-text-ocr' | 'gemini-multimodal-ocr';
  recognizedType: RecognizedDocumentType;
  textoOcrCompleto: string;
  esCfdi: boolean;
  advertencias: string[];
  fields: ExtractedField[];
  conceptos: ExtractedConceptItem[];
  movimientosBancarios: BankStatementMovement[];
}

export class DataExtractor {
  constructor(private readonly ocrProvider: OcrProvider) {}

  async extract(params: {
    nombreArchivo: string;
    base64Data: string;
    buffer: Uint8Array;
    selectedCategory: DocumentCategory;
    inspection: FileInspectionResult;
  }): Promise<RawExtractionEnvelope> {
    const { nombreArchivo, base64Data, buffer, selectedCategory, inspection } = params;

    if (inspection.kind === 'xml') {
      const xmlText = new TextDecoder('utf-8').decode(buffer);
      const xmlRes = XMLParser.parse(xmlText, selectedCategory);
      return {
        engine: 'cfdi-xml-parser',
        recognizedType: xmlRes.recognizedType,
        textoOcrCompleto: xmlRes.textoOcrCompleto,
        esCfdi: xmlRes.fiscalIntelligence.esCfdi,
        advertencias: xmlRes.fiscalIntelligence.advertencias,
        fields: xmlRes.fields,
        conceptos: xmlRes.conceptos,
        movimientosBancarios: xmlRes.movimientosBancarios,
      };
    }

    let embeddedPdfText = '';
    if (inspection.kind === 'pdf') {
      const pdfInfo = PDFTextExtractor.extract(buffer);
      if (pdfInfo.exceedsPageLimit) {
        throw new Error(
          `El archivo PDF (${pdfInfo.estimatedPages} páginas estimadas) excede el límite de 40 páginas por documento.`
        );
      }
      embeddedPdfText = pdfInfo.extractedText;
    }

    const ocrRaw = await this.ocrProvider.process({
      nombreArchivo,
      mimeType: inspection.safeMimeType,
      base64Data,
      selectedCategory,
      embeddedPdfText: embeddedPdfText || undefined,
    });

    return {
      engine:
        inspection.kind === 'pdf' && embeddedPdfText
          ? 'pdf-text-ocr'
          : 'gemini-multimodal-ocr',
      recognizedType: ocrRaw.recognizedType,
      textoOcrCompleto: ocrRaw.textoOcrCompleto,
      esCfdi: ocrRaw.esCfdi,
      advertencias: ocrRaw.advertencias,
      fields: ocrRaw.fields,
      conceptos: ocrRaw.conceptos,
      movimientosBancarios: ocrRaw.movimientosBancarios,
    };
  }
}
