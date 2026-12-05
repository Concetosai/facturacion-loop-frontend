import type {
  DocumentCategory,
  ExpenseCategory,
  ExtractedConceptItem,
  ExtractedField,
  RecognizedDocumentType,
} from '../../types/portal.ts';

export class DocumentClassifier {
  static mapTypeToPortalCategory(type: RecognizedDocumentType): DocumentCategory {
    switch (type) {
      case 'Factura de compra':
      case 'CFDI':
        return 'Facturas de compra';
      case 'Nota de crédito':
        return 'Notas de crédito';
      case 'Ticket de compra':
      case 'Nota de venta':
        return 'Tickets de compra';
      case 'Recibo de pago':
        return 'Recibos de pago';
      case 'Comprobante bancario':
        return 'Comprobantes bancarios';
      case 'Estado de cuenta':
        return 'Estados de cuenta';
      case 'Recibo de servicio':
        return 'Facturas de servicios';
      case 'Nómina':
        return 'Nómina';
      default:
        return 'Otros documentos';
    }
  }

  static suggestExpenseCategory(
    recognizedType: RecognizedDocumentType,
    fields: ExtractedField[],
    conceptos: ExtractedConceptItem[],
    ocrText: string
  ): ExpenseCategory['name'] | undefined {
    const corpus = [
      ocrText,
      ...fields.map((f) => `${f.label} ${f.value || ''}`),
      ...conceptos.map((c) => c.descripcion),
    ]
      .join(' ')
      .toLowerCase();

    if (
      /\b(gasolina|magna|premium|di[eé]sel|pemex|combustible|g500|mobil|bp|shell|estaci[oó]n de servicio|litros|caseta|peaje|capufe|autopista|uber|didi|estacionamiento|transporte|flete|paqueter[ií]a|boleto|taxi)\b/i.test(
        corpus
      )
    ) {
      return 'Transporte y gasolina';
    }

    if (
      /\b(restaurante|alimentos|consumo|cafeter[ií]a|comida|vi[aá]tico|hotel|hospedaje|vuelo|desayuno|cena|starbucks|oxxo|7-eleven)\b/i.test(
        corpus
      )
    ) {
      return 'Viáticos y alimentos';
    }

    if (
      /\b(papeler[ií]a|toner|tóner|office depot|lumen|impresi[oó]n|folder|hojas|oficina|carpeta|pluma|cartucho|mobiliario)\b/i.test(
        corpus
      )
    ) {
      return 'Papelería y oficina';
    }

    if (
      recognizedType === 'Recibo de servicio' ||
      /\b(cfe|comisi[oó]n federal|telmex|totalplay|izzi|megacable|telcel|at&t|agua|internet|fibra|telefon[ií]a|energ[ií]a el[eé]ctrica|luz|gas natural|plan celular)\b/i.test(
        corpus
      )
    ) {
      return 'Servicios y telefonía';
    }

    if (
      /\b(renta|arrendamiento|condominio|mantenimiento|limpieza|reparaci[oó]n|ferreter[ií]a|home depot|pintura|plomer[ií]a)\b/i.test(
        corpus
      )
    ) {
      return 'Renta y mantenimiento';
    }

    if (
      recognizedType === 'Ticket de compra' ||
      recognizedType === 'Nota de venta' ||
      recognizedType === 'Factura de compra' ||
      recognizedType === 'CFDI'
    ) {
      return 'Otros';
    }

    return undefined;
  }

  static categoriesMatch(selected: DocumentCategory, suggested: DocumentCategory): boolean {
    if (selected === suggested) return true;
    // Compatibility alias between legacy 'Tickets' and 'Tickets de compra'
    if (
      (selected === 'Tickets' && suggested === 'Tickets de compra') ||
      (selected === 'Tickets de compra' && suggested === 'Tickets')
    ) {
      return true;
    }
    return false;
  }
}
