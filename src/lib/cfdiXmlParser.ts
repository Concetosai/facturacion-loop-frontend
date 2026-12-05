import type {
  DocumentCategory,
  DocumentExtractionResult,
  ExtractedConceptItem,
  ExtractedField,
  RecognizedDocumentType,
} from '../types/portal';

function getAttr(tagContent: string, attrName: string): string | null {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']*)["']`, 'i');
  const match = tagContent.match(regex);
  return match && match[1].trim() !== '' ? match[1].trim() : null;
}

function getTagString(xml: string, localName: string): string | null {
  const regex = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${localName}\\b([^>]*)>`, 'i');
  const match = xml.match(regex);
  return match ? match[1] : null;
}

function getAllTags(xml: string, localName: string): string[] {
  const regex = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${localName}\\b([^>]*)>`, 'gi');
  const matches: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(xml)) !== null) {
    matches.push(m[1]);
  }
  return matches;
}

function mapTipoComprobante(code: string | null): {
  label: string | null;
  recognizedType: RecognizedDocumentType;
  category: DocumentCategory;
} {
  switch ((code || '').toUpperCase()) {
    case 'I':
      return {
        label: 'I - Ingreso (CFDI)',
        recognizedType: 'CFDI',
        category: 'Facturas de compra',
      };
    case 'E':
      return {
        label: 'E - Egreso / Nota de crédito',
        recognizedType: 'Nota de crédito',
        category: 'Facturas de compra',
      };
    case 'P':
      return {
        label: 'P - Complemento de pago',
        recognizedType: 'Recibo de pago',
        category: 'Recibos de pago',
      };
    case 'N':
      return {
        label: 'N - Nómina',
        recognizedType: 'Nómina',
        category: 'Nómina',
      };
    case 'T':
      return {
        label: 'T - Traslado',
        recognizedType: 'CFDI',
        category: 'Otros documentos',
      };
    default:
      return {
        label: code,
        recognizedType: 'CFDI',
        category: 'Facturas de compra',
      };
  }
}

export function parseCfdiXmlToExtraction(
  xmlContent: string,
  selectedCategory: DocumentCategory
): DocumentExtractionResult {
  const comprobanteAttrs = getTagString(xmlContent, 'Comprobante') || '';
  const emisorAttrs = getTagString(xmlContent, 'Emisor') || '';
  const receptorAttrs = getTagString(xmlContent, 'Receptor') || '';
  const timbreAttrs = getTagString(xmlContent, 'TimbreFiscalDigital') || '';
  const totalImpuestosAttrs = getTagString(xmlContent, 'Impuestos') || '';

  const tipoCode = getAttr(comprobanteAttrs, 'TipoDeComprobante');
  const mapped = mapTipoComprobante(tipoCode);

  const uuid = getAttr(timbreAttrs, 'UUID');
  const fechaTimbrado = getAttr(timbreAttrs, 'FechaTimbrado');
  const noCertificadoSat = getAttr(timbreAttrs, 'NoCertificadoSAT');

  // Parse taxes (Traslados & Retenciones)
  const traslados = getAllTags(xmlContent, 'Traslado');
  const retenciones = getAllTags(xmlContent, 'Retencion');

  let ivaTrasladado = 0;
  let hasIvaTrasladado = false;
  let otrosImpuestos = 0;
  let hasOtrosImpuestos = false;

  for (const t of traslados) {
    const imp = getAttr(t, 'Impuesto');
    const importe = Number(getAttr(t, 'Importe') || '0');
    if (imp === '002' && !Number.isNaN(importe)) {
      ivaTrasladado += importe;
      hasIvaTrasladado = true;
    } else if (!Number.isNaN(importe) && importe > 0) {
      otrosImpuestos += importe;
      hasOtrosImpuestos = true;
    }
  }

  let ivaRetenido = 0;
  let hasIvaRet = false;
  let isrRetenido = 0;
  let hasIsrRet = false;

  for (const r of retenciones) {
    const imp = getAttr(r, 'Impuesto');
    const importe = Number(getAttr(r, 'Importe') || '0');
    if (imp === '002' && !Number.isNaN(importe)) {
      ivaRetenido += importe;
      hasIvaRet = true;
    } else if (imp === '001' && !Number.isNaN(importe)) {
      isrRetenido += importe;
      hasIsrRet = true;
    }
  }

  const totalTrasladadosAttr = getAttr(totalImpuestosAttrs, 'TotalImpuestosTrasladados');
  if (!hasIvaTrasladado && totalTrasladadosAttr) {
    ivaTrasladado = Number(totalTrasladadosAttr);
    hasIvaTrasladado = !Number.isNaN(ivaTrasladado);
  }

  const conceptoTags = getAllTags(xmlContent, 'Concepto');
  const conceptos: ExtractedConceptItem[] = conceptoTags.map((c) => ({
    descripcion: getAttr(c, 'Descripcion') || 'Concepto sin descripción',
    claveProdServ: getAttr(c, 'ClaveProdServ'),
    cantidad: getAttr(c, 'Cantidad') ? Number(getAttr(c, 'Cantidad')) : null,
    unidad: getAttr(c, 'ClaveUnidad') || getAttr(c, 'Unidad'),
    precioUnitario: getAttr(c, 'ValorUnitario') ? Number(getAttr(c, 'ValorUnitario')) : null,
    descuento: getAttr(c, 'Descuento') ? Number(getAttr(c, 'Descuento')) : null,
    importe: getAttr(c, 'Importe') ? Number(getAttr(c, 'Importe')) : null,
  }));

  const makeField = (
    key: string,
    label: string,
    value: string | null,
    section: ExtractedField['section'],
    regionHint: string
  ): ExtractedField => ({
    key,
    label,
    value,
    confidence: value !== null && value !== '' ? 'alta' : 'no_identificado',
    section,
    regionHint,
    originalOcrValue: value,
  });

  const fields: ExtractedField[] = [
    makeField('tipo_comprobante', 'Tipo de comprobante', mapped.label, 'identificacion', 'Nodo Comprobante'),
    makeField('uuid', 'UUID (Folio fiscal)', uuid, 'identificacion', 'TimbreFiscalDigital'),
    makeField('serie', 'Serie', getAttr(comprobanteAttrs, 'Serie'), 'identificacion', 'Nodo Comprobante'),
    makeField('folio', 'Folio', getAttr(comprobanteAttrs, 'Folio'), 'identificacion', 'Nodo Comprobante'),
    makeField('fecha_emision', 'Fecha de emisión', getAttr(comprobanteAttrs, 'Fecha'), 'identificacion', 'Nodo Comprobante'),
    makeField('fecha_timbrado', 'Fecha de timbrado', fechaTimbrado, 'identificacion', 'TimbreFiscalDigital'),
    makeField('no_certificado_sat', 'Certificado SAT', noCertificadoSat, 'adicional', 'TimbreFiscalDigital'),

    makeField('emisor_rfc', 'RFC del emisor', getAttr(emisorAttrs, 'Rfc'), 'emisor_receptor', 'Nodo Emisor'),
    makeField('emisor_nombre', 'Razón social del emisor', getAttr(emisorAttrs, 'Nombre'), 'emisor_receptor', 'Nodo Emisor'),
    makeField('emisor_regimen', 'Régimen fiscal emisor', getAttr(emisorAttrs, 'RegimenFiscal'), 'emisor_receptor', 'Nodo Emisor'),
    makeField('receptor_rfc', 'RFC del receptor', getAttr(receptorAttrs, 'Rfc'), 'emisor_receptor', 'Nodo Receptor'),
    makeField('receptor_nombre', 'Razón social del receptor', getAttr(receptorAttrs, 'Nombre'), 'emisor_receptor', 'Nodo Receptor'),
    makeField('receptor_regimen', 'Régimen fiscal receptor', getAttr(receptorAttrs, 'RegimenFiscalReceptor'), 'emisor_receptor', 'Nodo Receptor'),
    makeField('uso_cfdi', 'Uso del CFDI', getAttr(receptorAttrs, 'UsoCFDI'), 'emisor_receptor', 'Nodo Receptor'),
    makeField('cp_fiscal', 'Código postal fiscal', getAttr(comprobanteAttrs, 'LugarExpedicion') || getAttr(receptorAttrs, 'DomicilioFiscalReceptor'), 'emisor_receptor', 'LugarExpedicion'),

    makeField('moneda', 'Moneda', getAttr(comprobanteAttrs, 'Moneda'), 'importes', 'Nodo Comprobante'),
    makeField('metodo_pago', 'Método de pago', getAttr(comprobanteAttrs, 'MetodoPago'), 'importes', 'Nodo Comprobante'),
    makeField('forma_pago', 'Forma de pago', getAttr(comprobanteAttrs, 'FormaPago'), 'importes', 'Nodo Comprobante'),
    makeField('subtotal', 'Subtotal', getAttr(comprobanteAttrs, 'SubTotal'), 'importes', 'Nodo Comprobante'),
    makeField('descuento', 'Descuentos', getAttr(comprobanteAttrs, 'Descuento'), 'importes', 'Nodo Comprobante'),
    makeField('iva_trasladado', 'IVA trasladado', hasIvaTrasladado ? ivaTrasladado.toFixed(2) : null, 'importes', 'Nodo Impuestos'),
    makeField('iva_retenido', 'IVA retenido', hasIvaRet ? ivaRetenido.toFixed(2) : null, 'importes', 'Nodo Retenciones'),
    makeField('isr_retenido', 'ISR retenido', hasIsrRet ? isrRetenido.toFixed(2) : null, 'importes', 'Nodo Retenciones'),
    makeField('otros_impuestos', 'Otros impuestos', hasOtrosImpuestos ? otrosImpuestos.toFixed(2) : null, 'importes', 'Nodo Impuestos'),
    makeField('total', 'Total', getAttr(comprobanteAttrs, 'Total'), 'importes', 'Nodo Comprobante'),
  ];

  const advertencias: string[] = [
    'La lectura estructural del XML no sustituye la consulta de vigencia ante el SAT.',
    'La clasificación contable y deducibilidad definitiva queda sujeta a revisión del contador.',
  ];
  if (!uuid) {
    advertencias.unshift('No se detectó un UUID en TimbreFiscalDigital dentro del XML.');
  }

  return {
    engine: 'cfdi-xml-parser',
    recognizedType: mapped.recognizedType,
    suggestedPortalCategory: mapped.category,
    categoryMismatch: mapped.category !== selectedCategory,
    overallConfidence: uuid && getAttr(comprobanteAttrs, 'Total') ? 'alta' : 'media',
    textoOcrCompleto: xmlContent.slice(0, 12000),
    fields,
    conceptos,
    movimientosBancarios: [],
    fiscalIntelligence: {
      esCfdi: Boolean(comprobanteAttrs),
      estadoValidacionSat: 'Pendiente de verificar ante el SAT',
      notaFiscal:
        'XML CFDI procesado con parser estructural. Requiere consulta SAT/PAC para confirmar vigencia.',
      advertencias,
    },
    processedAt: new Date().toISOString(),
  };
}
