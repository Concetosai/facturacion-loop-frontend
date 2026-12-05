import type {
  GlobalSearchGroupKey,
  GlobalSearchParsedIntent,
  GlobalSearchResponse,
  GlobalSearchResultItem,
  PortalStateResponse,
} from '../types/portal';
import { normalizeText } from './universalFilterService';

const MONTH_ALIASES: Record<string, number> = {
  enero: 1,
  ene: 1,
  febrero: 2,
  feb: 2,
  marzo: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  mayo: 5,
  may: 5,
  junio: 6,
  jun: 6,
  julio: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  septiembre: 9,
  setiembre: 9,
  sep: 9,
  octubre: 10,
  oct: 10,
  noviembre: 11,
  nov: 11,
  diciembre: 12,
  dic: 12,
};

const MONTH_LABELS: Record<number, string> = {
  1: 'Enero',
  2: 'Febrero',
  3: 'Marzo',
  4: 'Abril',
  5: 'Mayo',
  6: 'Junio',
  7: 'Julio',
  8: 'Agosto',
  9: 'Septiembre',
  10: 'Octubre',
  11: 'Noviembre',
  12: 'Diciembre',
};

const MODULE_KEYWORDS: Array<{ keywords: string[]; group: GlobalSearchGroupKey; label: string }> = [
  { keywords: ['factura', 'facturas', 'cfdi', 'cfdis'], group: 'facturas', label: 'Facturas' },
  { keywords: ['compra', 'compras'], group: 'compras', label: 'Compras' },
  { keywords: ['gasto', 'gastos', 'ticket', 'tickets'], group: 'gastos', label: 'Gastos' },
  {
    keywords: ['recibo', 'recibos', 'pago', 'pagos', 'transferencia', 'transferencias'],
    group: 'recibos',
    label: 'Recibos y pagos',
  },
  {
    keywords: ['cliente', 'clientes', 'receptor', 'receptores'],
    group: 'clientes',
    label: 'Clientes',
  },
  {
    keywords: ['documento', 'documentos', 'archivo', 'archivos', 'xml', 'pdf'],
    group: 'documentos',
    label: 'Documentos',
  },
  {
    keywords: ['solicitud', 'solicitudes', 'requerimiento'],
    group: 'solicitudes',
    label: 'Solicitudes',
  },
];

const STOP_WORDS = new Set([
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'en',
  'por',
  'para',
  'con',
  'sin',
  'a',
  'y',
  'o',
  'mayores',
  'mayor',
  'menores',
  'menor',
  'mas',
  'menos',
  'desde',
  'hasta',
  'folio',
  'ticket',
  'num',
  'numero',
]);

export function parseGlobalSearchQuery(rawQuery: string): GlobalSearchParsedIntent {
  const clean = normalizeText(rawQuery);
  const labels: string[] = [];
  let working = clean;

  let month: number | undefined;
  let year: number | undefined;
  let minAmount: number | undefined;
  let maxAmount: number | undefined;
  let exactNumber: string | undefined;
  let moduleHint: GlobalSearchGroupKey | undefined;

  // Detect amount comparison clauses: "mayores a 5000", "mas de 1200", ">= 500"
  const minMatch = working.match(
    /(?:mayores?\s+(?:a|de|que)|mas\s+de|>=|>)\s*\$?\s*([\d,]+(?:\.\d+)?)/
  );
  if (minMatch) {
    minAmount = Number(minMatch[1].replace(/,/g, ''));
    if (!Number.isNaN(minAmount)) {
      labels.push(`Importe ≥ $${minAmount.toLocaleString('es-MX')}`);
    }
    working = working.replace(minMatch[0], ' ');
  }

  const maxMatch = working.match(
    /(?:menores?\s+(?:a|de|que)|menos\s+de|<=|<)\s*\$?\s*([\d,]+(?:\.\d+)?)/
  );
  if (maxMatch) {
    maxAmount = Number(maxMatch[1].replace(/,/g, ''));
    if (!Number.isNaN(maxAmount)) {
      labels.push(`Importe ≤ $${maxAmount.toLocaleString('es-MX')}`);
    }
    working = working.replace(maxMatch[0], ' ');
  }

  // Detect year (e.g. 2026)
  const yearMatch = working.match(/\b(202[0-9])\b/);
  if (yearMatch) {
    year = Number(yearMatch[1]);
    labels.push(`Año ${year}`);
    working = working.replace(yearMatch[0], ' ');
  }

  // Detect explicit ticket / folio number ("ticket 8542", "folio 142")
  const numMatch = working.match(/(?:ticket|folio|no\.?|#)\s*([a-z0-9-]{2,})/i);
  if (numMatch) {
    exactNumber = numMatch[1];
    labels.push(`Folio/Ref: ${exactNumber.toUpperCase()}`);
  }

  const words = working.split(/\s+/).filter(Boolean);
  const textTokens: string[] = [];

  for (const word of words) {
    if (MONTH_ALIASES[word] && !month) {
      month = MONTH_ALIASES[word];
      labels.push(`Mes: ${MONTH_LABELS[month]}`);
      continue;
    }

    const modMatch = MODULE_KEYWORDS.find((m) => m.keywords.includes(word));
    if (modMatch && !moduleHint) {
      moduleHint = modMatch.group;
      labels.push(`Módulo: ${modMatch.label}`);
      // Keep "ticket" only if user didn't give other nouns
      continue;
    }

    if (STOP_WORDS.has(word)) continue;
    textTokens.push(word);
  }

  if (textTokens.length === 0 && exactNumber) {
    textTokens.push(exactNumber);
  }

  return {
    rawQuery,
    textTokens,
    month,
    year,
    minAmount,
    maxAmount,
    exactNumber,
    moduleHint,
    labels,
  };
}

function dateMatchesIntent(dateStr: string | undefined, intent: GlobalSearchParsedIntent): boolean {
  if (!intent.month && !intent.year) return true;
  if (!dateStr) return false;
  const iso = dateStr.slice(0, 10);
  const parts = iso.split('-');
  if (parts.length < 2) return false;
  const recYear = Number(parts[0]);
  const recMonth = Number(parts[1]);
  if (intent.year && recYear !== intent.year) return false;
  if (intent.month && recMonth !== intent.month) return false;
  return true;
}

function amountMatchesIntent(amount: number | undefined, intent: GlobalSearchParsedIntent): boolean {
  if (intent.minAmount === undefined && intent.maxAmount === undefined) return true;
  if (amount === undefined || Number.isNaN(amount)) return false;
  if (intent.minAmount !== undefined && amount < intent.minAmount) return false;
  if (intent.maxAmount !== undefined && amount > intent.maxAmount) return false;
  return true;
}

function evaluateCandidate(
  fields: Array<{ text: string | number | undefined | null; weight: number }>,
  date: string | undefined,
  amount: number | undefined,
  group: GlobalSearchGroupKey,
  intent: GlobalSearchParsedIntent
): { matched: boolean; score: number; matchedTerms: string[] } {
  if (!dateMatchesIntent(date, intent)) {
    return { matched: false, score: 0, matchedTerms: [] };
  }
  if (!amountMatchesIntent(amount, intent)) {
    return { matched: false, score: 0, matchedTerms: [] };
  }
  if (intent.moduleHint && intent.moduleHint !== group) {
    // Allow cross-module hits only if module hint wasn't strict? Wait: if user typed "facturas de Juan", prioritize or restrict to facturas!
    // If moduleHint is facturas, restricting keeps precision high for "compras mayores a 5000", "facturas de Juan Perez", "pagos de diciembre".
    return { matched: false, score: 0, matchedTerms: [] };
  }

  const normalizedFields = fields
    .filter((f) => f.text !== undefined && f.text !== null && String(f.text).trim() !== '')
    .map((f) => ({ norm: normalizeText(String(f.text)), weight: f.weight }));

  const matchedTerms: string[] = [];
  let score = intent.moduleHint === group ? 15 : 5;

  if (intent.textTokens.length === 0) {
    // Structural-only search (e.g. "compras mayores a 5000", "pagos de diciembre")
    if (!intent.month && !intent.year && intent.minAmount === undefined && intent.maxAmount === undefined && !intent.moduleHint) {
      return { matched: false, score: 0, matchedTerms: [] };
    }
    return { matched: true, score: score + 20, matchedTerms };
  }

  for (const token of intent.textTokens) {
    let tokenBestWeight = 0;
    for (const f of normalizedFields) {
      if (f.norm.includes(token)) {
        const exactBoost = f.norm === token ? 15 : 0;
        tokenBestWeight = Math.max(tokenBestWeight, f.weight + exactBoost);
      }
    }
    if (tokenBestWeight === 0) {
      return { matched: false, score: 0, matchedTerms: [] };
    }
    score += tokenBestWeight;
    matchedTerms.push(token);
  }

  return { matched: true, score, matchedTerms };
}

const GROUP_LABELS: Record<GlobalSearchGroupKey, string> = {
  facturas: 'Facturas',
  compras: 'Compras',
  gastos: 'Gastos',
  recibos: 'Recibos y pagos',
  clientes: 'Clientes y receptores',
  documentos: 'Documentos',
  solicitudes: 'Solicitudes',
};

export function executeGlobalSearch(params: {
  query: string;
  state: PortalStateResponse;
  authorizedCompanyIds: string[];
  includeArchived?: boolean;
  limitPerGroup?: number;
}): GlobalSearchResponse {
  const { query, state, authorizedCompanyIds, includeArchived = true, limitPerGroup = 6 } = params;
  const trimmed = (query || '').trim();
  const intent = parseGlobalSearchQuery(trimmed);

  if (!trimmed || trimmed.length < 2) {
    return { query, intent, totalMatches: 0, groups: [] };
  }

  const allowedSet = new Set(authorizedCompanyIds);
  if (!allowedSet.has(state.company.id)) {
    return { query, intent, totalMatches: 0, groups: [] };
  }

  const buckets: Record<GlobalSearchGroupKey, GlobalSearchResultItem[]> = {
    facturas: [],
    compras: [],
    gastos: [],
    recibos: [],
    clientes: [],
    documentos: [],
    solicitudes: [],
  };

  // 1. Facturas
  for (const inv of state.invoices) {
    if (!allowedSet.has(inv.companyId)) continue;
    if (!includeArchived && inv.archived) continue;
    const ev = evaluateCandidate(
      [
        { text: inv.uuid, weight: 30 },
        { text: `${inv.serie}-${inv.folio}`, weight: 30 },
        { text: inv.folio, weight: 28 },
        { text: inv.serie, weight: 15 },
        { text: inv.rfcContraparte, weight: 25 },
        { text: inv.nombreContraparte, weight: 24 },
        { text: inv.concepto, weight: 18 },
        { text: inv.direction, weight: 12 },
        { text: inv.formaPago, weight: 10 },
        { text: inv.total, weight: 14 },
        { text: inv.fechaEmision, weight: 10 },
      ],
      inv.fechaEmision,
      inv.total,
      'facturas',
      intent
    );
    if (ev.matched) {
      buckets.facturas.push({
        id: inv.id,
        group: 'facturas',
        targetModule: 'facturas',
        companyId: inv.companyId,
        title: `${inv.nombreContraparte} · ${inv.serie}-${inv.folio}`,
        subtitle: inv.concepto,
        date: inv.fechaEmision.slice(0, 10),
        folioOrRef: `${inv.serie}-${inv.folio} · ${inv.rfcContraparte}`,
        amount: inv.total,
        status: inv.archived ? `Archivado (${inv.closedPeriodLabel || 'Periodo cerrado'})` : inv.estadoTimbrado,
        archived: inv.archived,
        closedPeriodLabel: inv.closedPeriodLabel,
        matchedTerms: ev.matchedTerms,
        score: ev.score,
      });
    }
  }

  // 2. Compras
  for (const pur of state.purchases) {
    if (!allowedSet.has(pur.companyId)) continue;
    if (!includeArchived && pur.archived) continue;
    const ev = evaluateCandidate(
      [
        { text: pur.proveedor, weight: 26 },
        { text: pur.rfcProveedor, weight: 24 },
        { text: pur.concepto, weight: 22 },
        { text: pur.productosServicios, weight: 16 },
        { text: pur.categoria, weight: 15 },
        { text: pur.linkedInvoiceLabel, weight: 18 },
        { text: pur.total, weight: 14 },
        { text: pur.fecha, weight: 10 },
      ],
      pur.fecha,
      pur.total,
      'compras',
      intent
    );
    if (ev.matched) {
      buckets.compras.push({
        id: pur.id,
        group: 'compras',
        targetModule: 'compras',
        companyId: pur.companyId,
        title: pur.proveedor,
        subtitle: pur.concepto,
        date: pur.fecha.slice(0, 10),
        folioOrRef: pur.linkedInvoiceLabel || pur.rfcProveedor,
        amount: pur.total,
        status: pur.archived ? `Archivado (${pur.closedPeriodLabel || 'Cerrado'})` : pur.estadoComprobante,
        archived: pur.archived,
        closedPeriodLabel: pur.closedPeriodLabel,
        matchedTerms: ev.matchedTerms,
        score: ev.score,
      });
    }
  }

  // 3. Gastos
  for (const exp of state.expenses) {
    if (!allowedSet.has(exp.companyId)) continue;
    if (!includeArchived && exp.archived) continue;
    const ev = evaluateCandidate(
      [
        { text: exp.concepto, weight: 26 },
        { text: exp.proveedor || exp.razonSocialEmisor, weight: 25 },
        { text: exp.rfcEmisor, weight: 24 },
        { text: exp.folioTicket, weight: 30 },
        { text: exp.numeroOperacion, weight: 25 },
        { text: exp.categoria, weight: 22 },
        { text: exp.ciudad || exp.sucursal || exp.domicilio, weight: 16 },
        { text: exp.notasObservaciones, weight: 14 },
        { text: exp.formaPago, weight: 12 },
        { text: exp.monto, weight: 14 },
        { text: exp.fecha, weight: 10 },
        { text: exp.ocrExtraction?.textoOcrCompleto, weight: 8 },
      ],
      exp.fecha,
      exp.monto,
      'gastos',
      intent
    );
    if (ev.matched) {
      buckets.gastos.push({
        id: exp.id,
        group: 'gastos',
        targetModule: 'gastos',
        companyId: exp.companyId,
        title: exp.concepto,
        subtitle: `${exp.proveedor || exp.categoria}${exp.ciudad ? ` · ${exp.ciudad}` : ''}`,
        date: exp.fecha.slice(0, 10),
        folioOrRef: exp.folioTicket ? `Ticket ${exp.folioTicket}` : exp.categoria,
        amount: exp.monto,
        status: exp.archived ? `Archivado (${exp.closedPeriodLabel || 'Cerrado'})` : exp.estadoRevision,
        archived: exp.archived,
        closedPeriodLabel: exp.closedPeriodLabel,
        matchedTerms: ev.matchedTerms,
        score: ev.score,
      });
    }
  }

  // 4. Recibos y pagos
  for (const rec of state.receipts) {
    if (!allowedSet.has(rec.companyId)) continue;
    if (!includeArchived && rec.archived) continue;
    const ev = evaluateCandidate(
      [
        { text: rec.referencia, weight: 30 },
        { text: rec.cliente, weight: 26 },
        { text: rec.concepto, weight: 22 },
        { text: rec.cuentaBancaria, weight: 16 },
        { text: rec.tipoRecibo, weight: 16 },
        { text: rec.linkedEntityLabel, weight: 16 },
        { text: rec.monto, weight: 14 },
        { text: rec.fechaPago, weight: 10 },
      ],
      rec.fechaPago,
      rec.monto,
      'recibos',
      intent
    );
    if (ev.matched) {
      buckets.recibos.push({
        id: rec.id,
        group: 'recibos',
        targetModule: 'recibos',
        companyId: rec.companyId,
        title: `${rec.cliente} · ${rec.tipoRecibo || 'Recibo de pago'}`,
        subtitle: rec.concepto,
        date: rec.fechaPago.slice(0, 10),
        folioOrRef: rec.referencia,
        amount: rec.monto,
        status: rec.archived ? `Archivado (${rec.closedPeriodLabel || 'Cerrado'})` : rec.estadoRevision,
        archived: rec.archived,
        closedPeriodLabel: rec.closedPeriodLabel,
        matchedTerms: ev.matchedTerms,
        score: ev.score,
      });
    }
  }

  // 5. Clientes y receptores
  for (const cli of state.clients) {
    if (!allowedSet.has(cli.companyId)) continue;
    if (!includeArchived && (cli.archived || !cli.activo)) continue;
    const ev = evaluateCandidate(
      [
        { text: cli.nombreRazonSocial, weight: 28 },
        { text: cli.nombreComercial, weight: 24 },
        { text: cli.rfc, weight: 30 },
        { text: cli.correo || cli.correoFacturacion, weight: 20 },
        { text: cli.telefono, weight: 18 },
        { text: cli.ciudad || cli.estado, weight: 12 },
        { text: cli.usoCfdiHabitual, weight: 10 },
      ],
      cli.fechaRegistro,
      undefined,
      'clientes',
      intent
    );
    if (ev.matched) {
      buckets.clientes.push({
        id: cli.id,
        group: 'clientes',
        targetModule: 'clientes',
        companyId: cli.companyId,
        title: cli.nombreRazonSocial,
        subtitle: [cli.nombreComercial, cli.correo || cli.telefono].filter(Boolean).join(' · ') || 'Cliente registrado',
        date: cli.fechaRegistro.slice(0, 10),
        folioOrRef: cli.rfc || 'Sin RFC',
        status: cli.estadoRegistro,
        archived: cli.archived,
        matchedTerms: ev.matchedTerms,
        score: ev.score,
      });
    }
  }

  // 6. Documentos (incluyendo texto OCR, campos extraídos, UUID, folio, empresa)
  for (const doc of state.documents) {
    if (!allowedSet.has(doc.companyId)) continue;
    if (!includeArchived && doc.archived) continue;
    const extractedFieldsText = (doc.extraction?.fields || []).map((f) => f.value || '').join(' ');
    const docTotal = doc.extraction?.structuredJson?.transaction?.total ?? undefined;
    const docDate = doc.extraction?.structuredJson?.transaction?.date || doc.fechaSubida;
    const ev = evaluateCandidate(
      [
        { text: doc.nombreArchivo, weight: 28 },
        { text: doc.categoria, weight: 18 },
        { text: doc.descripcion, weight: 20 },
        { text: doc.extraction?.recognizedType, weight: 18 },
        { text: doc.extraction?.structuredJson?.transaction?.uuid, weight: 30 },
        { text: doc.extraction?.structuredJson?.transaction?.folio, weight: 28 },
        { text: doc.extraction?.structuredJson?.issuer?.name, weight: 24 },
        { text: doc.extraction?.structuredJson?.issuer?.rfc, weight: 24 },
        { text: extractedFieldsText, weight: 18 },
        { text: doc.extraction?.textoOcrCompleto, weight: 14 },
        { text: doc.linkedRecordLabel, weight: 16 },
        { text: doc.fechaSubida, weight: 8 },
      ],
      docDate,
      docTotal,
      'documentos',
      intent
    );
    if (ev.matched) {
      buckets.documentos.push({
        id: doc.id,
        group: 'documentos',
        targetModule: 'documentos',
        companyId: doc.companyId,
        title: doc.nombreArchivo,
        subtitle: doc.descripcion || doc.categoria,
        date: (docDate || doc.fechaSubida).slice(0, 10),
        folioOrRef:
          doc.extraction?.structuredJson?.transaction?.folio ||
          doc.extraction?.recognizedType ||
          doc.tipoArchivo,
        amount: docTotal,
        status: doc.archived ? `Archivado (${doc.closedPeriodLabel || 'Cerrado'})` : doc.estado,
        archived: doc.archived,
        closedPeriodLabel: doc.closedPeriodLabel,
        matchedTerms: ev.matchedTerms,
        score: ev.score,
      });
    }
  }

  // 7. Solicitudes
  for (const reqItem of state.requests) {
    if (!allowedSet.has(reqItem.companyId)) continue;
    if (!includeArchived && reqItem.archived) continue;
    const ev = evaluateCandidate(
      [
        { text: reqItem.titulo, weight: 28 },
        { text: reqItem.descripcion, weight: 20 },
        { text: reqItem.categoriaSugerida, weight: 16 },
        { text: reqItem.solicitadoPor, weight: 16 },
        { text: reqItem.respuestaEmpresario, weight: 14 },
        { text: (reqItem.documentosSolicitados || []).join(' '), weight: 14 },
      ],
      reqItem.fechaSolicitud,
      undefined,
      'solicitudes',
      intent
    );
    if (ev.matched) {
      buckets.solicitudes.push({
        id: reqItem.id,
        group: 'solicitudes',
        targetModule: 'solicitudes',
        companyId: reqItem.companyId,
        title: reqItem.titulo,
        subtitle: `Solicitado por ${reqItem.solicitadoPor} · Límite ${reqItem.fechaLimite}`,
        date: reqItem.fechaSolicitud.slice(0, 10),
        folioOrRef: reqItem.categoriaSugerida,
        status: reqItem.archived ? `Archivado (${reqItem.closedPeriodLabel || 'Cerrado'})` : reqItem.estado,
        archived: reqItem.archived,
        closedPeriodLabel: reqItem.closedPeriodLabel,
        matchedTerms: ev.matchedTerms,
        score: ev.score,
      });
    }
  }

  const order: GlobalSearchGroupKey[] = [
    'facturas',
    'compras',
    'gastos',
    'recibos',
    'clientes',
    'documentos',
    'solicitudes',
  ];

  const groups = order
    .map((key) => {
      const sorted = buckets[key].sort((a, b) => b.score - a.score).slice(0, limitPerGroup);
      return {
        key,
        label: GROUP_LABELS[key],
        items: sorted,
      };
    })
    .filter((g) => g.items.length > 0);

  const totalMatches = groups.reduce((acc, g) => acc + g.items.length, 0);

  return {
    query,
    intent,
    totalMatches,
    groups,
  };
}
