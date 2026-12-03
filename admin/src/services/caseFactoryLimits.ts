/**
 * Technical resource limits for Case Factory import.
 * These are safety limits, not narrative recommendations.
 */
export const CASE_FACTORY_LIMITS = {
    maxRawJsonBytes: 256 * 1024,
    maxNestingDepth: 16,
    maxSuspects: 16,
    maxEvidence: 48,
    maxMotives: 16,
    maxIntroductionParagraphs: 16,
    maxExplanationParagraphs: 32,
    maxContentWarnings: 16,
    maxStringLength: 4000,
    maxTitleLength: 200,
    maxLocationLength: 200,
    maxTimeLength: 80,
    maxCategoryLength: 80,
    maxThemeLength: 300,
    maxNameLength: 120,
    maxRoleLength: 120,
    maxDraftIdLength: 120,
    maxCorrectionEmbedBytes: 96 * 1024,
    contractVersion: '1.0.0',
} as const;

export type CaseFactoryLimits = typeof CASE_FACTORY_LIMITS;

export function utf8ByteLength(value: string): number {
    return new TextEncoder().encode(value).byteLength;
}
