import type { AdvancedPrivateCase } from '../../../src/server/game/case';
import { validateAdvancedCase } from '../../../src/server/game/integrity';
import {
    isRecord,
    isValidIdentifier,
} from '../../../src/server/game/validation';
import type { Difficulty } from '../../../src/shared/investigation';

import {
    CASE_FACTORY_LIMITS,
    utf8ByteLength,
} from '../../src/services/caseFactoryLimits';
import {
    FACTORY_SCORING_POLICY,
    getAuthoringProfile,
} from '../../src/services/caseFactoryProfiles';
import {
    formatCaseId,
    MAX_SUPPORTED_CASE_NUMBER,
    type RegistryCaseRef,
} from '../../src/services/caseFactoryIdentity';
import {
    isDifficultyId,
    isMysteryCategoryId,
} from '../../src/services/caseFactoryBrief';
import type { MysteryCategoryId } from '../../src/types/caseFactory';
import type {
    CaseFactorySummary,
    CaseFactoryValidationResult,
    NormalizedAuthoringMetadata,
    ValidationIssue,
    ValidationStageId,
    ValidationStageResult,
    ValidationStageStatus,
} from '../../src/types/caseFactoryDraft';

const DANGEROUS_KEYS = new Set([
    '__proto__',
    'constructor',
    'prototype',
]);

const AUTHORING_KEYS = new Set([
    'contractVersion',
    'draftId',
    'theme',
    'category',
    'intendedDifficulty',
    'targetCompletionMinutes',
    'contentWarnings',
    'revision',
    'qualityReviewStatus',
]);

const PUBLIC_KEYS = new Set([
    'version',
    'id',
    'number',
    'title',
    'location',
    'time',
    'introduction',
    'maxScore',
    'investigation',
    'scoring',
    'suspects',
    'motives',
    'evidence',
]);

const SOLUTION_KEYS = new Set([
    'suspectId',
    'motiveId',
    'evidenceIds',
    'explanation',
]);

const SUSPECT_KEYS = new Set(['id', 'name', 'role', 'statement']);
const EVIDENCE_KEYS = new Set([
    'id',
    'title',
    'category',
    'description',
]);
const MOTIVE_KEYS = new Set(['id', 'title', 'description']);
const INVESTIGATION_KEYS = new Set([
    'difficulty',
    'estimatedMinutes',
    'requiredEvidenceCount',
    'requiresMotive',
]);
const SCORING_KEYS = new Set([
    'suspectPoints',
    'motivePoints',
    'evidencePointsPerItem',
]);

export type ValidateImportOptions = {
    rawText: string;
    assignedIdentity: { id: string; number: number };
    registryCases: readonly RegistryCaseRef[];
    draftCaseIds?: readonly string[];
    draftCaseNumbers?: readonly number[];
    /**
     * When revising an existing draft, exclude that draft's identity
     * from local collision checks so the same case id/number can be kept.
     */
    excludeDraftCaseId?: string;
    excludeDraftCaseNumber?: number;
    existingTitles?: readonly string[];
    existingLocations?: readonly string[];
};

type MutableStages = Map<ValidationStageId, ValidationStageStatus>;

function createStages(): MutableStages {
    return new Map([
        ['input-safety', 'not-evaluated'],
        ['json-syntax', 'not-evaluated'],
        ['runtime-structure', 'not-evaluated'],
        ['authoring-contract', 'not-evaluated'],
        ['production-integrity', 'not-evaluated'],
        ['registry-compatibility', 'not-evaluated'],
        ['factory-policy', 'not-evaluated'],
    ]);
}

function finalizeStages(
    stages: MutableStages,
    stopAfter?: ValidationStageId
): ValidationStageResult[] {
    const order: ValidationStageId[] = [
        'input-safety',
        'json-syntax',
        'runtime-structure',
        'authoring-contract',
        'production-integrity',
        'registry-compatibility',
        'factory-policy',
    ];

    let skipping = false;

    return order.map((stage) => {
        if (skipping) {
            return { stage, status: 'skipped' };
        }

        const status = stages.get(stage) ?? 'not-evaluated';

        if (
            stopAfter === stage ||
            status === 'failed'
        ) {
            skipping = true;
        }

        return { stage, status };
    });
}

function addIssue(
    issues: ValidationIssue[],
    issue: ValidationIssue
): void {
    issues.push(issue);
}

function mark(
    stages: MutableStages,
    stage: ValidationStageId,
    status: ValidationStageStatus
): void {
    stages.set(stage, status);
}

function hasErrors(
    issues: ValidationIssue[],
    stage?: ValidationStageId
): boolean {
    return issues.some(
        (issue) =>
            issue.severity === 'error' &&
            (stage === undefined || issue.stage === stage)
    );
}

function measureNestingDepth(
    value: unknown,
    depth = 1
): number {
    if (depth > CASE_FACTORY_LIMITS.maxNestingDepth + 1) {
        return depth;
    }

    if (Array.isArray(value)) {
        let max = depth;
        for (const item of value) {
            max = Math.max(
                max,
                measureNestingDepth(item, depth + 1)
            );
        }
        return max;
    }

    if (isRecord(value)) {
        let max = depth;
        for (const key of Object.keys(value)) {
            max = Math.max(
                max,
                measureNestingDepth(value[key], depth + 1)
            );
        }
        return max;
    }

    return depth;
}

function collectDangerousKeys(
    value: unknown,
    path: string,
    found: string[]
): void {
    if (Array.isArray(value)) {
        value.forEach((item, index) => {
            collectDangerousKeys(
                item,
                `${path}[${index}]`,
                found
            );
        });
        return;
    }

    if (!isRecord(value)) {
        return;
    }

    for (const key of Object.keys(value)) {
        const nextPath = path ? `${path}.${key}` : key;

        if (DANGEROUS_KEYS.has(key)) {
            found.push(nextPath);
        }

        collectDangerousKeys(value[key], nextPath, found);
    }
}

function requireNonEmptyString(
    value: unknown,
    path: string,
    stage: ValidationStageId,
    issues: ValidationIssue[],
    maxLength: number,
    code = 'EMPTY_OR_INVALID_STRING'
): string | null {
    if (typeof value !== 'string') {
        addIssue(issues, {
            severity: 'error',
            stage,
            code: 'INVALID_TYPE',
            path,
            message: `${path} must be a string.`,
        });
        return null;
    }

    if (value.trim().length === 0) {
        addIssue(issues, {
            severity: 'error',
            stage,
            code,
            path,
            message: `${path} must be a non-empty string.`,
        });
        return null;
    }

    if (value.length > maxLength) {
        addIssue(issues, {
            severity: 'error',
            stage,
            code: 'TEXT_TOO_LONG',
            path,
            message:
                `${path} exceeds the ${maxLength} character limit.`,
        });
        return null;
    }

    return value;
}

function requireSafeInteger(
    value: unknown,
    path: string,
    stage: ValidationStageId,
    issues: ValidationIssue[]
): number | null {
    if (
        typeof value !== 'number' ||
        !Number.isSafeInteger(value)
    ) {
        addIssue(issues, {
            severity: 'error',
            stage,
            code: 'INVALID_NUMBER',
            path,
            message: `${path} must be a safe integer.`,
        });
        return null;
    }

    return value;
}

function requireFiniteNumber(
    value: unknown,
    path: string,
    stage: ValidationStageId,
    issues: ValidationIssue[]
): number | null {
    if (
        typeof value !== 'number' ||
        !Number.isFinite(value)
    ) {
        addIssue(issues, {
            severity: 'error',
            stage,
            code: 'INVALID_NUMBER',
            path,
            message: `${path} must be a finite number.`,
        });
        return null;
    }

    return value;
}

function requireBoolean(
    value: unknown,
    path: string,
    stage: ValidationStageId,
    issues: ValidationIssue[]
): boolean | null {
    if (typeof value !== 'boolean') {
        addIssue(issues, {
            severity: 'error',
            stage,
            code: 'INVALID_TYPE',
            path,
            message: `${path} must be a boolean.`,
        });
        return null;
    }

    return value;
}

function reportUnknownKeys(
    record: Record<string, unknown>,
    allowed: Set<string>,
    path: string,
    stage: ValidationStageId,
    issues: ValidationIssue[],
    mode: 'error' | 'warning'
): void {
    for (const key of Object.keys(record)) {
        if (DANGEROUS_KEYS.has(key)) {
            addIssue(issues, {
                severity: 'error',
                stage,
                code: 'DANGEROUS_PROPERTY',
                path: `${path}.${key}`,
                message:
                    `Dangerous property name "${key}" is not allowed.`,
            });
            continue;
        }

        if (!allowed.has(key)) {
            addIssue(issues, {
                severity: mode,
                stage,
                code: 'UNKNOWN_FIELD',
                path: `${path}.${key}`,
                message:
                    mode === 'error'
                        ? `Unknown field ${path}.${key} is not allowed.`
                        : `Unknown field ${path}.${key} was ignored during canonicalization.`,
            });
        }
    }
}

function buildSummary(
    gameCase: AdvancedPrivateCase,
    category: MysteryCategoryId
): CaseFactorySummary {
    return {
        caseId: gameCase.public.id,
        caseNumber: gameCase.public.number,
        title: gameCase.public.title,
        category,
        difficulty: gameCase.public.investigation.difficulty,
        location: gameCase.public.location,
        estimatedMinutes:
            gameCase.public.investigation.estimatedMinutes,
        suspectCount: gameCase.public.suspects.length,
        evidenceCount: gameCase.public.evidence.length,
        motiveCount: gameCase.public.motives.length,
        maxScore: gameCase.public.maxScore,
    };
}

function failure(
    issues: ValidationIssue[],
    stages: MutableStages,
    summary: CaseFactorySummary | null,
    stopAfter?: ValidationStageId
): CaseFactoryValidationResult {
    const errors = issues.filter(
        (issue) => issue.severity === 'error'
    );
    const warnings = issues.filter(
        (issue) => issue.severity === 'warning'
    );

    return {
        valid: false,
        errorCount: errors.length,
        warningCount: warnings.length,
        issues,
        stages: finalizeStages(stages, stopAfter),
        summary,
        canonicalDraft: null,
    };
}

export function validateCaseFactoryImport(
    options: ValidateImportOptions
): CaseFactoryValidationResult {
    const issues: ValidationIssue[] = [];
    const stages = createStages();
    const rawText = options.rawText;

    // Stage: input safety
    if (typeof rawText !== 'string' || rawText.trim().length === 0) {
        mark(stages, 'input-safety', 'failed');
        addIssue(issues, {
            severity: 'error',
            stage: 'input-safety',
            code: 'EMPTY_INPUT',
            path: '$',
            message: 'Import input is empty.',
        });
        return failure(issues, stages, null, 'input-safety');
    }

    const rawBytes = utf8ByteLength(rawText);

    if (rawBytes > CASE_FACTORY_LIMITS.maxRawJsonBytes) {
        mark(stages, 'input-safety', 'failed');
        addIssue(issues, {
            severity: 'error',
            stage: 'input-safety',
            code: 'INPUT_TOO_LARGE',
            path: '$',
            message:
                `Import exceeds the ${CASE_FACTORY_LIMITS.maxRawJsonBytes} byte limit ` +
                `(${rawBytes} bytes).`,
        });
        return failure(issues, stages, null, 'input-safety');
    }

    mark(stages, 'input-safety', 'passed');

    // Stage: JSON syntax
    let parsed: unknown;

    try {
        parsed = JSON.parse(rawText) as unknown;
    } catch (error) {
        mark(stages, 'json-syntax', 'failed');
        addIssue(issues, {
            severity: 'error',
            stage: 'json-syntax',
            code: 'MALFORMED_JSON',
            path: '$',
            message:
                error instanceof Error
                    ? `Malformed JSON: ${error.message}`
                    : 'Malformed JSON.',
        });
        return failure(issues, stages, null, 'json-syntax');
    }

    if (!isRecord(parsed)) {
        mark(stages, 'json-syntax', 'failed');
        addIssue(issues, {
            severity: 'error',
            stage: 'json-syntax',
            code: 'ROOT_NOT_OBJECT',
            path: '$',
            message: 'Root JSON value must be an object.',
        });
        return failure(issues, stages, null, 'json-syntax');
    }

    const depth = measureNestingDepth(parsed);

    if (depth > CASE_FACTORY_LIMITS.maxNestingDepth) {
        mark(stages, 'json-syntax', 'failed');
        addIssue(issues, {
            severity: 'error',
            stage: 'json-syntax',
            code: 'NESTING_TOO_DEEP',
            path: '$',
            message:
                `JSON nesting depth ${depth} exceeds the limit of ` +
                `${CASE_FACTORY_LIMITS.maxNestingDepth}.`,
        });
        return failure(issues, stages, null, 'json-syntax');
    }

    const dangerous: string[] = [];
    collectDangerousKeys(parsed, '', dangerous);

    if (dangerous.length > 0) {
        mark(stages, 'json-syntax', 'failed');
        for (const path of dangerous) {
            addIssue(issues, {
                severity: 'error',
                stage: 'json-syntax',
                code: 'DANGEROUS_PROPERTY',
                path,
                message:
                    `Dangerous property name is not allowed at ${path}.`,
            });
        }
        return failure(issues, stages, null, 'json-syntax');
    }

    mark(stages, 'json-syntax', 'passed');

    // Stage: runtime structure + authoring contract (combined walk)
    mark(stages, 'runtime-structure', 'not-evaluated');
    mark(stages, 'authoring-contract', 'not-evaluated');

    reportUnknownKeys(
        parsed,
        new Set(['authoring', 'case']),
        '$',
        'runtime-structure',
        issues,
        'error'
    );

    if (!isRecord(parsed.authoring)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'MISSING_AUTHORING',
            path: 'authoring',
            message: 'authoring metadata object is required.',
        });
    }

    if (!isRecord(parsed.case)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'MISSING_CASE',
            path: 'case',
            message: 'case object is required.',
        });
    }

    if (hasErrors(issues, 'runtime-structure')) {
        mark(stages, 'runtime-structure', 'failed');
        return failure(issues, stages, null, 'runtime-structure');
    }

    const authoringRaw = parsed.authoring as Record<
        string,
        unknown
    >;
    const caseRaw = parsed.case as Record<string, unknown>;

    reportUnknownKeys(
        authoringRaw,
        AUTHORING_KEYS,
        'authoring',
        'authoring-contract',
        issues,
        'warning'
    );

    reportUnknownKeys(
        caseRaw,
        new Set(['public', 'solution']),
        'case',
        'runtime-structure',
        issues,
        'error'
    );

    if (!isRecord(caseRaw.public) || !isRecord(caseRaw.solution)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'MISSING_CASE_PARTS',
            path: 'case',
            message:
                'case.public and case.solution objects are required.',
        });
        mark(stages, 'runtime-structure', 'failed');
        return failure(issues, stages, null, 'runtime-structure');
    }

    const publicRaw = caseRaw.public;
    const solutionRaw = caseRaw.solution;

    reportUnknownKeys(
        publicRaw,
        PUBLIC_KEYS,
        'case.public',
        'runtime-structure',
        issues,
        'warning'
    );
    reportUnknownKeys(
        solutionRaw,
        SOLUTION_KEYS,
        'case.solution',
        'runtime-structure',
        issues,
        'warning'
    );

    // Authoring contract fields
    const contractVersion = requireNonEmptyString(
        authoringRaw.contractVersion,
        'authoring.contractVersion',
        'authoring-contract',
        issues,
        32
    );

    if (
        contractVersion !== null &&
        contractVersion !== CASE_FACTORY_LIMITS.contractVersion
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'authoring-contract',
            code: 'UNSUPPORTED_CONTRACT_VERSION',
            path: 'authoring.contractVersion',
            message:
                `Unsupported authoring contract version ` +
                `"${contractVersion}". Expected ` +
                `"${CASE_FACTORY_LIMITS.contractVersion}".`,
        });
    }

    const theme = requireNonEmptyString(
        authoringRaw.theme,
        'authoring.theme',
        'authoring-contract',
        issues,
        CASE_FACTORY_LIMITS.maxThemeLength
    );

    let category: MysteryCategoryId | null = null;

    if (!isMysteryCategoryId(authoringRaw.category)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'authoring-contract',
            code: 'INVALID_CATEGORY',
            path: 'authoring.category',
            message:
                'authoring.category must be a supported mystery category.',
        });
    } else {
        category = authoringRaw.category;
    }

    let intendedDifficulty: Difficulty | null = null;

    if (!isDifficultyId(authoringRaw.intendedDifficulty)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'authoring-contract',
            code: 'INVALID_INTENDED_DIFFICULTY',
            path: 'authoring.intendedDifficulty',
            message:
                'authoring.intendedDifficulty must be a supported difficulty.',
        });
    } else {
        intendedDifficulty = authoringRaw.intendedDifficulty;
    }

    const targetCompletionMinutes = requireFiniteNumber(
        authoringRaw.targetCompletionMinutes,
        'authoring.targetCompletionMinutes',
        'authoring-contract',
        issues
    );

    if (
        targetCompletionMinutes !== null &&
        targetCompletionMinutes <= 0
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'authoring-contract',
            code: 'INVALID_TARGET_MINUTES',
            path: 'authoring.targetCompletionMinutes',
            message:
                'authoring.targetCompletionMinutes must be greater than 0.',
        });
    }

    if (!Array.isArray(authoringRaw.contentWarnings)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'authoring-contract',
            code: 'INVALID_CONTENT_WARNINGS',
            path: 'authoring.contentWarnings',
            message:
                'authoring.contentWarnings must be an array of strings.',
        });
    } else if (
        authoringRaw.contentWarnings.length >
        CASE_FACTORY_LIMITS.maxContentWarnings
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'authoring-contract',
            code: 'TOO_MANY_CONTENT_WARNINGS',
            path: 'authoring.contentWarnings',
            message:
                `contentWarnings exceeds ` +
                `${CASE_FACTORY_LIMITS.maxContentWarnings} items.`,
        });
    }

    const contentWarnings: string[] = [];

    if (Array.isArray(authoringRaw.contentWarnings)) {
        authoringRaw.contentWarnings.forEach((item, index) => {
            const warning = requireNonEmptyString(
                item,
                `authoring.contentWarnings[${index}]`,
                'authoring-contract',
                issues,
                CASE_FACTORY_LIMITS.maxStringLength
            );

            if (warning !== null) {
                contentWarnings.push(warning);
            }
        });
    }

    // Ignore untrusted workflow claims with warnings
    if ('draftId' in authoringRaw) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'authoring-contract',
            code: 'UNTRUSTED_DRAFT_ID_IGNORED',
            path: 'authoring.draftId',
            message:
                'Imported draftId is ignored. The Case Factory assigns trusted draft identity.',
        });
    }

    if ('revision' in authoringRaw) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'authoring-contract',
            code: 'UNTRUSTED_REVISION_IGNORED',
            path: 'authoring.revision',
            message:
                'Imported revision is ignored. Trusted revision starts at 1.',
        });
    }

    if ('qualityReviewStatus' in authoringRaw) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'authoring-contract',
            code: 'UNTRUSTED_REVIEW_STATUS_IGNORED',
            path: 'authoring.qualityReviewStatus',
            message:
                'Imported qualityReviewStatus is ignored. Drafts begin pending review.',
        });
    }

    // Public case structure
    const version = requireSafeInteger(
        publicRaw.version,
        'case.public.version',
        'runtime-structure',
        issues
    );

    if (version !== null && version !== 2) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'UNSUPPORTED_PUBLIC_VERSION',
            path: 'case.public.version',
            message:
                `Unsupported public case version ${version}. Expected 2.`,
        });
    }

    const caseId = requireNonEmptyString(
        publicRaw.id,
        'case.public.id',
        'runtime-structure',
        issues,
        100
    );

    if (caseId !== null && !isValidIdentifier(caseId)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'INVALID_CASE_ID',
            path: 'case.public.id',
            message: 'case.public.id is not a valid identifier.',
        });
    }

    const caseNumber = requireSafeInteger(
        publicRaw.number,
        'case.public.number',
        'runtime-structure',
        issues
    );

    const title = requireNonEmptyString(
        publicRaw.title,
        'case.public.title',
        'runtime-structure',
        issues,
        CASE_FACTORY_LIMITS.maxTitleLength
    );
    const location = requireNonEmptyString(
        publicRaw.location,
        'case.public.location',
        'runtime-structure',
        issues,
        CASE_FACTORY_LIMITS.maxLocationLength
    );
    const time = requireNonEmptyString(
        publicRaw.time,
        'case.public.time',
        'runtime-structure',
        issues,
        CASE_FACTORY_LIMITS.maxTimeLength
    );
    const maxScore = requireSafeInteger(
        publicRaw.maxScore,
        'case.public.maxScore',
        'runtime-structure',
        issues
    );

    if (!Array.isArray(publicRaw.introduction)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'INVALID_INTRODUCTION',
            path: 'case.public.introduction',
            message: 'introduction must be an array of strings.',
        });
    } else if (publicRaw.introduction.length === 0) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'EMPTY_INTRODUCTION',
            path: 'case.public.introduction',
            message: 'introduction must contain at least one paragraph.',
        });
    } else if (
        publicRaw.introduction.length >
        CASE_FACTORY_LIMITS.maxIntroductionParagraphs
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'TOO_MANY_INTRODUCTION_PARAGRAPHS',
            path: 'case.public.introduction',
            message:
                `introduction exceeds ` +
                `${CASE_FACTORY_LIMITS.maxIntroductionParagraphs} paragraphs.`,
        });
    }

    const introduction: string[] = [];

    if (Array.isArray(publicRaw.introduction)) {
        publicRaw.introduction.forEach((item, index) => {
            const paragraph = requireNonEmptyString(
                item,
                `case.public.introduction[${index}]`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxStringLength
            );

            if (paragraph !== null) {
                introduction.push(paragraph);
            }
        });
    }

    if (!isRecord(publicRaw.investigation)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'MISSING_INVESTIGATION',
            path: 'case.public.investigation',
            message: 'investigation object is required.',
        });
    }

    if (!isRecord(publicRaw.scoring)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'MISSING_SCORING',
            path: 'case.public.scoring',
            message: 'scoring object is required.',
        });
    }

    if (!Array.isArray(publicRaw.suspects)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'INVALID_SUSPECTS',
            path: 'case.public.suspects',
            message: 'suspects must be an array.',
        });
    } else if (
        publicRaw.suspects.length > CASE_FACTORY_LIMITS.maxSuspects
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'TOO_MANY_SUSPECTS',
            path: 'case.public.suspects',
            message:
                `suspects exceeds ${CASE_FACTORY_LIMITS.maxSuspects} items.`,
        });
    }

    if (!Array.isArray(publicRaw.evidence)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'INVALID_EVIDENCE',
            path: 'case.public.evidence',
            message: 'evidence must be an array.',
        });
    } else if (
        publicRaw.evidence.length > CASE_FACTORY_LIMITS.maxEvidence
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'TOO_MANY_EVIDENCE',
            path: 'case.public.evidence',
            message:
                `evidence exceeds ${CASE_FACTORY_LIMITS.maxEvidence} items.`,
        });
    }

    if (!Array.isArray(publicRaw.motives)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'INVALID_MOTIVES',
            path: 'case.public.motives',
            message: 'motives must be an array.',
        });
    } else if (
        publicRaw.motives.length > CASE_FACTORY_LIMITS.maxMotives
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'TOO_MANY_MOTIVES',
            path: 'case.public.motives',
            message:
                `motives exceeds ${CASE_FACTORY_LIMITS.maxMotives} items.`,
        });
    }

    const suspects: AdvancedPrivateCase['public']['suspects'] = [];
    const evidence: AdvancedPrivateCase['public']['evidence'] = [];
    const motives: AdvancedPrivateCase['public']['motives'] = [];

    if (Array.isArray(publicRaw.suspects)) {
        publicRaw.suspects.forEach((item, index) => {
            const path = `case.public.suspects[${index}]`;

            if (!isRecord(item)) {
                addIssue(issues, {
                    severity: 'error',
                    stage: 'runtime-structure',
                    code: 'INVALID_SUSPECT_OBJECT',
                    path,
                    message: `${path} must be an object.`,
                });
                return;
            }

            reportUnknownKeys(
                item,
                SUSPECT_KEYS,
                path,
                'runtime-structure',
                issues,
                'warning'
            );

            const id = requireNonEmptyString(
                item.id,
                `${path}.id`,
                'runtime-structure',
                issues,
                100
            );
            const name = requireNonEmptyString(
                item.name,
                `${path}.name`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxNameLength
            );
            const role = requireNonEmptyString(
                item.role,
                `${path}.role`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxRoleLength
            );
            const statement = requireNonEmptyString(
                item.statement,
                `${path}.statement`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxStringLength
            );

            if (
                id !== null &&
                name !== null &&
                role !== null &&
                statement !== null
            ) {
                if (!isValidIdentifier(id)) {
                    addIssue(issues, {
                        severity: 'error',
                        stage: 'runtime-structure',
                        code: 'INVALID_IDENTIFIER',
                        path: `${path}.id`,
                        message: `${path}.id is not a valid identifier.`,
                    });
                } else {
                    suspects.push({ id, name, role, statement });
                }
            }
        });
    }

    if (Array.isArray(publicRaw.evidence)) {
        publicRaw.evidence.forEach((item, index) => {
            const path = `case.public.evidence[${index}]`;

            if (!isRecord(item)) {
                addIssue(issues, {
                    severity: 'error',
                    stage: 'runtime-structure',
                    code: 'INVALID_EVIDENCE_OBJECT',
                    path,
                    message: `${path} must be an object.`,
                });
                return;
            }

            reportUnknownKeys(
                item,
                EVIDENCE_KEYS,
                path,
                'runtime-structure',
                issues,
                'warning'
            );

            const id = requireNonEmptyString(
                item.id,
                `${path}.id`,
                'runtime-structure',
                issues,
                100
            );
            const evidenceTitle = requireNonEmptyString(
                item.title,
                `${path}.title`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxTitleLength
            );
            const evidenceCategory = requireNonEmptyString(
                item.category,
                `${path}.category`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxCategoryLength
            );
            const description = requireNonEmptyString(
                item.description,
                `${path}.description`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxStringLength
            );

            if (
                id !== null &&
                evidenceTitle !== null &&
                evidenceCategory !== null &&
                description !== null
            ) {
                if (!isValidIdentifier(id)) {
                    addIssue(issues, {
                        severity: 'error',
                        stage: 'runtime-structure',
                        code: 'INVALID_IDENTIFIER',
                        path: `${path}.id`,
                        message: `${path}.id is not a valid identifier.`,
                    });
                } else {
                    evidence.push({
                        id,
                        title: evidenceTitle,
                        category: evidenceCategory,
                        description,
                    });
                }
            }
        });
    }

    if (Array.isArray(publicRaw.motives)) {
        publicRaw.motives.forEach((item, index) => {
            const path = `case.public.motives[${index}]`;

            if (!isRecord(item)) {
                addIssue(issues, {
                    severity: 'error',
                    stage: 'runtime-structure',
                    code: 'INVALID_MOTIVE_OBJECT',
                    path,
                    message: `${path} must be an object.`,
                });
                return;
            }

            reportUnknownKeys(
                item,
                MOTIVE_KEYS,
                path,
                'runtime-structure',
                issues,
                'warning'
            );

            const id = requireNonEmptyString(
                item.id,
                `${path}.id`,
                'runtime-structure',
                issues,
                100
            );
            const motiveTitle = requireNonEmptyString(
                item.title,
                `${path}.title`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxTitleLength
            );
            const description = requireNonEmptyString(
                item.description,
                `${path}.description`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxStringLength
            );

            if (
                id !== null &&
                motiveTitle !== null &&
                description !== null
            ) {
                if (!isValidIdentifier(id)) {
                    addIssue(issues, {
                        severity: 'error',
                        stage: 'runtime-structure',
                        code: 'INVALID_IDENTIFIER',
                        path: `${path}.id`,
                        message: `${path}.id is not a valid identifier.`,
                    });
                } else {
                    motives.push({
                        id,
                        title: motiveTitle,
                        description,
                    });
                }
            }
        });
    }

    let difficulty: Difficulty | null = null;
    let estimatedMinutes: number | null = null;
    let requiredEvidenceCount: number | null = null;
    let requiresMotive: boolean | null = null;
    let suspectPoints: number | null = null;
    let motivePoints: number | null = null;
    let evidencePointsPerItem: number | null = null;

    if (isRecord(publicRaw.investigation)) {
        reportUnknownKeys(
            publicRaw.investigation,
            INVESTIGATION_KEYS,
            'case.public.investigation',
            'runtime-structure',
            issues,
            'warning'
        );

        if (
            !isDifficultyId(publicRaw.investigation.difficulty)
        ) {
            addIssue(issues, {
                severity: 'error',
                stage: 'runtime-structure',
                code: 'INVALID_DIFFICULTY',
                path: 'case.public.investigation.difficulty',
                message: 'investigation.difficulty is invalid.',
            });
        } else {
            difficulty = publicRaw.investigation.difficulty;
        }

        estimatedMinutes = requireFiniteNumber(
            publicRaw.investigation.estimatedMinutes,
            'case.public.investigation.estimatedMinutes',
            'runtime-structure',
            issues
        );
        requiredEvidenceCount = requireSafeInteger(
            publicRaw.investigation.requiredEvidenceCount,
            'case.public.investigation.requiredEvidenceCount',
            'runtime-structure',
            issues
        );
        requiresMotive = requireBoolean(
            publicRaw.investigation.requiresMotive,
            'case.public.investigation.requiresMotive',
            'runtime-structure',
            issues
        );
    }

    if (isRecord(publicRaw.scoring)) {
        reportUnknownKeys(
            publicRaw.scoring,
            SCORING_KEYS,
            'case.public.scoring',
            'runtime-structure',
            issues,
            'warning'
        );

        suspectPoints = requireSafeInteger(
            publicRaw.scoring.suspectPoints,
            'case.public.scoring.suspectPoints',
            'runtime-structure',
            issues
        );
        motivePoints = requireSafeInteger(
            publicRaw.scoring.motivePoints,
            'case.public.scoring.motivePoints',
            'runtime-structure',
            issues
        );
        evidencePointsPerItem = requireSafeInteger(
            publicRaw.scoring.evidencePointsPerItem,
            'case.public.scoring.evidencePointsPerItem',
            'runtime-structure',
            issues
        );
    }

    const solutionSuspectId = requireNonEmptyString(
        solutionRaw.suspectId,
        'case.solution.suspectId',
        'runtime-structure',
        issues,
        100
    );

    if (
        solutionSuspectId !== null &&
        !isValidIdentifier(solutionSuspectId)
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'INVALID_IDENTIFIER',
            path: 'case.solution.suspectId',
            message: 'solution.suspectId is not a valid identifier.',
        });
    }

    let solutionMotiveId: string | null = null;

    if (solutionRaw.motiveId === null) {
        solutionMotiveId = null;
    } else {
        const motiveId = requireNonEmptyString(
            solutionRaw.motiveId,
            'case.solution.motiveId',
            'runtime-structure',
            issues,
            100
        );

        if (motiveId !== null && !isValidIdentifier(motiveId)) {
            addIssue(issues, {
                severity: 'error',
                stage: 'runtime-structure',
                code: 'INVALID_IDENTIFIER',
                path: 'case.solution.motiveId',
                message:
                    'solution.motiveId is not a valid identifier.',
            });
        } else {
            solutionMotiveId = motiveId;
        }
    }

    if (!Array.isArray(solutionRaw.evidenceIds)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'INVALID_SOLUTION_EVIDENCE',
            path: 'case.solution.evidenceIds',
            message: 'solution.evidenceIds must be an array.',
        });
    }

    const solutionEvidenceIds: string[] = [];

    if (Array.isArray(solutionRaw.evidenceIds)) {
        solutionRaw.evidenceIds.forEach((item, index) => {
            const id = requireNonEmptyString(
                item,
                `case.solution.evidenceIds[${index}]`,
                'runtime-structure',
                issues,
                100
            );

            if (id !== null) {
                if (!isValidIdentifier(id)) {
                    addIssue(issues, {
                        severity: 'error',
                        stage: 'runtime-structure',
                        code: 'INVALID_IDENTIFIER',
                        path: `case.solution.evidenceIds[${index}]`,
                        message:
                            'solution evidence id is not a valid identifier.',
                    });
                } else {
                    solutionEvidenceIds.push(id);
                }
            }
        });
    }

    if (!Array.isArray(solutionRaw.explanation)) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'INVALID_EXPLANATION',
            path: 'case.solution.explanation',
            message: 'solution.explanation must be an array.',
        });
    } else if (
        solutionRaw.explanation.length >
        CASE_FACTORY_LIMITS.maxExplanationParagraphs
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'runtime-structure',
            code: 'TOO_MANY_EXPLANATION_PARAGRAPHS',
            path: 'case.solution.explanation',
            message:
                `explanation exceeds ` +
                `${CASE_FACTORY_LIMITS.maxExplanationParagraphs} paragraphs.`,
        });
    }

    const explanation: string[] = [];

    if (Array.isArray(solutionRaw.explanation)) {
        solutionRaw.explanation.forEach((item, index) => {
            const paragraph = requireNonEmptyString(
                item,
                `case.solution.explanation[${index}]`,
                'runtime-structure',
                issues,
                CASE_FACTORY_LIMITS.maxStringLength
            );

            if (paragraph !== null) {
                explanation.push(paragraph);
            }
        });
    }

    const structureFailed =
        hasErrors(issues, 'runtime-structure') ||
        hasErrors(issues, 'authoring-contract');

    if (structureFailed) {
        mark(
            stages,
            'runtime-structure',
            hasErrors(issues, 'runtime-structure')
                ? 'failed'
                : 'passed'
        );
        mark(
            stages,
            'authoring-contract',
            hasErrors(issues, 'authoring-contract')
                ? 'failed'
                : 'passed'
        );
        return failure(
            issues,
            stages,
            null,
            hasErrors(issues, 'runtime-structure')
                ? 'runtime-structure'
                : 'authoring-contract'
        );
    }

    mark(stages, 'runtime-structure', 'passed');
    mark(
        stages,
        'authoring-contract',
        issues.some(
            (issue) =>
                issue.stage === 'authoring-contract' &&
                issue.severity === 'warning'
        )
            ? 'warning'
            : 'passed'
    );

    // Canonical allowlisted objects
    const canonicalCase: AdvancedPrivateCase = {
        public: {
            version: 2,
            id: caseId!,
            number: caseNumber!,
            title: title!,
            location: location!,
            time: time!,
            introduction,
            maxScore: maxScore!,
            investigation: {
                difficulty: difficulty!,
                estimatedMinutes: estimatedMinutes!,
                requiredEvidenceCount: requiredEvidenceCount!,
                requiresMotive: requiresMotive!,
            },
            scoring: {
                suspectPoints: suspectPoints!,
                motivePoints: motivePoints!,
                evidencePointsPerItem: evidencePointsPerItem!,
            },
            suspects,
            motives,
            evidence,
        },
        solution: {
            suspectId: solutionSuspectId!,
            motiveId: solutionMotiveId,
            evidenceIds: solutionEvidenceIds,
            explanation,
        },
    };

    const authoring: NormalizedAuthoringMetadata = {
        contractVersion: CASE_FACTORY_LIMITS.contractVersion,
        theme: theme!,
        category: category!,
        intendedDifficulty: intendedDifficulty!,
        targetCompletionMinutes: targetCompletionMinutes!,
        contentWarnings,
    };

    // Production integrity
    try {
        validateAdvancedCase(canonicalCase);
        mark(stages, 'production-integrity', 'passed');
    } catch (error) {
        mark(stages, 'production-integrity', 'failed');
        addIssue(issues, {
            severity: 'error',
            stage: 'production-integrity',
            code: 'INTEGRITY_FAILURE',
            path: 'case',
            message:
                error instanceof Error
                    ? error.message
                    : 'Production integrity validation failed.',
        });
        return failure(
            issues,
            stages,
            buildSummary(canonicalCase, authoring.category),
            'production-integrity'
        );
    }

    // Registry compatibility + assigned identity
    const assigned = options.assignedIdentity;

    if (
        canonicalCase.public.id !== assigned.id ||
        canonicalCase.public.number !== assigned.number
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'registry-compatibility',
            code: 'ASSIGNED_IDENTITY_MISMATCH',
            path: 'case.public.id',
            message:
                `Imported identity ${canonicalCase.public.id}/` +
                `${canonicalCase.public.number} does not match the ` +
                `assigned proposed identity ${assigned.id}/` +
                `${assigned.number}.`,
        });
    }

    if (
        canonicalCase.public.number < 1 ||
        canonicalCase.public.number > MAX_SUPPORTED_CASE_NUMBER
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'registry-compatibility',
            code: 'UNSUPPORTED_CASE_NUMBER',
            path: 'case.public.number',
            message:
                `Case number is outside supported range 1–` +
                `${MAX_SUPPORTED_CASE_NUMBER}.`,
        });
    } else {
        const expectedId = formatCaseId(canonicalCase.public.number);

        if (canonicalCase.public.id !== expectedId) {
            addIssue(issues, {
                severity: 'error',
                stage: 'registry-compatibility',
                code: 'CASE_ID_NUMBER_MISMATCH',
                path: 'case.public.id',
                message:
                    `Case ID must be ${expectedId} for number ` +
                    `${canonicalCase.public.number}.`,
            });
        }
    }

    for (const item of options.registryCases) {
        if (item.id === canonicalCase.public.id) {
            addIssue(issues, {
                severity: 'error',
                stage: 'registry-compatibility',
                code: 'REGISTRY_ID_COLLISION',
                path: 'case.public.id',
                message:
                    `Case ID ${canonicalCase.public.id} already exists ` +
                    `in the production registry.`,
            });
        }

        if (item.number === canonicalCase.public.number) {
            addIssue(issues, {
                severity: 'error',
                stage: 'registry-compatibility',
                code: 'REGISTRY_NUMBER_COLLISION',
                path: 'case.public.number',
                message:
                    `Case number ${canonicalCase.public.number} already ` +
                    `exists in the production registry.`,
            });
        }
    }

    for (const draftCaseId of options.draftCaseIds ?? []) {
        if (
            draftCaseId === options.excludeDraftCaseId
        ) {
            continue;
        }

        if (draftCaseId === canonicalCase.public.id) {
            addIssue(issues, {
                severity: 'error',
                stage: 'registry-compatibility',
                code: 'DRAFT_ID_COLLISION',
                path: 'case.public.id',
                message:
                    `Case ID ${canonicalCase.public.id} is already used ` +
                    `by a local draft on this machine.`,
            });
        }
    }

    for (const draftNumber of options.draftCaseNumbers ?? []) {
        if (
            draftNumber === options.excludeDraftCaseNumber
        ) {
            continue;
        }

        if (draftNumber === canonicalCase.public.number) {
            addIssue(issues, {
                severity: 'error',
                stage: 'registry-compatibility',
                code: 'DRAFT_NUMBER_COLLISION',
                path: 'case.public.number',
                message:
                    `Case number ${canonicalCase.public.number} is already ` +
                    `used by a local draft on this machine.`,
            });
        }
    }

    if (hasErrors(issues, 'registry-compatibility')) {
        mark(stages, 'registry-compatibility', 'failed');
        return failure(
            issues,
            stages,
            buildSummary(canonicalCase, authoring.category),
            'registry-compatibility'
        );
    }

    mark(stages, 'registry-compatibility', 'passed');

    // Factory policy
    const scoring = canonicalCase.public.scoring;
    const investigation = canonicalCase.public.investigation;
    const policy = FACTORY_SCORING_POLICY;

    if (canonicalCase.public.version !== policy.publicVersion) {
        addIssue(issues, {
            severity: 'error',
            stage: 'factory-policy',
            code: 'FACTORY_VERSION_POLICY',
            path: 'case.public.version',
            message: 'Factory policy requires public.version = 2.',
        });
    }

    if (scoring.suspectPoints !== policy.suspectPoints) {
        addIssue(issues, {
            severity: 'error',
            stage: 'factory-policy',
            code: 'FACTORY_SUSPECT_POINTS',
            path: 'case.public.scoring.suspectPoints',
            message:
                `Factory policy requires suspectPoints = ` +
                `${policy.suspectPoints}.`,
        });
    }

    if (scoring.motivePoints !== policy.motivePoints) {
        addIssue(issues, {
            severity: 'error',
            stage: 'factory-policy',
            code: 'FACTORY_MOTIVE_POINTS',
            path: 'case.public.scoring.motivePoints',
            message:
                `Factory policy requires motivePoints = ` +
                `${policy.motivePoints}.`,
        });
    }

    if (
        scoring.evidencePointsPerItem !==
        policy.evidencePointsPerItem
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'factory-policy',
            code: 'FACTORY_EVIDENCE_POINTS',
            path: 'case.public.scoring.evidencePointsPerItem',
            message:
                `Factory policy requires evidencePointsPerItem = ` +
                `${policy.evidencePointsPerItem}.`,
        });
    }

    if (
        investigation.requiredEvidenceCount !==
        policy.requiredEvidenceCount
    ) {
        addIssue(issues, {
            severity: 'error',
            stage: 'factory-policy',
            code: 'FACTORY_REQUIRED_EVIDENCE_COUNT',
            path: 'case.public.investigation.requiredEvidenceCount',
            message:
                `Factory policy requires requiredEvidenceCount = ` +
                `${policy.requiredEvidenceCount}.`,
        });
    }

    if (investigation.requiresMotive !== policy.requiresMotive) {
        addIssue(issues, {
            severity: 'error',
            stage: 'factory-policy',
            code: 'FACTORY_REQUIRES_MOTIVE',
            path: 'case.public.investigation.requiresMotive',
            message: 'Factory policy requires requiresMotive = true.',
        });
    }

    if (canonicalCase.public.maxScore !== policy.maxScore) {
        addIssue(issues, {
            severity: 'error',
            stage: 'factory-policy',
            code: 'FACTORY_MAX_SCORE',
            path: 'case.public.maxScore',
            message:
                `Factory policy requires maxScore = ${policy.maxScore}.`,
        });
    }

    if (hasErrors(issues, 'factory-policy')) {
        mark(stages, 'factory-policy', 'failed');
        return failure(
            issues,
            stages,
            buildSummary(canonicalCase, authoring.category),
            'factory-policy'
        );
    }

    // Advisory warnings
    const profile = getAuthoringProfile(investigation.difficulty);

    if (
        authoring.intendedDifficulty !== investigation.difficulty
    ) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'factory-policy',
            code: 'DIFFICULTY_METADATA_MISMATCH',
            path: 'authoring.intendedDifficulty',
            message:
                'Intended difficulty metadata does not match ' +
                'public investigation.difficulty.',
        });
    }

    if (
        canonicalCase.public.suspects.length <
            profile.suspectCountMin ||
        canonicalCase.public.suspects.length >
            profile.suspectCountMax
    ) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'factory-policy',
            code: 'SUSPECT_COUNT_OUTSIDE_PROFILE',
            path: 'case.public.suspects',
            message:
                `Suspect count ${canonicalCase.public.suspects.length} ` +
                `is outside the ${profile.label} recommendation ` +
                `${profile.suspectCountMin}–${profile.suspectCountMax}.`,
        });
    }

    if (
        canonicalCase.public.evidence.length <
            profile.evidenceCountMin ||
        canonicalCase.public.evidence.length >
            profile.evidenceCountMax
    ) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'factory-policy',
            code: 'EVIDENCE_COUNT_OUTSIDE_PROFILE',
            path: 'case.public.evidence',
            message:
                `Evidence count ${canonicalCase.public.evidence.length} ` +
                `is outside the ${profile.label} recommendation ` +
                `${profile.evidenceCountMin}–${profile.evidenceCountMax}.`,
        });
    }

    if (
        canonicalCase.public.motives.length <
            profile.motiveCountMin ||
        canonicalCase.public.motives.length >
            profile.motiveCountMax
    ) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'factory-policy',
            code: 'MOTIVE_COUNT_OUTSIDE_PROFILE',
            path: 'case.public.motives',
            message:
                `Motive count ${canonicalCase.public.motives.length} ` +
                `is outside the ${profile.label} recommendation ` +
                `${profile.motiveCountMin}–${profile.motiveCountMax}.`,
        });
    }

    if (
        investigation.estimatedMinutes <
            profile.estimatedMinutesMin ||
        investigation.estimatedMinutes >
            profile.estimatedMinutesMax
    ) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'factory-policy',
            code: 'ESTIMATED_MINUTES_OUTSIDE_PROFILE',
            path: 'case.public.investigation.estimatedMinutes',
            message:
                `estimatedMinutes ${investigation.estimatedMinutes} ` +
                `is outside the ${profile.label} recommendation ` +
                `${profile.estimatedMinutesMin}–` +
                `${profile.estimatedMinutesMax}.`,
        });
    }

    const narrativeChars =
        introduction.join('').length +
        suspects.reduce(
            (sum, item) => sum + item.statement.length,
            0
        ) +
        evidence.reduce(
            (sum, item) => sum + item.description.length,
            0
        );

    if (narrativeChars > 12000) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'factory-policy',
            code: 'NARRATIVE_LENGTH_HIGH',
            path: 'case.public',
            message:
                'Public narrative text is unusually long for mobile reading.',
        });
    }

    const existingTitles = new Set(
        (options.existingTitles ?? []).map((item) =>
            item.trim().toLowerCase()
        )
    );
    const existingLocations = new Set(
        (options.existingLocations ?? []).map((item) =>
            item.trim().toLowerCase()
        )
    );

    if (
        existingTitles.has(
            canonicalCase.public.title.trim().toLowerCase()
        )
    ) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'factory-policy',
            code: 'REPEATED_TITLE',
            path: 'case.public.title',
            message:
                'Title matches an existing registered case title.',
        });
    }

    if (
        existingLocations.has(
            canonicalCase.public.location.trim().toLowerCase()
        )
    ) {
        addIssue(issues, {
            severity: 'warning',
            stage: 'factory-policy',
            code: 'REPEATED_LOCATION',
            path: 'case.public.location',
            message:
                'Location matches an existing registered case location.',
        });
    }

    mark(
        stages,
        'factory-policy',
        issues.some(
            (issue) =>
                issue.stage === 'factory-policy' &&
                issue.severity === 'warning'
        )
            ? 'warning'
            : 'passed'
    );

    const warnings = issues.filter(
        (issue) => issue.severity === 'warning'
    );

    return {
        valid: true,
        errorCount: 0,
        warningCount: warnings.length,
        issues,
        stages: finalizeStages(stages),
        summary: buildSummary(canonicalCase, authoring.category),
        canonicalDraft: {
            authoring,
            case: canonicalCase,
        },
    };
}
