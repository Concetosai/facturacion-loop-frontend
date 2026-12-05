export interface PdfTextExtractionResult {
  estimatedPages: number;
  extractedText: string;
  hasEmbeddedText: boolean;
  exceedsPageLimit: boolean;
}

const MAX_PDF_PAGES = 40;

export class PDFTextExtractor {
  static extract(buffer: Uint8Array): PdfTextExtractionResult {
    const raw = new TextDecoder('latin1').decode(buffer);

    // Estimate pages via /Type /Page occurrences (excluding /Pages)
    const pageMatches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
    const estimatedPages = Math.max(1, pageMatches ? pageMatches.length : 1);

    // Extract readable text literals inside PDF text operators (Tj / TJ)
    const chunks: string[] = [];
    const literalRegex = /\(([^()\\]{2,200})\)\s*(?:Tj|'|")/g;
    let match: RegExpExecArray | null;
    while ((match = literalRegex.exec(raw)) !== null && chunks.length < 400) {
      const cleaned = match[1].replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ').trim();
      if (cleaned.length >= 2) {
        chunks.push(cleaned);
      }
    }

    const extractedText = chunks.join(' ').replace(/\s+/g, ' ').trim().slice(0, 8000);
    return {
      estimatedPages,
      extractedText,
      hasEmbeddedText: extractedText.length >= 25,
      exceedsPageLimit: estimatedPages > MAX_PDF_PAGES,
    };
  }
}
