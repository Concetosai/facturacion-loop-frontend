import type { AdnQuestion } from '../../types/portal.ts';

/**
 * Cuestionario ADN Fiscal — preguntas adaptativas de opción múltiple.
 * El motor muestra una pregunta a la vez y salta bloques según las respuestas.
 * No obliga a contestar preguntas que no aplican.
 */

export const ADN_QUESTIONS: AdnQuestion[] = [
  /* =====================================================================
     BLOQUE A — PERSONALIDAD JURÍDICA
     ===================================================================== */
  {
    id: 'A1',
    block: 'A',
    blockLabel: 'Tu situación jurídica',
    question: '¿Cómo realizas tus actividades económicas?',
    type: 'single',
    required: true,
    options: [
      {
        id: 'A1_op1',
        label: 'Soy una persona y trabajo por mi cuenta',
        value: 'persona_fisica',
        description: 'Persona física con actividad empresarial o profesional propia.',
        example: 'Consultor, médico, artesano, comerciante individual.',
      },
      {
        id: 'A1_op2',
        label: 'Tengo un negocio a mi nombre',
        value: 'persona_fisica',
        description: 'Negocio individual sin constituir como sociedad.',
        example: 'Tienda, taller, restaurante propio.',
      },
      {
        id: 'A1_op3',
        label: 'Tengo una empresa constituida legalmente',
        value: 'persona_moral',
        description: 'Sociedad constituida ante notario y SAT.',
        example: 'S.A. de C.V., S. de R.L.',
      },
      {
        id: 'A1_op4',
        label: 'Trabajo para una empresa y recibo nómina',
        value: 'asalariado',
        description: 'Recibe sueldo de un patrón.',
        example: 'Empleado administrativo, operativo, etc.',
      },
      {
        id: 'A1_op5',
        label: 'Tengo varias actividades o no estoy seguro',
        value: 'varias_actividades',
        description: 'Combina sueldo, negocio propio, rentas u otras fuentes.',
      },
    ],
  },

  /* =====================================================================
     BLOQUE B — FUENTES DE INGRESOS
     ===================================================================== */
  {
    id: 'B2',
    block: 'B',
    blockLabel: 'De dónde recibes dinero',
    question: '¿De dónde recibes dinero actualmente?',
    type: 'multiple',
    required: true,
    options: [
      { id: 'B2_op1', label: 'Sueldo o nómina', value: 'sueldo', example: 'Pago quincenal de un patrón.' },
      { id: 'B2_op2', label: 'Venta de productos', value: 'venta_productos', example: 'Tienda, e-commerce local.' },
      { id: 'B2_op3', label: 'Prestación de servicios profesionales', value: 'servicios_profesionales', example: 'Contador, abogado, diseñador.' },
      { id: 'B2_op4', label: 'Servicios independientes', value: 'servicios_independientes', example: 'Mecánico, plomero, tutor particular.' },
      { id: 'B2_op5', label: 'Renta de casas, departamentos, terrenos o locales', value: 'renta', example: 'Renta de un local comercial o departamento.' },
      { id: 'B2_op6', label: 'Ventas mediante plataformas digitales', value: 'plataformas_digitales', example: 'Mercado Libre, Amazon, Uber, Didi, Rappi.' },
      { id: 'B2_op7', label: 'Actividades agrícolas, ganaderas, pesqueras o silvícolas', value: 'agropecuario', example: 'Cultivo, cría de ganado, pesca.' },
      { id: 'B2_op8', label: 'Intereses bancarios o inversiones', value: 'intereses_inversiones', example: 'Rendimientos de cuentas de inversión.' },
      { id: 'B2_op9', label: 'Dividendos', value: 'dividendos', example: 'Utilidades repartidas por una sociedad.' },
      { id: 'B2_op10', label: 'Otros ingresos', value: 'otros', example: 'Donaciones, premios, liquidaciones.' },
      { id: 'B2_op11', label: 'No recibo ingresos actualmente', value: 'ninguno', example: 'Sin actividad productiva en el momento.' },
    ],
  },
  {
    id: 'B3',
    block: 'B',
    blockLabel: 'Actividad principal',
    question: '¿Cuál es tu actividad principal?',
    type: 'single',
    required: true,
    showWhen: (answers) => {
      const p = answers['A1'];
      return p === 'persona_fisica' || p === 'varias_actividades' || p === 'persona_moral';
    },
    options: [
      { id: 'B3_op1', label: 'Comercio', value: 'comercio', example: 'Venta de mercancía al público.' },
      { id: 'B3_op2', label: 'Servicios profesionales', value: 'servicios_profesionales', example: 'Contaduría, abogacía, arquitectura.' },
      { id: 'B3_op3', label: 'Servicios técnicos y oficios', value: 'servicios_tecnicos', example: 'Mecánica, electricidad, construcción ligera.' },
      { id: 'B3_op4', label: 'Industria y manufactura', value: 'industria_manufactura', example: 'Fabricación de productos.' },
      { id: 'B3_op5', label: 'Construcción', value: 'construccion', example: 'Obra civil, edificación.' },
      { id: 'B3_op6', label: 'Transporte', value: 'transporte', example: 'Transporte de carga o pasajeros.' },
      { id: 'B3_op7', label: 'Agricultura y ganadería', value: 'agricultura_ganaderia', example: 'Cultivos, cría de animales.' },
      { id: 'B3_op8', label: 'Arrendamiento', value: 'arrendamiento', example: 'Renta de inmuebles.' },
      { id: 'B3_op9', label: 'Plataformas digitales', value: 'plataformas_digitales', example: 'Ventas o servicios por apps/web.' },
      { id: 'B3_op10', label: 'Otra actividad', value: 'otra', example: 'Actividad no listada.' },
    ],
  },

  /* =====================================================================
     BLOQUE C — SITUACIÓN DEL NEGOCIO
     ===================================================================== */
  {
    id: 'C4',
    block: 'C',
    blockLabel: 'Cómo te pagan',
    question: '¿Tus clientes te pagan directamente?',
    type: 'single',
    required: true,
    showWhen: (answers) => {
      const p = answers['A1'];
      return p === 'persona_fisica' || p === 'varias_actividades';
    },
    options: [
      { id: 'C4_op1', label: 'Sí, normalmente', value: 'directo_cliente', example: 'El cliente te paga a ti directamente.' },
      { id: 'C4_op2', label: 'No, recibo pagos de una empresa que me contrata', value: 'empresa_contratante', example: 'Soporte técnico para una empresa.' },
      { id: 'C4_op3', label: 'Recibo pagos mediante una plataforma', value: 'plataforma', example: 'Uber, Didi, Mercado Libre.' },
      { id: 'C4_op4', label: 'Tengo varias formas de recibir ingresos', value: 'varias', example: 'Mix de clientes directos y plataformas.' },
    ],
  },
  {
    id: 'D5',
    block: 'C',
    blockLabel: 'Ventas por internet',
    question: '¿Vendes productos o servicios por internet o aplicaciones?',
    type: 'single',
    required: true,
    showWhen: (answers) => {
      const p = answers['A1'];
      return p === 'persona_fisica' || p === 'varias_actividades';
    },
    options: [
      { id: 'D5_op1', label: 'Sí, mediante plataformas digitales', value: 'plataformas', example: 'Marketplace, apps de entrega.' },
      { id: 'D5_op2', label: 'Sí, mediante mi propia página o redes sociales', value: 'propia_web_redes', example: 'Tienda propia, Facebook, Instagram.' },
      { id: 'D5_op3', label: 'No', value: 'no', example: 'Ventas presenciales únicamente.' },
      { id: 'D5_op4', label: 'No estoy seguro de cómo se considera fiscalmente', value: 'no_seguro', example: '' },
    ],
  },

  /* =====================================================================
     BLOQUE D — INGRESOS
     ===================================================================== */
  {
    id: 'D6',
    block: 'D',
    blockLabel: 'Ingresos anuales estimados',
    question: '¿Cuánto estimas recibir de ingresos al año por tus actividades económicas?',
    type: 'single',
    required: true,
    showWhen: (answers) => {
      const p = answers['A1'];
      return p === 'persona_fisica' || p === 'varias_actividades' || p === 'persona_moral';
    },
    options: [
      { id: 'D6_op1', label: 'Menos de $300,000', value: 'menos_300k' },
      { id: 'D6_op2', label: 'De $300,000 a $600,000', value: 'de_300k_a_600k' },
      { id: 'D6_op3', label: 'De $600,001 a $1,000,000', value: 'de_600k_a_1m' },
      { id: 'D6_op4', label: 'De $1,000,001 a $2,000,000', value: 'de_1m_a_2m' },
      { id: 'D6_op5', label: 'De $2,000,001 a $3,500,000', value: 'de_2m_a_3_5m' },
      { id: 'D6_op6', label: 'Más de $3,500,000', value: 'mas_3_5m' },
      { id: 'D6_op7', label: 'No lo sé', value: 'no_se' },
    ],
  },

  /* =====================================================================
     BLOQUE E — CONDICIONES ESPECIALES
     ===================================================================== */
  {
    id: 'E7',
    block: 'E',
    blockLabel: 'Socios y participaciones',
    question: '¿Eres socio o accionista de alguna empresa?',
    type: 'single',
    required: true,
    options: [
      { id: 'E7_op1', label: 'Sí', value: 'si' },
      { id: 'E7_op2', label: 'No', value: 'no' },
      { id: 'E7_op3', label: 'No estoy seguro', value: 'no_seguro' },
    ],
  },
  {
    id: 'E8',
    block: 'E',
    blockLabel: 'Otros ingresos adicionales',
    question: '¿Además de tu actividad principal recibes sueldo, rentas, intereses o dividendos?',
    type: 'single',
    required: true,
    options: [
      { id: 'E8_op1', label: 'Sí', value: 'si' },
      { id: 'E8_op2', label: 'No', value: 'no' },
      { id: 'E8_op3', label: 'No estoy seguro', value: 'no_seguro' },
    ],
  },
  {
    id: 'E9',
    block: 'E',
    blockLabel: 'Inscripción SAT',
    question: '¿Actualmente estás inscrito en el SAT?',
    type: 'single',
    required: true,
    options: [
      { id: 'E9_op1', label: 'Sí', value: 'si' },
      { id: 'E9_op2', label: 'No', value: 'no' },
      { id: 'E9_op3', label: 'No lo sé', value: 'no_seguro' },
    ],
  },
  {
    id: 'E10',
    block: 'E',
    blockLabel: 'Constancia de Situación Fiscal',
    question: '¿Tienes tu Constancia de Situación Fiscal?',
    type: 'single',
    required: true,
    options: [
      { id: 'E10_op1', label: 'Sí, puedo subirla', value: 'si_puedo_subirla' },
      { id: 'E10_op2', label: 'Sí, pero no la tengo disponible', value: 'si_no_disponible' },
      { id: 'E10_op3', label: 'No sé qué es', value: 'no_se_que_es' },
      { id: 'E10_op4', label: 'No cuento con ella', value: 'no_cuento_con_ella' },
    ],
  },
];

export function getQuestionById(id: string): AdnQuestion | undefined {
  return ADN_QUESTIONS.find((q) => q.id === id);
}

export function getNextQuestionId(
  currentId: string,
  answers: Record<string, unknown>,
): string | null {
  const current = ADN_QUESTIONS.find((q) => q.id === currentId);
  if (!current) return null;

  // Si la respuesta actual tiene nextBlock definido, saltar a ese bloque
  const currentAnswer = answers[currentId];
  if (currentAnswer) {
    const opt = current.options.find((o) => o.value === currentAnswer || o.id === currentAnswer);
    if (opt?.nextBlock) {
      const next = ADN_QUESTIONS.find((q) => q.block === opt.nextBlock && q.showWhen?.(answers));
      if (next) return next.id;
    }
  }

  // Por defecto, ir a la siguiente pregunta que cumpla su showWhen
  const currentIndex = ADN_QUESTIONS.findIndex((q) => q.id === currentId);
  for (let i = currentIndex + 1; i < ADN_QUESTIONS.length; i++) {
    const q = ADN_QUESTIONS[i];
    if (q.showWhen?.(answers) ?? true) {
      return q.id;
    }
  }
  return null;
}

export function getFirstQuestionId(answers: Record<string, unknown>): string | null {
  return ADN_QUESTIONS.find((q) => q.showWhen?.(answers))?.id ?? ADN_QUESTIONS[0]?.id ?? null;
}
