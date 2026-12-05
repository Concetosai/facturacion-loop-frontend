export type DetectedFileKind = 'xml' | 'pdf' | 'image';

export interface FileInspectionResult {
  kind: DetectedFileKind;
  safeMimeType: string;
  byteLength: number;
  isValidMagicSignature: boolean;
  rejectionReason?: string;
}

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export class DocumentTypeDetector {
  static inspect(
    fileName: string,
    declaredMime: string,
    buffer: Uint8Array
  ): FileInspectionResult {
    const byteLength = buffer.byteLength;
    if (byteLength === 0) {
      return {
        kind: 'pdf',
        safeMimeType: declaredMime,
        byteLength,
        isValidMagicSignature: false,
        rejectionReason: 'El archivo está vacío.',
      };
    }

    if (byteLength > MAX_BYTES) {
      return {
        kind: 'pdf',
        safeMimeType: declaredMime,
        byteLength,
        isValidMagicSignature: false,
        rejectionReason: 'El archivo excede el límite máximo permitido de 10 MB.',
      };
    }

    const lower = fileName.toLowerCase();
    const headAscii = new TextDecoder('latin1').decode(buffer.slice(0, 256)).trimStart();

    // Block dangerous executables or HTML/script payloads
    if (
      (buffer[0] === 0x4d && buffer[1] === 0x5a) || // PE/EXE
      (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) || // ELF
      /^<!doctype\s+html|^<html\b|^<script\b/i.test(headAscii)
    ) {
      return {
        kind: 'pdf',
        safeMimeType: declaredMime,
        byteLength,
        isValidMagicSignature: false,
        rejectionReason: 'Archivo bloqueado por políticas de seguridad: tipo no permitido.',
      };
    }

    // PDF magic bytes: %PDF-
    if (
      declaredMime === 'application/pdf' ||
      lower.endsWith('.pdf')
    ) {
      const isPdf =
        buffer[0] === 0x25 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x44 &&
        buffer[3] === 0x46;
      return {
        kind: 'pdf',
        safeMimeType: 'application/pdf',
        byteLength,
        isValidMagicSignature: isPdf,
        rejectionReason: isPdf
          ? undefined
          : 'El archivo no tiene una firma PDF válida (%PDF).',
      };
    }

    // XML detection
    if (
      declaredMime.includes('xml') ||
      lower.endsWith('.xml')
    ) {
      const looksLikeXml =
        headAscii.startsWith('<?xml') ||
        headAscii.startsWith('<cfdi:') ||
        headAscii.startsWith('<Comprobante');
      return {
        kind: 'xml',
        safeMimeType: 'application/xml',
        byteLength,
        isValidMagicSignature: looksLikeXml,
        rejectionReason: looksLikeXml
          ? undefined
          : 'El archivo XML no contiene una estructura XML válida.',
      };
    }

    // Image signatures: JPEG (FF D8 FF), PNG (89 50 4E 47), WEBP (RIFF....WEBP)
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isWebp =
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50;

    if (isJpeg || isPng || isWebp) {
      const safeMimeType = isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg';
      return {
        kind: 'image',
        safeMimeType,
        byteLength,
        isValidMagicSignature: true,
      };
    }

    return {
      kind: 'image',
      safeMimeType: declaredMime || 'application/octet-stream',
      byteLength,
      isValidMagicSignature: false,
      rejectionReason:
        'Formato no compatible. Usa PDF, XML CFDI o imágenes JPG, PNG o WEBP válidas.',
    };
  }
}
