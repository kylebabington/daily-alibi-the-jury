import type { Difficulty } from '../../../src/shared/investigation';

/**
 * Initial AI Case Factory scoring policy
 * (AI_CASE_AUTHORING_CONTRACT.md §5).
 * Distinct from engine flexibility — do not change production scoring.
 */
export const FACTORY_SCORING_POLICY = {
    publicVersion: 2 as const,
    suspectPoints: 100,
    motivePoints: 50,
    evidencePointsPerItem: 50,
    requiredEvidenceCount: 3,
    requiresMotive: true,
    maxScore: 300,
} as const;

export type AuthoringProfile = {
    difficulty: Difficulty;
    label: string;
    estimatedMinutesMin: number;
    estimatedMinutesMax: number;
    suspectCountMin: number;
    suspectCountMax: number;
    evidenceCountMin: number;
    evidenceCountMax: number;
    motiveCountMin: number;
    motiveCountMax: number;
    requiredEvidenceCount: number;
    maxScore: number;
    deductionGuidance: string;
    scoring: {
        suspectPoints: number;
        motivePoints: number;
        evidencePointsPerItem: number;
        requiresMotive: true;
    };
};

const sharedScoring = {
    suspectPoints: FACTORY_SCORING_POLICY.suspectPoints,
    motivePoints: FACTORY_SCORING_POLICY.motivePoints,
    evidencePointsPerItem:
        FACTORY_SCORING_POLICY.evidencePointsPerItem,
    requiresMotive: true as const,
};

export const AUTHORING_PROFILES: Record<
    Difficulty,
    AuthoringProfile
> = {
    rookie: {
        difficulty: 'rookie',
        label: 'Rookie',
        estimatedMinutesMin: 3,
        estimatedMinutesMax: 5,
        suspectCountMin: 3,
        suspectCountMax: 4,
        evidenceCountMin: 6,
        evidenceCountMax: 8,
        motiveCountMin: 3,
        motiveCountMax: 4,
        requiredEvidenceCount:
            FACTORY_SCORING_POLICY.requiredEvidenceCount,
        maxScore: FACTORY_SCORING_POLICY.maxScore,
        deductionGuidance:
            'Simple deduction chain. One clear path from ' +
            'public clues to the verdict. Light red herrings ' +
            'that remain distinguishable.',
        scoring: sharedScoring,
    },
    detective: {
        difficulty: 'detective',
        label: 'Detective',
        estimatedMinutesMin: 5,
        estimatedMinutesMax: 8,
        suspectCountMin: 4,
        suspectCountMax: 5,
        evidenceCountMin: 8,
        evidenceCountMax: 12,
        motiveCountMin: 4,
        motiveCountMax: 5,
        requiredEvidenceCount:
            FACTORY_SCORING_POLICY.requiredEvidenceCount,
        maxScore: FACTORY_SCORING_POLICY.maxScore,
        deductionGuidance:
            'Moderate deduction complexity. Combine at least ' +
            'two complementary clue types. Red herrings should ' +
            'be plausible without becoming equally valid.',
        scoring: sharedScoring,
    },
    inspector: {
        difficulty: 'inspector',
        label: 'Inspector',
        estimatedMinutesMin: 8,
        estimatedMinutesMax: 12,
        suspectCountMin: 5,
        suspectCountMax: 6,
        evidenceCountMin: 12,
        evidenceCountMax: 16,
        motiveCountMin: 5,
        motiveCountMax: 6,
        requiredEvidenceCount:
            FACTORY_SCORING_POLICY.requiredEvidenceCount,
        maxScore: FACTORY_SCORING_POLICY.maxScore,
        deductionGuidance:
            'Multi-source deductions and subtle contradictions. ' +
            'Players should reconcile timeline, access, and ' +
            'motive across several evidence items.',
        scoring: sharedScoring,
    },
    mastermind: {
        difficulty: 'mastermind',
        label: 'Mastermind',
        estimatedMinutesMin: 12,
        estimatedMinutesMax: 18,
        suspectCountMin: 6,
        suspectCountMax: 8,
        evidenceCountMin: 16,
        evidenceCountMax: 20,
        motiveCountMin: 6,
        motiveCountMax: 8,
        requiredEvidenceCount:
            FACTORY_SCORING_POLICY.requiredEvidenceCount,
        maxScore: FACTORY_SCORING_POLICY.maxScore,
        deductionGuidance:
            'Interconnected deductions and layered but ' +
            'resolvable contradictions. Increase logical depth, ' +
            'not reading length or arbitrary ambiguity.',
        scoring: sharedScoring,
    },
};

export const DIFFICULTY_OPTIONS: readonly Difficulty[] = [
    'rookie',
    'detective',
    'inspector',
    'mastermind',
];

export function getAuthoringProfile(
    difficulty: Difficulty
): AuthoringProfile {
    return AUTHORING_PROFILES[difficulty];
}

export function formatProfileRange(
    min: number,
    max: number,
    unit: string
): string {
    if (min === max) {
        return `${min} ${unit}`;
    }

    return `${min}–${max} ${unit}`;
}
