/**
 * Stage A / Stage B review types for Case Factory Quality Control.
 * Aligned with docs/case-factory/AI_CASE_AUTHORING_CONTRACT.md §10.
 */

export const REVIEW_CONTRACT_VERSION = '1.0.0' as const;

export type BlindReviewStage = 'blind-detective';
export type AdversarialReviewStage = 'adversarial';

export type ReviewCurrency =
    | 'pending'
    | 'current'
    | 'outdated'
    | 'invalid';

export type BlindAlternativeVerdict = {
    suspectId: string;
    motiveId: string | null;
    evidenceIds: string[];
    rationale: string;
};

/** Imported Stage A payload after runtime validation (untrusted fields stripped). */
export type BlindDetectiveReviewPayload = {
    reviewContractVersion: typeof REVIEW_CONTRACT_VERSION;
    stage: BlindReviewStage;
    mostLikelySuspectId: string | null;
    mostLikelyMotiveId: string | null;
    supportingEvidenceIds: string[];
    alternativeVerdicts: BlindAlternativeVerdict[];
    confidence: number;
    ambiguities: string[];
    missingInformation: string[];
    notes: string[];
};

export type AdversarialFindingCategory =
    | 'alternative-valid-verdict'
    | 'alternative-motive'
    | 'alternative-evidence'
    | 'contradictory-evidence'
    | 'chronology'
    | 'unsupported-deduction'
    | 'implausible-behavior'
    | 'answer-leakage'
    | 'unresolved-red-herring'
    | 'unfair-gap'
    | 'difficulty-inconsistency'
    | 'evidence-selection-fairness'
    | 'red-herring-clarity'
    | 'other';

export type AdversarialFinding = {
    category: AdversarialFindingCategory;
    detail: string;
    relatedIds: string[];
};

export type AdversarialSeverity = 'low' | 'moderate' | 'high';

export type AdversarialReviewPayload = {
    reviewContractVersion: typeof REVIEW_CONTRACT_VERSION;
    stage: AdversarialReviewStage;
    blockingDefects: AdversarialFinding[];
    advisorySuggestions: AdversarialFinding[];
    multipleSuspectsPlausible: boolean;
    multipleMotivesEquallyDefensible: boolean;
    /**
     * Each item is one alternative evidence set: exactly
     * `requiredEvidenceCount` unique public evidence ids.
     */
    alternativeEvidenceCombinations: string[][];
    scoringEvidenceDistinguishable: boolean;
    explanationIntroducesUnavailableFacts: boolean;
    chronologyConsistent: boolean;
    physicalConstraintsConsistent: boolean;
    contradictions: string[];
    chronologyProblems: string[];
    unsupportedDeductions: string[];
    implausibleBehavior: string[];
    answerLeakage: string[];
    unresolvedRedHerrings: string[];
    unfairGaps: string[];
    difficultyInconsistencies: string[];
    severity: AdversarialSeverity;
    summary: string;
};

export type BlindVerdictComparison = {
    suspectMatch: boolean;
    motiveMatch: boolean;
    evidenceMatchCount: number;
    requiredEvidenceCount: number;
    matchedEvidenceIds: string[];
    missedEvidenceIds: string[];
    extraEvidenceIds: string[];
    agreement: 'full' | 'partial' | 'none';
    establishesApproval: false;
};

/** Trusted persisted Stage A review. */
export type PersistedBlindReview = {
    reviewContractVersion: typeof REVIEW_CONTRACT_VERSION;
    stage: BlindReviewStage;
    draftId: string;
    revision: number;
    contentFingerprint: string;
    importedAt: string;
    payload: BlindDetectiveReviewPayload;
    comparison: BlindVerdictComparison;
};

/** Trusted persisted Stage B review. */
export type PersistedAdversarialReview = {
    reviewContractVersion: typeof REVIEW_CONTRACT_VERSION;
    stage: AdversarialReviewStage;
    draftId: string;
    revision: number;
    contentFingerprint: string;
    importedAt: string;
    payload: AdversarialReviewPayload;
    hasBlockingDefects: boolean;
};

export type ReviewStageSnapshot = {
    currency: ReviewCurrency;
    revision: number | null;
    contentFingerprint: string | null;
    importedAt: string | null;
};

export type DraftReviewBundle = {
    draftId: string;
    revision: number;
    contentFingerprint: string;
    blind: PersistedBlindReview | null;
    adversarial: PersistedAdversarialReview | null;
    blindStatus: ReviewStageSnapshot;
    adversarialStatus: ReviewStageSnapshot;
    reviewsRecordedForCurrentRevision: boolean;
    blockingFindingsPresent: boolean;
};

export type ReviewValidationIssue = {
    severity: 'error' | 'warning';
    code: string;
    path: string;
    message: string;
};

export type BlindReviewValidationResult =
    | {
          valid: true;
          errorCount: 0;
          warningCount: number;
          issues: ReviewValidationIssue[];
          payload: BlindDetectiveReviewPayload;
      }
    | {
          valid: false;
          errorCount: number;
          warningCount: number;
          issues: ReviewValidationIssue[];
          payload: null;
      };

export type AdversarialReviewValidationResult =
    | {
          valid: true;
          errorCount: 0;
          warningCount: number;
          issues: ReviewValidationIssue[];
          payload: AdversarialReviewPayload;
      }
    | {
          valid: false;
          errorCount: number;
          warningCount: number;
          issues: ReviewValidationIssue[];
          payload: null;
      };
