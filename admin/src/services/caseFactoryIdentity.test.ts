import { describe, expect, it } from 'vitest';

import {
    allocateNextCaseIdentity,
    CaseIdentityAllocationError,
    formatCaseId,
    MAX_SUPPORTED_CASE_NUMBER,
    occupiedCaseRefsFromSources,
    proposeCaseIdentityFromOccupied,
} from './caseFactoryIdentity';

const registry001to004 = [
    { id: 'case-001', number: 1 },
    { id: 'case-002', number: 2 },
    { id: 'case-003', number: 3 },
    { id: 'case-004', number: 4 },
] as const;

describe('caseFactoryIdentity', () => {
    it('allocates case-005 after registered cases 001–004 with no drafts', () => {
        const identity = proposeCaseIdentityFromOccupied(
            registry001to004,
            []
        );

        expect(identity).toEqual({
            id: 'case-005',
            number: 5,
        });
    });

    it('allocates case-006 when registry is 001–004 and draft 005 exists', () => {
        const identity = proposeCaseIdentityFromOccupied(
            registry001to004,
            [{ id: 'case-005', number: 5 }]
        );

        expect(identity).toEqual({
            id: 'case-006',
            number: 6,
        });
    });

    it('allocates case-007 when drafts 005 and 006 exist', () => {
        const identity = proposeCaseIdentityFromOccupied(
            registry001to004,
            [
                { id: 'case-005', number: 5 },
                { id: 'case-006', number: 6 },
            ]
        );

        expect(identity).toEqual({
            id: 'case-007',
            number: 7,
        });
    });

    it('uses highest occupied number plus one for nonconsecutive drafts', () => {
        const identity = proposeCaseIdentityFromOccupied(
            registry001to004,
            [{ id: 'case-008', number: 8 }]
        );

        expect(identity).toEqual({
            id: 'case-009',
            number: 9,
        });
    });

    it('allocates case-005 after registered cases 001–004', () => {
        const identity = allocateNextCaseIdentity([
            { id: 'case-001', number: 1 },
            { id: 'case-002', number: 2 },
            { id: 'case-003', number: 3 },
            { id: 'case-004', number: 4 },
        ]);

        expect(identity).toEqual({
            id: 'case-005',
            number: 5,
        });
    });

    it('uses highest number plus one for non-consecutive registries', () => {
        const identity = allocateNextCaseIdentity([
            { id: 'case-001', number: 1 },
            { id: 'case-010', number: 10 },
            { id: 'case-003', number: 3 },
        ]);

        expect(identity).toEqual({
            id: 'case-011',
            number: 11,
        });
    });

    it('does not use array length as the case number', () => {
        const identity = allocateNextCaseIdentity([
            { id: 'case-020', number: 20 },
        ]);

        expect(identity.number).toBe(21);
        expect(identity.id).toBe('case-021');
    });

    it('skips colliding ids even when the next number looks free', () => {
        const identity = allocateNextCaseIdentity([
            { id: 'case-005', number: 1 },
            { id: 'case-002', number: 2 },
        ]);

        expect(identity).toEqual({
            id: 'case-003',
            number: 3,
        });
    });

    it('rejects duplicate registry ids', () => {
        expect(() =>
            allocateNextCaseIdentity([
                { id: 'case-001', number: 1 },
                { id: 'case-001', number: 2 },
            ])
        ).toThrow(CaseIdentityAllocationError);
    });

    it('rejects duplicate registry numbers', () => {
        expect(() =>
            allocateNextCaseIdentity([
                { id: 'case-001', number: 1 },
                { id: 'case-002', number: 1 },
            ])
        ).toThrow(CaseIdentityAllocationError);
    });

    it('rejects unsupported identifier ranges for formatCaseId', () => {
        expect(() => formatCaseId(0)).toThrow(
            CaseIdentityAllocationError
        );
        expect(() =>
            formatCaseId(MAX_SUPPORTED_CASE_NUMBER + 1)
        ).toThrow(CaseIdentityAllocationError);
    });

    it('fails when the supported identity range is exhausted', () => {
        expect(() =>
            allocateNextCaseIdentity([
                {
                    id: `case-${String(MAX_SUPPORTED_CASE_NUMBER).padStart(3, '0')}`,
                    number: MAX_SUPPORTED_CASE_NUMBER,
                },
            ])
        ).toThrow(/No available case identity/);
    });

    it('does not mutate the input registry array', () => {
        const cases = [
            { id: 'case-001', number: 1 },
            { id: 'case-002', number: 2 },
        ] as const;

        const snapshot = structuredClone(cases);
        allocateNextCaseIdentity(cases);

        expect(cases).toEqual(snapshot);
    });

    it('collapses identical occupied refs across sources', () => {
        const occupied = occupiedCaseRefsFromSources(
            registry001to004,
            [{ id: 'case-004', number: 4 }]
        );

        expect(occupied).toHaveLength(4);
        expect(
            proposeCaseIdentityFromOccupied(occupied, [])
        ).toEqual({
            id: 'case-005',
            number: 5,
        });
    });

    it('rejects conflicting occupied identity pairs', () => {
        expect(() =>
            occupiedCaseRefsFromSources(
                [{ id: 'case-005', number: 5 }],
                [{ id: 'case-005', number: 6 }]
            )
        ).toThrow(CaseIdentityAllocationError);
    });
});
