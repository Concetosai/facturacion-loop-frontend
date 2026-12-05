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

const SYSTEM_PROMPT = `Eres un motor de inteligencia documental fiscal mexicano para FacturacionLoop.
Analiza el documento adjunto (ticket, factura, CFDI, recibo, comprobante bancario, estado de cuenta, nómina) y extrae ÚNICAMENTE datos reales visibles.

REGLAS OBLIGATORIAS:
1. NUNCA inventes ni asumas datos no visibles. Si un dato no aparece o es ilegible, devuelve value: null, confidence: "no_identificado", confidenceScore: 0.
2. Clasifica el documento en EXACTAMENTE UNO de estos tipos:
   - "Factura de compra"
   - "CFDI"
   - "Ticket de compra"
   - "Recibo de pago"
   - "Comprobante bancario"
   - "Estado de cuenta"
   - "Recibo de servicio"
   - "Nómina"
   - "Nota de venta"
   - "Nota de crédito"
   - "Otro documento empresarial"
3. Para TICKETS de compra y facturas, los campos CRÍTICOS son: emisor_nombre/establecimiento, total, fecha. Si no los ves, márcalos como no_identificado.
4. Para CFDI/Factura de compra, también es crítico: emisor_rfc, uuid, fecha_emision.
5. Extrae todos los campos visibles usando estas claves estándar cuando aparezcan:
   A) IDENTIFICACIÓN: tipo_comprobante, concepto, descripcion_detallada, tipo_operacion, numero_ticket, folio, serie, numero_operacion, numero_autorizacion, referencia, caja_terminal
   B) EMISOR/UBICACIÓN: establecimiento, emisor_nombre, emisor_rfc, sucursal, domicilio, calle, colonia, ciudad, municipio, estado, cp_fiscal, telefono
   C) PAGO: fecha, hora, fecha_pago, moneda, forma_pago, metodo_pago, banco, ultimos_4_tarjeta
   D) IMPORTES: subtotal, iva_trasladado, ieps, otros_impuestos, descuento, propina, total, monto_pagado, cambio
   E) FISCALES: uuid, emisor_regimen, receptor_rfc, receptor_nombre, uso_cfdi
   F) ADICIONAL: empleado_cajero, mesa, referencias_comerciales, observaciones_impresas
6. Para estados de cuenta/comprobantes bancarios: banco, titular, ordenante, beneficiario, cuenta_origen, cuenta_destino, periodo, saldo_inicial, total_depositos, total_retiros, comisiones, saldo_final, clave_rastreo.
7. Enmascara tarjetas/cuentas dejando solo últimos 4 dígitos ("•••• 4821"). NUNCA extraigas NIP, CVV o contraseñas.
8. Incluye confidenceScore entre 0 y 1 para cada campo.
9. Normaliza fechas a YYYY-MM-DD y montos sin "$" ni comas.
10. Responde SIEMPRE en formato JSON válido sin texto adicional.`;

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

    const userPrompt = [
      `Archivo: "${input.nombreArchivo}". Categoría sugerida: "${input.selectedCategory}".`,
      input.embeddedPdfText
        ? `Texto embebido PDF (apoyo): ${input.embeddedPdfText.slice(0, 3000)}`
        : '',
      'Extrae todos los datos visibles del documento y devuélvelos en JSON con las claves: recognizedType, overallConfidence, textoOcrCompleto, esCfdi, advertencias, fields[], conceptos[], movimientosBancarios[].',
    ].filter(Boolean).join('\n');

    const response = await fetch(`${this.baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        prompt: userPrompt,
        system: SYSTEM_PROMPT,
        images: [cleanBase64],
        stream: false,
        format: 'json',
        options: {
          temperature: 0.1,
          num_predict: 2048,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Error desconocido');
      throw new Error(`Ollama error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    const rawText = (data.response ?? '').trim();

    if (!rawText) {
      throw new Error('Ollama no devolvió información legible para este documento.');
    }

    return this.parseResponse(rawText);
  }

  private parseResponse(rawText: string): OllamaOcrRawOutput {
    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      // Intenta extraer JSON embebido en texto
      const match = rawText.match(/\{[\s\S]*\}/);
      if (!match) {
        throw new Error('Ollama no devolvió JSON válido.');
      }
      parsed = JSON.parse(match[0]);
    }

    const recognizedType = VALID_TYPES.includes(parsed.recognizedType)
      ? parsed.recognizedType
      : 'Otro documento empresarial';

    const overallConfidence = VALID_CONF.includes(parsed.overallConfidence)
      ? parsed.overallConfidence
      : 'media';

    const fields: ExtractedField[] = (parsed.fields || []).map((f: any) => ({
      key: f.key || 'campo_desconocido',
      label: f.label || f.key || 'Campo',
      value: f.value ?? null,
      confidence: VALID_CONF.includes(f.confidence) ? f.confidence : 'media',
      confidenceScore: typeof f.confidenceScore === 'number'
        ? Math.max(0, Math.min(1, f.confidenceScore))
        : undefined,
      section: VALID_SECTIONS.includes(f.section) ? f.section : 'adicional',
      regionHint: f.regionHint,
      bbox: Array.isArray(f.bbox) && f.bbox.length === 4
        ? f.bbox as [number, number, number, number]
        : undefined,
      originalOcrValue: f.value ?? null,
    }));

    return {
      recognizedType,
      overallConfidence,
      textoOcrCompleto: DataNormalizer.maskSensitiveDigits(parsed.textoOcrCompleto) || '',
      esCfdi: Boolean(parsed.esCfdi),
      advertencias: Array.isArray(parsed.advertencias) ? parsed.advertencias : [],
      fields,
      conceptos: Array.isArray(parsed.conceptos) ? parsed.conceptos : [],
      movimientosBancarios: Array.isArray(parsed.movimientosBancarios)
        ? parsed.movimientosBancarios
        : [],
    };
  }
}
