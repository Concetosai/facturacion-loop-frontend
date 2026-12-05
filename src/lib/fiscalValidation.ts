import type { ClientRecord, ClientFiscalStatus } from '../types/portal';

export interface RegimenFiscalOption {
  code: string;
  label: string;
  appliesTo: ('Física' | 'Moral')[];
}

export const SAT_REGIMENES_FISCALES: RegimenFiscalOption[] = [
  { code: '601', label: '601 - General de Ley Personas Morales', appliesTo: ['Moral'] },
  { code: '603', label: '603 - Personas Morales con Fines no Lucrativos', appliesTo: ['Moral'] },
  { code: '605', label: '605 - Sueldos y Salarios e Ingresos Asimilados a Salarios', appliesTo: ['Física'] },
  { code: '606', label: '606 - Arrendamiento', appliesTo: ['Física'] },
  { code: '607', label: '607 - Régimen de Enajenación o Adquisición de Bienes', appliesTo: ['Física'] },
  { code: '608', label: '608 - Demás ingresos', appliesTo: ['Física'] },
  { code: '610', label: '610 - Residentes en el Extranjero sin Establecimiento Permanente', appliesTo: ['Física', 'Moral'] },
  { code: '611', label: '611 - Ingresos por Dividendos (socios y accionistas)', appliesTo: ['Física'] },
  { code: '612', label: '612 - Personas Físicas con Actividades Empresariales y Profesionales', appliesTo: ['Física'] },
  { code: '614', label: '614 - Ingresos por intereses', appliesTo: ['Física'] },
  { code: '615', label: '615 - Régimen de los ingresos por obtención de premios', appliesTo: ['Física'] },
  { code: '616', label: '616 - Sin obligaciones fiscales', appliesTo: ['Física'] },
  { code: '620', label: '620 - Sociedades Cooperativas de Producción', appliesTo: ['Moral'] },
  { code: '621', label: '621 - Incorporación Fiscal', appliesTo: ['Física'] },
  { code: '622', label: '622 - Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras', appliesTo: ['Moral'] },
  { code: '623', label: '623 - Opcional para Grupos de Sociedades', appliesTo: ['Moral'] },
  { code: '624', label: '624 - Coordinados', appliesTo: ['Moral'] },
  { code: '625', label: '625 - Régimen de Actividades Empresariales con ingresos a través de Plataformas Tecnológicas', appliesTo: ['Física'] },
  { code: '626', label: '626 - Régimen Simplificado de Confianza (RESICO)', appliesTo: ['Física', 'Moral'] },
];

export interface UsoCfdiOption {
  code: string;
  label: string;
  appliesTo: ('Física' | 'Moral')[];
}

export const SAT_USOS_CFDI: UsoCfdiOption[] = [
  { code: 'G01', label: 'G01 - Adquisición de mercancías', appliesTo: ['Física', 'Moral'] },
  { code: 'G02', label: 'G02 - Devoluciones, descuentos o bonificaciones', appliesTo: ['Física', 'Moral'] },
  { code: 'G03', label: 'G03 - Gastos en general', appliesTo: ['Física', 'Moral'] },
  { code: 'I01', label: 'I01 - Construcciones', appliesTo: ['Física', 'Moral'] },
  { code: 'I02', label: 'I02 - Mobiliario y equipo de oficina por inversiones', appliesTo: ['Física', 'Moral'] },
  { code: 'I03', label: 'I03 - Equipo de transporte', appliesTo: ['Física', 'Moral'] },
  { code: 'I04', label: 'I04 - Equipo de cómputo y accesorios', appliesTo: ['Física', 'Moral'] },
  { code: 'I08', label: 'I08 - Otra maquinaria y equipo', appliesTo: ['Física', 'Moral'] },
  { code: 'D01', label: 'D01 - Honorarios médicos, dentales y gastos hospitalarios', appliesTo: ['Física'] },
  { code: 'D04', label: 'D04 - Donativos', appliesTo: ['Física'] },
  { code: 'D10', label: 'D10 - Pagos por servicios educativos (colegiaturas)', appliesTo: ['Física'] },
  { code: 'S01', label: 'S01 - Sin efectos fiscales', appliesTo: ['Física', 'Moral'] },
  { code: 'CP01', label: 'CP01 - Pagos', appliesTo: ['Física', 'Moral'] },
];

export interface FiscalValidationResult {
  isValidForCfdi: boolean;
  estadoRegistro: ClientFiscalStatus;
  rfcValid: boolean;
  rfcTypeDetected: 'Física' | 'Moral' | 'Genérico' | 'Inválido';
  regimenCompatible: boolean;
  usoCfdiCompatible: boolean;
  postalCodeValid: boolean;
  capturedFields: string[];
  pendingFields: string[];
  verifiedChecks: string[];
  errors: string[];
  warnings: string[];
}

export function extractCodePrefix(value?: string): string {
  if (!value) return '';
  const match = value.trim().match(/^([A-Z0-9]{2,4})\b/i);
  return match ? match[1].toUpperCase() : value.trim().toUpperCase();
}

export function validateRfcFormat(
  rfcRaw?: string
): { valid: boolean; type: 'Física' | 'Moral' | 'Genérico' | 'Inválido' } {
  const rfc = (rfcRaw || '').trim().toUpperCase();
  if (!rfc) return { valid: false, type: 'Inválido' };
  if (rfc === 'XAXX010101000' || rfc === 'XEXX010101000') {
    return { valid: true, type: 'Genérico' };
  }
  if (/^[A-ZÑ&]{3}\d{6}[A-Z0-9]{3}$/.test(rfc)) {
    return { valid: true, type: 'Moral' };
  }
  if (/^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/.test(rfc)) {
    return { valid: true, type: 'Física' };
  }
  return { valid: false, type: 'Inválido' };
}

export function validateClientFiscalData(
  client: Partial<ClientRecord> & { esReceptorFiscal?: boolean }
): FiscalValidationResult {
  const tipoPersona: 'Física' | 'Moral' = client.tipoPersona === 'Moral' ? 'Moral' : 'Física';
  const rfc = (client.rfc || '').trim().toUpperCase();
  const cpFiscal = (client.codigoPostalFiscal || client.codigoPostal || '').trim();
  const regimenCode = extractCodePrefix(client.regimenFiscal);
  const usoCode = extractCodePrefix(client.usoCfdiHabitual);
  const nombre = (client.nombreRazonSocial || '').trim();

  const rfcCheck = validateRfcFormat(rfc);
  const postalCodeValid = /^\d{5}$/.test(cpFiscal);

  const regimenEntry = SAT_REGIMENES_FISCALES.find((r) => r.code === regimenCode);
  const regimenCompatible = regimenEntry
    ? regimenEntry.appliesTo.includes(tipoPersona)
    : Boolean(regimenCode);

  const usoEntry = SAT_USOS_CFDI.find((u) => u.code === usoCode);
  const usoCfdiCompatible = !usoCode
    ? true
    : usoEntry
    ? usoEntry.appliesTo.includes(tipoPersona)
    : true;

  const capturedFields: string[] = [];
  const pendingFields: string[] = [];
  const verifiedChecks: string[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  if (nombre) capturedFields.push('Nombre o razón social');
  else pendingFields.push('Nombre o razón social');

  if (rfc) {
    capturedFields.push('RFC');
    if (!rfcCheck.valid) {
      errors.push('El formato del RFC no cumple con el patrón oficial del SAT (12 caracteres Moral / 13 Física).');
    } else if (rfcCheck.type === 'Genérico') {
      warnings.push('RFC genérico detectado (operación público en general o residente extranjero).');
      verifiedChecks.push('Formato RFC genérico válido');
    } else if (rfcCheck.type !== tipoPersona) {
      errors.push(
        `El RFC corresponde a Persona ${rfcCheck.type}, pero el registro está marcado como Persona ${tipoPersona}.`
      );
    } else {
      verifiedChecks.push(`Estructura RFC válida (${rfc.length} caracteres · Persona ${rfcCheck.type})`);
    }
  } else {
    pendingFields.push('RFC');
  }

  if (regimenCode) {
    capturedFields.push('Régimen fiscal');
    if (regimenEntry && !regimenEntry.appliesTo.includes(tipoPersona)) {
      errors.push(
        `El régimen ${regimenEntry.code} no aplica para Persona ${tipoPersona} según el catálogo SAT CFDI 4.0.`
      );
    } else if (regimenEntry) {
      verifiedChecks.push(`Régimen fiscal ${regimenEntry.code} compatible con Persona ${tipoPersona}`);
    }
  } else {
    pendingFields.push('Régimen fiscal');
  }

  if (cpFiscal) {
    capturedFields.push('Código postal fiscal');
    if (!postalCodeValid) {
      errors.push('El código postal fiscal debe contener exactamente 5 dígitos numéricos.');
    } else {
      verifiedChecks.push('Código postal fiscal de 5 dígitos válido');
    }
  } else {
    pendingFields.push('Código postal fiscal');
  }

  if (usoCode) {
    capturedFields.push('Uso de CFDI habitual');
    if (usoEntry && !usoEntry.appliesTo.includes(tipoPersona)) {
      errors.push(`El uso de CFDI ${usoEntry.code} solo aplica para Persona Física.`);
    } else if (usoEntry) {
      verifiedChecks.push(`Uso de CFDI ${usoEntry.code} compatible`);
    }
  }

  if (client.correoFacturacion || client.correo) {
    capturedFields.push('Correo de contacto / facturación');
  }

  const hasAnyFiscal = Boolean(rfc || regimenCode || cpFiscal);
  const isValidForCfdi =
    Boolean(nombre) &&
    rfcCheck.valid &&
    (rfcCheck.type === 'Genérico' || rfcCheck.type === tipoPersona) &&
    Boolean(regimenCode) &&
    regimenCompatible &&
    postalCodeValid &&
    usoCfdiCompatible &&
    errors.length === 0;

  let estadoRegistro: ClientFiscalStatus = 'Contacto comercial';
  if (isValidForCfdi) {
    estadoRegistro = 'Receptor fiscal completo';
  } else if (hasAnyFiscal || client.esReceptorFiscal) {
    estadoRegistro = 'Receptor fiscal incompleto';
  }

  return {
    isValidForCfdi,
    estadoRegistro,
    rfcValid: rfcCheck.valid,
    rfcTypeDetected: rfcCheck.type,
    regimenCompatible,
    usoCfdiCompatible,
    postalCodeValid,
    capturedFields,
    pendingFields,
    verifiedChecks,
    errors,
    warnings,
  };
}

/**
 * Escapes CSV cells against spreadsheet formula injection (=, +, -, @, tab, CR)
 */
export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
