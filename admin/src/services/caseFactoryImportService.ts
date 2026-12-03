import type {
    CaseFactoryDraftListItem,
    CaseFactoryValidationResult,
    PersistedCaseFactoryDraft,
} from '../types/caseFactoryDraft';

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
            throw new Error(
                `Case Factory request failed (${response.status}).`
            );
        }

        throw new Error('Case Factory response was not valid JSON.');
    }

    if (!response.ok) {
        const message =
            typeof body === 'object' &&
            body !== null &&
            'message' in body &&
            typeof body.message === 'string'
                ? body.message
                : `Case Factory request failed (${response.status}).`;

        throw new Error(message);
    }

    return body as T;
}

export function fetchProposedCaseIdentity(): Promise<{
    assignedIdentity: { id: string; number: number };
}> {
    return requestJson('/playtest/case-factory/identity');
}

export function validateImportedMystery(
    rawText: string
): Promise<{
    assignedIdentity: { id: string; number: number };
    validation: CaseFactoryValidationResult;
}> {
    return requestJson(
        '/playtest/case-factory/validate',
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ rawText }),
        }
    );
}

export function saveValidatedDraft(
    rawText: string
): Promise<{
    draft: PersistedCaseFactoryDraft;
    validation: CaseFactoryValidationResult;
}> {
    return requestJson(
        '/playtest/case-factory/drafts',
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ rawText }),
        }
    );
}

export function listSavedDrafts(): Promise<{
    drafts: CaseFactoryDraftListItem[];
}> {
    return requestJson('/playtest/case-factory/drafts');
}

export function getSavedDraft(
    draftId: string
): Promise<{
    draft: PersistedCaseFactoryDraft;
    reviews?: unknown;
}> {
    return requestJson(
        `/playtest/case-factory/drafts/${encodeURIComponent(draftId)}`
    );
}
