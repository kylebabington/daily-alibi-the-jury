import { describe, expect, it } from 'vitest';

import { REPRESENTATIVE_AUTHORING_EXAMPLE } from '../../src/services/caseFactoryExample';
import { FACTORY_SCORING_POLICY } from '../../src/services/caseFactoryProfiles';
import { CASE_FACTORY_LIMITS } from '../../src/services/caseFactoryLimits';

import { validateCaseFactoryImport } from './validate';

const registry = [
    { id: 'case-001', number: 1 },
    { id: 'case-002', number: 2 },
    { id: 'case-003', number: 3 },
    { id: 'case-004', number: 4 },
];

const assigned = { id: 'case-007', number: 7 };

function validRaw(
    overrides?: (value: typeof REPRESENTATIVE_AUTHORING_EXAMPLE) => void
): string {
    const clone = structuredClone(REPRESENTATIVE_AUTHORING_EXAMPLE);
    overrides?.(clone);
    return JSON.stringify(clone);
}

function validate(rawText: string) {
    return validateCaseFactoryImport({
        rawText,
        assignedIdentity: assigned,
        registryCases: registry,
        existingTitles: ['Last Train Out'],
        existingLocations: ['Union Station'],
    });
}

describe('validateCaseFactoryImport', () => {
    it('accepts the representative example with assigned identity', () => {
        const result = validate(validRaw());
        expect(result.valid).toBe(true);
        if (result.valid) {
            expect(result.summary.caseId).toBe('case-007');
            expect(result.canonicalDraft.case.public.maxScore).toBe(
                FACTORY_SCORING_POLICY.maxScore
            );
        }
    });

    it('rejects empty and malformed input', () => {
        expect(validate('').valid).toBe(false);
        expect(validate('{').valid).toBe(false);
        expect(validate('[]').valid).toBe(false);
    });

    it('rejects oversized input before trusting content', () => {
        const raw = `"${'x'.repeat(CASE_FACTORY_LIMITS.maxRawJsonBytes + 10)}"`;
        const result = validate(raw);
        expect(result.valid).toBe(false);
        expect(
            result.issues.some(
                (issue) => issue.code === 'INPUT_TOO_LARGE'
            )
        ).toBe(true);
    });

    it('rejects unsupported contract and public versions', () => {
        const contract = validate(
            validRaw((value) => {
                value.authoring.contractVersion = '9.9.9';
            })
        );
        expect(contract.valid).toBe(false);

        const mutated = structuredClone(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        ) as {
            authoring: typeof REPRESENTATIVE_AUTHORING_EXAMPLE.authoring;
            case: {
                public: Record<string, unknown>;
                solution: typeof REPRESENTATIVE_AUTHORING_EXAMPLE.case.solution;
            };
        };
        mutated.case.public.version = 1;
        const publicVersion = validate(JSON.stringify(mutated));
        expect(publicVersion.valid).toBe(false);
    });

    it('rejects empty required prose and invalid nested types', () => {
        const emptyTitle = validate(
            validRaw((value) => {
                value.case.public.title = '   ';
            })
        );
        expect(emptyTitle.valid).toBe(false);

        const badSuspect = validate(
            validRaw((value) => {
                // @ts-expect-error intentional invalid fixture
                value.case.public.suspects = ['nope'];
            })
        );
        expect(badSuspect.valid).toBe(false);
    });

    it('rejects dangerous property names', () => {
        const envelope = JSON.stringify({
            authoring: REPRESENTATIVE_AUTHORING_EXAMPLE.authoring,
            case: REPRESENTATIVE_AUTHORING_EXAMPLE.case,
        });
        const raw = `${envelope.slice(0, -1)},"__proto__":{"polluted":true}}`;
        const result = validate(raw);
        expect(result.valid).toBe(false);
        expect(
            result.issues.some(
                (issue) => issue.code === 'DANGEROUS_PROPERTY'
            )
        ).toBe(true);
    });

    it('rejects invalid solution references and evidence count', () => {
        const unknownEvidence = validate(
            validRaw((value) => {
                value.case.solution.evidenceIds = [
                    'vault-camera',
                    'cardigan-photo',
                    'missing-clue',
                ];
            })
        );
        expect(unknownEvidence.valid).toBe(false);

        const wrongCount = validate(
            validRaw((value) => {
                value.case.solution.evidenceIds = ['vault-camera'];
                value.case.public.investigation.requiredEvidenceCount = 1;
                value.case.public.maxScore = 200;
                value.case.public.scoring.evidencePointsPerItem = 50;
            })
        );
        expect(wrongCount.valid).toBe(false);
    });

    it('rejects registry collisions and identity mismatches', () => {
        const collision = validate(
            validRaw((value) => {
                value.case.public.id = 'case-004';
                value.case.public.number = 4;
            })
        );
        expect(collision.valid).toBe(false);

        const mismatch = validate(
            validRaw((value) => {
                value.case.public.id = 'case-006';
                value.case.public.number = 6;
            })
        );
        expect(mismatch.valid).toBe(false);
        expect(
            mismatch.issues.some(
                (issue) =>
                    issue.code === 'ASSIGNED_IDENTITY_MISMATCH'
            )
        ).toBe(true);
    });

    it('rejects factory-policy violations even when engine-shaped', () => {
        const result = validate(
            validRaw((value) => {
                value.case.public.scoring.suspectPoints = 80;
                value.case.public.maxScore = 280;
            })
        );
        expect(result.valid).toBe(false);
        expect(
            result.issues.some(
                (issue) => issue.code === 'FACTORY_SUSPECT_POINTS'
            )
        ).toBe(true);
    });

    it('ignores untrusted workflow claims', () => {
        const result = validate(
            validRaw((value) => {
                value.authoring.draftId = 'evil-path';
                value.authoring.revision = 99;
                value.authoring.qualityReviewStatus = 'approved';
            })
        );

        expect(result.valid).toBe(true);
        if (result.valid) {
            expect(
                result.issues.some(
                    (issue) =>
                        issue.code === 'UNTRUSTED_REVIEW_STATUS_IGNORED'
                )
            ).toBe(true);
        }
    });

    it('marks skipped stages after an early failure', () => {
        const result = validate('{');
        const integrity = result.stages.find(
            (stage) => stage.stage === 'production-integrity'
        );
        expect(integrity?.status).toBe('skipped');
    });

    it('does not mutate the production registry input', () => {
        const snapshot = structuredClone(registry);
        validate(validRaw());
        expect(registry).toEqual(snapshot);
    });
});
