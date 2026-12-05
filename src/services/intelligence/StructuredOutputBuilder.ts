import type {
  BankStatementMovement,
  CanonicalStructuredOutput,
  ExtractedConceptItem,
  ExtractedField,
  FieldConfidence,
  RecognizedDocumentType,
} from '../../types/portal.ts';
import { DataNormalizer } from './DataNormalizer.ts';

const TYPE_SLUG_MAP: Record<RecognizedDocumentType, string> = {
  'Factura de compra': 'purchase_invoice',
  CFDI: 'cfdi_invoice',
  'Ticket de compra': 'purchase_ticket',
  'Recibo de pago': 'payment_receipt',
  'Comprobante bancario': 'bank_transfer_receipt',
  'Estado de cuenta': 'bank_statement',
  'Recibo de servicio': 'service_bill',
  Nómina: 'payroll_receipt',
  'Nota de venta': 'sales_note',
  'Nota de crédito': 'credit_note',
  'Otro documento empresarial': 'other_business_document',
};

export class StructuredOutputBuilder {
  static build(params: {
    recognizedType: RecognizedDocumentType;
    overallConfidence: FieldConfidence;
    fields: ExtractedField[];
    conceptos: ExtractedConceptItem[];
    movimientos: BankStatementMovement[];
    hasInconsistencies: boolean;
  }): CanonicalStructuredOutput {
    const getVal = (keys: string[]): string | null => {
      for (const k of keys) {
        const match = params.fields.find((f) => f.key.toLowerCase() === k.toLowerCase());
        if (match && match.value !== null && match.value !== '') return match.value;
      }
      return null;
    };

    const confidenceMap: Record<string, number> = {};
    for (const f of params.fields) {
      confidenceMap[f.key] = f.confidenceScore ?? 0;
    }

    const subtotal = DataNormalizer.parseAmount(getVal(['subtotal']));
    const discount = DataNormalizer.parseAmount(getVal(['descuento']));
    const ivaTrasladado = DataNormalizer.parseAmount(
      getVal(['iva_trasladado', 'impuestos'])
    );
    const otrosImpuestos = DataNormalizer.parseAmount(getVal(['otros_impuestos']));
    const tax =
      ivaTrasladado !== null || otrosImpuestos !== null
        ? Number(((ivaTrasladado || 0) + (otrosImpuestos || 0)).toFixed(2))
        : null;
    const ivaRet = DataNormalizer.parseAmount(getVal(['iva_retenido'])) || 0;
    const isrRet = DataNormalizer.parseAmount(getVal(['isr_retenido'])) || 0;
    const retentions = ivaRet + isrRet > 0 ? Number((ivaRet + isrRet).toFixed(2)) : null;
    const total = DataNormalizer.parseAmount(getVal(['total', 'importe', 'monto']));

    const isBankDoc =
      params.recognizedType === 'Comprobante bancario' ||
      params.recognizedType === 'Estado de cuenta';

    const documentStatus: CanonicalStructuredOutput['document_status'] =
      params.overallConfidence === 'no_identificado'
        ? 'unreadable'
        : params.overallConfidence === 'baja' || params.hasInconsistencies
        ? 'needs_review'
        : 'processed';

    return {
      document_type: TYPE_SLUG_MAP[params.recognizedType] || 'other_business_document',
      document_status: documentStatus,
      issuer: {
        name: getVal(['emisor_nombre', 'establecimiento', 'proveedor', 'quien_recibe', 'beneficiario']),
        rfc: getVal(['emisor_rfc', 'rfc']),
        regimen_fiscal: getVal(['emisor_regimen']),
      },
      recipient: {
        name: getVal(['receptor_nombre', 'titular', 'quien_paga', 'ordenante']),
        rfc: getVal(['receptor_rfc']),
        regimen_fiscal: getVal(['receptor_regimen']),
        uso_cfdi: getVal(['uso_cfdi']),
      },
      transaction: {
        uuid: getVal(['uuid']),
        serie: getVal(['serie']),
        folio: getVal(['folio', 'numero_ticket', 'numero_servicio', 'contrato']),
        date: getVal(['fecha_emision', 'fecha', 'fecha_pago']),
        due_date: getVal(['fecha_limite_pago']),
        currency: getVal(['moneda']) || (total !== null ? 'MXN' : null),
        payment_method: getVal(['metodo_pago']),
        payment_form: getVal(['forma_pago']),
        reference: getVal(['referencia', 'numero_operacion']),
        tracking_key: getVal(['clave_rastreo']),
        subtotal,
        discount,
        tax,
        retentions,
        total,
      },
      bank: isBankDoc
        ? {
            institution: getVal(['banco', 'institucion']),
            holder: getVal(['titular', 'ordenante']),
            account_masked: getVal(['cuenta_origen', 'cuenta']),
            destination_masked: getVal(['cuenta_destino']),
            period: getVal(['periodo']),
            opening_balance: DataNormalizer.parseAmount(getVal(['saldo_inicial'])),
            total_deposits: DataNormalizer.parseAmount(getVal(['total_depositos'])),
            total_withdrawals: DataNormalizer.parseAmount(getVal(['total_retiros'])),
            commissions: DataNormalizer.parseAmount(getVal(['comisiones'])),
            closing_balance: DataNormalizer.parseAmount(getVal(['saldo_final'])),
          }
        : undefined,
      items: params.conceptos.map((c) => ({
        description: c.descripcion,
        product_key: c.claveProdServ ?? null,
        quantity: c.cantidad ?? null,
        unit: c.unidad ?? null,
        unit_price: c.precioUnitario ?? null,
        discount: c.descuento ?? null,
        amount: c.importe ?? null,
      })),
      movements: params.movimientos.map((m) => ({
        date: m.fecha,
        reference: m.referencia ?? null,
        description: m.descripcion,
        type: m.tipo,
        amount: m.importe,
      })),
      confidence: confidenceMap,
      requires_accountant_review: true,
    };
  }
}
