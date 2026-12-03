import type { Difficulty } from '../../../src/shared/investigation';

/**
 * Canonical mystery category identifiers from
 * docs/case-factory/AI_CASE_AUTHORING_CONTRACT.md §7.
 */
export const MYSTERY_CATEGORY_IDS = [
    'murder',
    'theft',
    'fraud',
    'sabotage',
    'missing-person',
    'espionage',
    'historical',
    'wilderness',
    'locked-room',
    'identity-deception',
    'conspiracy',
] as const;

export type MysteryCategoryId =
    (typeof MYSTERY_CATEGORY_IDS)[number];

export type MysteryCategoryOption = {
    id: MysteryCategoryId;
    label: string;
};

export const MYSTERY_CATEGORIES: readonly MysteryCategoryOption[] = [
    { id: 'murder', label: 'Murder' },
    { id: 'theft', label: 'Theft' },
    { id: 'fraud', label: 'Fraud' },
    { id: 'sabotage', label: 'Sabotage' },
    { id: 'missing-person', label: 'Missing person' },
    { id: 'espionage', label: 'Espionage' },
    { id: 'historical', label: 'Historical mystery' },
    { id: 'wilderness', label: 'Wilderness mystery' },
    { id: 'locked-room', label: 'Locked-room mystery' },
    { id: 'identity-deception', label: 'Identity deception' },
    { id: 'conspiracy', label: 'Conspiracy' },
];

export type CaseIdentity = {
    id: string;
    number: number;
};

export type CaseBriefInput = {
    caseId: string;
    caseNumber: number;
    category: MysteryCategoryId;
    difficulty: Difficulty;
    setting?: string;
    theme?: string;
    timePeriod?: string;
    creativeDirection?: string;
};

export type NormalizedCaseBrief = {
    caseId: string;
    caseNumber: number;
    category: MysteryCategoryId;
    difficulty: Difficulty;
    setting: string | null;
    theme: string | null;
    timePeriod: string | null;
    creativeDirection: string | null;
};

export type CaseVarietyContext = {
    id: string;
    title: string;
    location: string;
    difficulty: Difficulty | null;
};

export type BriefFieldLimits = {
    setting: number;
    theme: number;
    timePeriod: number;
    creativeDirection: number;
};

export const BRIEF_FIELD_LIMITS: BriefFieldLimits = {
    setting: 120,
    theme: 160,
    timePeriod: 80,
    creativeDirection: 2000,
};

export type BriefValidationIssue = {
    path: string;
    message: string;
};

export type BriefValidationResult =
    | { ok: true; brief: NormalizedCaseBrief }
    | { ok: false; issues: BriefValidationIssue[] };

export type RandomSource = () => number;
