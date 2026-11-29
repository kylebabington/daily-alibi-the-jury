import {
    CASES,
    getCaseById,
    getCaseCount,
    validateCaseRegistry,
} from '../../../src/server/game/registry';

import {
    isAdvancedCase,
    isLegacyCase,
    type AnyPrivateCase,
} from '../../../src/server/game/case';

import {
    validateAdvancedCase,
} from '../../../src/server/game/integrity';

import {
    getDailyCase,
} from '../../../src/server/game/daily';

import type {
    Difficulty,
} from '../../../src/shared/investigation';

export type ValidationStatus =
    | 'passed'
    | 'failed'
    | 'limited';

export interface CaseValidationResult {
    status: ValidationStatus;
    message: string;
}

export interface CaseSummary {
    id: string;
    number: number;
    title: string;
    location: string;
    version: 1 | 2;
    difficulty: Difficulty | null;
    estimatedMinutes: number | null;
    suspectCount: number;
    evidenceCount: number;
    motiveCount: number;
    maxScore: number;
    isActive: boolean;
    validation: CaseValidationResult;
}

export interface RegistryValidationResult {
    passed: boolean;
    message: string;
}

export function validateCase(
    gameCase: AnyPrivateCase
): CaseValidationResult {
    try {
        if (isAdvancedCase(gameCase)) {
            validateAdvancedCase(gameCase);

            return {
                status: 'passed',
                message: 'Advanced integrity validation passed.',
            };
        }

        if (isLegacyCase(gameCase)) {
            return {
                status: 'limited',
                message:
                    'Legacy case. Advanced integrity validation is not available.',
            };
        }

        return {
            status: 'failed',
            message: 'Unsupported case version.',
        };
    } catch (error) {
        return {
            status: 'failed',
            message:
                error instanceof Error
                    ? error.message
                    : 'Unknown validation error.',
        };
    }
}

export function validateRegistry(): RegistryValidationResult {
    try {
        validateCaseRegistry(CASES);

        return {
            passed: true,
            message: 'Case registry validation passed.',
        };
    } catch (error) {
        return {
            passed: false,
            message:
                error instanceof Error
                    ? error.message
                    : 'Unknown registry validation error.',
        };
    }
}

export function listCases(): CaseSummary[] {
    const activeCaseId = getDailyCase().public.id;

    return CASES.map((gameCase): CaseSummary => {
        const data = gameCase.public;

        const advanced = isAdvancedCase(gameCase);

        return {
            id: data.id,
            number: data.number,
            title: data.title,
            location: data.location,
            version: advanced ? 2 : 1,

            difficulty: advanced
                ? gameCase.public.investigation.difficulty
                : null,

            estimatedMinutes: advanced
                ? gameCase.public.investigation.estimatedMinutes
                : null,

            suspectCount: data.suspects.length,
            evidenceCount: data.evidence.length,

            motiveCount: advanced
                ? gameCase.public.motives.length
                : 0,

            maxScore: data.maxScore,
            isActive: data.id === activeCaseId,
            validation: validateCase(gameCase),
        };
    }).sort((a, b) => a.number - b.number);
}

export function getCaseDetails(
    caseId: string
): AnyPrivateCase | undefined {
    return getCaseById(caseId);
}

export function getLibraryStatistics() {
    const cases = listCases();

    return {
        total: getCaseCount(),

        legacy: cases.filter(
            (item) => item.version === 1
        ).length,

        advanced: cases.filter(
            (item) => item.version === 2
        ).length,

        validated: cases.filter(
            (item) => item.validation.status === 'passed'
        ).length,

        failed: cases.filter(
            (item) => item.validation.status === 'failed'
        ).length,

        limited: cases.filter(
            (item) => item.validation.status === 'limited'
        ).length,

        activeCase:
            cases.find((item) => item.isActive) ?? null,
    };
}