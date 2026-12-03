import { describe, expect, it } from 'vitest';

import { REPRESENTATIVE_AUTHORING_EXAMPLE } from '../../src/services/caseFactoryExample';
import { REVIEW_CONTRACT_VERSION } from '../../src/types/caseFactoryReview';

import {
    compareBlindVerdict,
    validateAdversarialReviewImport,
    validateBlindReviewImport,
} from './reviews';

const gameCase = REPRESENTATIVE_AUTHORING_EXAMPLE.case;

function validBlind(overrides: Record<string, unknown> = {}) {
    return JSON.stringify({
        reviewContractVersion: REVIEW_CONTRACT_VERSION,
        stage: 'blind-detective',
        mostLikelySuspectId: 'lena',
        mostLikelyMotiveId: 'delay-audit',
        supportingEvidenceIds: [
            'vault-camera',
            'cardigan-photo',
            'client-messages',
        ],
        alternativeVerdicts: [],
        confidence: 0.8,
        ambiguities: [],
        missingInformation: [],
        notes: [],
        ...overrides,
    });
}

function validAdversarial(overrides: Record<string, unknown> = {}) {
    return JSON.stringify({
        reviewContractVersion: REVIEW_CONTRACT_VERSION,
        stage: 'adversarial',
        blockingDefects: [
            {
                category: 'alternative-valid-verdict',
                detail: 'Another suspect remains equally consistent.',
                relatedIds: ['owen'],
            },
        ],
        advisorySuggestions: [
            {
                category: 'red-herring-clarity',
                detail: 'Clarify the key-log red herring.',
                relatedIds: ['key-log'],
            },
        ],
        multipleSuspectsPlausible: true,
        multipleMotivesEquallyDefensible: false,
        alternativeEvidenceCombinations: [],
        scoringEvidenceDistinguishable: true,
        explanationIntroducesUnavailableFacts: false,
        chronologyConsistent: true,
        physicalConstraintsConsistent: true,
        contradictions: [],
        chronologyProblems: [],
        unsupportedDeductions: [],
        implausibleBehavior: [],
        answerLeakage: [],
        unresolvedRedHerrings: [],
        unfairGaps: [],
        difficultyInconsistencies: [],
        severity: 'moderate',
        summary: 'Blocking fairness concern recorded.',
        ...overrides,
    });
}

describe('blind review validation', () => {
    it('accepts a valid review including disagreement', () => {
        const ok = validateBlindReviewImport({
            rawText: validBlind(),
            gameCase,
        });
        expect(ok.valid).toBe(true);

        const disagreement = validateBlindReviewImport({
            rawText: validBlind({
                mostLikelySuspectId: 'owen',
                mostLikelyMotiveId: 'conceal-shortage',
                supportingEvidenceIds: [
                    'key-log',
                    'schedule-draft',
                    'callback-log',
                ],
                confidence: 0.4,
            }),
            gameCase,
        });
        expect(disagreement.valid).toBe(true);
    });

    it('rejects malformed, oversized, and invalid references', () => {
        expect(
            validateBlindReviewImport({
                rawText: '{',
                gameCase,
            }).valid
        ).toBe(false);

        expect(
            validateBlindReviewImport({
                rawText: validBlind({
                    reviewContractVersion: '0.0.1',
                }),
                gameCase,
            }).issues.some(
                (issue) => issue.code === 'UNSUPPORTED_REVIEW_VERSION'
            )
        ).toBe(true);

        expect(
            validateBlindReviewImport({
                rawText: validBlind({ stage: 'adversarial' }),
                gameCase,
            }).issues.some(
                (issue) => issue.code === 'INCORRECT_REVIEW_STAGE'
            )
        ).toBe(true);

        expect(
            validateBlindReviewImport({
                rawText: validBlind({
                    mostLikelySuspectId: 'unknown',
                }),
                gameCase,
            }).valid
        ).toBe(false);

        expect(
            validateBlindReviewImport({
                rawText: validBlind({
                    supportingEvidenceIds: [
                        'vault-camera',
                        'vault-camera',
                        'client-messages',
                    ],
                }),
                gameCase,
            }).issues.some(
                (issue) => issue.code === 'DUPLICATE_EVIDENCE'
            )
        ).toBe(true);

        expect(
            validateBlindReviewImport({
                rawText: validBlind({ confidence: 1.5 }),
                gameCase,
            }).valid
        ).toBe(false);

        expect(
            validateBlindReviewImport({
                rawText: 'x'.repeat(300_000),
                gameCase,
            }).issues.some(
                (issue) => issue.code === 'OVERSIZED_INPUT'
            )
        ).toBe(true);
    });
});

describe('blind verdict comparison', () => {
    it('reports full, partial, and none agreement without approval', () => {
        const full = validateBlindReviewImport({
            rawText: validBlind(),
            gameCase,
        });
        expect(full.valid).toBe(true);
        if (!full.valid) {
            return;
        }

        const fullComparison = compareBlindVerdict(
            full.payload,
            gameCase
        );
        expect(fullComparison.agreement).toBe('full');
        expect(fullComparison.establishesApproval).toBe(false);

        const partialPayload = {
            ...full.payload,
            mostLikelySuspectId: 'owen' as string | null,
        };
        const partial = compareBlindVerdict(
            partialPayload,
            gameCase
        );
        expect(partial.suspectMatch).toBe(false);
        expect(partial.evidenceMatchCount).toBe(3);
        expect(partial.agreement).toBe('partial');

        const none = compareBlindVerdict(
            {
                ...full.payload,
                mostLikelySuspectId: 'owen',
                mostLikelyMotiveId: 'conceal-shortage',
                supportingEvidenceIds: [
                    'key-log',
                    'schedule-draft',
                    'callback-log',
                ],
            },
            gameCase
        );
        expect(none.agreement).toBe('none');
        expect(none.evidenceMatchCount).toBe(0);
    });
});

describe('adversarial review validation', () => {
    it('accepts structured findings and empty findings with a warning', () => {
        const ok = validateAdversarialReviewImport({
            rawText: validAdversarial(),
            gameCase,
        });
        expect(ok.valid).toBe(true);
        if (ok.valid) {
            expect(ok.payload.blockingDefects).toHaveLength(1);
            expect(ok.payload.advisorySuggestions).toHaveLength(1);
        }

        const empty = validateAdversarialReviewImport({
            rawText: validAdversarial({
                blockingDefects: [],
                advisorySuggestions: [],
                multipleSuspectsPlausible: false,
                summary: 'No findings recorded.',
                severity: 'low',
            }),
            gameCase,
        });
        expect(empty.valid).toBe(true);
        expect(
            empty.issues.some((issue) => issue.code === 'EMPTY_FINDINGS')
        ).toBe(true);
    });

    it('accepts nonempty alternative evidence combinations', () => {
        const ok = validateAdversarialReviewImport({
            rawText: validAdversarial({
                alternativeEvidenceCombinations: [
                    ['key-log', 'schedule-draft', 'callback-log'],
                ],
                scoringEvidenceDistinguishable: false,
            }),
            gameCase,
        });
        expect(ok.valid).toBe(true);
        if (ok.valid) {
            expect(ok.payload.alternativeEvidenceCombinations).toEqual([
                ['key-log', 'schedule-draft', 'callback-log'],
            ]);
        }
    });

    it('accepts every documented severity value', () => {
        for (const severity of ['low', 'moderate', 'high'] as const) {
            const result = validateAdversarialReviewImport({
                rawText: validAdversarial({ severity }),
                gameCase,
            });
            expect(result.valid).toBe(true);
            if (result.valid) {
                expect(result.payload.severity).toBe(severity);
            }
        }
    });

    it('rejects invalid combination shape with actionable field errors', () => {
        const nestedString = validateAdversarialReviewImport({
            rawText: validAdversarial({
                alternativeEvidenceCombinations: ['key-log'],
            }),
            gameCase,
        });
        expect(nestedString.valid).toBe(false);
        expect(nestedString.issues).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    severity: 'error',
                    code: 'INVALID_EVIDENCE_COMBINATION',
                    path: 'alternativeEvidenceCombinations[0]',
                    message:
                        'Expected an array of 3 unique evidence identifiers.',
                }),
            ])
        );

        const wrongCount = validateAdversarialReviewImport({
            rawText: validAdversarial({
                alternativeEvidenceCombinations: [
                    ['key-log', 'schedule-draft'],
                ],
            }),
            gameCase,
        });
        expect(wrongCount.valid).toBe(false);
        expect(
            wrongCount.issues.some(
                (issue) =>
                    issue.code === 'INVALID_EVIDENCE_COUNT' &&
                    issue.path === 'alternativeEvidenceCombinations[0]'
            )
        ).toBe(true);
    });

    it('enforces summary and finding detail length boundaries', () => {
        const longSummary = validateAdversarialReviewImport({
            rawText: validAdversarial({
                summary: 'x'.repeat(4001),
            }),
            gameCase,
        });
        expect(longSummary.valid).toBe(false);
        expect(
            longSummary.issues.some(
                (issue) =>
                    issue.code === 'INVALID_SUMMARY' &&
                    issue.path === 'summary'
            )
        ).toBe(true);

        const longDetail = validateAdversarialReviewImport({
            rawText: validAdversarial({
                blockingDefects: [
                    {
                        category: 'other',
                        detail: 'x'.repeat(4001),
                        relatedIds: [],
                    },
                ],
            }),
            gameCase,
        });
        expect(longDetail.valid).toBe(false);
        expect(
            longDetail.issues.some(
                (issue) =>
                    issue.code === 'INVALID_FINDING_DETAIL' &&
                    issue.path === 'blockingDefects[0].detail'
            )
        ).toBe(true);
    });

    it('rejects invalid finding structure and references', () => {
        const bad = validateAdversarialReviewImport({
            rawText: validAdversarial({
                blockingDefects: [
                    {
                        category: 'not-a-category',
                        detail: 'x',
                    },
                ],
            }),
            gameCase,
        });
        expect(bad.valid).toBe(false);

        const unknownRef = validateAdversarialReviewImport({
            rawText: validAdversarial({
                advisorySuggestions: [
                    {
                        category: 'other',
                        detail: 'bad ref',
                        relatedIds: ['missing-id'],
                    },
                ],
            }),
            gameCase,
        });
        expect(unknownRef.valid).toBe(false);
    });
});
