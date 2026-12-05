import type {
  AdnAnswerRecord,
  AdnAssessment,
  AdnResult,
  RegimeSuggestion,
} from '../../types/portal.ts';
import {
  SAT_REGIMES_CATALOG,
  RESICO_INGRESO_LIMITE_ANUAL,
  getRegimeByClave,
  getRegimesByTipo,
} from './regimesCatalog.ts';

export interface AdnRuleInputs {
  personalidad: string;
  incomeSources: string[];
  mainActivity: string;
  paymentMethod: string;
  onlineSales: string;
  incomeRange: string;
  esSocio: string;
  otrosIngresosAdicionales: string;
  inscritoSat: string;
  tieneConstancia: string;
}

export interface RuleEvaluation {
  regime: string;
  score: number; // 0-1, cuánto cumple los requisitos
  reasons: string[];
  conditions: string[];
  exclusions: string[];
  legalBasis: string[];
}

export class FiscalRulesEngine {
  private inputs: AdnRuleInputs;

  constructor(answers: Record<string, unknown>) {
    this.inputs = {
      personalidad: String(answers['A1'] ?? ''),
      incomeSources: Array.isArray(answers['B2'])
        ? (answers['B2'] as string[])
        : answers['B2']
        ? [String(answers['B2'])]
        : [],
      mainActivity: String(answers['B3'] ?? ''),
      paymentMethod: String(answers['C4'] ?? ''),
      onlineSales: String(answers['D5'] ?? ''),
      incomeRange: String(answers['D6'] ?? ''),
      esSocio: String(answers['E7'] ?? ''),
      otrosIngresosAdicionales: String(answers['E8'] ?? ''),
      inscritoSat: String(answers['E9'] ?? ''),
      tieneConstancia: String(answers['E10'] ?? ''),
    };
  }

  /** Evalúa todas las reglas y devuelve sugerencias de regímenes ordenadas por relevancia. */
  evaluate(): RegimeSuggestion[] {
    const evaluations: RuleEvaluation[] = [];

    // 1. Sueldos y salarios (605)
    evaluations.push(this.ruleSueldos());

    // 2. Arrendamiento (606)
    evaluations.push(this.ruleArrendamiento());

    // 3. Actividades empresariales y profesionales (612)
    evaluations.push(this.ruleActividadesEmpresariales());

    // 4. Plataformas tecnológicas (625)
    evaluations.push(this.rulePlataformas());

    // 5. RESICO (626) - con revisión específica de requisitos y exclusiones
    evaluations.push(this.ruleResico());

    // 6. Persona moral general (601)
    evaluations.push(this.rulePersonaMoralGeneral());

    // 7. RESICO Personas Morales (621)
    evaluations.push(this.ruleResicoPersonaMoral());

    // 8. Otros regímenes según actividad (agropecuario, bienes, dividendos, intereses, otros)
    evaluations.push(this.ruleAgropecuario());
    evaluations.push(this.ruleBienes());
    evaluations.push(this.ruleDividendos());
    evaluations.push(this.ruleIntereses());
    evaluations.push(this.ruleOtros());

    // Filtrar solo los que tienen score > 0 y ordenar por score descendente
    const sugerencias = evaluations
      .filter((e) => e.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((e) => {
        const cat = getRegimeByClave(e.regime);
        return {
          clave: e.regime,
          descripcion: cat?.descripcion || e.regime,
          tipo: cat?.tipoContribuyente || 'persona_fisica',
          motivo: e.reasons.join('; '),
          condiciones: e.conditions,
          esRecomendado: e.score >= 0.7,
        };
      });

    // Si no hay ninguna sugerencia con fuerza, devolver una genérica
    if (sugerencias.length === 0) {
      return [
        {
          clave: '624',
          descripcion: 'Demás Ingresos',
          tipo: 'persona_fisica',
          motivo: 'No se pudo determinar un régimen específico con las respuestas dadas.',
          condiciones: ['Requiere revisión con el contador'],
          esRecomendado: false,
        },
      ];
    }

    return sugerencias;
  }

  /* ------------------------------------------------------------------ */
  /* Reglas individuales                                                */
  /* ------------------------------------------------------------------ */

  private ruleSueldos(): RuleEvaluation {
    const reasons: string[] = [];
    const conditions: string[] = [];
    const exclusions: string[] = [];
    let score = 0;

    const esAsalariado = this.inputs.personalidad === 'asalariado';
    const tieneSueldo = this.inputs.incomeSources.includes('sueldo');

    if (esAsalariado || (tieneSueldo && this.inputs.incomeSources.length === 1)) {
      score = 0.95;
      reasons.push('El contribuyente percibe exclusivamente sueldos o asimilados.');
      conditions.push('Verificar que no haya otras actividades empresariales no registradas.');
    } else if (tieneSueldo && this.inputs.incomeSources.length > 1) {
      score = 0.3;
      reasons.push('Recibe sueldos, pero también tiene otras fuentes de ingresos.');
      conditions.push('Combinar con el régimen correspondiente a las otras actividades.');
    }

    return {
      regime: '605',
      score,
      reasons,
      conditions,
      exclusions,
      legalBasis: ['Ley del ISR, Cap. I, Tít. II (Sueldos y asimilados)'],
    };
  }

  private ruleArrendamiento(): RuleEvaluation {
    const reasons: string[] = [];
    const conditions: string[] = [];
    let score = 0;

    const tieneRenta = this.inputs.incomeSources.includes('renta');
    const actividadArrendo = this.inputs.mainActivity === 'arrendamiento';

    if (tieneRenta || actividadArrendo) {
      score = 0.85;
      reasons.push('Identifica ingresos por arrendamiento de bienes inmuebles.');
      conditions.push('Verificar si el arrendamiento es de bienes muebles o inmuebles (régimen distinto).');
      conditions.push('Comprobar RFC de arrendatarios y CFDI emitidos.');
    }

    return {
      regime: '606',
      score,
      reasons,
      conditions,
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. IV, Tít. II (Arrendamiento)'],
    };
  }

  private ruleActividadesEmpresariales(): RuleEvaluation {
    const reasons: string[] = [];
    const conditions: string[] = [];
    let score = 0;

    const esNegocioPropio =
      this.inputs.personalidad === 'persona_fisica' ||
      this.inputs.personalidad === 'varias_actividades';
    const tieneActividadNegocio =
      this.inputs.incomeSources.includes('venta_productos') ||
      this.inputs.incomeSources.includes('servicios_profesionales') ||
      this.inputs.incomeSources.includes('servicios_independientes');
    const actividadNegocio =
      ['comercio', 'servicios_profesionales', 'servicios_tecnicos', 'industria_manufactura', 'construccion', 'transporte'].includes(
        this.inputs.mainActivity,
      );

    if (esNegocioPropio && tieneActividadNegocio) {
      score = 0.8;
      reasons.push('Persona física con actividad empresarial o profesional propia.');
      conditions.push('Llevar contabilidad o sistema simplificado según el régimen.');
      conditions.push('Emitir CFDI por los ingresos obtenidos.');
    }

    return {
      regime: '612',
      score,
      reasons,
      conditions,
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. II y III, Tít. II (Actividades empresariales y profesionales)'],
    };
  }

  private rulePlataformas(): RuleEvaluation {
    const reasons: string[] = [];
    const conditions: string[] = [];
    let score = 0;

    const usaPlataformas =
      this.inputs.incomeSources.includes('plataformas_digitales') ||
      this.inputs.onlineSales === 'plataformas';

    if (usaPlataformas) {
      score = 0.75;
      reasons.push('Obtiene ingresos mediante plataformas tecnológicas.');
      conditions.push('Las plataformas pueden retener ISR e IVA; verificar acuses.');
      conditions.push('Declara ingresos aun cuando la plataforma no emita CFDI a su nombre.');
    }

    return {
      regime: '625',
      score,
      reasons,
      conditions,
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. II Ter, Tít. II (Plataformas tecnológicas)'],
    };
  }

  private ruleResico(): RuleEvaluation {
    const reasons: string[] = [];
    const conditions: string[] = [];
    const exclusions: string[] = [];
    let score = 0;

    const esPF =
      this.inputs.personalidad === 'persona_fisica' ||
      this.inputs.personalidad === 'varias_actividades';
    const ingresosBajos =
      this.inputs.incomeRange === 'menos_300k' ||
      this.inputs.incomeRange === 'de_300k_a_600k' ||
      this.inputs.incomeRange === 'de_600k_a_1m' ||
      this.inputs.incomeRange === 'de_1m_a_2m' ||
      this.inputs.incomeRange === 'de_2m_a_3_5m';
    const esSocioNegativo = this.inputs.esSocio === 'si';
    const tieneSueldoOtroPatron =
      this.inputs.incomeSources.includes('sueldo') &&
      this.inputs.paymentMethod === 'empresa_contratante';

    // Requisito: persona física con actividad empresarial/profesional
    const tieneActividadPermitida =
      SAT_REGIMES_CATALOG.find((r) => r.clave === '626')?.actividadesPermitidas?.includes(
        this.inputs.mainActivity,
      ) ?? false;

    if (!esPF) {
      // No aplica RESICO PF a personas morales directamente (tiene su propio régimen 621)
      return { regime: '626', score: 0, reasons: [], conditions: [], exclusions: ['No es persona física'], legalBasis: ['LISR art. 113-E'] };
    }

    // Exclusión: ingresos superiores al límite
    if (this.inputs.incomeRange === 'mas_3_5m' || this.inputs.incomeRange === 'no_se') {
      exclusions.push(`Ingresos anuales podrían exceder $${RESICO_INGRESO_LIMITE_ANUAL.toLocaleString()}.`);
    }

    // Exclusión: sueldos de otro patrón (para RESICO PF no debe tener asimilados de otro empleador como actividad principal)
    if (tieneSueldoOtroPatron) {
      exclusions.push('Recibe sueldos de otro patrón; RESICO PF es para actividades empresariales/propias.');
    }

    // Exclusión: socio de sociedad (restricción legal)
    if (esSocioNegativo) {
      exclusions.push('Es socio o accionista de una empresa; revisar compatibilidad con RESICO.');
    }

    // Ingresos no conocidos
    if (this.inputs.incomeRange === 'no_se') {
      score = 0.35;
      reasons.push('Posible candidato a RESICO, pero se desconoce el nivel de ingresos.');
      conditions.push('Confirmar que ingresos anuales no excedan $3,500,000.');
    } else if (esPF && tieneActividadPermitida && ingresosBajos && !esSocioNegativo && !tieneSueldoOtroPatron) {
      score = 0.9;
      reasons.push('Cumple perfil RESICO: persona física, actividad permitida, ingresos dentro del límite.');
      conditions.push(`Ingresos anuales no deben exceder $${RESICO_INGRESO_LIMITE_ANUAL.toLocaleString()}.`);
      conditions.push('No tener ingresos por sueldos de otro patrón como actividad principal.');
      conditions.push('Llevar contabilidad simplificada (miscelánea fiscal).');
    } else if (esPF && tieneActividadPermitida) {
      score = 0.5;
      reasons.push('Actividad compatible con RESICO, pero hay condiciones que verificar.');
      conditions.push('Verificar límite de ingresos y exclusiones aplicables.');
    }

    return {
      regime: '626',
      score,
      reasons,
      conditions,
      exclusions,
      legalBasis: ['Ley del ISR, art. 113-E (Régimen Simplificado de Confianza)'],
    };
  }

  private rulePersonaMoralGeneral(): RuleEvaluation {
    const reasons: string[] = [];
    const conditions: string[] = [];
    let score = 0;

    if (this.inputs.personalidad === 'persona_moral') {
      score = 0.9;
      reasons.push('Persona moral constituida legalmente.');
      conditions.push('Régimen general aplica salvo que cumpla RESICO PM.');
    }

    return {
      regime: '601',
      score,
      reasons,
      conditions,
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. V, Tít. II (Personas morales)'],
    };
  }

  private ruleResicoPersonaMoral(): RuleEvaluation {
    const reasons: string[] = [];
    const conditions: string[] = [];
    let score = 0;

    if (this.inputs.personalidad === 'persona_moral' && this.inputs.incomeRange !== 'mas_3_5m') {
      score = 0.6;
      reasons.push('Persona moral que podría calificar a RESICO PM.');
      conditions.push('Verificar que cumpla requisitos del art. 113-E para personas morales.');
      conditions.push(`Ingresos anuales no excedan $${RESICO_INGRESO_LIMITE_ANUAL.toLocaleString()}.`);
    }

    return {
      regime: '621',
      score,
      reasons,
      conditions,
      exclusions: ['Ingresos superiores al límite anual'],
      legalBasis: ['Ley del ISR, art. 113-E (RESICO Personas Morales)'],
    };
  }

  private ruleAgropecuario(): RuleEvaluation {
    const reasons: string[] = [];
    let score = 0;

    if (
      this.inputs.incomeSources.includes('agropecuario') ||
      this.inputs.mainActivity === 'agricultura_ganaderia'
    ) {
      score = 0.8;
      reasons.push('Actividad agrícola, ganadera, silvícola o pesquera identificada.');
    }

    return {
      regime: '610',
      score,
      reasons,
      conditions: ['Disposiciones especiales del ISR para actividades primarias.'],
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. VIII, Tít. II'],
    };
  }

  private ruleBienes(): RuleEvaluation {
    const reasons: string[] = [];
    let score = 0;

    if (this.inputs.mainActivity === 'industria_manufactura' || this.inputs.incomeSources.includes('venta_productos')) {
      score = 0.4;
      reasons.push('Posible enajenación o adquisición de bienes.');
    }

    return {
      regime: '615',
      score,
      reasons,
      conditions: ['Verificar si la actividad principal es enajenación de bienes.'],
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. VII, Tít. II'],
    };
  }

  private ruleDividendos(): RuleEvaluation {
    const reasons: string[] = [];
    let score = 0;

    if (this.inputs.incomeSources.includes('dividendos') || this.inputs.esSocio === 'si') {
      score = 0.5;
      reasons.push('Recibe dividendos o participaciones como socio.');
    }

    return {
      regime: '620',
      score,
      reasons,
      conditions: ['Dividendos de sociedades están sujetos a ISR diferente.'],
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. X, Tít. II'],
    };
  }

  private ruleIntereses(): RuleEvaluation {
    const reasons: string[] = [];
    let score = 0;

    if (this.inputs.incomeSources.includes('intereses_inversiones')) {
      score = 0.6;
      reasons.push('Obtiene intereses bancarios o de inversiones.');
    }

    return {
      regime: '622',
      score,
      reasons,
      conditions: ['Los intereses pueden estar sujetos a retenciones.'],
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. IX, Tít. II'],
    };
  }

  private ruleOtros(): RuleEvaluation {
    const reasons: string[] = [];
    let score = 0;

    const tieneOtros =
      this.inputs.incomeSources.includes('otros') ||
      this.inputs.incomeSources.includes('ninguno') ||
      this.inputs.incomeRange === 'no_se';

    if (tieneOtros) {
      score = 0.2;
      reasons.push('Existen ingresos no clasificados o desconocidos.');
    }

    return {
      regime: '624',
      score,
      reasons,
      conditions: ['Requiere revisión detallada con el contador.'],
      exclusions: [],
      legalBasis: ['Ley del ISR, Cap. XI, Tít. II'],
    };
  }

  /* ------------------------------------------------------------------ */
  /* Resultado del ADN Fiscal                                           */
  /* ------------------------------------------------------------------ */

  buildResult(assessmentId: string, companyId: string): AdnResult {
    const sugerencias = this.evaluate();
    const principal = sugerencias[0];

    const activityProfile = this.buildActivityProfile();
    const reasons = this.buildReasons(sugerencias);
    const conditions = this.buildConditions(sugerencias);
    const incompatibilities = this.buildIncompatibilities();
    const legalBasis = this.buildLegalBasis(sugerencias);
    const topScore = sugerencias.length > 0 ? (sugerencias[0].esRecomendado ? 0.85 : 0.55) : 0;
    const certaintyLevel = this.buildCertaintyLevel(topScore);
    const status = this.buildStatus(certaintyLevel, incompatibilities.length);

    const normativeDate = '2026-12-05'; // fecha de vigencia de la información normativa (actualizable)

    const advisoryWarning =
      'Este resultado es una orientación educativa. No modifica tu inscripción ante el SAT, ' +
      'no sustituye tu Constancia de Situación Fiscal y no representa una resolución de la autoridad. ' +
      'Antes de realizar cambios en tu régimen fiscal, valida tu situación con tu contador y la Constancia de Situación Fiscal.';

    return {
      id: `adn_result_${Date.now()}`,
      assessmentId,
      companyId,
      activityProfile,
      suggestedRegimes: sugerencias,
      reasons,
      conditionsToVerify: conditions,
      incompatibilities,
      legalBasis,
      certaintyLevel,
      status,
      generatedAt: new Date().toISOString(),
      normativeDate,
      advisoryWarning,
    };
  }

  private buildActivityProfile(): string {
    const p = this.inputs.personalidad;
    const act = this.inputs.mainActivity;
    const fuentes = this.inputs.incomeSources.join(', ');

    if (p === 'asalariado') return 'Asalariado / persona física con ingresos por sueldo.';
    if (p === 'persona_moral') return `Persona moral con actividad principal: ${act}.`;
    if (p === 'persona_fisica') return `Persona física con actividad: ${act}. Fuentes: ${fuentes}.`;
    if (p === 'varias_actividades') return 'Persona física con varias actividades económicas.';
    return 'Perfil no determinado con las respuestas actuales.';
  }

  private buildReasons(sugerencias: RegimeSuggestion[]): string[] {
    const reasons: string[] = [];
    for (const s of sugerencias.slice(0, 3)) {
      if (s.motivo) reasons.push(`${s.descripcion}: ${s.motivo}`);
    }
    if (reasons.length === 0) {
      reasons.push('No se encontró un régimen claramente aplicable con las respuestas proporcionadas.');
    }
    return reasons;
  }

  private buildConditions(sugerencias: RegimeSuggestion[]): string[] {
    const conditions: string[] = [];
    for (const s of sugerencias.slice(0, 3)) {
      for (const c of s.condiciones) {
        if (!conditions.includes(c)) conditions.push(c);
      }
    }
    return conditions;
  }

  private buildIncompatibilities(): string[] {
    const inc: string[] = [];
    const { esSocio, incomeRange, incomeSources, personalidad } = this.inputs;

    if (esSocio === 'si') {
      inc.push('Es socio o accionista de una empresa: puede limitar la elegibilidad a algunos regímenes simplificados.');
    }
    if (incomeRange === 'mas_3_5m') {
      inc.push('Ingresos declarados superiores a $3,500,000 anuales: no califica para RESICO (persona física).');
    }
    if (incomeSources.includes('sueldo') && personalidad === 'persona_fisica') {
      inc.push('Tiene sueldos de otro patrón: RESICO PF no es compatible con asimilados de otro empleador como actividad principal.');
    }
    return inc;
  }

  private buildLegalBasis(sugerencias: RegimeSuggestion[]): string[] {
    const basis: string[] = [];
    for (const s of sugerencias.slice(0, 3)) {
      if (s.condiciones.length > 0) {
        // Las condiciones ya llevan la base en algunas, pero aquí agregamos la legal
      }
    }
    // Agregar base legal de cada régimen sugerido
    for (const s of sugerencias) {
      const cat = getRegimeByClave(s.clave);
      if (cat && cat.fundamentoLegal && !basis.includes(cat.fundamentoLegal)) {
        basis.push(`${cat.descripcion}: ${cat.fundamentoLegal}`);
      }
    }
    return basis;
  }

  private buildCertaintyLevel(score: number): 'alto' | 'medio' | 'bajo' | 'indeterminado' {
    if (score >= 0.85) return 'alto';
    if (score >= 0.6) return 'medio';
    if (score >= 0.35) return 'bajo';
    return 'indeterminado';
  }

  private buildStatus(
    certainty: 'alto' | 'medio' | 'bajo' | 'indeterminado',
    incompatibilities: number,
  ): AdnResult['status'] {
    if (incompatibilities > 0) return 'posible_incompatibilidad';
    if (certainty === 'alto') return 'perfil_compatible_preliminar';
    if (certainty === 'medio') return 'requiere_informacion_adicional';
    if (certainty === 'bajo') return 'revision_obligatoria_contador';
    return 'no_es_posible_determinar';
  }
}
