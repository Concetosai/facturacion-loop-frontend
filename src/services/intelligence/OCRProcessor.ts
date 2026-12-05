import { GoogleGenAI, Type } from '@google/genai';
import type {
  BankStatementMovement,
  ExtractedConceptItem,
  ExtractedField,
  FieldConfidence,
  RecognizedDocumentType,
} from '../../types/portal.ts';
import { DataNormalizer } from './DataNormalizer.ts';

export interface OcrRawInput {
  nombreArchivo: string;
  mimeType: string;
  base64Data: string;
  selectedCategory: string;
  embeddedPdfText?: string;
}

export interface OcrRawOutput {
  recognizedType: RecognizedDocumentType;
  overallConfidence: FieldConfidence;
  textoOcrCompleto: string;
  esCfdi: boolean;
  advertencias: string[];
  fields: ExtractedField[];
  conceptos: ExtractedConceptItem[];
  movimientosBancarios: BankStatementMovement[];
}

export interface OcrProvider {
  readonly name: string;
  process(input: OcrRawInput): Promise<OcrRawOutput>;
}

const VALID_TYPES = new Set<RecognizedDocumentType>([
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
]);

async function withExponentialRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /429|503|502|UNAVAILABLE|RESOURCE_EXHAUSTED|timeout/i.test(msg);
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

export class GeminiOcrProvider implements OcrProvider {
  public readonly name = 'gemini-multimodal-ocr';

  private createClient(): GoogleGenAI {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'La clave GEMINI_API_KEY no está configurada en el servidor. Configúrala en Settings > Secrets para habilitar el análisis OCR con IA.'
      );
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  async process(input: OcrRawInput): Promise<OcrRawOutput> {
    const ai = this.createClient();
    const cleanBase64 = input.base64Data.includes(',')
      ? input.base64Data.split(',')[1]
      : input.base64Data;

    const systemInstruction = `Eres un asistente contable y motor de inteligencia documental fiscal mexicano para FacturacionLoop.
Analiza el documento adjunto (fotografía de ticket, recibo, factura, comprobante bancario o PDF) y extrae ÚNICAMENTE datos reales visibles.

REGLAS DE INTEGRIDAD Y SEGURIDAD:
1. NUNCA inventes, asumas ni completes datos que no sean visibles o legibles. Si un dato no aparece o es ilegible, devuelve value: null, confidence: "no_identificado" y confidenceScore: 0 (o simplemente omítelo / déjalo null).
2. Clasifica el documento en exactamente UNO de estos tipos:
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
3. Extrae en "fields" todos los datos visibles usando estas claves estándar cuando aparezcan:
   A) IDENTIFICACIÓN DEL GASTO Y OPERACIÓN:
      - tipo_comprobante (ticket, nota, factura, CFDI, recibo, comprobante bancario)
      - concepto (concepto principal resumido del gasto)
      - descripcion_detallada (resumen breve de productos o servicios)
      - tipo_operacion (compra, consumo, servicio, recarga, peaje, etc.)
      - numero_ticket (folio o número de ticket)
      - folio (folio o serie-folio visible)
      - serie (serie fiscal si existe)
      - numero_operacion (número de operación o transacción)
      - numero_autorizacion (código o número de autorización bancaria/POS)
      - referencia (referencia de pago)
      - caja_terminal (número de caja o terminal POS)
   B) ESTABLECIMIENTO / EMISOR Y UBICACIÓN:
      - establecimiento (nombre comercial del comercio o proveedor)
      - emisor_nombre (razón social legal si difiere o aparece en el ticket/factura)
      - emisor_rfc (RFC del emisor/establecimiento)
      - sucursal (nombre o número de sucursal)
      - domicilio (dirección completa legible)
      - calle (calle y número)
      - colonia (colonia)
      - ciudad (ciudad o localidad)
      - municipio (municipio o alcaldía)
      - estado (entidad federativa)
      - cp_fiscal (código postal de 5 dígitos)
      - telefono (teléfono del establecimiento)
   C) OPERACIÓN Y PAGO:
      - fecha (fecha de emisión YYYY-MM-DD)
      - hora (hora HH:mm si es visible)
      - fecha_pago (YYYY-MM-DD si difiere)
      - fecha_limite_pago (YYYY-MM-DD si aparece)
      - moneda (MXN, USD, etc.)
      - forma_pago (Efectivo, Tarjeta de débito, Tarjeta de crédito, Transferencia SPEI, etc.)
      - metodo_pago (PUE, PPD, Contado, etc.)
      - banco (banco o institución si aparece)
      - ultimos_4_tarjeta (SOLO últimos 4 dígitos visibles en formato "•••• 1234"; NUNCA números completos, NIP o CVV)
   D) DESGLOSE ECONÓMICO:
      - subtotal
      - iva_trasladado (o impuestos si viene unificado)
      - ieps
      - otros_impuestos
      - iva_retenido
      - isr_retenido
      - descuento
      - propina
      - total
      - monto_pagado
      - cambio
   E) DATOS FISCALES (cuando es CFDI o incluye datos fiscales):
      - uuid, emisor_regimen, receptor_rfc, receptor_nombre, receptor_regimen, uso_cfdi
   F) DATOS ADICIONALES:
      - empleado_cajero (nombre o clave de cajero/atendió)
      - mesa (número de mesa si aplica)
      - referencias_comerciales (referencia comercial o pedido)
      - observaciones_impresas (notas impresas relevantes)
   - En estados de cuenta o comprobantes bancarios también usa: banco, titular, ordenante, beneficiario, cuenta_origen, cuenta_destino, periodo, saldo_inicial, total_depositos, total_retiros, comisiones, saldo_final, clave_rastreo, estado_operacion.
4. En comprobantes y cuentas bancarias: ENMASCARA tarjetas/cuentas dejando solo últimos 4 dígitos ("•••• 4821"). NUNCA extraigas contraseñas, NIP o CVV.
5. Incluye confidenceScore numérico entre 0 y 1 para cada campo.
6. Cuando el documento sea una imagen (JPG/PNG/WEBP) y puedas ubicar el campo visualmente, incluye "bbox": [ymin, xmin, ymax, xmax] en coordenadas normalizadas de 0 a 1000. Si no es posible ubicarlo, omite bbox o usa null.
7. Normaliza fechas a YYYY-MM-DD y montos numéricos sin "$" ni comas.`;

    const textPrompt = [
      `Archivo: "${input.nombreArchivo}". Categoría o contexto inicial: "${input.selectedCategory}".`,
      input.embeddedPdfText
        ? `Texto embebido detectado en PDF (útil como apoyo): ${input.embeddedPdfText.slice(0, 3500)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await withExponentialRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: input.mimeType,
                data: cleanBase64,
              },
            },
            { text: textPrompt },
          ],
        },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recognizedType: { type: Type.STRING },
              overallConfidence: { type: Type.STRING },
              textoOcrCompleto: { type: Type.STRING },
              esCfdi: { type: Type.BOOLEAN },
              advertencias: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              fields: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    key: { type: Type.STRING },
                    label: { type: Type.STRING },
                    value: { type: Type.STRING, nullable: true },
                    confidence: { type: Type.STRING },
                    confidenceScore: { type: Type.NUMBER },
                    section: { type: Type.STRING },
                    regionHint: { type: Type.STRING },
                    bbox: {
                      type: Type.ARRAY,
                      items: { type: Type.NUMBER },
                      nullable: true,
                    },
                  },
                  required: ['key', 'label', 'confidence', 'section'],
                },
              },
              conceptos: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    descripcion: { type: Type.STRING },
                    claveProdServ: { type: Type.STRING, nullable: true },
                    cantidad: { type: Type.NUMBER, nullable: true },
                    unidad: { type: Type.STRING, nullable: true },
                    precioUnitario: { type: Type.NUMBER, nullable: true },
                    descuento: { type: Type.NUMBER, nullable: true },
                    importe: { type: Type.NUMBER, nullable: true },
                  },
                  required: ['descripcion'],
                },
              },
              movimientosBancarios: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    fecha: { type: Type.STRING },
                    referencia: { type: Type.STRING, nullable: true },
                    descripcion: { type: Type.STRING },
                    tipo: { type: Type.STRING },
                    importe: { type: Type.NUMBER },
                  },
                  required: ['fecha', 'descripcion', 'tipo', 'importe'],
                },
              },
            },
            required: ['recognizedType', 'overallConfidence', 'textoOcrCompleto', 'esCfdi', 'fields'],
          },
        },
      })
    );

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('El motor OCR no devolvió información legible para este documento.');
    }

    const parsed = JSON.parse(rawText) as {
      recognizedType: RecognizedDocumentType;
      overallConfidence: FieldConfidence;
      textoOcrCompleto: string;
      esCfdi: boolean;
      advertencias?: string[];
      fields: Array<{
        key: string;
        label: string;
        value?: string | null;
        confidence: FieldConfidence;
        confidenceScore?: number;
        section: ExtractedField['section'];
        regionHint?: string;
        bbox?: number[] | null;
      }>;
      conceptos?: ExtractedConceptItem[];
      movimientosBancarios?: BankStatementMovement[];
    };

    const validSections = new Set<ExtractedField['section']>([
      'identificacion',
      'emisor_receptor',
      'importes',
      'bancario',
      'adicional',
    ]);
    const validConf = new Set<FieldConfidence>([
      'alta',
      'media',
      'baja',
      'no_identificado',
    ]);

    const recognizedType = VALID_TYPES.has(parsed.recognizedType)
      ? parsed.recognizedType
      : 'Otro documento empresarial';

    const sanitizeBbox = (
      raw?: number[] | null
    ): [number, number, number, number] | undefined => {
      if (!Array.isArray(raw) || raw.length !== 4) return undefined;
      const nums = raw.map((n) => Number(n));
      if (nums.some((n) => !Number.isFinite(n))) return undefined;
      const [y1, x1, y2, x2] = nums.map((n) => Math.max(0, Math.min(1000, n)));
      if (y2 <= y1 || x2 <= x1) return undefined;
      return [y1, x1, y2, x2];
    };

    return {
      recognizedType,
      overallConfidence: validConf.has(parsed.overallConfidence)
        ? parsed.overallConfidence
        : 'media',
      textoOcrCompleto: DataNormalizer.maskSensitiveDigits(parsed.textoOcrCompleto) || '',
      esCfdi: Boolean(parsed.esCfdi),
      advertencias: parsed.advertencias || [],
      fields: (parsed.fields || []).map((f) => ({
        key: f.key,
        label: f.label,
        value: f.value ?? null,
        confidence: validConf.has(f.confidence) ? f.confidence : 'media',
        confidenceScore: f.confidenceScore,
        section: validSections.has(f.section) ? f.section : 'adicional',
        regionHint: f.regionHint,
        bbox: sanitizeBbox(f.bbox),
        originalOcrValue: f.value ?? null,
      })),
      conceptos: parsed.conceptos || [],
      movimientosBancarios: parsed.movimientosBancarios || [],
    };
  }
}
