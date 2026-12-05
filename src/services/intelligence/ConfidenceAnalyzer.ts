import type { ExtractedField, FieldConfidence } from '../../types/portal.ts';

export class ConfidenceAnalyzer {
  static tierToScore(tier: FieldConfidence): number {
    switch (tier) {
      case 'alta':
        return 0.96;
      case 'media':
        return 0.74;
      case 'baja':
        return 0.38;
      case 'no_identificado':
        return 0;
    }
  }

  static scoreToTier(score: number): FieldConfidence {
    if (score <= 0.01) return 'no_identificado';
    if (score >= 0.85) return 'alta';
    if (score >= 0.55) return 'media';
    return 'baja';
  }

  static analyzeFields(fields: ExtractedField[]): {
    fields: ExtractedField[];
    overallConfidence: FieldConfidence;
    overallScore: number;
  } {
    const scoredFields = fields.map((f) => {
      if (f.value === null || f.value === '') {
        return {
          ...f,
          confidence: 'no_identificado' as FieldConfidence,
          confidenceScore: 0,
        };
      }
      const baseScore =
        typeof f.confidenceScore === 'number'
          ? Math.max(0, Math.min(1, f.confidenceScore))
          : this.tierToScore(f.confidence);

      return {
        ...f,
        confidence: this.scoreToTier(baseScore),
        confidenceScore: Number(baseScore.toFixed(2)),
      };
    });

    const present = scoredFields.filter((f) => f.value !== null && f.value !== '');
    const avg =
      present.length > 0
        ? present.reduce((acc, f) => acc + (f.confidenceScore || 0), 0) / present.length
        : 0;

    // Completeness reward: fields actually extracted vs total expected
    const completeness = scoredFields.length > 0 ? present.length / scoredFields.length : 0;

    // Weighted score: emphasize extraction accuracy (avg) but reward completeness.
    // Previously completeness had only 20% weight; raise to 35% so documents
    // with most key fields extracted score higher even if some minor fields are missing.
    const weightedScore = Number((avg * 0.65 + completeness * 0.35).toFixed(2));

    // Minimum floor: if key fields (total, fecha, emisor) are present, never drop below 'media'
    const hasKeyFields = present.some((f) =>
      ['total', 'importe', 'monto', 'fecha', 'fecha_emision', 'emisor_nombre', 'establecimiento'].includes(f.key.toLowerCase())
    );
    const finalScore = hasKeyFields && weightedScore < 0.60 ? 0.60 : weightedScore;

    return {
      fields: scoredFields,
      overallConfidence: this.scoreToTier(finalScore),
      overallScore: finalScore,
    };
  }
}
