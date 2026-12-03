import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { REPRESENTATIVE_AUTHORING_EXAMPLE } from '../../src/services/caseFactoryExample';
import { REVIEW_CONTRACT_VERSION } from '../../src/types/caseFactoryReview';
import { listCases } from '../../src/services/caseService';
import { allocateNextCaseIdentity } from '../../src/services/caseFactoryIdentity';

import { createDraftStore } from './store';
import { validateCaseFactoryImport } from './validate';
import {
    compareBlindVerdict,
    validateAdversarialReviewImport,
    validateBlindReviewImport,
} from './reviews';

const temps: string[] = [];

afterEach(async () => {
    await Promise.all(
        temps.splice(0).map((directory) =>
            rm(directory, { recursive: true, force: true })
        )
    );
});

function assignedIdentity() {
    return allocateNextCaseIdentity(
        listCases().map((item) => ({
            id: item.id,
            number: item.number,
        }))
    );
}

function validateRaw(
    rawText: string,
    options?: {
        excludeDraftCaseId?: string;
        excludeDraftCaseNumber?: number;
        draftCaseIds?: string[];
        draftCaseNumbers?: number[];
        assigned?: { id: string; number: number };
    }
) {
    const cases = listCases();
    return validateCaseFactoryImport({
        rawText,
        assignedIdentity: options?.assigned ?? assignedIdentity(),
        registryCases: cases.map((item) => ({
            id: item.id,
            number: item.number,
        })),
        draftCaseIds: options?.draftCaseIds,
        draftCaseNumbers: options?.draftCaseNumbers,
        excludeDraftCaseId: options?.excludeDraftCaseId,
        excludeDraftCaseNumber: options?.excludeDraftCaseNumber,
        existingTitles: cases.map((item) => item.title),
        existingLocations: cases.map((item) => item.location),
    });
}

describe('review persistence and revision workflow', () => {
    it('saves reviews, revises content, and marks reviews outdated', async () => {
        const root = await mkdtemp(
            join(tmpdir(), 'case-factory-revision-')
        );
        temps.push(root);
        const store = createDraftStore(root);

        const created = validateRaw(
            JSON.stringify(REPRESENTATIVE_AUTHORING_EXAMPLE)
        );
        expect(created.valid).toBe(true);
        if (!created.valid) {
            return;
        }

        const draft = await store.saveFromValidation(created);
        expect(draft.revision).toBe(1);

        const blindValidation = validateBlindReviewImport({
            rawText: JSON.stringify({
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
                confidence: 0.9,
                ambiguities: [],
                missingInformation: [],
                notes: [],
            }),
            gameCase: draft.case,
        });
        expect(blindValidation.valid).toBe(true);
        if (!blindValidation.valid) {
            return;
        }

        await store.saveBlindReview({
            draftId: draft.draftId,
            expectedRevision: draft.revision,
            expectedFingerprint: draft.contentFingerprint,
            review: {
                reviewContractVersion: REVIEW_CONTRACT_VERSION,
                stage: 'blind-detective',
                draftId: draft.draftId,
                revision: draft.revision,
                contentFingerprint: draft.contentFingerprint,
                importedAt: new Date().toISOString(),
                payload: blindValidation.payload,
                comparison: compareBlindVerdict(
                    blindValidation.payload,
                    draft.case
                ),
            },
        });

        const adversarialValidation = validateAdversarialReviewImport({
            rawText: JSON.stringify({
                reviewContractVersion: REVIEW_CONTRACT_VERSION,
                stage: 'adversarial',
                blockingDefects: [
                    {
                        category: 'alternative-valid-verdict',
                        detail: 'Blocking fixture finding.',
                        relatedIds: ['owen'],
                    },
                ],
                advisorySuggestions: [],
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
                severity: 'high',
                summary: 'Fixture blocking finding.',
            }),
            gameCase: draft.case,
        });
        expect(adversarialValidation.valid).toBe(true);
        if (!adversarialValidation.valid) {
            return;
        }

        await store.saveAdversarialReview({
            draftId: draft.draftId,
            expectedRevision: draft.revision,
            expectedFingerprint: draft.contentFingerprint,
            review: {
                reviewContractVersion: REVIEW_CONTRACT_VERSION,
                stage: 'adversarial',
                draftId: draft.draftId,
                revision: draft.revision,
                contentFingerprint: draft.contentFingerprint,
                importedAt: new Date().toISOString(),
                payload: adversarialValidation.payload,
                hasBlockingDefects: true,
            },
        });

        const before = await store.getReviews(draft.draftId);
        expect(before.reviewsRecordedForCurrentRevision).toBe(true);
        expect(before.blockingFindingsPresent).toBe(true);

        const store2 = createDraftStore(root);
        const recovered = await store2.getReviews(draft.draftId);
        expect(recovered.blindStatus.currency).toBe('current');
        expect(recovered.adversarialStatus.currency).toBe('current');

        await expect(
            store.saveBlindReview({
                draftId: draft.draftId,
                expectedRevision: 99,
                expectedFingerprint: draft.contentFingerprint,
                review: {
                    reviewContractVersion: REVIEW_CONTRACT_VERSION,
                    stage: 'blind-detective',
                    draftId: draft.draftId,
                    revision: 99,
                    contentFingerprint: draft.contentFingerprint,
                    importedAt: new Date().toISOString(),
                    payload: blindValidation.payload,
                    comparison: compareBlindVerdict(
                        blindValidation.payload,
                        draft.case
                    ),
                },
            })
        ).rejects.toThrow(/changed/i);

        const revisedExample = structuredClone(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        ) as typeof REPRESENTATIVE_AUTHORING_EXAMPLE;
        revisedExample.case.public.title =
            'The Missing Ledger (Revised)';

        const revisionValidation = validateRaw(
            JSON.stringify(revisedExample),
            {
                assigned: {
                    id: draft.case.public.id,
                    number: draft.case.public.number,
                },
                draftCaseIds: [draft.case.public.id],
                draftCaseNumbers: [draft.case.public.number],
                excludeDraftCaseId: draft.case.public.id,
                excludeDraftCaseNumber: draft.case.public.number,
            }
        );
        expect(revisionValidation.valid).toBe(true);
        if (!revisionValidation.valid) {
            return;
        }

        const replaced = await store.replaceRevision({
            draftId: draft.draftId,
            expectedRevision: draft.revision,
            expectedFingerprint: draft.contentFingerprint,
            validation: revisionValidation,
        });

        expect(replaced.unchanged).toBe(false);
        if (replaced.unchanged) {
            return;
        }

        expect(replaced.draft.draftId).toBe(draft.draftId);
        expect(replaced.draft.case.public.id).toBe('case-007');
        expect(replaced.draft.revision).toBe(2);
        expect(replaced.draft.approvalStatus).toBe('unapproved');
        expect(replaced.draft.contentFingerprint).not.toBe(
            draft.contentFingerprint
        );
        expect(replaced.reviews.blindStatus.currency).toBe('outdated');
        expect(replaced.reviews.adversarialStatus.currency).toBe(
            'outdated'
        );

        const identical = await store.replaceRevision({
            draftId: draft.draftId,
            expectedRevision: replaced.draft.revision,
            expectedFingerprint: replaced.draft.contentFingerprint,
            validation: revisionValidation,
        });
        expect(identical.unchanged).toBe(true);
        expect(identical.draft.revision).toBe(2);

        const wrongIdentity = structuredClone(revisedExample);
        wrongIdentity.case.public.id = 'case-008';
        wrongIdentity.case.public.number = 8;
        const wrongValidation = validateRaw(
            JSON.stringify(wrongIdentity),
            {
                assigned: {
                    id: draft.case.public.id,
                    number: draft.case.public.number,
                },
                excludeDraftCaseId: draft.case.public.id,
                excludeDraftCaseNumber: draft.case.public.number,
            }
        );
        expect(wrongValidation.valid).toBe(false);

        const registryCollision = structuredClone(revisedExample);
        registryCollision.case.public.id = 'case-004';
        registryCollision.case.public.number = 4;
        const collisionValidation = validateRaw(
            JSON.stringify(registryCollision),
            {
                assigned: { id: 'case-004', number: 4 },
                excludeDraftCaseId: draft.case.public.id,
                excludeDraftCaseNumber: draft.case.public.number,
            }
        );
        expect(collisionValidation.valid).toBe(false);
    });
});
