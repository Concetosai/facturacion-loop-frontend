import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  Archive,
  Inbox,
} from 'lucide-react';
import type { DocumentStatus } from '../types/portal';

interface StatusLabelProps {
  status: string;
  size?: 'sm' | 'md';
}

const STATUS_MAP: Record<
  string,
  {
    textClass: string;
    bgClass: string;
    borderClass: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  Validado: {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  Vigente: {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  Vinculado: {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  Validada: {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  'Factura adjunta': {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  Recibido: {
    textClass: 'text-[#102B29] dark:text-[#D9E8E2]',
    bgClass: 'bg-[#D9E8E2]/45 dark:bg-[#102B29]',
    borderClass: 'border-[#D9E8E2] dark:border-[#244B47]',
    Icon: Inbox,
  },
  Respondida: {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  'En revisión': {
    textClass: 'text-[#8F6F36] dark:text-[#C6A66B]',
    bgClass: 'bg-[#C6A66B]/14',
    borderClass: 'border-[#C6A66B]/35',
    Icon: Eye,
  },
  'Pendiente de revisión': {
    textClass: 'text-[#8F6F36] dark:text-[#C6A66B]',
    bgClass: 'bg-[#C6A66B]/14',
    borderClass: 'border-[#C6A66B]/35',
    Icon: Clock,
  },
  Pendiente: {
    textClass: 'text-[#8F6F36] dark:text-[#C6A66B]',
    bgClass: 'bg-[#C6A66B]/14',
    borderClass: 'border-[#C6A66B]/35',
    Icon: Clock,
  },
  'Por confirmar': {
    textClass: 'text-[#8F6F36] dark:text-[#C6A66B]',
    bgClass: 'bg-[#C6A66B]/14',
    borderClass: 'border-[#C6A66B]/35',
    Icon: Clock,
  },
  'Solo ticket': {
    textClass: 'text-[#8F6F36] dark:text-[#C6A66B]',
    bgClass: 'bg-[#C6A66B]/14',
    borderClass: 'border-[#C6A66B]/35',
    Icon: Clock,
  },
  'Requiere corrección': {
    textClass: 'text-[#B91C1C] dark:text-[#F87171]',
    bgClass: 'bg-[#DC2626]/10',
    borderClass: 'border-[#DC2626]/30',
    Icon: AlertCircle,
  },
  Cancelado: {
    textClass: 'text-[#B91C1C] dark:text-[#F87171]',
    bgClass: 'bg-[#DC2626]/10',
    borderClass: 'border-[#DC2626]/30',
    Icon: AlertCircle,
  },
  'Sin comprobante': {
    textClass: 'text-[#B91C1C] dark:text-[#F87171]',
    bgClass: 'bg-[#DC2626]/10',
    borderClass: 'border-[#DC2626]/30',
    Icon: AlertCircle,
  },
  Archivado: {
    textClass: 'text-[#172322]/70 dark:text-[#D9E8E2]/65',
    bgClass: 'bg-[#172322]/5 dark:bg-[#172322]',
    borderClass: 'border-[#D9E8E2] dark:border-[#244B47]',
    Icon: Archive,
  },
  'Sin documentos': {
    textClass: 'text-[#172322]/70 dark:text-[#D9E8E2]/65',
    bgClass: 'bg-[#172322]/5 dark:bg-[#172322]',
    borderClass: 'border-[#D9E8E2] dark:border-[#244B47]',
    Icon: Inbox,
  },
  'Receptor fiscal completo': {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  'Receptor fiscal incompleto': {
    textClass: 'text-[#8F6F36] dark:text-[#C6A66B]',
    bgClass: 'bg-[#C6A66B]/14',
    borderClass: 'border-[#C6A66B]/35',
    Icon: AlertCircle,
  },
  'Contacto comercial': {
    textClass: 'text-[#102B29] dark:text-[#D9E8E2]',
    bgClass: 'bg-[#D9E8E2]/45 dark:bg-[#102B29]',
    borderClass: 'border-[#D9E8E2] dark:border-[#244B47]',
    Icon: Inbox,
  },
  'Sin despacho vinculado': {
    textClass: 'text-[#172322]/75 dark:text-[#D9E8E2]/75',
    bgClass: 'bg-[#172322]/5 dark:bg-[#172322]',
    borderClass: 'border-[#D9E8E2] dark:border-[#244B47]',
    Icon: Archive,
  },
  Manual: {
    textClass: 'text-[#102B29] dark:text-[#D9E8E2]',
    bgClass: 'bg-[#D9E8E2]/45 dark:bg-[#102B29]',
    borderClass: 'border-[#D9E8E2] dark:border-[#244B47]',
    Icon: Inbox,
  },
  'CFDI recibido': {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  'En proceso': {
    textClass: 'text-[#8F6F36] dark:text-[#C6A66B]',
    bgClass: 'bg-[#C6A66B]/14',
    borderClass: 'border-[#C6A66B]/35',
    Icon: Eye,
  },
  Atendida: {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  Cerrada: {
    textClass: 'text-[#172322]/70 dark:text-[#D9E8E2]/65',
    bgClass: 'bg-[#172322]/5 dark:bg-[#172322]',
    borderClass: 'border-[#D9E8E2] dark:border-[#244B47]',
    Icon: Archive,
  },
  Pagada: {
    textClass: 'text-[#0E7A5F] dark:text-[#55D6B0]',
    bgClass: 'bg-[#55D6B0]/12',
    borderClass: 'border-[#55D6B0]/30',
    Icon: CheckCircle2,
  },
  'Pendiente de pago': {
    textClass: 'text-[#8F6F36] dark:text-[#C6A66B]',
    bgClass: 'bg-[#C6A66B]/14',
    borderClass: 'border-[#C6A66B]/35',
    Icon: Clock,
  },
};

export const SemanticStatus: React.FC<StatusLabelProps> = ({ status, size = 'sm' }) => {
  const config = STATUS_MAP[status] || STATUS_MAP.Recibido;
  const { Icon } = config;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap shrink-0 ${
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-[13px]'
      } ${config.bgClass} ${config.borderClass} ${config.textClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{status}</span>
    </span>
  );
};

export function explainDocumentStatus(status: DocumentStatus, comentario?: string): string {
  switch (status) {
    case 'Recibido':
      return 'Tu archivo ya está resguardado en el portal y visible para tu despacho contable.';
    case 'Pendiente de revisión':
      return 'Tu contador tiene este comprobante en fila para revisión.';
    case 'En revisión':
      return 'Tu despacho está validando los datos fiscales de este comprobante.';
    case 'Validado':
      return 'Comprobante revisado y registrado correctamente por tu despacho.';
    case 'Requiere corrección':
      return (
        comentario ||
        'Tu contador necesita revisar este comprobante. Consulta el comentario para saber qué debes corregir.'
      );
    case 'Archivado':
      return 'Documento resguardado en tu historial contable.';
  }
}

export const ConfidenceIndicator: React.FC<{
  confidence: 'alta' | 'media' | 'baja' | 'no_identificado';
  score?: number;
}> = ({ confidence, score }) => {
  const map = {
    alta: {
      label: 'Alta confianza',
      cls: 'text-[#0E7A5F] dark:text-[#55D6B0] bg-[#55D6B0]/12 border-[#55D6B0]/30',
    },
    media: {
      label: 'Requiere revisión',
      cls: 'text-[#8F6F36] dark:text-[#C6A66B] bg-[#C6A66B]/14 border-[#C6A66B]/35',
    },
    baja: {
      label: 'Ilegible / inconsistente',
      cls: 'text-[#B91C1C] dark:text-[#F87171] bg-[#DC2626]/10 border-[#DC2626]/30',
    },
    no_identificado: {
      label: 'No disponible',
      cls: 'text-[#172322]/65 dark:text-[#D9E8E2]/65 bg-[#172322]/5 dark:bg-[#071A19] border-[#D9E8E2] dark:border-[#244B47]',
    },
  };
  const cfg = map[confidence] || map.media;
  const pct =
    typeof score === 'number' && score > 0 ? ` · ${Math.round(score * 100)}%` : '';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${cfg.cls}`}
    >
      {cfg.label}
      {pct}
    </span>
  );
};

export const LifecycleStatusBadge: React.FC<{ status?: string }> = ({ status }) => {
  if (!status) return null;
  let cls =
    'text-[#172322]/75 dark:text-[#D9E8E2]/75 bg-[#D9E8E2]/35 dark:bg-[#071A19] border-[#D9E8E2] dark:border-[#244B47]';

  if (
    status === 'Revisado por contador' ||
    status === 'Integrado a un proceso contable'
  ) {
    cls = 'text-[#0E7A5F] dark:text-[#55D6B0] bg-[#55D6B0]/12 border-[#55D6B0]/30';
  } else if (
    status === 'Datos pendientes de confirmación' ||
    status === 'En revisión contable' ||
    status === 'En procesamiento'
  ) {
    cls = 'text-[#8F6F36] dark:text-[#C6A66B] bg-[#C6A66B]/14 border-[#C6A66B]/35';
  } else if (
    status === 'Corrección solicitada' ||
    status === 'Rechazado o no legible'
  ) {
    cls = 'text-[#B91C1C] dark:text-[#F87171] bg-[#DC2626]/10 border-[#DC2626]/30';
  }

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 ${cls}`}
    >
      {status}
    </span>
  );
};


