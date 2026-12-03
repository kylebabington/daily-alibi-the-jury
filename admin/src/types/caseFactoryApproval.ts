import type { BlindVerdictComparison } from './caseFactoryReview';
import type { CaseFactoryValidationResult } from './caseFactoryDraft';

export type HumanDecisionKind =
    | 'approve'
    | 'request-revision'
    | 'reject';

export type EffectiveApprovalStatus =
    | 'unapproved'
    | 'approved'
    | 'rejected'
    | 'revision-requested'
    | 'outdated'
    | 'invalid';

export type ApprovalReadinessCheckId =
    | 'draft-exists'
    | 'structural-validation'
    | 'production-integrity'
    | 'factory-policy'
    | 'registry-compatibility'
    | 'blind-review-current'
    | 'adversarial-review-current'
    | 'no-blocking-findings'
    | 'fingerprint-consistency'
    | 'review-records-valid';

export type ApprovalReadinessCheck = {
    id: ApprovalReadinessCheckId;
    passed: boolean;
    blocking: boolean;
    message: string;
};

export type ApprovalReadinessReport = {
    eligible: boolean;
    revision: number;
    contentFingerprint: string;
    blindReviewFingerprint: string | null;
    adversarialReviewFingerprint: string | null;
    checks: ApprovalReadinessCheck[];
    blockingReasons: string[];
    advisoryFindingsCount: number;
    blindDisagreement: boolean;
    comparison: BlindVerdictComparison | null;
    validation: CaseFactoryValidationResult | null;
    requiresAdvisoryAcknowledgement: boolean;
    requiresDisagreementAcknowledgement: boolean;
};

/** Trusted persisted human decision. */
export type PersistedHumanDecision = {
    draftId: string;
    revision: number;
    contentFingerprint: string;
    blindReviewFingerprint: string;
    adversarialReviewFingerprint: string;
    decision: HumanDecisionKind;
    decidedAt: string;
    notes: string | null;
    acknowledgements: {
        reviewedMysteryAndSolution: true;
        consideredAdvisoryFindings: boolean;
        consideredVerdictDisagreement: boolean;
    };
};

export type EffectiveApprovalSnapshot = {
    status: EffectiveApprovalStatus;
    decision: PersistedHumanDecision | null;
    readiness: ApprovalReadinessReport;
    exportEligible: boolean;
    bindingMatches: boolean;
};

export type ApprovalBundle = {
    draftId: string;
    revision: number;
    contentFingerprint: string;
    readiness: ApprovalReadinessReport;
    effective: EffectiveApprovalSnapshot;
    decision: PersistedHumanDecision | null;
};

export type DecisionRequest = {
    decision: HumanDecisionKind;
    expectedRevision: number;
    expectedFingerprint: string;
    expectedBlindReviewFingerprint: string;
    expectedAdversarialReviewFingerprint: string;
    notes?: string | null;
    acknowledgements: {
        reviewedMysteryAndSolution: boolean;
        consideredAdvisoryFindings: boolean;
        consideredVerdictDisagreement: boolean;
    };
};

export type ExportPayload = {
    public: unknown;
    solution: unknown;
};

export type ExportResult = {
    filename: string;
    caseId: string;
    caseNumber: number;
    revision: number;
    contentFingerprint: string;
    approvedAt: string;
    payload: ExportPayload;
    warning: string;
};
