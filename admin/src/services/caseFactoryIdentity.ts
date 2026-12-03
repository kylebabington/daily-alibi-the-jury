import type { CaseIdentity } from '../types/caseFactory';

/** Supported production-style identity range: case-001 … case-999. */
export const MAX_SUPPORTED_CASE_NUMBER = 999;

export type RegistryCaseRef = {
    id: string;
    number: number;
};

export class CaseIdentityAllocationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'CaseIdentityAllocationError';
    }
}

export function formatCaseId(caseNumber: number): string {
    if (
        !Number.isSafeInteger(caseNumber) ||
        caseNumber < 1 ||
        caseNumber > MAX_SUPPORTED_CASE_NUMBER
    ) {
        throw new CaseIdentityAllocationError(
            `Unsupported case number ${caseNumber}. ` +
            `Supported range is 1–${MAX_SUPPORTED_CASE_NUMBER} ` +
            `(case-001 … case-999).`
        );
    }

    return `case-${String(caseNumber).padStart(3, '0')}`;
}

/**
 * Merge registry and local-draft identity refs into one occupied set.
 * Duplicate identical refs are collapsed. Conflicting id/number pairs fail.
 * Does not mutate inputs or the production registry.
 */
export function occupiedCaseRefsFromSources(
    ...sources: readonly (readonly RegistryCaseRef[])[]
): RegistryCaseRef[] {
    const idToNumber = new Map<string, number>();
    const numberToId = new Map<number, string>();

    for (const source of sources) {
        for (const item of source) {
            if (
                !Number.isSafeInteger(item.number) ||
                item.number < 1
            ) {
                throw new CaseIdentityAllocationError(
                    `Occupied set contains an invalid case number: ${item.number}.`
                );
            }

            const existingNumber = idToNumber.get(item.id);
            if (
                existingNumber !== undefined &&
                existingNumber !== item.number
            ) {
                throw new CaseIdentityAllocationError(
                    `Occupied set contains a conflicting case ID: ${item.id}.`
                );
            }

            const existingId = numberToId.get(item.number);
            if (
                existingId !== undefined &&
                existingId !== item.id
            ) {
                throw new CaseIdentityAllocationError(
                    `Occupied set contains a conflicting case number: ${item.number}.`
                );
            }

            idToNumber.set(item.id, item.number);
            numberToId.set(item.number, item.id);
        }
    }

    return [...idToNumber.entries()].map(([id, number]) => ({
        id,
        number,
    }));
}

/**
 * Propose the next case identity from occupied registry/draft data.
 * Uses highest occupied case number + 1 (not array length).
 * Does not mutate the registry. The identity is not reserved.
 */
export function allocateNextCaseIdentity(
    cases: readonly RegistryCaseRef[]
): CaseIdentity {
    const occupied = occupiedCaseRefsFromSources(cases);
    const ids = new Set(occupied.map((item) => item.id));
    const numbers = new Set(occupied.map((item) => item.number));

    const highestNumber =
        numbers.size === 0
            ? 0
            : Math.max(...numbers);

    let candidate = highestNumber + 1;

    while (candidate <= MAX_SUPPORTED_CASE_NUMBER) {
        const id = formatCaseId(candidate);

        if (!ids.has(id) && !numbers.has(candidate)) {
            return {
                id,
                number: candidate,
            };
        }

        candidate += 1;
    }

    throw new CaseIdentityAllocationError(
        `No available case identity within supported range ` +
        `case-001 to case-${String(MAX_SUPPORTED_CASE_NUMBER).padStart(3, '0')}.`
    );
}

export function proposeCaseIdentityFromLibrary(
    cases: readonly RegistryCaseRef[]
): CaseIdentity {
    return allocateNextCaseIdentity(cases);
}

/**
 * Propose the next identity from registered cases plus local drafts.
 */
export function proposeCaseIdentityFromOccupied(
    registryCases: readonly RegistryCaseRef[],
    draftCases: readonly RegistryCaseRef[]
): CaseIdentity {
    return allocateNextCaseIdentity(
        occupiedCaseRefsFromSources(registryCases, draftCases)
    );
}
