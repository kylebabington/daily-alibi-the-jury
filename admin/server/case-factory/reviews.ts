import type { AdvancedPrivateCase } from '../../../src/server/game/case';
import { isRecord } from '../../../src/server/game/validation';

import {
    CASE_FACTORY_LIMITS,
    utf8ByteLength,
} from '../../src/services/caseFactoryLimits';
import {
    REVIEW_CONTRACT_VERSION,
    type AdversarialFinding,
    type AdversarialFindingCategory,
    type AdversarialReviewPayload,
    type AdversarialReviewValidationResult,
    type AdversarialSeverity,
    type BlindAlternativeVerdict,
    type BlindDetectiveReviewPayload,
    type BlindReviewValidationResult,
    type BlindVerdictComparison,
    type ReviewCurrency,
    type ReviewValidationIssue,
    type PersistedAdversarialReview,
    type PersistedBlindReview,
    type DraftReviewBundle,
    type ReviewStageSnapshot,
} from '../../src/types/caseFactoryReview';

const DANGEROUS_KEYS = new Set([
    '__proto__',
    'constructor',
    'prototype',
]);

const ADVERSARIAL_CATEGORIES = new Set<AdversarialFindingCategory>([
    'alternative-valid-verdict',
    'alternative-motive',
    'alternative-evidence',
    'contradictory-evidence',
    'chronology',
    'unsupported-deduction',
    'implausible-behavior',
    'answer-leakage',
    'unresolved-red-herring',
    'unfair-gap',
    'difficulty-inconsistency',
    'evidence-selection-fairness',
    'red-herring-clarity',
    'other',
]);

const ADVERSARIAL_SEVERITIES = new Set<AdversarialSeverity>([
    'low',
    'moderate',
    'high',
]);

function addIssue(
    issues: ReviewValidationIssue[],
    issue: ReviewValidationIssue
): void {
    issues.push(issue);
}

function hasErrors(issues: ReviewValidationIssue[]): boolean {
    return issues.some((issue) => issue.severity === 'error');
}

function rejectDangerousKeys(
    value: Record<string, unknown>,
    path: string,
    issues: ReviewValidationIssue[]
): void {
    for (const key of Object.keys(value)) {
        if (DANGEROUS_KEYS.has(key)) {
            addIssue(issues, {
                severity: 'error',
                code: 'DANGEROUS_PROPERTY',
                path: `${path}.${key}`,
                message: `Property "${key}" is not allowed.`,
            });
        }
    }
}

function requireFiniteConfidence(
    value: unknown,
    path: string,
    issues: ReviewValidationIssue[]
): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_CONFIDENCE',
            path,
            message: 'Confidence must be a finite number between 0 and 1.',
        });
        return null;
    }

    if (value < 0 || value > 1) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_CONFIDENCE',
            path,
            message: 'Confidence must be between 0 and 1 inclusive.',
        });
        return null;
    }

    return value;
}

function parseStringArray(
    value: unknown,
    path: string,
    issues: ReviewValidationIssue[],
    maxItems: number,
    maxLength: number
): string[] | null {
    if (!Array.isArray(value)) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_ARRAY',
            path,
            message: 'Expected an array of strings.',
        });
        return null;
    }

    if (value.length > maxItems) {
        addIssue(issues, {
            severity: 'error',
            code: 'ARRAY_TOO_LARGE',
            path,
            message: `Array exceeds maximum length ${maxItems}.`,
        });
        return null;
    }

    const result: string[] = [];

    for (let index = 0; index < value.length; index += 1) {
        const item = value[index];
        if (typeof item !== 'string') {
            addIssue(issues, {
                severity: 'error',
                code: 'INVALID_STRING',
                path: `${path}[${index}]`,
                message: 'Expected a string.',
            });
            continue;
        }

        if (item.length > maxLength) {
            addIssue(issues, {
                severity: 'error',
                code: 'STRING_TOO_LONG',
                path: `${path}[${index}]`,
                message: `String exceeds ${maxLength} characters.`,
            });
            continue;
        }

        result.push(item);
    }

    return hasErrors(issues) ? null : result;
}

function parseNullableId(
    value: unknown,
    path: string,
    issues: ReviewValidationIssue[],
    knownIds: ReadonlySet<string>,
    kind: string
): string | null | undefined {
    if (value === null) {
        return null;
    }

    if (typeof value !== 'string' || value.trim().length === 0) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_ID',
            path,
            message: `${kind} must be a non-empty string or null.`,
        });
        return undefined;
    }

    if (!knownIds.has(value)) {
        addIssue(issues, {
            severity: 'error',
            code: 'UNKNOWN_REFERENCE',
            path,
            message: `${kind} "${value}" is not present in the public case.`,
        });
        return undefined;
    }

    return value;
}

function parseFinding(
    value: unknown,
    path: string,
    issues: ReviewValidationIssue[],
    knownIds: ReadonlySet<string>
): AdversarialFinding | null {
    if (!isRecord(value)) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_FINDING',
            path,
            message: 'Finding must be an object.',
        });
        return null;
    }

    rejectDangerousKeys(value, path, issues);

    if (
        typeof value.category !== 'string' ||
        !ADVERSARIAL_CATEGORIES.has(
            value.category as AdversarialFindingCategory
        )
    ) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_FINDING_CATEGORY',
            path: `${path}.category`,
            message: 'Unknown or missing finding category.',
        });
        return null;
    }

    if (
        typeof value.detail !== 'string' ||
        value.detail.trim().length === 0 ||
        value.detail.length > CASE_FACTORY_LIMITS.maxStringLength
    ) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_FINDING_DETAIL',
            path: `${path}.detail`,
            message: 'Finding detail must be non-empty prose within limits.',
        });
        return null;
    }

    let relatedIds: string[] = [];

    if (value.relatedIds !== undefined) {
        const parsed = parseStringArray(
            value.relatedIds,
            `${path}.relatedIds`,
            issues,
            16,
            CASE_FACTORY_LIMITS.maxNameLength
        );
        if (parsed === null) {
            return null;
        }

        for (const id of parsed) {
            if (!knownIds.has(id)) {
                addIssue(issues, {
                    severity: 'error',
                    code: 'UNKNOWN_REFERENCE',
                    path: `${path}.relatedIds`,
                    message: `Related id "${id}" is not present in the public case.`,
                });
            }
        }

        relatedIds = parsed;
    }

    return {
        category: value.category as AdversarialFindingCategory,
        detail: value.detail.trim(),
        relatedIds,
    };
}

function parseFindingArray(
    value: unknown,
    path: string,
    issues: ReviewValidationIssue[],
    knownIds: ReadonlySet<string>
): AdversarialFinding[] | null {
    if (!Array.isArray(value)) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_ARRAY',
            path,
            message: 'Expected an array of findings.',
        });
        return null;
    }

    if (value.length > 48) {
        addIssue(issues, {
            severity: 'error',
            code: 'ARRAY_TOO_LARGE',
            path,
            message: 'Findings array exceeds maximum length 48.',
        });
        return null;
    }

    const findings: AdversarialFinding[] = [];

    for (let index = 0; index < value.length; index += 1) {
        const finding = parseFinding(
            value[index],
            `${path}[${index}]`,
            issues,
            knownIds
        );
        if (finding) {
            findings.push(finding);
        }
    }

    return hasErrors(issues) ? null : findings;
}

function parseBoolean(
    value: unknown,
    path: string,
    issues: ReviewValidationIssue[]
): boolean | null {
    if (typeof value !== 'boolean') {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_BOOLEAN',
            path,
            message: 'Expected a boolean.',
        });
        return null;
    }

    return value;
}

const MAX_ALTERNATIVE_EVIDENCE_COMBINATIONS = 16;

function parseEvidenceCombinations(
    value: unknown,
    path: string,
    issues: ReviewValidationIssue[],
    evidenceIds: ReadonlySet<string>,
    requiredCount: number
): string[][] | null {
    if (!Array.isArray(value)) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_ARRAY',
            path,
            message:
                'Expected an array of evidence-id combinations.',
        });
        return null;
    }

    if (value.length > MAX_ALTERNATIVE_EVIDENCE_COMBINATIONS) {
        addIssue(issues, {
            severity: 'error',
            code: 'ARRAY_TOO_LARGE',
            path,
            message: `Array exceeds maximum length ${MAX_ALTERNATIVE_EVIDENCE_COMBINATIONS}.`,
        });
        return null;
    }

    const combinations: string[][] = [];

    for (let index = 0; index < value.length; index += 1) {
        const itemPath = `${path}[${index}]`;
        const item = value[index];

        if (!Array.isArray(item)) {
            addIssue(issues, {
                severity: 'error',
                code: 'INVALID_EVIDENCE_COMBINATION',
                path: itemPath,
                message: `Expected an array of ${requiredCount} unique evidence identifiers.`,
            });
            continue;
        }

        if (item.length !== requiredCount) {
            addIssue(issues, {
                severity: 'error',
                code: 'INVALID_EVIDENCE_COUNT',
                path: itemPath,
                message: `Expected an array of ${requiredCount} unique evidence identifiers.`,
            });
            continue;
        }

        const combination: string[] = [];
        let itemValid = true;

        for (let idIndex = 0; idIndex < item.length; idIndex += 1) {
            const id = item[idIndex];
            const idPath = `${itemPath}[${idIndex}]`;

            if (typeof id !== 'string' || id.trim().length === 0) {
                addIssue(issues, {
                    severity: 'error',
                    code: 'INVALID_STRING',
                    path: idPath,
                    message: 'Expected a non-empty evidence id string.',
                });
                itemValid = false;
                continue;
            }

            if (id.length > CASE_FACTORY_LIMITS.maxNameLength) {
                addIssue(issues, {
                    severity: 'error',
                    code: 'STRING_TOO_LONG',
                    path: idPath,
                    message: `Evidence id exceeds ${CASE_FACTORY_LIMITS.maxNameLength} characters.`,
                });
                itemValid = false;
                continue;
            }

            if (!evidenceIds.has(id)) {
                addIssue(issues, {
                    severity: 'error',
                    code: 'UNKNOWN_REFERENCE',
                    path: idPath,
                    message: `Evidence "${id}" is not present in the public case.`,
                });
                itemValid = false;
                continue;
            }

            combination.push(id);
        }

        if (new Set(combination).size !== combination.length) {
            addIssue(issues, {
                severity: 'error',
                code: 'DUPLICATE_EVIDENCE',
                path: itemPath,
                message: `Expected an array of ${requiredCount} unique evidence identifiers.`,
            });
            itemValid = false;
        }

        if (itemValid) {
            combinations.push(combination);
        }
    }

    return hasErrors(issues) ? null : combinations;
}

export function compareBlindVerdict(
    review: BlindDetectiveReviewPayload,
    gameCase: AdvancedPrivateCase
): BlindVerdictComparison {
    const solution = gameCase.solution;
    const required = gameCase.public.investigation.requiredEvidenceCount;
    const supporting = new Set(review.supportingEvidenceIds);
    const intended = new Set(solution.evidenceIds);

    const matchedEvidenceIds = solution.evidenceIds.filter((id) =>
        supporting.has(id)
    );
    const missedEvidenceIds = solution.evidenceIds.filter(
        (id) => !supporting.has(id)
    );
    const extraEvidenceIds = review.supportingEvidenceIds.filter(
        (id) => !intended.has(id)
    );

    const suspectMatch =
        review.mostLikelySuspectId === solution.suspectId;
    const motiveMatch =
        review.mostLikelyMotiveId === solution.motiveId;
    const evidenceMatchCount = matchedEvidenceIds.length;

    let agreement: BlindVerdictComparison['agreement'] = 'none';

    if (suspectMatch && motiveMatch && evidenceMatchCount === required) {
        agreement = 'full';
    } else if (
        suspectMatch ||
        motiveMatch ||
        evidenceMatchCount > 0
    ) {
        agreement = 'partial';
    }

    return {
        suspectMatch,
        motiveMatch,
        evidenceMatchCount,
        requiredEvidenceCount: required,
        matchedEvidenceIds,
        missedEvidenceIds,
        extraEvidenceIds,
        agreement,
        establishesApproval: false,
    };
}

export function validateBlindReviewImport(input: {
    rawText: string;
    gameCase: AdvancedPrivateCase;
}): BlindReviewValidationResult {
    const issues: ReviewValidationIssue[] = [];

    if (utf8ByteLength(input.rawText) > CASE_FACTORY_LIMITS.maxRawJsonBytes) {
        addIssue(issues, {
            severity: 'error',
            code: 'OVERSIZED_INPUT',
            path: '$',
            message: 'Review JSON exceeds the raw byte limit.',
        });
        return {
            valid: false,
            errorCount: 1,
            warningCount: 0,
            issues,
            payload: null,
        };
    }

    if (input.rawText.trim().length === 0) {
        addIssue(issues, {
            severity: 'error',
            code: 'EMPTY_INPUT',
            path: '$',
            message: 'Review JSON is empty.',
        });
        return {
            valid: false,
            errorCount: 1,
            warningCount: 0,
            issues,
            payload: null,
        };
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(input.rawText) as unknown;
    } catch {
        addIssue(issues, {
            severity: 'error',
            code: 'MALFORMED_JSON',
            path: '$',
            message: 'Review JSON is malformed.',
        });
        return {
            valid: false,
            errorCount: 1,
            warningCount: 0,
            issues,
            payload: null,
        };
    }

    if (!isRecord(parsed)) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_ROOT',
            path: '$',
            message: 'Review root must be an object.',
        });
        return {
            valid: false,
            errorCount: 1,
            warningCount: 0,
            issues,
            payload: null,
        };
    }

    rejectDangerousKeys(parsed, '$', issues);

    if (parsed.reviewContractVersion !== REVIEW_CONTRACT_VERSION) {
        addIssue(issues, {
            severity: 'error',
            code: 'UNSUPPORTED_REVIEW_VERSION',
            path: 'reviewContractVersion',
            message: `Supported review contract version is ${REVIEW_CONTRACT_VERSION}.`,
        });
    }

    if (parsed.stage !== 'blind-detective') {
        addIssue(issues, {
            severity: 'error',
            code: 'INCORRECT_REVIEW_STAGE',
            path: 'stage',
            message: 'Stage must be "blind-detective".',
        });
    }

    if (
        'approvalStatus' in parsed ||
        'qualityReviewStatus' in parsed ||
        'exportEligible' in parsed
    ) {
        addIssue(issues, {
            severity: 'warning',
            code: 'WORKFLOW_CLAIM_IGNORED',
            path: '$',
            message:
                'Imported workflow or approval claims are ignored.',
        });
    }

    const suspectIds = new Set(
        input.gameCase.public.suspects.map((item) => item.id)
    );
    const motiveIds = new Set(
        input.gameCase.public.motives.map((item) => item.id)
    );
    const evidenceIds = new Set(
        input.gameCase.public.evidence.map((item) => item.id)
    );

    const mostLikelySuspectId = parseNullableId(
        parsed.mostLikelySuspectId,
        'mostLikelySuspectId',
        issues,
        suspectIds,
        'Suspect'
    );
    const mostLikelyMotiveId = parseNullableId(
        parsed.mostLikelyMotiveId,
        'mostLikelyMotiveId',
        issues,
        motiveIds,
        'Motive'
    );

    const supporting = parseStringArray(
        parsed.supportingEvidenceIds,
        'supportingEvidenceIds',
        issues,
        CASE_FACTORY_LIMITS.maxEvidence,
        CASE_FACTORY_LIMITS.maxNameLength
    );

    if (supporting) {
        if (supporting.length !== 3) {
            addIssue(issues, {
                severity: 'error',
                code: 'INVALID_EVIDENCE_COUNT',
                path: 'supportingEvidenceIds',
                message: 'Supporting evidence must list exactly three ids.',
            });
        }

        if (new Set(supporting).size !== supporting.length) {
            addIssue(issues, {
                severity: 'error',
                code: 'DUPLICATE_EVIDENCE',
                path: 'supportingEvidenceIds',
                message: 'Supporting evidence ids must be unique.',
            });
        }

        for (const id of supporting) {
            if (!evidenceIds.has(id)) {
                addIssue(issues, {
                    severity: 'error',
                    code: 'UNKNOWN_REFERENCE',
                    path: 'supportingEvidenceIds',
                    message: `Evidence "${id}" is not present in the public case.`,
                });
            }
        }
    }

    const confidence = requireFiniteConfidence(
        parsed.confidence,
        'confidence',
        issues
    );

    const ambiguities = parseStringArray(
        parsed.ambiguities,
        'ambiguities',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const missingInformation = parseStringArray(
        parsed.missingInformation,
        'missingInformation',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const notes = parseStringArray(
        parsed.notes,
        'notes',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );

    const alternativeVerdicts: BlindAlternativeVerdict[] = [];

    if (!Array.isArray(parsed.alternativeVerdicts)) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_ARRAY',
            path: 'alternativeVerdicts',
            message: 'alternativeVerdicts must be an array.',
        });
    } else if (parsed.alternativeVerdicts.length > 16) {
        addIssue(issues, {
            severity: 'error',
            code: 'ARRAY_TOO_LARGE',
            path: 'alternativeVerdicts',
            message: 'Too many alternative verdicts.',
        });
    } else {
        for (
            let index = 0;
            index < parsed.alternativeVerdicts.length;
            index += 1
        ) {
            const item = parsed.alternativeVerdicts[index];
            const path = `alternativeVerdicts[${index}]`;

            if (!isRecord(item)) {
                addIssue(issues, {
                    severity: 'error',
                    code: 'INVALID_OBJECT',
                    path,
                    message: 'Alternative verdict must be an object.',
                });
                continue;
            }

            rejectDangerousKeys(item, path, issues);

            const suspectId = parseNullableId(
                item.suspectId,
                `${path}.suspectId`,
                issues,
                suspectIds,
                'Suspect'
            );
            const motiveId = parseNullableId(
                item.motiveId,
                `${path}.motiveId`,
                issues,
                motiveIds,
                'Motive'
            );
            const evidence = parseStringArray(
                item.evidenceIds,
                `${path}.evidenceIds`,
                issues,
                8,
                CASE_FACTORY_LIMITS.maxNameLength
            );

            if (evidence) {
                for (const id of evidence) {
                    if (!evidenceIds.has(id)) {
                        addIssue(issues, {
                            severity: 'error',
                            code: 'UNKNOWN_REFERENCE',
                            path: `${path}.evidenceIds`,
                            message: `Evidence "${id}" is not present in the public case.`,
                        });
                    }
                }
            }

            if (
                typeof item.rationale !== 'string' ||
                item.rationale.trim().length === 0 ||
                item.rationale.length >
                    CASE_FACTORY_LIMITS.maxStringLength
            ) {
                addIssue(issues, {
                    severity: 'error',
                    code: 'INVALID_RATIONALE',
                    path: `${path}.rationale`,
                    message: 'Rationale must be non-empty prose.',
                });
            }

            if (
                typeof suspectId === 'string' &&
                motiveId !== undefined &&
                evidence &&
                typeof item.rationale === 'string'
            ) {
                alternativeVerdicts.push({
                    suspectId,
                    motiveId,
                    evidenceIds: evidence,
                    rationale: item.rationale.trim(),
                });
            }
        }
    }

    const errorCount = issues.filter(
        (issue) => issue.severity === 'error'
    ).length;
    const warningCount = issues.filter(
        (issue) => issue.severity === 'warning'
    ).length;

    if (
        errorCount > 0 ||
        mostLikelySuspectId === undefined ||
        mostLikelyMotiveId === undefined ||
        !supporting ||
        confidence === null ||
        !ambiguities ||
        !missingInformation ||
        !notes
    ) {
        return {
            valid: false,
            errorCount: Math.max(errorCount, 1),
            warningCount,
            issues,
            payload: null,
        };
    }

    const payload: BlindDetectiveReviewPayload = {
        reviewContractVersion: REVIEW_CONTRACT_VERSION,
        stage: 'blind-detective',
        mostLikelySuspectId,
        mostLikelyMotiveId,
        supportingEvidenceIds: supporting,
        alternativeVerdicts,
        confidence,
        ambiguities,
        missingInformation,
        notes,
    };

    return {
        valid: true,
        errorCount: 0,
        warningCount,
        issues,
        payload,
    };
}

export function validateAdversarialReviewImport(input: {
    rawText: string;
    gameCase: AdvancedPrivateCase;
}): AdversarialReviewValidationResult {
    const issues: ReviewValidationIssue[] = [];

    if (utf8ByteLength(input.rawText) > CASE_FACTORY_LIMITS.maxRawJsonBytes) {
        addIssue(issues, {
            severity: 'error',
            code: 'OVERSIZED_INPUT',
            path: '$',
            message: 'Review JSON exceeds the raw byte limit.',
        });
        return {
            valid: false,
            errorCount: 1,
            warningCount: 0,
            issues,
            payload: null,
        };
    }

    if (input.rawText.trim().length === 0) {
        addIssue(issues, {
            severity: 'error',
            code: 'EMPTY_INPUT',
            path: '$',
            message: 'Review JSON is empty.',
        });
        return {
            valid: false,
            errorCount: 1,
            warningCount: 0,
            issues,
            payload: null,
        };
    }

    let parsed: unknown;

    try {
        parsed = JSON.parse(input.rawText) as unknown;
    } catch {
        addIssue(issues, {
            severity: 'error',
            code: 'MALFORMED_JSON',
            path: '$',
            message: 'Review JSON is malformed.',
        });
        return {
            valid: false,
            errorCount: 1,
            warningCount: 0,
            issues,
            payload: null,
        };
    }

    if (!isRecord(parsed)) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_ROOT',
            path: '$',
            message: 'Review root must be an object.',
        });
        return {
            valid: false,
            errorCount: 1,
            warningCount: 0,
            issues,
            payload: null,
        };
    }

    rejectDangerousKeys(parsed, '$', issues);

    if (parsed.reviewContractVersion !== REVIEW_CONTRACT_VERSION) {
        addIssue(issues, {
            severity: 'error',
            code: 'UNSUPPORTED_REVIEW_VERSION',
            path: 'reviewContractVersion',
            message: `Supported review contract version is ${REVIEW_CONTRACT_VERSION}.`,
        });
    }

    if (parsed.stage !== 'adversarial') {
        addIssue(issues, {
            severity: 'error',
            code: 'INCORRECT_REVIEW_STAGE',
            path: 'stage',
            message: 'Stage must be "adversarial".',
        });
    }

    if (
        'approvalStatus' in parsed ||
        'qualityReviewStatus' in parsed ||
        'exportEligible' in parsed
    ) {
        addIssue(issues, {
            severity: 'warning',
            code: 'WORKFLOW_CLAIM_IGNORED',
            path: '$',
            message:
                'Imported workflow or approval claims are ignored.',
        });
    }

    const knownIds = new Set<string>([
        ...input.gameCase.public.suspects.map((item) => item.id),
        ...input.gameCase.public.motives.map((item) => item.id),
        ...input.gameCase.public.evidence.map((item) => item.id),
    ]);
    const evidenceIds = new Set(
        input.gameCase.public.evidence.map((item) => item.id)
    );
    const requiredEvidenceCount =
        input.gameCase.public.investigation.requiredEvidenceCount;

    const blockingDefects = parseFindingArray(
        parsed.blockingDefects,
        'blockingDefects',
        issues,
        knownIds
    );
    const advisorySuggestions = parseFindingArray(
        parsed.advisorySuggestions,
        'advisorySuggestions',
        issues,
        knownIds
    );

    const multipleSuspectsPlausible = parseBoolean(
        parsed.multipleSuspectsPlausible,
        'multipleSuspectsPlausible',
        issues
    );
    const multipleMotivesEquallyDefensible = parseBoolean(
        parsed.multipleMotivesEquallyDefensible,
        'multipleMotivesEquallyDefensible',
        issues
    );
    const scoringEvidenceDistinguishable = parseBoolean(
        parsed.scoringEvidenceDistinguishable,
        'scoringEvidenceDistinguishable',
        issues
    );
    const explanationIntroducesUnavailableFacts = parseBoolean(
        parsed.explanationIntroducesUnavailableFacts,
        'explanationIntroducesUnavailableFacts',
        issues
    );
    const chronologyConsistent = parseBoolean(
        parsed.chronologyConsistent,
        'chronologyConsistent',
        issues
    );
    const physicalConstraintsConsistent = parseBoolean(
        parsed.physicalConstraintsConsistent,
        'physicalConstraintsConsistent',
        issues
    );

    const alternativeEvidenceCombinations = parseEvidenceCombinations(
        parsed.alternativeEvidenceCombinations,
        'alternativeEvidenceCombinations',
        issues,
        evidenceIds,
        requiredEvidenceCount
    );
    const contradictions = parseStringArray(
        parsed.contradictions,
        'contradictions',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const chronologyProblems = parseStringArray(
        parsed.chronologyProblems,
        'chronologyProblems',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const unsupportedDeductions = parseStringArray(
        parsed.unsupportedDeductions,
        'unsupportedDeductions',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const implausibleBehavior = parseStringArray(
        parsed.implausibleBehavior,
        'implausibleBehavior',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const answerLeakage = parseStringArray(
        parsed.answerLeakage,
        'answerLeakage',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const unresolvedRedHerrings = parseStringArray(
        parsed.unresolvedRedHerrings,
        'unresolvedRedHerrings',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const unfairGaps = parseStringArray(
        parsed.unfairGaps,
        'unfairGaps',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );
    const difficultyInconsistencies = parseStringArray(
        parsed.difficultyInconsistencies,
        'difficultyInconsistencies',
        issues,
        32,
        CASE_FACTORY_LIMITS.maxStringLength
    );

    if (
        typeof parsed.severity !== 'string' ||
        !ADVERSARIAL_SEVERITIES.has(parsed.severity as AdversarialSeverity)
    ) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_SEVERITY',
            path: 'severity',
            message: 'severity must be low, moderate, or high.',
        });
    }

    if (
        typeof parsed.summary !== 'string' ||
        parsed.summary.trim().length === 0 ||
        parsed.summary.length > CASE_FACTORY_LIMITS.maxStringLength
    ) {
        addIssue(issues, {
            severity: 'error',
            code: 'INVALID_SUMMARY',
            path: 'summary',
            message: 'summary must be non-empty prose within limits.',
        });
    }

    if (
        Array.isArray(parsed.blockingDefects) &&
        parsed.blockingDefects.length === 0 &&
        Array.isArray(parsed.advisorySuggestions) &&
        parsed.advisorySuggestions.length === 0
    ) {
        addIssue(issues, {
            severity: 'warning',
            code: 'EMPTY_FINDINGS',
            path: '$',
            message:
                'Empty findings are accepted but do not prove narrative quality or establish approval.',
        });
    }

    const errorCount = issues.filter(
        (issue) => issue.severity === 'error'
    ).length;
    const warningCount = issues.filter(
        (issue) => issue.severity === 'warning'
    ).length;

    if (
        errorCount > 0 ||
        !blockingDefects ||
        !advisorySuggestions ||
        multipleSuspectsPlausible === null ||
        multipleMotivesEquallyDefensible === null ||
        scoringEvidenceDistinguishable === null ||
        explanationIntroducesUnavailableFacts === null ||
        chronologyConsistent === null ||
        physicalConstraintsConsistent === null ||
        !alternativeEvidenceCombinations ||
        !contradictions ||
        !chronologyProblems ||
        !unsupportedDeductions ||
        !implausibleBehavior ||
        !answerLeakage ||
        !unresolvedRedHerrings ||
        !unfairGaps ||
        !difficultyInconsistencies ||
        typeof parsed.severity !== 'string' ||
        typeof parsed.summary !== 'string'
    ) {
        return {
            valid: false,
            errorCount: Math.max(errorCount, 1),
            warningCount,
            issues,
            payload: null,
        };
    }

    const payload: AdversarialReviewPayload = {
        reviewContractVersion: REVIEW_CONTRACT_VERSION,
        stage: 'adversarial',
        blockingDefects,
        advisorySuggestions,
        multipleSuspectsPlausible,
        multipleMotivesEquallyDefensible,
        alternativeEvidenceCombinations,
        scoringEvidenceDistinguishable,
        explanationIntroducesUnavailableFacts,
        chronologyConsistent,
        physicalConstraintsConsistent,
        contradictions,
        chronologyProblems,
        unsupportedDeductions,
        implausibleBehavior,
        answerLeakage,
        unresolvedRedHerrings,
        unfairGaps,
        difficultyInconsistencies,
        severity: parsed.severity as AdversarialSeverity,
        summary: parsed.summary.trim(),
    };

    return {
        valid: true,
        errorCount: 0,
        warningCount,
        issues,
        payload,
    };
}

export function deriveReviewCurrency(input: {
    draftId: string;
    revision: number;
    contentFingerprint: string;
    review:
        | PersistedBlindReview
        | PersistedAdversarialReview
        | null;
}): ReviewCurrency {
    if (!input.review) {
        return 'pending';
    }

    if (
        input.review.draftId !== input.draftId ||
        input.review.reviewContractVersion !== REVIEW_CONTRACT_VERSION
    ) {
        return 'invalid';
    }

    if (
        input.review.revision !== input.revision ||
        input.review.contentFingerprint !== input.contentFingerprint
    ) {
        return 'outdated';
    }

    return 'current';
}

export function buildReviewBundle(input: {
    draftId: string;
    revision: number;
    contentFingerprint: string;
    blind: PersistedBlindReview | null;
    adversarial: PersistedAdversarialReview | null;
}): DraftReviewBundle {
    const blindCurrency = deriveReviewCurrency({
        draftId: input.draftId,
        revision: input.revision,
        contentFingerprint: input.contentFingerprint,
        review: input.blind,
    });
    const adversarialCurrency = deriveReviewCurrency({
        draftId: input.draftId,
        revision: input.revision,
        contentFingerprint: input.contentFingerprint,
        review: input.adversarial,
    });

    const toSnapshot = (
        currency: ReviewCurrency,
        review:
            | PersistedBlindReview
            | PersistedAdversarialReview
            | null
    ): ReviewStageSnapshot => ({
        currency,
        revision: review?.revision ?? null,
        contentFingerprint: review?.contentFingerprint ?? null,
        importedAt: review?.importedAt ?? null,
    });

    return {
        draftId: input.draftId,
        revision: input.revision,
        contentFingerprint: input.contentFingerprint,
        blind: input.blind,
        adversarial: input.adversarial,
        blindStatus: toSnapshot(blindCurrency, input.blind),
        adversarialStatus: toSnapshot(
            adversarialCurrency,
            input.adversarial
        ),
        reviewsRecordedForCurrentRevision:
            blindCurrency === 'current' &&
            adversarialCurrency === 'current',
        blockingFindingsPresent:
            adversarialCurrency === 'current' &&
            (input.adversarial?.hasBlockingDefects ?? false),
    };
}
