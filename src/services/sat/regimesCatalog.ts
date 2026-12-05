import type { FiscalRegimeCatalog } from '../../types/portal.ts';

/**
 * Límite de ingresos anuales para RESICO (personas físicas), art. 113-E LISR.
 * Configurado como dato normativo actualizable en un solo lugar.
 */
export const RESICO_INGRESO_LIMITE_ANUAL = 3500000;

export const SAT_REGIMES_CATALOG: FiscalRegimeCatalog[] = [
  {
    clave: '605',
    descripcion: 'Sueldos y Salarios e Ingresos Asimilados a Salarios',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_con_sueldo'],
    fundamentoLegal: 'Ley del ISR, Cap. I, Tít. II',
    vigente: true,
  },
  {
    clave: '606',
    descripcion: 'Arrendamiento',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_con_rentas'],
    fundamentoLegal: 'Ley del ISR, Cap. IV, Tít. II',
    vigente: true,
  },
  {
    clave: '612',
    descripcion: 'Personas Físicas con Actividades Empresariales y Profesionales',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_con_negocio_propio'],
    fundamentoLegal: 'Ley del ISR, Cap. II y III, Tít. II',
    vigente: true,
  },
  {
    clave: '625',
    descripcion: 'Actividades Empresariales con Ingresos a través de Plataformas Tecnológicas',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_con_plataformas_digitales'],
    fundamentoLegal: 'Ley del ISR, Cap. II Ter, Tít. II',
    vigente: true,
  },
  {
    clave: '626',
    descripcion: 'Régimen Simplificado de Confianza (RESICO)',
    tipoContribuyente: 'ambos',
    aplicabilidad: ['personas_fisicas_resico', 'personas_morales_resico'],
    limiteIngresosAnuales: RESICO_INGRESO_LIMITE_ANUAL,
    actividadesPermitidas: [
      'comercio',
      'servicios_profesionales',
      'servicios_tecnicos',
      'industria_manufactura',
      'construccion',
      'transporte',
      'agricultura_ganaderia',
      'arrendamiento',
      'plataformas_digitales',
    ],
    exclusiones: [
      'ingresos_por_sueldos_de_otro_patron_resico_pf',
      'socios_de_sociedades_no_resico',
      'ingresos_superiores_al_limite_anual',
    ],
    fundamentoLegal: 'Ley del ISR, art. 113-E',
    vigente: true,
  },
  {
    clave: '601',
    descripcion: 'General de Ley Personas Morales',
    tipoContribuyente: 'persona_moral',
    aplicabilidad: ['personas_morales_general'],
    fundamentoLegal: 'Ley del ISR, Cap. V, Tít. II',
    vigente: true,
  },
  {
    clave: '621',
    descripcion: 'Régimen Simplificado de Confianza de Personas Morales',
    tipoContribuyente: 'persona_moral',
    aplicabilidad: ['personas_morales_resico'],
    limiteIngresosAnuales: RESICO_INGRESO_LIMITE_ANUAL,
    fundamentoLegal: 'Ley del ISR, art. 113-E',
    vigente: true,
  },
  {
    clave: '629',
    descripcion: 'Personas Morales con Fines No Lucrativos',
    tipoContribuyente: 'persona_moral',
    aplicabilidad: ['personas_morales_no_lucrativos'],
    fundamentoLegal: 'Ley del ISR, Cap. VI, Tít. II',
    vigente: true,
  },
  {
    clave: '610',
    descripcion: 'Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_agropecuario'],
    fundamentoLegal: 'Ley del ISR, Cap. VIII, Tít. II',
    vigente: true,
  },
  {
    clave: '615',
    descripcion: 'Enajenación o Adquisición de Bienes',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_bienes'],
    fundamentoLegal: 'Ley del ISR, Cap. VII, Tít. II',
    vigente: true,
  },
  {
    clave: '620',
    descripcion: 'Obtención de Dividendos y Participaciones',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_dividendos'],
    fundamentoLegal: 'Ley del ISR, Cap. X, Tít. II',
    vigente: true,
  },
  {
    clave: '622',
    descripcion: 'Intereses',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_intereses'],
    fundamentoLegal: 'Ley del ISR, Cap. IX, Tít. II',
    vigente: true,
  },
  {
    clave: '624',
    descripcion: 'Demás Ingresos',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_otros_ingresos'],
    fundamentoLegal: 'Ley del ISR, Cap. XI, Tít. II',
    vigente: true,
  },
  {
    clave: '627',
    descripcion: 'Premios',
    tipoContribuyente: 'persona_fisica',
    aplicabilidad: ['personas_fisicas_premios'],
    fundamentoLegal: 'Ley del ISR, Cap. XI, Tít. II',
    vigente: true,
  },
];

export function getRegimeByClave(clave: string): FiscalRegimeCatalog | undefined {
  return SAT_REGIMES_CATALOG.find((r) => r.clave === clave);
}

export function getRegimesByTipo(tipo: 'persona_fisica' | 'persona_moral'): FiscalRegimeCatalog[] {
  return SAT_REGIMES_CATALOG.filter(
    (r) => r.tipoContribuyente === tipo || r.tipoContribuyente === 'ambos',
  );
}

