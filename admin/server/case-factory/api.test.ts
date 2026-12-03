import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { REPRESENTATIVE_AUTHORING_EXAMPLE } from '../../src/services/caseFactoryExample';
import { CASE_FACTORY_LIMITS } from '../../src/services/caseFactoryLimits';

import { createCaseFactoryApi } from './api';
import { createDraftStore } from './store';
import { validateCaseFactoryImport } from './validate';
import { listCases } from '../../src/services/caseService';

const temps: string[] = [];

afterEach(async () => {
    await Promise.all(
        temps.splice(0).map((directory) =>
            rm(directory, { recursive: true, force: true })
        )
    );
});

async function createApi() {
    const root = await mkdtemp(
        join(tmpdir(), 'case-factory-api-')
    );
    temps.push(root);
    const store = createDraftStore(root);
    return {
        api: createCaseFactoryApi(store),
        store,
        root,
    };
}

const localHeaders = {
    'Content-Type': 'application/json',
    Origin: 'http://127.0.0.1:5174',
};

describe('caseFactory API', () => {
    it('validates and saves a valid draft with local origin', async () => {
        const { api } = await createApi();
        const rawText = JSON.stringify(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        );

        const validated = await api.request(
            '/playtest/case-factory/validate',
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({ rawText }),
            }
        );

        expect(validated.status).toBe(200);
        const validatedBody = await validated.json();
        expect(validatedBody.validation.valid).toBe(true);

        const saved = await api.request(
            '/playtest/case-factory/drafts',
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({ rawText }),
            }
        );

        expect(saved.status).toBe(201);
        const savedBody = await saved.json();
        expect(savedBody.draft.case.public.id).toBe('case-007');
        expect(saved.headers.get('Cache-Control')).toBe('no-store');

        const listed = await api.request(
            '/playtest/case-factory/drafts'
        );
        const listedBody = await listed.json();
        expect(listedBody.drafts).toHaveLength(1);

        const detail = await api.request(
            `/playtest/case-factory/drafts/${savedBody.draft.draftId}`
        );
        expect(detail.status).toBe(200);
    });

    it('proposes identities that account for saved drafts', async () => {
        const { api, store } = await createApi();

        const empty = await api.request(
            '/playtest/case-factory/identity'
        );
        expect(empty.status).toBe(200);
        expect((await empty.json()).assignedIdentity).toEqual({
            id: 'case-007',
            number: 7,
        });

        const first = await api.request(
            '/playtest/case-factory/drafts',
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({
                    rawText: JSON.stringify(
                        REPRESENTATIVE_AUTHORING_EXAMPLE
                    ),
                }),
            }
        );
        expect(first.status).toBe(201);

        const afterOne = await api.request(
            '/playtest/case-factory/identity'
        );
        expect((await afterOne.json()).assignedIdentity).toEqual({
            id: 'case-008',
            number: 8,
        });

        const registry = listCases().map((item) => ({
            id: item.id,
            number: item.number,
        }));
        const secondExample = structuredClone(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        ) as typeof REPRESENTATIVE_AUTHORING_EXAMPLE;
        secondExample.case.public.id = 'case-008';
        secondExample.case.public.number = 8;
        secondExample.case.public.title = 'Second Local Draft';

        const secondValidation = validateCaseFactoryImport({
            rawText: JSON.stringify(secondExample),
            assignedIdentity: { id: 'case-008', number: 8 },
            registryCases: registry,
            draftCaseIds: ['case-007'],
            draftCaseNumbers: [7],
        });
        expect(secondValidation.valid).toBe(true);
        if (!secondValidation.valid) {
            return;
        }
        await store.saveFromValidation(secondValidation);

        const afterTwo = await api.request(
            '/playtest/case-factory/identity'
        );
        expect((await afterTwo.json()).assignedIdentity).toEqual({
            id: 'case-009',
            number: 9,
        });

        const mismatchedIdentity = await api.request(
            '/playtest/case-factory/drafts',
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({
                    rawText: JSON.stringify(
                        REPRESENTATIVE_AUTHORING_EXAMPLE
                    ),
                }),
            }
        );
        expect(mismatchedIdentity.status).toBe(400);
    });

    it('ignores corrupt draft inventory when proposing identity', async () => {
        const { api, root } = await createApi();
        const corruptId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
        const corruptDir = join(root, corruptId);
        await mkdir(corruptDir, { recursive: true });
        await writeFile(
            join(corruptDir, 'draft.json'),
            '{not-json',
            'utf8'
        );

        const identity = await api.request(
            '/playtest/case-factory/identity'
        );
        expect(identity.status).toBe(200);
        expect((await identity.json()).assignedIdentity).toEqual({
            id: 'case-007',
            number: 7,
        });
    });

    it('rejects invalid origin, content type, and invalid saves', async () => {
        const { api } = await createApi();
        const rawText = JSON.stringify(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        );

        const badOrigin = await api.request(
            '/playtest/case-factory/validate',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Origin: 'https://evil.example',
                },
                body: JSON.stringify({ rawText }),
            }
        );
        expect(badOrigin.status).toBe(403);

        const badType = await api.request(
            '/playtest/case-factory/validate',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'text/plain',
                    Origin: 'http://127.0.0.1:5174',
                },
                body: JSON.stringify({ rawText }),
            }
        );
        expect(badType.status).toBe(400);

        const invalidSave = await api.request(
            '/playtest/case-factory/drafts',
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({ rawText: '{' }),
            }
        );
        expect(invalidSave.status).toBe(400);

        const unknown = await api.request(
            '/playtest/case-factory/drafts/not-a-uuid'
        );
        expect(unknown.status).toBe(400);

        const traversal = await api.request(
            '/playtest/case-factory/drafts/..%2Fescape'
        );
        expect(traversal.status).toBe(400);
    });

    it('rejects oversized request bodies', async () => {
        const { api } = await createApi();
        const rawText = 'x'.repeat(
            CASE_FACTORY_LIMITS.maxRawJsonBytes + 5000
        );

        const response = await api.request(
            '/playtest/case-factory/validate',
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({ rawText }),
            }
        );

        expect(response.status).toBe(400);
    });

    it('saves reviews and revises a draft through the API', async () => {
        const { api } = await createApi();
        const rawText = JSON.stringify(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        );

        const saved = await api.request(
            '/playtest/case-factory/drafts',
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({ rawText }),
            }
        );
        expect(saved.status).toBe(201);
        const savedBody = await saved.json();
        const draftId = savedBody.draft.draftId as string;
        const revision = savedBody.draft.revision as number;
        const fingerprint = savedBody.draft
            .contentFingerprint as string;

        const blind = await api.request(
            `/playtest/case-factory/drafts/${draftId}/reviews/blind`,
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({
                    expectedRevision: revision,
                    expectedFingerprint: fingerprint,
                    rawText: JSON.stringify({
                        reviewContractVersion: '1.0.0',
                        stage: 'blind-detective',
                        mostLikelySuspectId: 'lena',
                        mostLikelyMotiveId: 'delay-audit',
                        supportingEvidenceIds: [
                            'vault-camera',
                            'cardigan-photo',
                            'client-messages',
                        ],
                        alternativeVerdicts: [],
                        confidence: 0.7,
                        ambiguities: [],
                        missingInformation: [],
                        notes: [],
                    }),
                }),
            }
        );
        expect(blind.status).toBe(201);

        const stale = await api.request(
            `/playtest/case-factory/drafts/${draftId}/reviews/blind`,
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({
                    expectedRevision: revision,
                    expectedFingerprint: 'stale-fingerprint',
                    rawText: JSON.stringify({
                        reviewContractVersion: '1.0.0',
                        stage: 'blind-detective',
                        mostLikelySuspectId: 'lena',
                        mostLikelyMotiveId: 'delay-audit',
                        supportingEvidenceIds: [
                            'vault-camera',
                            'cardigan-photo',
                            'client-messages',
                        ],
                        alternativeVerdicts: [],
                        confidence: 0.7,
                        ambiguities: [],
                        missingInformation: [],
                        notes: [],
                    }),
                }),
            }
        );
        expect(stale.status).toBe(409);

        const revised = structuredClone(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        ) as typeof REPRESENTATIVE_AUTHORING_EXAMPLE;
        revised.case.public.introduction = [
            ...revised.case.public.introduction,
            'Revised closing paragraph for acceptance.',
        ];

        const replaced = await api.request(
            `/playtest/case-factory/drafts/${draftId}/revision`,
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({
                    rawText: JSON.stringify(revised),
                    expectedRevision: revision,
                    expectedFingerprint: fingerprint,
                    confirmReplace: true,
                }),
            }
        );
        expect(replaced.status).toBe(200);
        const replacedBody = await replaced.json();
        expect(replacedBody.unchanged).toBe(false);
        expect(replacedBody.draft.revision).toBe(2);
        expect(replacedBody.reviews.blindStatus.currency).toBe(
            'outdated'
        );
    });

    it('returns field-level adversarial errors and preserves prior review', async () => {
        const { api } = await createApi();
        const rawText = JSON.stringify(
            REPRESENTATIVE_AUTHORING_EXAMPLE
        );

        const saved = await api.request(
            '/playtest/case-factory/drafts',
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({ rawText }),
            }
        );
        expect(saved.status).toBe(201);
        const savedBody = await saved.json();
        const draftId = savedBody.draft.draftId as string;
        const revision = savedBody.draft.revision as number;
        const fingerprint = savedBody.draft
            .contentFingerprint as string;

        const validAdversarial = {
            reviewContractVersion: '1.0.0',
            stage: 'adversarial',
            blockingDefects: [
                {
                    category: 'alternative-valid-verdict',
                    detail: 'Another suspect remains equally consistent.',
                    relatedIds: ['owen'],
                },
            ],
            advisorySuggestions: [],
            multipleSuspectsPlausible: true,
            multipleMotivesEquallyDefensible: false,
            alternativeEvidenceCombinations: [
                ['key-log', 'schedule-draft', 'callback-log'],
            ],
            scoringEvidenceDistinguishable: false,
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
        };

        const savedReview = await api.request(
            `/playtest/case-factory/drafts/${draftId}/reviews/adversarial`,
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({
                    expectedRevision: revision,
                    expectedFingerprint: fingerprint,
                    rawText: JSON.stringify(validAdversarial),
                }),
            }
        );
        expect(savedReview.status).toBe(201);
        const savedReviewBody = await savedReview.json();
        expect(
            savedReviewBody.reviews.blockingFindingsPresent
        ).toBe(true);
        expect(
            savedReviewBody.reviews.adversarial.payload
                .blockingDefects
        ).toHaveLength(1);

        const invalid = await api.request(
            `/playtest/case-factory/drafts/${draftId}/reviews/adversarial`,
            {
                method: 'POST',
                headers: localHeaders,
                body: JSON.stringify({
                    expectedRevision: revision,
                    expectedFingerprint: fingerprint,
                    rawText: JSON.stringify({
                        ...validAdversarial,
                        alternativeEvidenceCombinations: [
                            ['key-log', 'schedule-draft'],
                        ],
                        blockingDefects: [],
                        summary: 'Should not overwrite prior review.',
                    }),
                }),
            }
        );
        expect(invalid.status).toBe(400);
        const invalidBody = await invalid.json();
        expect(invalidBody.message).toBe(
            'Adversarial review validation failed.'
        );
        expect(invalidBody.validation.valid).toBe(false);
        expect(invalidBody.validation.issues).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    severity: 'error',
                    code: 'INVALID_EVIDENCE_COUNT',
                    path: 'alternativeEvidenceCombinations[0]',
                    message:
                        'Expected an array of 3 unique evidence identifiers.',
                }),
            ])
        );

        const detail = await api.request(
            `/playtest/case-factory/drafts/${draftId}`
        );
        expect(detail.status).toBe(200);
        const detailBody = await detail.json();
        expect(detailBody.reviews.adversarialStatus.currency).toBe(
            'current'
        );
        expect(detailBody.reviews.blockingFindingsPresent).toBe(true);
        expect(
            detailBody.reviews.adversarial.payload.blockingDefects
        ).toHaveLength(1);
        expect(
            detailBody.reviews.adversarial.payload.summary
        ).toBe('Blocking fairness concern recorded.');
    });
});
