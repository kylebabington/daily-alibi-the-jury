import type { Difficulty } from '../../../src/shared/investigation';

import {
    BRIEF_FIELD_LIMITS,
    MYSTERY_CATEGORIES,
    MYSTERY_CATEGORY_IDS,
    type BriefValidationIssue,
    type BriefValidationResult,
    type CaseBriefInput,
    type MysteryCategoryId,
    type NormalizedCaseBrief,
    type RandomSource,
} from '../types/caseFactory';

import {
    DIFFICULTY_OPTIONS,
} from './caseFactoryProfiles';

import {
    formatCaseId,
    MAX_SUPPORTED_CASE_NUMBER,
} from './caseFactoryIdentity';

const CATEGORY_SET = new Set<string>(MYSTERY_CATEGORY_IDS);
const DIFFICULTY_SET = new Set<string>(DIFFICULTY_OPTIONS);

export const SURPRISE_SETTINGS = [
    'coastal research aquarium after hours',
    'high-altitude weather station',
    'university robotics lab',
    'overnight freight sorting hub',
    'desert solar farm control building',
    'traveling circus wardrobe tent',
    'suburban escape-room company warehouse',
    'arctic supply depot radio room',
    'vintage arcade championship floor',
    'community seed vault basement',
] as const;

export const SURPRISE_THEMES = [
    'stolen tournament bracket',
    'sabotaged sensor calibration',
    'vanished confidential recording',
    'forged visitor credentials',
    'rerouted charity shipment',
    'compromised broadcast schedule',
    'switched research samples',
    'missing evacuation map set',
    'tampered competition scores',
    'leaked proprietary recipe cards',
] as const;

export const SURPRISE_TIME_PERIODS = [
    'present day',
    'late evening',
    'pre-dawn shift change',
    '1990s small-town fair weekend',
    'near-future research outpost',
    'winter storm lockdown',
    'summer festival closing night',
    'overnight maintenance window',
] as const;

function trimOrNull(value: string | undefined): string | null {
    if (typeof value !== 'string') {
        return null;
    }

    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
}

function pushIssue(
    issues: BriefValidationIssue[],
    path: string,
    message: string
): void {
    issues.push({ path, message });
}

export function isMysteryCategoryId(
    value: unknown
): value is MysteryCategoryId {
    return (
        typeof value === 'string' &&
        CATEGORY_SET.has(value)
    );
}

export function isDifficultyId(
    value: unknown
): value is Difficulty {
    return (
        typeof value === 'string' &&
        DIFFICULTY_SET.has(value)
    );
}

export function normalizeCaseBrief(
    input: CaseBriefInput
): NormalizedCaseBrief {
    return {
        caseId: input.caseId.trim(),
        caseNumber: input.caseNumber,
        category: input.category,
        difficulty: input.difficulty,
        setting: trimOrNull(input.setting),
        theme: trimOrNull(input.theme),
        timePeriod: trimOrNull(input.timePeriod),
        creativeDirection: trimOrNull(input.creativeDirection),
    };
}

export function validateCaseBrief(
    input: CaseBriefInput
): BriefValidationResult {
    const issues: BriefValidationIssue[] = [];
    const brief = normalizeCaseBrief(input);

    if (
        !Number.isSafeInteger(brief.caseNumber) ||
        brief.caseNumber < 1 ||
        brief.caseNumber > MAX_SUPPORTED_CASE_NUMBER
    ) {
        pushIssue(
            issues,
            'caseNumber',
            `Case number must be an integer from 1 to ${MAX_SUPPORTED_CASE_NUMBER}.`
        );
    } else {
        let expectedId = '';

        try {
            expectedId = formatCaseId(brief.caseNumber);
        } catch {
            pushIssue(
                issues,
                'caseNumber',
                'Case number is outside the supported identity range.'
            );
        }

        if (
            expectedId &&
            brief.caseId !== expectedId
        ) {
            pushIssue(
                issues,
                'caseId',
                `Case ID must be ${expectedId} for number ${brief.caseNumber}.`
            );
        }
    }

    if (!isMysteryCategoryId(brief.category)) {
        pushIssue(
            issues,
            'category',
            'Category is not a supported mystery category.'
        );
    }

    if (!isDifficultyId(brief.difficulty)) {
        pushIssue(
            issues,
            'difficulty',
            'Difficulty is not a supported authoring profile.'
        );
    }

    const optionalChecks: {
        path: keyof typeof BRIEF_FIELD_LIMITS;
        value: string | null;
    }[] = [
            { path: 'setting', value: brief.setting },
            { path: 'theme', value: brief.theme },
            { path: 'timePeriod', value: brief.timePeriod },
            {
                path: 'creativeDirection',
                value: brief.creativeDirection,
            },
        ];

    for (const field of optionalChecks) {
        if (
            field.value !== null &&
            field.value.length > BRIEF_FIELD_LIMITS[field.path]
        ) {
            pushIssue(
                issues,
                field.path,
                `${field.path} exceeds the ${BRIEF_FIELD_LIMITS[field.path]} character limit.`
            );
        }
    }

    if (issues.length > 0) {
        return { ok: false, issues };
    }

    return { ok: true, brief };
}

function pickOne<T>(
    items: readonly T[],
    random: RandomSource
): T {
    if (items.length === 0) {
        throw new Error('Cannot pick from an empty list.');
    }

    const value = random();

    if (
        !Number.isFinite(value) ||
        value < 0 ||
        value >= 1
    ) {
        throw new Error(
            'Random source must return a number in [0, 1).'
        );
    }

    const index = Math.floor(value * items.length);
    return items[Math.min(index, items.length - 1)]!;
}

export type SurpriseBriefFields = {
    category: MysteryCategoryId;
    difficulty: Difficulty;
    setting: string;
    theme: string;
    timePeriod: string;
};

/**
 * Local creative randomizer. Does not assign case identity.
 * Does not guarantee originality.
 */
export function createSurpriseBriefFields(
    random: RandomSource = Math.random
): SurpriseBriefFields {
    return {
        category: pickOne(
            MYSTERY_CATEGORIES.map((item) => item.id),
            random
        ),
        difficulty: pickOne(DIFFICULTY_OPTIONS, random),
        setting: pickOne(SURPRISE_SETTINGS, random),
        theme: pickOne(SURPRISE_THEMES, random),
        timePeriod: pickOne(SURPRISE_TIME_PERIODS, random),
    };
}

export function createDefaultBriefInput(
    caseId: string,
    caseNumber: number
): CaseBriefInput {
    return {
        caseId,
        caseNumber,
        category: 'theft',
        difficulty: 'detective',
        setting: '',
        theme: '',
        timePeriod: '',
        creativeDirection: '',
    };
}
