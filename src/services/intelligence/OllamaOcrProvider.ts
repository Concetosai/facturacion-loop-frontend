import type {
  BankStatementMovement,
  ExtractedConceptItem,
  ExtractedField,
  FieldConfidence,
  RecognizedDocumentType,
} from '../../types/portal.ts';
import { DataNormalizer } from './DataNormalizer.ts';

export interface OllamaOcrRawOutput {
  recognizedType: RecognizedDocumentType;
  overallConfidence: FieldConfidence;
  textoOcrCompleto: string;
  esCfdi: boolean;
  advertencias: string[];
  fields: ExtractedField[];
  conceptos: ExtractedConceptItem[];
  movimientosBancarios: BankStatementMovement[];
}

const VALID_TYPES: RecognizedDocumentType[] = [
  'Factura de compra',
  'CFDI',
  'Ticket de compra',
  'Recibo de pago',
  'Comprobante bancario',
  'Estado de cuenta',
  'Recibo de servicio',
  'Nómina',
  'Nota de venta',
  'Nota de crédito',
  'Otro documento empresarial',
];

const VALID_SECTIONS: ExtractedField['section'][] = [
  'identificacion',
  'emisor_receptor',
  'importes',
  'bancario',
  'adicional',
];

const VALID_CONF: FieldConfidence[] = ['alta', 'media', 'baja', 'no_identificado'];

export class OllamaOcrProvider {
  public readonly name = 'ollama-llava-ocr';
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(baseUrl = 'http://localhost:11434', model = 'llava:7b') {
    this.baseUrl = baseUrl;
    this.model = model;
  }

  async process(input: {
    nombreArchivo: string;
    mimeType: string;
    base64Data: string;
    selectedCategory: string;
    embeddedPdfText?: string;
  }): Promise<OllamaOcrRawOutput> {
    const cleanBase64 = input.base64Data.includes(',')
      ? input.base64Data.split(',')[1]
      : input.base64Data;

    // Detectar si estamos en servidor (Node.js) o navegador
    const isServer = typeof window === 'undefined';

    // URL del backend Laravel
    const apiUrl = isServer
      ? 'http://localhost:8082/api/documents/analyze'  // Backend local
      : 'https://facturacion.teclingoingles.com/api/documents/analyze';  // Producción

    // Token: solo disponible en navegador
    let token: string | null = null;
    if (!isServer) {
      try {
        token = localStorage.getItem('facturacionloop_api_token_v1');
      } catch {
        token = null;
      }
    }

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': token ? `Bearer ${token}` : '',
      },
      body: JSON.stringify({
        nombreArchivo: input.nombreArchivo,
        base64Data: cleanBase64,
        mimeType: input.mimeType,
        categoria: input.selectedCategory,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Error desconocido');
      throw new Error(`Ollama error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    if (!data) throw new Error('El servidor no devolvió datos de OCR.');
    return data;
  }
}
