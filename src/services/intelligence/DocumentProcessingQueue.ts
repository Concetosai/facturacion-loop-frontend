import type {
  DocumentCategory,
  DocumentExtractionResult,
  ProcessingJobStatus,
} from '../../types/portal.ts';
import type { PortalContextSnapshot } from './DocumentAssistant.ts';
import type { DocumentIntelligenceService } from '../documentIntelligence.ts';

export const PROCESSING_STAGES = [
  'Recibiendo documento...',
  'Identificando tipo de comprobante...',
  'Leyendo información...',
  'Extrayendo datos importantes...',
  'Organizando información...',
  'Verificando consistencia...',
  'Preparando documento para tu despacho...',
];

interface QueueJobEntry {
  status: ProcessingJobStatus;
  createdAt: number;
}

export class DocumentProcessingQueue {
  private readonly jobs = new Map<string, QueueJobEntry>();
  private readonly idempotencyCache = new Map<string, DocumentExtractionResult>();

  constructor(private readonly service: DocumentIntelligenceService) {}

  enqueue(input: {
    companyId: string;
    nombreArchivo: string;
    mimeType: string;
    base64Data: string;
    selectedCategory: DocumentCategory;
    fileHash: string;
    context?: PortalContextSnapshot;
  }): ProcessingJobStatus {
    const cacheKey = `${input.companyId}:${input.fileHash}:${input.selectedCategory}`;
    const existingHit = this.idempotencyCache.get(cacheKey);

    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (existingHit) {
      const completedJob: ProcessingJobStatus = {
        jobId,
        fileName: input.nombreArchivo,
        status: 'completed',
        stageIndex: PROCESSING_STAGES.length - 1,
        stageLabel: PROCESSING_STAGES[PROCESSING_STAGES.length - 1],
        attempts: 1,
        idempotentHit: true,
        fileHash: input.fileHash,
        result: existingHit,
      };
      this.jobs.set(jobId, { status: completedJob, createdAt: Date.now() });
      return completedJob;
    }

    const jobStatus: ProcessingJobStatus = {
      jobId,
      fileName: input.nombreArchivo,
      status: 'queued',
      stageIndex: 0,
      stageLabel: PROCESSING_STAGES[0],
      attempts: 0,
      idempotentHit: false,
      fileHash: input.fileHash,
    };

    this.jobs.set(jobId, { status: jobStatus, createdAt: Date.now() });

    void this.runJob(jobId, cacheKey, input);
    return jobStatus;
  }

  getJob(jobId: string): ProcessingJobStatus | null {
    this.cleanupOldJobs();
    return this.jobs.get(jobId)?.status || null;
  }

  private async runJob(
    jobId: string,
    cacheKey: string,
    input: {
      companyId: string;
      nombreArchivo: string;
      mimeType: string;
      base64Data: string;
      selectedCategory: DocumentCategory;
      fileHash: string;
      context?: PortalContextSnapshot;
    }
  ) {
    const entry = this.jobs.get(jobId);
    if (!entry) return;

    entry.status.status = 'processing';
    entry.status.attempts += 1;

    try {
      const result = await this.service.analyzeDocument(
        {
          nombreArchivo: input.nombreArchivo,
          mimeType: input.mimeType,
          base64Data: input.base64Data,
          selectedCategory: input.selectedCategory,
          fileHash: input.fileHash,
          context: input.context,
        },
        (stageIndex) => {
          const current = this.jobs.get(jobId);
          if (current) {
            current.status.stageIndex = stageIndex;
            current.status.stageLabel =
              PROCESSING_STAGES[stageIndex] || PROCESSING_STAGES[0];
          }
        }
      );

      this.idempotencyCache.set(cacheKey, result);
      entry.status.status = 'completed';
      entry.status.stageIndex = PROCESSING_STAGES.length - 1;
      entry.status.stageLabel = PROCESSING_STAGES[PROCESSING_STAGES.length - 1];
      entry.status.result = result;
    } catch (err) {
      entry.status.status = 'failed';
      entry.status.error =
        err instanceof Error
          ? err.message
          : 'No se pudo procesar el documento en la cola.';
    }
  }

  private cleanupOldJobs() {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [id, entry] of this.jobs.entries()) {
      if (entry.createdAt < cutoff) {
        this.jobs.delete(id);
      }
    }
  }
}
