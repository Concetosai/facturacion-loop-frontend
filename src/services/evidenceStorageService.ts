import { v2 as cloudinary } from 'cloudinary';
import { randomUUID } from 'crypto';
import type { EvidenceKind, EvidenceMetadata } from '../types/portal';

/**
 * Capa de servicios de almacenamiento de evidencias (imágenes de tickets y PDFs)
 * sobre Cloudinary. Es un servicio puro: no conoce la lógica fiscal, ni Gastos/
 * Compras/Recibos, ni el "Cobros y Pagos". Solo sube, firma y borra archivos.
 *
 * Reglas de seguridad aplicadas aquí:
 *  - Subida SIGNED (se usa la API key/secret del servidor; nunca desde el front).
 *  - El API Secret SOLO se lee de .env y jamás se registra ni se devuelve.
 *  - delivery type "authenticated" en todas las evidencias.
 *  - Las URLs de visualización se generan bajo demanda y con caducidad corta.
 */

export interface UploadEvidenceParams {
  companyId: string;
  recordId: string;
  kind: EvidenceKind;
  originalName: string;
}

export interface SignedViewUrlParams {
  publicId: string;
  resourceType: string;
  /**
   * Formato del asset (p. ej. "jpg", "pdf"). Se obtiene de los metadatos
   * persistidos. Opcional: para recursos `raw` el public_id ya incluye la
   * extensión y no se necesita.
   */
  format?: string;
  /** Segundos de validez. Si se omite, se usa CLOUDINARY_URL_EXPIRES_SECONDS. */
  expiresIn?: number;
}

export interface DeleteEvidenceParams {
  publicId: string;
  resourceType: string;
}

const VALID_KINDS: readonly EvidenceKind[] = ['ticket_image', 'invoice_pdf', 'receipt_pdf', 'other'];
const MAX_URL_EXPIRES_SECONDS = 3600;

/** Error seguro para el frontend: nunca expone el API Secret ni detalles crudos. */
export class EvidenceStorageError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = 'EvidenceStorageError';
    this.status = status;
  }
}

interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folderRoot: string;
  expiresSeconds: number;
}

function readConfig(): CloudinaryConfig {
  return {
    cloudName: (process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
    apiKey: (process.env.CLOUDINARY_API_KEY || '').trim(),
    apiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim(),
    folderRoot: (process.env.CLOUDINARY_FOLDER_ROOT || 'evidencias').trim(),
    expiresSeconds: Math.max(1, Number(process.env.CLOUDINARY_URL_EXPIRES_SECONDS) || 300),
  };
}

/**
 * Traduce los errores de Cloudinary a mensajes claros para el usuario. El
 * `http_code` viene en el objeto de error del SDK. Nunca se incluye el secreto.
 */
function mapCloudinaryError(error: unknown, fallback: string): EvidenceStorageError {
  const err = (error || {}) as {
    http_code?: number;
    statusCode?: number;
    message?: string;
    error?: { http_code?: number; message?: string };
  };
  // El SDK no siempre es consistente: la subida rechaza con { http_code }, mientras
  // que otros métodos anidan { error: { http_code } }. Se cubren ambos casos.
  const code = err.http_code ?? err.statusCode ?? err.error?.http_code;

  switch (code) {
    case 401:
      return new EvidenceStorageError(
        'No se pudo autenticar con el almacenamiento de evidencias. Verifica las credenciales CLOUDINARY_* del servidor.',
        401,
      );
    case 403:
      return new EvidenceStorageError(
        'El almacenamiento rechazó la operación. Revisa permisos y que la entrega de PDFs/ZIP esté habilitada en Security.',
        403,
      );
    case 413:
      return new EvidenceStorageError('El archivo excede el tamaño máximo permitido (10 MB).', 413);
    case 420:
      return new EvidenceStorageError(
        'Se alcanzó el límite de tu plan de almacenamiento (créditos o rate limit). Reintenta más tarde.',
        420,
      );
    default:
      return new EvidenceStorageError(fallback, 502);
  }
}

function ensureConfigured(): CloudinaryConfig {
  const cfg = readConfig();
  if (!cfg.cloudName || !cfg.apiKey || !cfg.apiSecret) {
    throw new EvidenceStorageError(
      'El almacenamiento de evidencias no está configurado (faltan CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY o CLOUDINARY_API_SECRET en .env).',
      500,
    );
  }
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
  });
  return cfg;
}

/**
 * Decide el resource_type del asset.
 *
 * Decisión documentada (según el plan):
 *  - invoice_pdf / receipt_pdf → "image": Cloudinary rasteriza la 1ª página, lo
 *    que permite generar una transformación de miniatura y servir el PDF inline.
 *  - resto de PDFs (kind "other") → "raw" (no se necesita miniatura).
 *  - ticket_image y demás imágenes → "image".
 */
function resolveResourceType(kind: EvidenceKind, originalName: string): 'image' | 'raw' {
  if (kind === 'invoice_pdf' || kind === 'receipt_pdf') return 'image';
  if (kind === 'ticket_image') return 'image';
  return /\.pdf$/i.test(originalName) ? 'raw' : 'image';
}

function assertKind(kind: unknown): asserts kind is EvidenceKind {
  if (!VALID_KINDS.includes(kind as EvidenceKind)) {
    throw new EvidenceStorageError(
      'Tipo de evidencia inválido (usa ticket_image, invoice_pdf, receipt_pdf u other).',
      400,
    );
  }
}

/** Sube un archivo firmado (server-side) y devuelve SOLO metadatos, sin URL. */
export async function uploadEvidence(
  fileBuffer: Buffer,
  params: UploadEvidenceParams,
): Promise<EvidenceMetadata> {
  const { companyId, kind, originalName } = params;
  assertKind(kind);
  if (!companyId) {
    throw new EvidenceStorageError('Falta la empresa (companyId) de la evidencia.', 400);
  }
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new EvidenceStorageError('El archivo de evidencia está vacío.', 400);
  }

  const cfg = ensureConfigured();
  // public_id plano e inmutable: la MISMA evidencia se comparte entre apps.
  const publicId = `ev_${randomUUID()}`;
  const resourceType = resolveResourceType(kind, originalName);
  const assetFolder = `${cfg.folderRoot}/${companyId}`;

  try {
    const result = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          public_id: publicId,
          // En modo Dynamic folders `asset_folder` controla la carpeta visual.
          // No se usa el parámetro legacy `folder` (obsoleto).
          asset_folder: assetFolder,
          type: 'upload',
          resource_type: resourceType,
          overwrite: false,
          unique_filename: false,
          use_filename: false,
          invalidate: false,
        },
        (error, res) => {
          if (error) reject(error);
          else resolve((res || {}) as Record<string, unknown>);
        },
      );
      stream.end(fileBuffer);
    });

    const cloudData = result as {
      format?: string;
      bytes?: number;
      secure_url?: string;
    };
    const assetFormat = cloudData.format || '';
    const assetBytes = typeof cloudData.bytes === 'number' ? cloudData.bytes : fileBuffer.length;
    const ext = assetFormat ? `.${assetFormat}` : '';
    const baseUrl = `https://res.cloudinary.com/${cfg.cloudName}/image/upload`;
    const secureUrl = cloudData.secure_url || `${baseUrl}/${publicId}${ext}`;
    const thumbUrl = `${baseUrl}/w_200,h_200,c_thumb/${publicId}${ext}`;

    return {
      publicId,
      resourceType,
      format: assetFormat,
      bytes: assetBytes,
      createdAt: new Date().toISOString(),
      deliveryType: 'upload',
      secureUrl,
      thumbUrl,
    };
  } catch (error) {
    throw mapCloudinaryError(error, 'No se pudo subir la evidencia al almacenamiento.');
  }
}

/**
 * Genera una URL de visualización firmada y de vida corta.
 *
 * Se usa la URL firmada de descarga (`private_download_url`) con `expires_at`
 * en lugar de un `sign_url` puro: la firma `s--…--` de una URL de entrega NO
 * caduca, mientras que esta firma incluye `expires_at` y Cloudinary la rechaza
 * (401) al expirar. La URL NUNCA se persiste; se pide al momento de ver.
 */
export function getSignedViewUrl(params: SignedViewUrlParams): string {
  const { publicId, resourceType, format, expiresIn } = params;
  if (!publicId || !resourceType) {
    throw new EvidenceStorageError('Falta el identificador de la evidencia a firmar.', 400);
  }

  const cfg = ensureConfigured();
  const seconds = Math.min(
    Math.max(1, Math.floor(expiresIn ?? cfg.expiresSeconds)),
    MAX_URL_EXPIRES_SECONDS,
  );
  const expiresAt = Math.floor(Date.now() / 1000) + seconds;

  try {
    // `format` solo aplica a resource_type "image"; para "raw" el public_id ya
    // incluye la extensión y clear_blank descarta el valor vacío.
    const deliveryFormat = resourceType === 'image' ? format || '' : '';
    return cloudinary.utils.private_download_url(publicId, deliveryFormat, {
      resource_type: resourceType,
      type: 'upload',
      expires_at: expiresAt,
    });
  } catch (error) {
    throw mapCloudinaryError(error, 'No se pudo generar la URL firmada de la evidencia.');
  }
}

/** Borra una evidencia del almacenamiento. Devuelve true si existía y se borró. */
export async function deleteEvidence(params: DeleteEvidenceParams): Promise<boolean> {
  const { publicId, resourceType } = params;
  if (!publicId || !resourceType) return false;

  ensureConfigured();
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
      type: 'upload',
      invalidate: true,
    });
    return (result as { result?: string })?.result === 'ok';
  } catch (error) {
    throw mapCloudinaryError(error, 'No se pudo eliminar la evidencia del almacenamiento.');
  }
}
