import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

import { afterEach, describe, expect, it } from 'vitest';

import { validateAdvancedCase } from '../../../src/server/game/integrity';
import { REPRESENTATIVE_AUTHORING_EXAMPLE } from '../../src/services/caseFactoryExample';
import { REVIEW_CONTRACT_VERSION } from '../../src/types/caseFactoryReview';
import { listCases } from '../../src/services/caseService';
import { allocateNextCaseIdentity } from '../../src/services/caseFactoryIdentity';

import { createDraftStore } from './store';
import { validateCaseFactoryImport } from './validate';
import {
    buildCanonicalExportPayload,
    buildExportResult,
    deriveEffectiveApproval,
    evaluateApprovalReadiness,
    revalidatePersistedDraft,
} from './approval';
import {
    fingerprintAdversarialReview,
    fingerprintBlindReview,
} from './fingerprint';
import {
    compareBlindVerdict,
    validateAdversarialReviewImport,
    validateBlindReviewImport,
} from './reviews';
import { createCaseFactoryApi } from './api';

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

function registryContext() {
    const cases = listCases();
    return {
        registryCases: cases.map((item) => ({
            id: item.id,
            number: item.number,
        })),
        existingTitles: cases.map((item) => item.title),
        existingLocations: cases.map((item) => item.location),
    };
}

async function createSavedDraft() {
    const root = await mkdtemp(join(tmpdir(), 'case-factory-approval-'));
    temps.push(root);
    const store = createDraftStore(root);
    const validation = validateCaseFactoryImport({
        rawText: JSON.stringify(REPRESENTATIVE_AUTHORING_EXAMPLE),
        assignedIdentity: assignedIdentity(),
        ...registryContext(),
    });
    expect(validation.valid).toBe(true);
    if (!validation.valid) {
        throw new Error('fixture invalid');
    }
    const draft = await store.saveFromValidation(validation);
    return { store, draft, root };
}

async function saveCurrentReviews(
    store: ReturnType<typeof createDraftStore>,
    draftId: string,
    options?: { blocking?: boolean }
) {
    const draft = await store.get(draftId);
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
            confidence: 0.8,
            ambiguities: [],
            missingInformation: [],
            notes: [],
        }),
        gameCase: draft.case,
    });
    expect(blindValidation.valid).toBe(true);
    if (!blindValidation.valid) {
        throw new Error('blind invalid');
    }

    await store.saveBlindReview({
        draftId,
        expectedRevision: draft.revision,
        expectedFingerprint: draft.contentFingerprint,
        review: {
            reviewContractVersion: REVIEW_CONTRACT_VERSION,
            stage: 'blind-detective',
            draftId,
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
            blockingDefects: options?.blocking
                ? [
                      {
                          category: 'alternative-valid-verdict',
                          detail: 'Blocking fixture.',
                          relatedIds: ['owen'],
                      },
                  ]
                : [],
            advisorySuggestions: [
                {
                    category: 'red-herring-clarity',
                    detail: 'Advisory fixture.',
                    relatedIds: ['key-log'],
                },
            ],
            multipleSuspectsPlausible: false,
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
            severity: options?.blocking ? 'high' : 'low',
            summary: 'Fixture review.',
        }),
        gameCase: draft.case,
    });
    expect(adversarialValidation.valid).toBe(true);
    if (!adversarialValidation.valid) {
        throw new Error('adversarial invalid');
    }

    await store.saveAdversarialReview({
        draftId,
        expectedRevision: draft.revision,
        expectedFingerprint: draft.contentFingerprint,
        review: {
            reviewContractVersion: REVIEW_CONTRACT_VERSION,
            stage: 'adversarial',
            draftId,
            revision: draft.revision,
            contentFingerprint: draft.contentFingerprint,
            importedAt: new Date().toISOString(),
            payload: adversarialValidation.payload,
            hasBlockingDefects: options?.blocking === true,
        },
    });

    return store.get(draftId);
}

describe('approval readiness', () => {
    it('requires current reviews and rejects blocking findings', async () => {
        const { store, draft } = await createSavedDraft();
        const index = await store.listIdentityIndex({
            excludeDraftId: draft.draftId,
        });
        const context = {
            ...registryContext(),
            draftCaseIds: index.caseIds,
            draftCaseNumbers: index.caseNumbers,
        };

        const missing = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(missing.readiness.eligible).toBe(false);
        expect(
            missing.readiness.checks.some(
                (item) =>
                    item.id === 'blind-review-current' && !item.passed
            )
        ).toBe(true);

        await saveCurrentReviews(store, draft.draftId, {
            blocking: true,
        });
        const blocked = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(blocked.readiness.eligible).toBe(false);
        expect(
            blocked.readiness.checks.some(
                (item) =>
                    item.id === 'no-blocking-findings' && !item.passed
            )
        ).toBe(true);

        await saveCurrentReviews(store, draft.draftId, {
            blocking: false,
        });
        const ready = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(ready.readiness.eligible).toBe(true);
        expect(ready.readiness.requiresAdvisoryAcknowledgement).toBe(
            true
        );
    });

    it('treats registry collisions as blocking', async () => {
        const { store, draft } = await createSavedDraft();
        await saveCurrentReviews(store, draft.draftId, {
            blocking: false,
        });
        const current = await store.get(draft.draftId);
        const validation = revalidatePersistedDraft({
            draft: {
                ...current,
                case: {
                    ...current.case,
                    public: {
                        ...current.case.public,
                        id: 'case-004',
                        number: 4,
                    },
                },
            },
            registryCases: registryContext().registryCases,
            draftCaseIds: [],
            draftCaseNumbers: [],
        });
        const reviews = await store.getReviews(draft.draftId);
        const readiness = evaluateApprovalReadiness({
            draft: current,
            reviews,
            validation,
        });
        expect(readiness.eligible).toBe(false);
        expect(
            readiness.checks.some(
                (item) =>
                    item.id === 'registry-compatibility' &&
                    !item.passed
            )
        ).toBe(true);
    });
});

describe('human decisions and export', () => {
    it('approves, exports, and invalidates on review/content change', async () => {
        const { store, draft } = await createSavedDraft();
        await saveCurrentReviews(store, draft.draftId, {
            blocking: false,
        });
        const index = await store.listIdentityIndex({
            excludeDraftId: draft.draftId,
        });
        const context = {
            ...registryContext(),
            draftCaseIds: index.caseIds,
            draftCaseNumbers: index.caseNumbers,
        };

        const ready = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(ready.readiness.eligible).toBe(true);

        const approved = await store.saveDecision({
            draftId: draft.draftId,
            expectedRevision: draft.revision,
            expectedFingerprint: draft.contentFingerprint,
            context,
            decision: {
                draftId: draft.draftId,
                revision: draft.revision,
                contentFingerprint: draft.contentFingerprint,
                blindReviewFingerprint:
                    ready.readiness.blindReviewFingerprint!,
                adversarialReviewFingerprint:
                    ready.readiness.adversarialReviewFingerprint!,
                decision: 'approve',
                decidedAt: new Date().toISOString(),
                notes: null,
                acknowledgements: {
                    reviewedMysteryAndSolution: true,
                    consideredAdvisoryFindings: true,
                    consideredVerdictDisagreement: false,
                },
            },
        });
        expect(approved.effective.status).toBe('approved');
        expect(approved.effective.exportEligible).toBe(true);

        const reloaded = createDraftStore(store.root);
        const persisted = await reloaded.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(persisted.effective.status).toBe('approved');

        const current = await store.get(draft.draftId);
        const exportResult = buildExportResult({
            draft: current,
            decidedAt: persisted.decision!.decidedAt,
        });
        expect(Object.keys(exportResult.payload).sort()).toEqual([
            'public',
            'solution',
        ]);
        expect(
            'authoring' in (exportResult.payload as object)
        ).toBe(false);
        validateAdvancedCase({
            public: exportResult.payload.public as never,
            solution: exportResult.payload.solution as never,
        });

        await saveCurrentReviews(store, draft.draftId, {
            blocking: true,
        });
        const afterBlocking = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(afterBlocking.effective.exportEligible).toBe(false);
        expect(afterBlocking.decision).toBeNull();
        expect(afterBlocking.effective.status).toBe('unapproved');

        // Substantively different advisory-only review (new summary).
        const draftNow = await store.get(draft.draftId);
        const differentAdv = validateAdversarialReviewImport({
            rawText: JSON.stringify({
                reviewContractVersion: REVIEW_CONTRACT_VERSION,
                stage: 'adversarial',
                blockingDefects: [],
                advisorySuggestions: [
                    {
                        category: 'other',
                        detail: 'Different advisory content.',
                        relatedIds: [],
                    },
                ],
                multipleSuspectsPlausible: false,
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
                severity: 'low',
                summary: 'Different current-revision review.',
            }),
            gameCase: draftNow.case,
        });
        expect(differentAdv.valid).toBe(true);
        if (!differentAdv.valid) {
            return;
        }
        await store.saveAdversarialReview({
            draftId: draft.draftId,
            expectedRevision: draftNow.revision,
            expectedFingerprint: draftNow.contentFingerprint,
            review: {
                reviewContractVersion: REVIEW_CONTRACT_VERSION,
                stage: 'adversarial',
                draftId: draft.draftId,
                revision: draftNow.revision,
                contentFingerprint: draftNow.contentFingerprint,
                importedAt: new Date().toISOString(),
                payload: differentAdv.payload,
                hasBlockingDefects: false,
            },
        });
        const againReady = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(againReady.decision).toBeNull();
        expect(againReady.effective.status).toBe('unapproved');

        const reapproved = await store.saveDecision({
            draftId: draft.draftId,
            expectedRevision: draftNow.revision,
            expectedFingerprint: draftNow.contentFingerprint,
            context,
            decision: {
                draftId: draft.draftId,
                revision: draftNow.revision,
                contentFingerprint: draftNow.contentFingerprint,
                blindReviewFingerprint:
                    againReady.readiness.blindReviewFingerprint!,
                adversarialReviewFingerprint:
                    againReady.readiness.adversarialReviewFingerprint!,
                decision: 'approve',
                decidedAt: new Date().toISOString(),
                notes: null,
                acknowledgements: {
                    reviewedMysteryAndSolution: true,
                    consideredAdvisoryFindings: true,
                    consideredVerdictDisagreement: false,
                },
            },
        });
        expect(reapproved.effective.status).toBe('approved');

        const revised = structuredClone(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        ) as typeof REPRESENTATIVE_AUTHORING_EXAMPLE;
        revised.case.public.title = 'Revised Approval Case';
        const revisionValidation = validateCaseFactoryImport({
            rawText: JSON.stringify(revised),
            assignedIdentity: {
                id: draft.case.public.id,
                number: draft.case.public.number,
            },
            ...registryContext(),
            draftCaseIds: [draft.case.public.id],
            draftCaseNumbers: [draft.case.public.number],
            excludeDraftCaseId: draft.case.public.id,
            excludeDraftCaseNumber: draft.case.public.number,
        });
        expect(revisionValidation.valid).toBe(true);
        if (!revisionValidation.valid) {
            return;
        }

        const latest = await store.get(draft.draftId);
        await store.replaceRevision({
            draftId: draft.draftId,
            expectedRevision: latest.revision,
            expectedFingerprint: latest.contentFingerprint,
            validation: revisionValidation,
        });

        const afterRevision = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(afterRevision.effective.status).toBe('outdated');
        expect(afterRevision.effective.exportEligible).toBe(false);
    });

    it('rejects missing approval as unapproved and rejects export via API', async () => {
        const { store, draft, root } = await createSavedDraft();
        const api = createCaseFactoryApi(store);
        const missing = await store.getDecision(draft.draftId);
        expect(missing).toBeNull();

        const effective = deriveEffectiveApproval({
            decision: null,
            readiness: (
                await store.getApprovalBundle(draft.draftId, {
                    ...registryContext(),
                    draftCaseIds: [],
                    draftCaseNumbers: [],
                })
            ).readiness,
        });
        expect(effective.status).toBe('unapproved');

        const response = await api.request(
            `/playtest/case-factory/drafts/${draft.draftId}/export`
        );
        expect(response.status).toBe(403);
        expect(root).toContain('case-factory-approval-');
    });
});

describe('approval invalidation on review replacement', () => {
    async function approveDraft(
        store: ReturnType<typeof createDraftStore>,
        draftId: string
    ) {
        const draft = await store.get(draftId);
        const index = await store.listIdentityIndex({
            excludeDraftId: draftId,
        });
        const context = {
            ...registryContext(),
            draftCaseIds: index.caseIds,
            draftCaseNumbers: index.caseNumbers,
        };
        const ready = await store.getApprovalBundle(draftId, context);
        expect(ready.readiness.eligible).toBe(true);

        const approved = await store.saveDecision({
            draftId,
            expectedRevision: draft.revision,
            expectedFingerprint: draft.contentFingerprint,
            context,
            decision: {
                draftId,
                revision: draft.revision,
                contentFingerprint: draft.contentFingerprint,
                blindReviewFingerprint:
                    ready.readiness.blindReviewFingerprint!,
                adversarialReviewFingerprint:
                    ready.readiness.adversarialReviewFingerprint!,
                decision: 'approve',
                decidedAt: new Date().toISOString(),
                notes: null,
                acknowledgements: {
                    reviewedMysteryAndSolution: true,
                    consideredAdvisoryFindings: true,
                    consideredVerdictDisagreement: false,
                },
            },
        });
        expect(approved.effective.status).toBe('approved');
        return { context, draft, approved };
    }

    function adversarialPayload(summary: string) {
        return {
            reviewContractVersion: REVIEW_CONTRACT_VERSION,
            stage: 'adversarial' as const,
            blockingDefects: [] as [],
            advisorySuggestions: [
                {
                    category: 'red-herring-clarity' as const,
                    detail: 'Advisory fixture.',
                    relatedIds: ['key-log'],
                },
            ],
            multipleSuspectsPlausible: false,
            multipleMotivesEquallyDefensible: false,
            alternativeEvidenceCombinations: [] as [],
            scoringEvidenceDistinguishable: true,
            explanationIntroducesUnavailableFacts: false,
            chronologyConsistent: true,
            physicalConstraintsConsistent: true,
            contradictions: [] as [],
            chronologyProblems: [] as [],
            unsupportedDeductions: [] as [],
            implausibleBehavior: [] as [],
            answerLeakage: [] as [],
            unresolvedRedHerrings: [] as [],
            unfairGaps: [] as [],
            difficultyInconsistencies: [] as [],
            severity: 'low' as const,
            summary,
        };
    }

    function blindPayload(notes: string[]) {
        return {
            reviewContractVersion: REVIEW_CONTRACT_VERSION,
            stage: 'blind-detective' as const,
            mostLikelySuspectId: 'lena',
            mostLikelyMotiveId: 'delay-audit',
            supportingEvidenceIds: [
                'vault-camera',
                'cardigan-photo',
                'client-messages',
            ],
            alternativeVerdicts: [] as [],
            confidence: 0.8,
            ambiguities: [] as [],
            missingInformation: [] as [],
            notes,
        };
    }

    it('does not resurrect approval after adversarial review replacement', async () => {
        const { store, draft } = await createSavedDraft();
        await saveCurrentReviews(store, draft.draftId);
        const { context } = await approveDraft(store, draft.draftId);
        const original = await store.getReviews(draft.draftId);
        const originalAdv = original.adversarial!.payload;

        const changed = validateAdversarialReviewImport({
            rawText: JSON.stringify(
                adversarialPayload('Changed adversarial summary.')
            ),
            gameCase: draft.case,
        });
        expect(changed.valid).toBe(true);
        if (!changed.valid) {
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
                payload: changed.payload,
                hasBlockingDefects: false,
            },
        });

        expect(await store.getDecision(draft.draftId)).toBeNull();

        const restored = validateAdversarialReviewImport({
            rawText: JSON.stringify(originalAdv),
            gameCase: draft.case,
        });
        expect(restored.valid).toBe(true);
        if (!restored.valid) {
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
                payload: restored.payload,
                hasBlockingDefects: false,
            },
        });

        const afterRestore = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(afterRestore.decision).toBeNull();
        expect(afterRestore.effective.status).toBe('unapproved');
        expect(afterRestore.effective.exportEligible).toBe(false);

        const api = createCaseFactoryApi(store);
        const exportResponse = await api.request(
            `/playtest/case-factory/drafts/${draft.draftId}/export`
        );
        expect(exportResponse.status).toBe(403);
    });

    it('does not resurrect approval after blind review replacement', async () => {
        const { store, draft } = await createSavedDraft();
        await saveCurrentReviews(store, draft.draftId);
        const { context } = await approveDraft(store, draft.draftId);
        const original = await store.getReviews(draft.draftId);
        const originalBlind = original.blind!.payload;

        const changed = validateBlindReviewImport({
            rawText: JSON.stringify(
                blindPayload(['Changed blind notes.'])
            ),
            gameCase: draft.case,
        });
        expect(changed.valid).toBe(true);
        if (!changed.valid) {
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
                payload: changed.payload,
                comparison: compareBlindVerdict(
                    changed.payload,
                    draft.case
                ),
            },
        });

        expect(await store.getDecision(draft.draftId)).toBeNull();

        const restored = validateBlindReviewImport({
            rawText: JSON.stringify(originalBlind),
            gameCase: draft.case,
        });
        expect(restored.valid).toBe(true);
        if (!restored.valid) {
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
                payload: restored.payload,
                comparison: compareBlindVerdict(
                    restored.payload,
                    draft.case
                ),
            },
        });

        const afterRestore = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(afterRestore.decision).toBeNull();
        expect(afterRestore.effective.status).toBe('unapproved');
        expect(afterRestore.effective.exportEligible).toBe(false);

        const api = createCaseFactoryApi(store);
        const exportResponse = await api.request(
            `/playtest/case-factory/drafts/${draft.draftId}/export`
        );
        expect(exportResponse.status).toBe(403);
    });

    it('preserves approval on identical review reimport', async () => {
        const { store, draft } = await createSavedDraft();
        await saveCurrentReviews(store, draft.draftId);
        const { context, approved } = await approveDraft(
            store,
            draft.draftId
        );
        const reviews = await store.getReviews(draft.draftId);

        await store.saveBlindReview({
            draftId: draft.draftId,
            expectedRevision: draft.revision,
            expectedFingerprint: draft.contentFingerprint,
            review: {
                ...reviews.blind!,
                importedAt: new Date().toISOString(),
            },
        });
        await store.saveAdversarialReview({
            draftId: draft.draftId,
            expectedRevision: draft.revision,
            expectedFingerprint: draft.contentFingerprint,
            review: {
                ...reviews.adversarial!,
                importedAt: new Date().toISOString(),
            },
        });

        const after = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(after.decision).not.toBeNull();
        expect(after.decision?.decidedAt).toBe(
            approved.decision?.decidedAt
        );
        expect(after.effective.status).toBe('approved');
        expect(after.effective.exportEligible).toBe(true);
    });

    it('allows explicit reapproval after substantive review changes', async () => {
        const { store, draft } = await createSavedDraft();
        await saveCurrentReviews(store, draft.draftId);
        const { context } = await approveDraft(store, draft.draftId);

        const changed = validateAdversarialReviewImport({
            rawText: JSON.stringify(
                adversarialPayload('Needs fresh human approval.')
            ),
            gameCase: draft.case,
        });
        expect(changed.valid).toBe(true);
        if (!changed.valid) {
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
                payload: changed.payload,
                hasBlockingDefects: false,
            },
        });

        const cleared = await store.getApprovalBundle(
            draft.draftId,
            context
        );
        expect(cleared.decision).toBeNull();
        expect(cleared.readiness.eligible).toBe(true);

        const reapproved = await store.saveDecision({
            draftId: draft.draftId,
            expectedRevision: draft.revision,
            expectedFingerprint: draft.contentFingerprint,
            context,
            decision: {
                draftId: draft.draftId,
                revision: draft.revision,
                contentFingerprint: draft.contentFingerprint,
                blindReviewFingerprint:
                    cleared.readiness.blindReviewFingerprint!,
                adversarialReviewFingerprint:
                    cleared.readiness.adversarialReviewFingerprint!,
                decision: 'approve',
                decidedAt: new Date().toISOString(),
                notes: null,
                acknowledgements: {
                    reviewedMysteryAndSolution: true,
                    consideredAdvisoryFindings: true,
                    consideredVerdictDisagreement: false,
                },
            },
        });
        expect(reapproved.effective.status).toBe('approved');
        expect(reapproved.effective.exportEligible).toBe(true);
    });

    it('reports persistence failure after approval invalidation', async () => {
        const { store, draft, root } = await createSavedDraft();
        await saveCurrentReviews(store, draft.draftId);
        await approveDraft(store, draft.draftId);

        const reviewsDirectory = join(
            root,
            draft.draftId,
            'reviews'
        );
        await rm(reviewsDirectory, { recursive: true, force: true });
        await writeFile(reviewsDirectory, 'not-a-directory\n', 'utf8');

        const changed = validateAdversarialReviewImport({
            rawText: JSON.stringify(
                adversarialPayload('Persist should fail.')
            ),
            gameCase: draft.case,
        });
        expect(changed.valid).toBe(true);
        if (!changed.valid) {
            return;
        }

        await expect(
            store.saveAdversarialReview({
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
                    payload: changed.payload,
                    hasBlockingDefects: false,
                },
            })
        ).rejects.toMatchObject({
            name: 'CaseFactoryStoreError',
            status: 500,
            message: 'Failed to persist adversarial review.',
        });

        expect(await store.getDecision(draft.draftId)).toBeNull();
        expect(
            existsSync(join(root, draft.draftId, 'approval.json'))
        ).toBe(false);
    });
});

describe('review fingerprints', () => {
    it('keeps identical payload fingerprints stable', () => {
        const payload = {
            reviewContractVersion: REVIEW_CONTRACT_VERSION,
            stage: 'blind-detective' as const,
            mostLikelySuspectId: 'lena',
            mostLikelyMotiveId: 'delay-audit',
            supportingEvidenceIds: [
                'vault-camera',
                'cardigan-photo',
                'client-messages',
            ],
            alternativeVerdicts: [],
            confidence: 0.5,
            ambiguities: [],
            missingInformation: [],
            notes: [],
        };
        expect(fingerprintBlindReview(payload)).toBe(
            fingerprintBlindReview({ ...payload })
        );

        const adv = {
            reviewContractVersion: REVIEW_CONTRACT_VERSION,
            stage: 'adversarial' as const,
            blockingDefects: [],
            advisorySuggestions: [],
            multipleSuspectsPlausible: false,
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
            severity: 'low' as const,
            summary: 'ok',
        };
        expect(fingerprintAdversarialReview(adv)).toBe(
            fingerprintAdversarialReview({ ...adv })
        );

        const exported = buildCanonicalExportPayload(
            REPRESENTATIVE_AUTHORING_EXAMPLE.case
        );
        expect(Object.keys(exported)).toEqual(['public', 'solution']);
    });
});
