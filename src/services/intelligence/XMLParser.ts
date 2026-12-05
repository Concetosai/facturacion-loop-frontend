import type { DocumentCategory, DocumentExtractionResult } from '../../types/portal.ts';
import { parseCfdiXmlToExtraction } from '../../lib/cfdiXmlParser.ts';

export class XMLParser {
  static parse(
    xmlContent: string,
    selectedCategory: DocumentCategory
  ): DocumentExtractionResult {
    return parseCfdiXmlToExtraction(xmlContent, selectedCategory);
  }
}
