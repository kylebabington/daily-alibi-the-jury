import type {
    CaseFactoryValidationResult,
    PersistedCaseFactoryDraft,
} from '../types/caseFactoryDraft';
import type {
    AdversarialReviewValidationResult,
    BlindReviewValidationResult,
    BlindVerdictComparison,
    DraftReviewBundle,
    ReviewValidationIssue,
} from '../types/caseFactoryReview';
import type {
    ApprovalBundle,
    ExportResult,
    HumanDecisionKind,
} from '../types/caseFactoryApproval';

export class CaseFactoryReviewHttpError extends Error {
    readonly status: number;
    readonly issues: ReviewValidationIssue[];
    readonly validation:
        | BlindReviewValidationResult
        | AdversarialReviewValidationResult
        | CaseFactoryValidationResult
        | null;

    constructor(input: {
        message: string;
        status: number;
        validation?:
            | BlindReviewValidationResult
            | AdversarialReviewValidationResult
            | CaseFactoryValidationResult
            | null;
    }) {
        super(input.message);
        this.name = 'CaseFactoryReviewHttpError';
        this.status = input.status;
        this.validation = input.validation ?? null;
        this.issues =
            input.validation &&
            typeof input.validation === 'object' &&
            'issues' in input.validation &&
            Array.isArray(input.validation.issues)
                ? input.validation.issues
                : [];
    }
}

function readValidation(
    body: unknown
):
    | BlindReviewValidationResult
    | AdversarialReviewValidationResult
    | CaseFactoryValidationResult
    | null {
    if (
        typeof body !== 'object' ||
        body === null ||
        !('validation' in body)
    ) {
        return null;
    }

    const validation = body.validation;
    if (
        typeof validation !== 'object' ||
        validation === null ||
        !('issues' in validation) ||
        !Array.isArray(validation.issues)
    ) {
        return null;
    }

    return validation as
        | BlindReviewValidationResult
        | AdversarialReviewValidationResult
        | CaseFactoryValidationResult;
}

async function requestJson<T>(
    path: string,
    options?: RequestInit
): Promise<T> {
    const response = await fetch(path, {
        ...options,
        cache: 'no-store',
    });

    let body: unknown;

    try {
        body = await response.json();
    } catch {
        if (!response.ok) {
            throw new CaseFactoryReviewHttpError({
                message: `Quality Control request failed (${response.status}).`,
                status: response.status,
            });
        }

        throw new CaseFactoryReviewHttpError({
            message: 'Quality Control response was not valid JSON.',
            status: response.status,
        });
    }

    if (!response.ok) {
        const message =
            typeof body === 'object' &&
            body !== null &&
            'message' in body &&
            typeof body.message === 'string'
                ? body.message
                : `Quality Control request failed (${response.status}).`;

        throw new CaseFactoryReviewHttpError({
            message,
            status: response.status,
            validation: readValidation(body),
        });
    }

    return body as T;
}

export function getDraftWithReviews(
    draftId: string
): Promise<{
    draft: PersistedCaseFactoryDraft;
    reviews: DraftReviewBundle;
    approval?: ApprovalBundle;
}> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(draftId)}`
    );
}

export function getDraftApproval(
    draftId: string
): Promise<{ approval: ApprovalBundle }> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(draftId)}/approval`
    );
}

export function submitHumanDecision(input: {
    draftId: string;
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
}): Promise<{ approval: ApprovalBundle }> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(input.draftId)}/decision`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                decision: input.decision,
                expectedRevision: input.expectedRevision,
                expectedFingerprint: input.expectedFingerprint,
                expectedBlindReviewFingerprint:
                    input.expectedBlindReviewFingerprint,
                expectedAdversarialReviewFingerprint:
                    input.expectedAdversarialReviewFingerprint,
                notes: input.notes ?? null,
                acknowledgements: input.acknowledgements,
            }),
        }
    );
}

export function getProductionExport(
    draftId: string,
    options?: { registrationPrompt?: boolean }
): Promise<{
    export: ExportResult;
    registrationPrompt: string | null;
    approval: ApprovalBundle;
}> {
    const params = options?.registrationPrompt
        ? '?registrationPrompt=1'
        : '';
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(draftId)}/export${params}`
    );
}

export function getDraftReviews(
    draftId: string
): Promise<{ reviews: DraftReviewBundle }> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(draftId)}/reviews`
    );
}

export function saveBlindReview(input: {
    draftId: string;
    rawText: string;
    expectedRevision: number;
    expectedFingerprint: string;
}): Promise<{
    reviews: DraftReviewBundle;
    validation: BlindReviewValidationResult;
    comparison: BlindVerdictComparison;
}> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(input.draftId)}/reviews/blind`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                rawText: input.rawText,
                expectedRevision: input.expectedRevision,
                expectedFingerprint: input.expectedFingerprint,
            }),
        }
    );
}

export function saveAdversarialReview(input: {
    draftId: string;
    rawText: string;
    expectedRevision: number;
    expectedFingerprint: string;
}): Promise<{
    reviews: DraftReviewBundle;
    validation: AdversarialReviewValidationResult;
}> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(input.draftId)}/reviews/adversarial`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                rawText: input.rawText,
                expectedRevision: input.expectedRevision,
                expectedFingerprint: input.expectedFingerprint,
            }),
        }
    );
}

export function validateRevision(input: {
    draftId: string;
    rawText: string;
}): Promise<{
    draftId: string;
    currentRevision: number;
    currentFingerprint: string;
    assignedIdentity: { id: string; number: number };
    validation: CaseFactoryValidationResult;
}> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(input.draftId)}/revision/validate`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rawText: input.rawText }),
        }
    );
}

export function saveRevision(input: {
    draftId: string;
    rawText: string;
    expectedRevision: number;
    expectedFingerprint: string;
}): Promise<{
    unchanged: boolean;
    draft: PersistedCaseFactoryDraft;
    reviews: DraftReviewBundle;
    validation: CaseFactoryValidationResult;
}> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(input.draftId)}/revision`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                rawText: input.rawText,
                expectedRevision: input.expectedRevision,
                expectedFingerprint: input.expectedFingerprint,
                confirmReplace: true,
            }),
        }
    );
}
