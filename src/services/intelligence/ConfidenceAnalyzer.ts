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

    // Penalize slightly if many fields are missing
    const completeness = scoredFields.length > 0 ? present.length / scoredFields.length : 0;
    const weightedScore = Number((avg * 0.8 + completeness * 0.2).toFixed(2));

    return {
      fields: scoredFields,
      overallConfidence: this.scoreToTier(weightedScore),
      overallScore: weightedScore,
    };
  }
}
