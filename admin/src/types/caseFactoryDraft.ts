import type { AdvancedPrivateCase } from '../../../src/server/game/case';
import type { Difficulty } from '../../../src/shared/investigation';

import type { MysteryCategoryId } from './caseFactory';

export type ValidationSeverity = 'error' | 'warning';

export type ValidationStageId =
    | 'input-safety'
    | 'json-syntax'
    | 'runtime-structure'
    | 'authoring-contract'
    | 'production-integrity'
    | 'registry-compatibility'
    | 'factory-policy';

export type ValidationStageStatus =
    | 'passed'
    | 'failed'
    | 'warning'
    | 'skipped'
    | 'not-evaluated';

export type ValidationIssue = {
    severity: ValidationSeverity;
    stage: ValidationStageId;
    code: string;
    path: string;
    message: string;
};

export type ValidationStageResult = {
    stage: ValidationStageId;
    status: ValidationStageStatus;
};

export type NormalizedAuthoringMetadata = {
    contractVersion: string;
    theme: string;
    category: MysteryCategoryId;
    intendedDifficulty: Difficulty;
    targetCompletionMinutes: number;
    contentWarnings: string[];
};

export type CaseFactorySummary = {
    caseId: string;
    caseNumber: number;
    title: string;
    category: MysteryCategoryId;
    difficulty: Difficulty;
    location: string;
    estimatedMinutes: number;
    suspectCount: number;
    evidenceCount: number;
    motiveCount: number;
    maxScore: number;
};

export type TrustedDraftWorkflow = {
    draftId: string;
    revision: number;
    qualityReviewStatus: 'pending';
    approvalStatus: 'unapproved';
    exportEligible: false;
    createdAt: string;
    updatedAt: string;
    contentFingerprint: string;
};

export type ValidatedCaseFactoryDraft = {
    authoring: NormalizedAuthoringMetadata;
    case: AdvancedPrivateCase;
    workflow: TrustedDraftWorkflow;
    validation: {
        valid: true;
        errorCount: 0;
        warningCount: number;
        issues: ValidationIssue[];
        stages: ValidationStageResult[];
        summary: CaseFactorySummary;
    };
};

export type CaseFactoryValidationFailure = {
    valid: false;
    errorCount: number;
    warningCount: number;
    issues: ValidationIssue[];
    stages: ValidationStageResult[];
    summary: CaseFactorySummary | null;
    canonicalDraft: null;
};

export type CaseFactoryValidationSuccess = {
    valid: true;
    errorCount: 0;
    warningCount: number;
    issues: ValidationIssue[];
    stages: ValidationStageResult[];
    summary: CaseFactorySummary;
    canonicalDraft: {
        authoring: NormalizedAuthoringMetadata;
        case: AdvancedPrivateCase;
    };
};

export type CaseFactoryValidationResult =
    | CaseFactoryValidationSuccess
    | CaseFactoryValidationFailure;

export type PersistedCaseFactoryDraft = {
    draftId: string;
    revision: number;
    createdAt: string;
    updatedAt: string;
    contentFingerprint: string;
    qualityReviewStatus: 'pending';
    approvalStatus: 'unapproved';
    exportEligible: false;
    authoring: NormalizedAuthoringMetadata;
    case: AdvancedPrivateCase;
    validationReport: {
        warningCount: number;
        issues: ValidationIssue[];
        stages: ValidationStageResult[];
        summary: CaseFactorySummary;
        validatedAt: string;
    };
};

export type CaseFactoryDraftListItem = {
    draftId: string;
    revision: number;
    caseId: string;
    caseNumber: number;
    title: string;
    category: MysteryCategoryId;
    difficulty: Difficulty;
    updatedAt: string;
    qualityReviewStatus: 'pending';
    approvalStatus:
        | 'unapproved'
        | 'approved'
        | 'rejected'
        | 'revision-requested';
    blindReviewCurrency?:
        | 'pending'
        | 'current'
        | 'outdated'
        | 'invalid';
    adversarialReviewCurrency?:
        | 'pending'
        | 'current'
        | 'outdated'
        | 'invalid';
};
