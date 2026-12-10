import { createEmptyExpenseDraft } from '../services/expenseOcrProvider';
import { apiRequest } from './apiClient';

export async function analyzeReceiptWithOllama(base64Image: string): Promise<{
  draft: any;
  fieldConfidences: Record<string, any>;
  overallConfidence: any;
  overallConfidenceScore: number;
  arithmeticChecks: any[];
  warnings: string[];
  fileHash: string;
  extraction: any;
}> {
  try {
    const data = await apiRequest<{ text: string; parsed: any }>('/ocr', {
      method: 'POST',
      auth: false,
      body: { image: base64Image },
    });

    const parsed = data.parsed;

    const draft = {
      ...createEmptyExpenseDraft(),
      concepto: parsed.concepto || '',
      monto: parsed.montoTotal ? String(parsed.montoTotal) : '',
      fecha: parsed.fecha || new Date().toISOString().slice(0, 10),
      rfcEmisor: parsed.rfc || 'NO DISPONIBLE',
      categoria: parsed.categoria || 'Otros',
      proveedor: parsed.concepto || '',
    };

    const fieldConfidences: Record<string, any> = {};
    if (parsed.concepto) fieldConfidences['concepto'] = { confidence: 'alta', score: 85 };
    if (parsed.montoTotal) fieldConfidences['monto'] = { confidence: 'alta', score: 85 };
    if (parsed.fecha) fieldConfidences['fecha'] = { confidence: 'media', score: 70 };

    return {
      draft,
      fieldConfidences,
      overallConfidence: 'media',
      overallConfidenceScore: 75,
      arithmeticChecks: [],
      warnings: ['Datos extraídos con Tesseract OCR. Verifica el monto y la fecha manualmente.'],
      fileHash: 'tesseract-' + Date.now(),
      extraction: { textoOcrCompleto: data.text }
    };
  } catch (error: any) {
    console.error('Error de Tesseract:', error);
    throw error;
  }
}
