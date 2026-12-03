import type { AdvancedPrivateCase } from '../../../src/server/game/case';
import { isRecord } from '../../../src/server/game/validation';

import type {
    ApprovalReadinessCheck,
    ApprovalReadinessReport,
    EffectiveApprovalSnapshot,
    EffectiveApprovalStatus,
    ExportPayload,
    ExportResult,
    HumanDecisionKind,
    PersistedHumanDecision,
} from '../../src/types/caseFactoryApproval';
import type {
    CaseFactoryValidationResult,
    PersistedCaseFactoryDraft,
} from '../../src/types/caseFactoryDraft';
import type { DraftReviewBundle } from '../../src/types/caseFactoryReview';
import { CASE_FACTORY_LIMITS } from '../../src/services/caseFactoryLimits';

import {
    fingerprintAdversarialReview,
    fingerprintBlindReview,
    fingerprintCanonicalCase,
} from './fingerprint';
import { validateCaseFactoryImport } from './validate';
import type { RegistryCaseRef } from '../../src/services/caseFactoryIdentity';

const MAX_NOTES_LENGTH = 2000;

export function isPersistedHumanDecision(
    value: unknown
): value is PersistedHumanDecision {
    if (!isRecord(value)) {
        return false;
    }

    const acknowledgements = value.acknowledgements;

    return (
        typeof value.draftId === 'string' &&
        typeof value.revision === 'number' &&
        typeof value.contentFingerprint === 'string' &&
        typeof value.blindReviewFingerprint === 'string' &&
        typeof value.adversarialReviewFingerprint === 'string' &&
        (value.decision === 'approve' ||
            value.decision === 'request-revision' ||
            value.decision === 'reject') &&
        typeof value.decidedAt === 'string' &&
        (value.notes === null || typeof value.notes === 'string') &&
        isRecord(acknowledgements) &&
        acknowledgements.reviewedMysteryAndSolution === true &&
        typeof acknowledgements.consideredAdvisoryFindings ===
            'boolean' &&
        typeof acknowledgements.consideredVerdictDisagreement ===
            'boolean'
    );
}

export function revalidatePersistedDraft(input: {
    draft: PersistedCaseFactoryDraft;
    registryCases: readonly RegistryCaseRef[];
    draftCaseIds: readonly string[];
    draftCaseNumbers: readonly number[];
    existingTitles?: readonly string[];
    existingLocations?: readonly string[];
}): CaseFactoryValidationResult {
    const rawText = JSON.stringify(
        {
            authoring: {
                ...input.draft.authoring,
                draftId: input.draft.draftId,
                revision: input.draft.revision,
                qualityReviewStatus: 'pending',
            },
            case: input.draft.case,
        },
        null,
        2
    );

    return validateCaseFactoryImport({
        rawText,
        assignedIdentity: {
            id: input.draft.case.public.id,
            number: input.draft.case.public.number,
        },
        registryCases: input.registryCases,
        draftCaseIds: input.draftCaseIds,
        draftCaseNumbers: input.draftCaseNumbers,
        excludeDraftCaseId: input.draft.case.public.id,
        excludeDraftCaseNumber: input.draft.case.public.number,
        existingTitles: input.existingTitles,
        existingLocations: input.existingLocations,
    });
}

function stageFailed(
    validation: CaseFactoryValidationResult | null,
    stage: string
): boolean {
    if (!validation) {
        return true;
    }

    return validation.stages.some(
        (item) => item.stage === stage && item.status === 'failed'
    );
}

export function evaluateApprovalReadiness(input: {
    draft: PersistedCaseFactoryDraft;
    reviews: DraftReviewBundle;
    validation: CaseFactoryValidationResult;
}): ApprovalReadinessReport {
    const { draft, reviews, validation } = input;
    const checks: ApprovalReadinessCheck[] = [];

    const expectedFingerprint = fingerprintCanonicalCase({
        authoring: draft.authoring,
        case: draft.case,
    });

    checks.push({
        id: 'draft-exists',
        passed: true,
        blocking: true,
        message: 'Draft is present.',
    });

    checks.push({
        id: 'fingerprint-consistency',
        passed: draft.contentFingerprint === expectedFingerprint,
        blocking: true,
        message:
            draft.contentFingerprint === expectedFingerprint
                ? 'Draft fingerprint matches canonical content.'
                : 'Draft fingerprint is inconsistent with canonical content.',
    });

    const structureOk =
        validation.valid ||
        (!stageFailed(validation, 'runtime-structure') &&
            !stageFailed(validation, 'authoring-contract') &&
            !stageFailed(validation, 'json-syntax') &&
            !stageFailed(validation, 'input-safety'));

    checks.push({
        id: 'structural-validation',
        passed: Boolean(
            validation.valid ||
                (!stageFailed(validation, 'runtime-structure') &&
                    !stageFailed(validation, 'authoring-contract'))
        ),
        blocking: true,
        message: structureOk
            ? 'Current structural validation passed.'
            : 'Current structural validation failed.',
    });

    const stageOk = (stage: string): boolean =>
        validation.stages.some(
            (item) =>
                item.stage === stage &&
                (item.status === 'passed' || item.status === 'warning')
        );

    // Prefer precise stage outcomes when available.
    // Advisory warnings keep the stage as "warning" but are non-blocking.
    const integrityPassed = stageOk('production-integrity');
    const factoryPassed = stageOk('factory-policy');
    const registryPassed = stageOk('registry-compatibility');

    checks.push({
        id: 'production-integrity',
        passed: integrityPassed,
        blocking: true,
        message: integrityPassed
            ? 'Production integrity validation passed.'
            : 'Production integrity validation failed.',
    });

    checks.push({
        id: 'factory-policy',
        passed: factoryPassed,
        blocking: true,
        message: factoryPassed
            ? 'Factory policy validation passed.'
            : 'Factory policy validation failed.',
    });

    checks.push({
        id: 'registry-compatibility',
        passed: registryPassed,
        blocking: true,
        message: registryPassed
            ? 'Registry compatibility validation passed.'
            : 'Registry compatibility validation failed.',
    });

    const blindCurrent =
        reviews.blindStatus.currency === 'current' &&
        reviews.blind !== null;
    const adversarialCurrent =
        reviews.adversarialStatus.currency === 'current' &&
        reviews.adversarial !== null;

    checks.push({
        id: 'blind-review-current',
        passed: blindCurrent,
        blocking: true,
        message: blindCurrent
            ? 'Blind detective review is current.'
            : 'Blind detective review is missing, outdated, or invalid.',
    });

    checks.push({
        id: 'adversarial-review-current',
        passed: adversarialCurrent,
        blocking: true,
        message: adversarialCurrent
            ? 'Adversarial review is current.'
            : 'Adversarial review is missing, outdated, or invalid.',
    });

    const reviewsValid =
        (!reviews.blind ||
            reviews.blindStatus.currency !== 'invalid') &&
        (!reviews.adversarial ||
            reviews.adversarialStatus.currency !== 'invalid');

    checks.push({
        id: 'review-records-valid',
        passed: reviewsValid,
        blocking: true,
        message: reviewsValid
            ? 'Review records are structurally usable.'
            : 'One or more review records are invalid.',
    });

    const hasBlocking =
        adversarialCurrent &&
        (reviews.adversarial?.hasBlockingDefects ?? false);

    checks.push({
        id: 'no-blocking-findings',
        passed: !hasBlocking,
        blocking: true,
        message: hasBlocking
            ? 'Unresolved blocking adversarial findings prevent approval.'
            : 'No unresolved blocking adversarial findings.',
    });

    // Override structural check with exact stage when validation fully ran.
    const structuralIndex = checks.findIndex(
        (item) => item.id === 'structural-validation'
    );
    if (structuralIndex >= 0) {
        const runtimeOk = stageOk('runtime-structure');
        const authoringOk = stageOk('authoring-contract');
        checks[structuralIndex] = {
            id: 'structural-validation',
            passed: runtimeOk && authoringOk,
            blocking: true,
            message:
                runtimeOk && authoringOk
                    ? 'Current structural validation passed.'
                    : 'Current structural validation failed.',
        };
    }

    const comparison = reviews.blind?.comparison ?? null;
    const blindDisagreement =
        comparison !== null && comparison.agreement !== 'full';
    const advisoryFindingsCount = adversarialCurrent
        ? (reviews.adversarial?.payload.advisorySuggestions.length ??
          0)
        : 0;

    const blockingReasons = checks
        .filter((item) => item.blocking && !item.passed)
        .map((item) => item.message);

    const eligible = blockingReasons.length === 0 && validation.valid;

    return {
        eligible,
        revision: draft.revision,
        contentFingerprint: draft.contentFingerprint,
        blindReviewFingerprint:
            blindCurrent && reviews.blind
                ? fingerprintBlindReview(reviews.blind.payload)
                : null,
        adversarialReviewFingerprint:
            adversarialCurrent && reviews.adversarial
                ? fingerprintAdversarialReview(
                      reviews.adversarial.payload
                  )
                : null,
        checks,
        blockingReasons,
        advisoryFindingsCount,
        blindDisagreement,
        comparison,
        validation,
        requiresAdvisoryAcknowledgement: advisoryFindingsCount > 0,
        requiresDisagreementAcknowledgement: blindDisagreement,
    };
}

export function deriveEffectiveApproval(input: {
    decision: PersistedHumanDecision | null;
    readiness: ApprovalReadinessReport;
}): EffectiveApprovalSnapshot {
    const { decision, readiness } = input;

    if (!decision) {
        return {
            status: 'unapproved',
            decision: null,
            readiness,
            exportEligible: false,
            bindingMatches: false,
        };
    }

    if (
        decision.revision !== readiness.revision ||
        decision.contentFingerprint !== readiness.contentFingerprint
    ) {
        return {
            status: 'outdated',
            decision,
            readiness,
            exportEligible: false,
            bindingMatches: false,
        };
    }

    if (decision.decision === 'reject') {
        return {
            status: 'rejected',
            decision,
            readiness,
            exportEligible: false,
            bindingMatches: true,
        };
    }

    if (decision.decision === 'request-revision') {
        return {
            status: 'revision-requested',
            decision,
            readiness,
            exportEligible: false,
            bindingMatches: true,
        };
    }

    if (decision.decision === 'approve') {
        const reviewBindingMatches =
            decision.blindReviewFingerprint ===
                readiness.blindReviewFingerprint &&
            decision.adversarialReviewFingerprint ===
                readiness.adversarialReviewFingerprint;

        if (!reviewBindingMatches) {
            return {
                status: 'outdated',
                decision,
                readiness,
                exportEligible: false,
                bindingMatches: false,
            };
        }

        if (!readiness.eligible) {
            return {
                status: 'outdated',
                decision,
                readiness,
                exportEligible: false,
                bindingMatches: true,
            };
        }

        return {
            status: 'approved',
            decision,
            readiness,
            exportEligible: true,
            bindingMatches: true,
        };
    }

    return {
        status: 'invalid',
        decision,
        readiness,
        exportEligible: false,
        bindingMatches: false,
    };
}

export function buildCanonicalExportPayload(
    gameCase: AdvancedPrivateCase
): ExportPayload {
    return {
        public: gameCase.public,
        solution: gameCase.solution,
    };
}

export function buildExportResult(input: {
    draft: PersistedCaseFactoryDraft;
    decidedAt: string;
}): ExportResult {
    const payload = buildCanonicalExportPayload(input.draft.case);

    return {
        filename: `${input.draft.case.public.id}.json`,
        caseId: input.draft.case.public.id,
        caseNumber: input.draft.case.public.number,
        revision: input.draft.revision,
        contentFingerprint: input.draft.contentFingerprint,
        approvedAt: input.decidedAt,
        payload,
        warning:
            'This export contains the private solution and is not intended for public sharing. Export does not register, deploy, upload, or publish the mystery.',
    };
}

export function validateDecisionAcknowledgements(input: {
    decision: HumanDecisionKind;
    readiness: ApprovalReadinessReport;
    acknowledgements: {
        reviewedMysteryAndSolution: boolean;
        consideredAdvisoryFindings: boolean;
        consideredVerdictDisagreement: boolean;
    };
}): string[] {
    const errors: string[] = [];

    if (!input.acknowledgements.reviewedMysteryAndSolution) {
        errors.push(
            'Acknowledge that you reviewed the mystery and intended solution.'
        );
    }

    if (input.decision === 'approve') {
        if (
            input.readiness.requiresAdvisoryAcknowledgement &&
            !input.acknowledgements.consideredAdvisoryFindings
        ) {
            errors.push(
                'Acknowledge that you considered advisory findings.'
            );
        }

        if (
            input.readiness.requiresDisagreementAcknowledgement &&
            !input.acknowledgements.consideredVerdictDisagreement
        ) {
            errors.push(
                'Acknowledge that you considered independent verdict disagreement.'
            );
        }
    }

    return errors;
}

export function normalizeDecisionNotes(
    notes: unknown
): string | null {
    if (notes === undefined || notes === null) {
        return null;
    }

    if (typeof notes !== 'string') {
        throw new Error('Decision notes must be a string or null.');
    }

    const trimmed = notes.trim();

    if (trimmed.length === 0) {
        return null;
    }

    if (trimmed.length > MAX_NOTES_LENGTH) {
        throw new Error(
            `Decision notes exceed ${MAX_NOTES_LENGTH} characters.`
        );
    }

    if (trimmed.length > CASE_FACTORY_LIMITS.maxStringLength) {
        throw new Error('Decision notes exceed the text length limit.');
    }

    return trimmed;
}

export function statusLabel(
    status: EffectiveApprovalStatus
): string {
    return status;
}
