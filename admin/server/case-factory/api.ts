import { Hono } from 'hono';

import type { GameErrorResponse } from '../../../src/shared/api';

import { listCases } from '../../src/services/caseService';
import {
    CASE_FACTORY_LIMITS,
    utf8ByteLength,
} from '../../src/services/caseFactoryLimits';
import {
    proposeCaseIdentityFromOccupied,
    type RegistryCaseRef,
} from '../../src/services/caseFactoryIdentity';
import { isRecord } from '../../../src/server/game/validation';

import {
    CaseFactoryStoreError,
    createDraftStore,
    type DraftStore,
} from './store';
import { validateCaseFactoryImport } from './validate';
import {
    compareBlindVerdict,
    validateAdversarialReviewImport,
    validateBlindReviewImport,
} from './reviews';
import type {
    PersistedAdversarialReview,
    PersistedBlindReview,
} from '../../src/types/caseFactoryReview';
import type { PersistedHumanDecision } from '../../src/types/caseFactoryApproval';
import {
    buildExportResult,
    normalizeDecisionNotes,
    validateDecisionAcknowledgements,
} from './approval';
import { buildRegistrationPrompt } from '../../src/services/caseFactoryRegistrationPrompt';

const LOCAL_ORIGINS = new Set([
    'http://127.0.0.1:5174',
    'http://localhost:5174',
]);

function isLocalOrigin(value: string | undefined): boolean {
    if (!value) {
        return false;
    }

    try {
        return LOCAL_ORIGINS.has(new URL(value).origin);
    } catch {
        return false;
    }
}

function assertLocalMutation(request: {
    header: (name: string) => string | undefined;
}): void {
    const contentType = request.header('content-type') ?? '';

    if (!contentType.toLowerCase().includes('application/json')) {
        throw new CaseFactoryStoreError(
            'Case Factory mutations require Content-Type: application/json.',
            400
        );
    }

    const origin = request.header('origin');
    const referer = request.header('referer');

    if (!isLocalOrigin(origin) && !isLocalOrigin(referer)) {
        throw new CaseFactoryStoreError(
            'Case Factory mutations are restricted to the local Command Center origin.',
            403
        );
    }
}

function getRegistryCaseRefs(): RegistryCaseRef[] {
    return listCases().map((item) => ({
        id: item.id,
        number: item.number,
    }));
}

async function getAssignedIdentity(store: DraftStore) {
    const draftIndex = await store.listIdentityIndex();
    const draftCases = draftIndex.caseIds.map((id, index) => ({
        id,
        number: draftIndex.caseNumbers[index]!,
    }));

    return proposeCaseIdentityFromOccupied(
        getRegistryCaseRefs(),
        draftCases
    );
}

function getRegistryContext() {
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

async function readLimitedJsonBody(
    c: {
        req: {
            raw: Request;
            json: () => Promise<unknown>;
        };
    }
): Promise<unknown> {
    const raw = await c.req.raw.clone().text();
    const bytes = utf8ByteLength(raw);

    if (bytes > CASE_FACTORY_LIMITS.maxRawJsonBytes + 4096) {
        throw new CaseFactoryStoreError(
            'Request body is too large.',
            400
        );
    }

    try {
        return JSON.parse(raw) as unknown;
    } catch {
        throw new CaseFactoryStoreError(
            'Request body must be valid JSON.',
            400
        );
    }
}

function requireExpectedMutationFields(body: Record<string, unknown>): {
    rawText: string;
    expectedRevision: number;
    expectedFingerprint: string;
} {
    if (typeof body.rawText !== 'string') {
        throw new CaseFactoryStoreError(
            'A rawText string is required.',
            400
        );
    }

    if (
        typeof body.expectedRevision !== 'number' ||
        !Number.isInteger(body.expectedRevision) ||
        body.expectedRevision < 1
    ) {
        throw new CaseFactoryStoreError(
            'expectedRevision must be a positive integer.',
            400
        );
    }

    if (
        typeof body.expectedFingerprint !== 'string' ||
        body.expectedFingerprint.trim().length === 0
    ) {
        throw new CaseFactoryStoreError(
            'expectedFingerprint is required.',
            400
        );
    }

    return {
        rawText: body.rawText,
        expectedRevision: body.expectedRevision,
        expectedFingerprint: body.expectedFingerprint,
    };
}

export function createCaseFactoryApi(
    store: DraftStore = createDraftStore()
) {
    const api = new Hono();

    api.use('*', async (c, next) => {
        c.header('Cache-Control', 'no-store');
        await next();
    });

    api.onError((error, c) => {
        if (error instanceof CaseFactoryStoreError) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: error.message,
                },
                error.status
            );
        }

        console.error('Case Factory API error:', error);

        return c.json<GameErrorResponse>(
            {
                status: 'error',
                message: 'An unexpected Case Factory error occurred.',
            },
            500
        );
    });

    api.get('/playtest/case-factory/identity', async (c) => {
        return c.json({
            assignedIdentity: await getAssignedIdentity(store),
        });
    });

    api.post('/playtest/case-factory/validate', async (c) => {
        assertLocalMutation(c.req);
        const body = await readLimitedJsonBody(c);

        if (
            !isRecord(body) ||
            typeof body.rawText !== 'string'
        ) {
            throw new CaseFactoryStoreError(
                'A rawText string is required.',
                400
            );
        }

        const draftIndex = await store.listIdentityIndex();
        const context = getRegistryContext();
        const assignedIdentity = await getAssignedIdentity(store);

        const validation = validateCaseFactoryImport({
            rawText: body.rawText,
            assignedIdentity,
            registryCases: context.registryCases,
            draftCaseIds: draftIndex.caseIds,
            draftCaseNumbers: draftIndex.caseNumbers,
            existingTitles: context.existingTitles,
            existingLocations: context.existingLocations,
        });

        return c.json({
            assignedIdentity,
            validation,
        });
    });

    api.post('/playtest/case-factory/drafts', async (c) => {
        assertLocalMutation(c.req);
        const body = await readLimitedJsonBody(c);

        if (
            !isRecord(body) ||
            typeof body.rawText !== 'string'
        ) {
            throw new CaseFactoryStoreError(
                'A rawText string is required.',
                400
            );
        }

        const draftIndex = await store.listIdentityIndex();
        const context = getRegistryContext();
        const assignedIdentity = await getAssignedIdentity(store);

        const validation = validateCaseFactoryImport({
            rawText: body.rawText,
            assignedIdentity,
            registryCases: context.registryCases,
            draftCaseIds: draftIndex.caseIds,
            draftCaseNumbers: draftIndex.caseNumbers,
            existingTitles: context.existingTitles,
            existingLocations: context.existingLocations,
        });

        if (!validation.valid) {
            return c.json(
                {
                    status: 'error',
                    message:
                        'Draft was not saved because validation failed.',
                    validation,
                },
                400
            );
        }

        const draft = await store.saveFromValidation(validation);

        return c.json(
            {
                draft,
                validation,
            },
            201
        );
    });

    api.get('/playtest/case-factory/drafts', async (c) => {
        const drafts = await store.list();
        return c.json({ drafts });
    });

    async function approvalContext(excludeDraftId?: string) {
        const draftIndex = await store.listIdentityIndex({
            excludeDraftId,
        });
        const context = getRegistryContext();
        return {
            registryCases: context.registryCases,
            draftCaseIds: draftIndex.caseIds,
            draftCaseNumbers: draftIndex.caseNumbers,
            existingTitles: context.existingTitles,
            existingLocations: context.existingLocations,
        };
    }

    api.get('/playtest/case-factory/drafts/:draftId', async (c) => {
        const draftId = c.req.param('draftId');
        const draft = await store.get(draftId);
        const reviews = await store.getReviews(draft.draftId);
        const approval = await store.getApprovalBundle(
            draftId,
            await approvalContext(draftId)
        );
        return c.json({ draft, reviews, approval });
    });

    api.get(
        '/playtest/case-factory/drafts/:draftId/reviews',
        async (c) => {
            const reviews = await store.getReviews(
                c.req.param('draftId')
            );
            return c.json({ reviews });
        }
    );

    api.post(
        '/playtest/case-factory/drafts/:draftId/reviews/blind',
        async (c) => {
            assertLocalMutation(c.req);
            const draftId = c.req.param('draftId');
            const body = await readLimitedJsonBody(c);

            if (!isRecord(body)) {
                throw new CaseFactoryStoreError(
                    'Request body must be an object.',
                    400
                );
            }

            const {
                rawText,
                expectedRevision,
                expectedFingerprint,
            } = requireExpectedMutationFields(body);

            const draft = await store.get(draftId);

            if (
                draft.revision !== expectedRevision ||
                draft.contentFingerprint !== expectedFingerprint
            ) {
                throw new CaseFactoryStoreError(
                    'Draft changed since this review prompt was generated. Reload and retry.',
                    409
                );
            }

            const validation = validateBlindReviewImport({
                rawText,
                gameCase: draft.case,
            });

            if (!validation.valid) {
                return c.json(
                    {
                        status: 'error',
                        message: 'Blind review validation failed.',
                        validation,
                    },
                    400
                );
            }

            const now = new Date().toISOString();
            const review: PersistedBlindReview = {
                reviewContractVersion: validation.payload.reviewContractVersion,
                stage: 'blind-detective',
                draftId: draft.draftId,
                revision: draft.revision,
                contentFingerprint: draft.contentFingerprint,
                importedAt: now,
                payload: validation.payload,
                comparison: compareBlindVerdict(
                    validation.payload,
                    draft.case
                ),
            };

            const reviews = await store.saveBlindReview({
                draftId,
                expectedRevision,
                expectedFingerprint,
                review,
            });

            return c.json(
                {
                    reviews,
                    validation,
                    comparison: review.comparison,
                },
                201
            );
        }
    );

    api.post(
        '/playtest/case-factory/drafts/:draftId/reviews/adversarial',
        async (c) => {
            assertLocalMutation(c.req);
            const draftId = c.req.param('draftId');
            const body = await readLimitedJsonBody(c);

            if (!isRecord(body)) {
                throw new CaseFactoryStoreError(
                    'Request body must be an object.',
                    400
                );
            }

            const {
                rawText,
                expectedRevision,
                expectedFingerprint,
            } = requireExpectedMutationFields(body);

            const draft = await store.get(draftId);

            if (
                draft.revision !== expectedRevision ||
                draft.contentFingerprint !== expectedFingerprint
            ) {
                throw new CaseFactoryStoreError(
                    'Draft changed since this review prompt was generated. Reload and retry.',
                    409
                );
            }

            const validation = validateAdversarialReviewImport({
                rawText,
                gameCase: draft.case,
            });

            if (!validation.valid) {
                return c.json(
                    {
                        status: 'error',
                        message:
                            'Adversarial review validation failed.',
                        validation,
                    },
                    400
                );
            }

            const now = new Date().toISOString();
            const review: PersistedAdversarialReview = {
                reviewContractVersion:
                    validation.payload.reviewContractVersion,
                stage: 'adversarial',
                draftId: draft.draftId,
                revision: draft.revision,
                contentFingerprint: draft.contentFingerprint,
                importedAt: now,
                payload: validation.payload,
                hasBlockingDefects:
                    validation.payload.blockingDefects.length > 0,
            };

            const reviews = await store.saveAdversarialReview({
                draftId,
                expectedRevision,
                expectedFingerprint,
                review,
            });

            return c.json(
                {
                    reviews,
                    validation,
                },
                201
            );
        }
    );

    async function validateRevisionBody(
        draftId: string,
        rawText: string
    ) {
        const draft = await store.get(draftId);
        const draftIndex = await store.listIdentityIndex({
            excludeDraftId: draftId,
        });
        const context = getRegistryContext();

        const validation = validateCaseFactoryImport({
            rawText,
            assignedIdentity: {
                id: draft.case.public.id,
                number: draft.case.public.number,
            },
            registryCases: context.registryCases,
            draftCaseIds: draftIndex.caseIds,
            draftCaseNumbers: draftIndex.caseNumbers,
            excludeDraftCaseId: draft.case.public.id,
            excludeDraftCaseNumber: draft.case.public.number,
            existingTitles: context.existingTitles,
            existingLocations: context.existingLocations,
        });

        return { draft, validation };
    }

    api.post(
        '/playtest/case-factory/drafts/:draftId/revision/validate',
        async (c) => {
            assertLocalMutation(c.req);
            const draftId = c.req.param('draftId');
            const body = await readLimitedJsonBody(c);

            if (
                !isRecord(body) ||
                typeof body.rawText !== 'string'
            ) {
                throw new CaseFactoryStoreError(
                    'A rawText string is required.',
                    400
                );
            }

            const { draft, validation } = await validateRevisionBody(
                draftId,
                body.rawText
            );

            return c.json({
                draftId: draft.draftId,
                currentRevision: draft.revision,
                currentFingerprint: draft.contentFingerprint,
                assignedIdentity: {
                    id: draft.case.public.id,
                    number: draft.case.public.number,
                },
                validation,
            });
        }
    );

    api.post(
        '/playtest/case-factory/drafts/:draftId/revision',
        async (c) => {
            assertLocalMutation(c.req);
            const draftId = c.req.param('draftId');
            const body = await readLimitedJsonBody(c);

            if (!isRecord(body)) {
                throw new CaseFactoryStoreError(
                    'Request body must be an object.',
                    400
                );
            }

            const {
                rawText,
                expectedRevision,
                expectedFingerprint,
            } = requireExpectedMutationFields(body);

            if (body.confirmReplace !== true) {
                throw new CaseFactoryStoreError(
                    'confirmReplace must be true to replace a draft revision.',
                    400
                );
            }

            const { draft, validation } = await validateRevisionBody(
                draftId,
                rawText
            );

            if (!validation.valid) {
                return c.json(
                    {
                        status: 'error',
                        message:
                            'Revision was not saved because validation failed.',
                        validation,
                    },
                    400
                );
            }

            if (
                draft.revision !== expectedRevision ||
                draft.contentFingerprint !== expectedFingerprint
            ) {
                throw new CaseFactoryStoreError(
                    'Draft changed since this revision was prepared. Reload and retry.',
                    409
                );
            }

            const result = await store.replaceRevision({
                draftId,
                expectedRevision,
                expectedFingerprint,
                validation,
            });

            return c.json({
                unchanged: result.unchanged,
                draft: result.draft,
                reviews: result.reviews,
                validation,
            });
        }
    );

    api.get(
        '/playtest/case-factory/drafts/:draftId/approval',
        async (c) => {
            const draftId = c.req.param('draftId');
            const approval = await store.getApprovalBundle(
                draftId,
                await approvalContext(draftId)
            );
            return c.json({ approval });
        }
    );

    api.post(
        '/playtest/case-factory/drafts/:draftId/decision',
        async (c) => {
            assertLocalMutation(c.req);
            const draftId = c.req.param('draftId');
            const body = await readLimitedJsonBody(c);

            if (!isRecord(body)) {
                throw new CaseFactoryStoreError(
                    'Request body must be an object.',
                    400
                );
            }

            if (
                body.decision !== 'approve' &&
                body.decision !== 'request-revision' &&
                body.decision !== 'reject'
            ) {
                throw new CaseFactoryStoreError(
                    'decision must be approve, request-revision, or reject.',
                    400
                );
            }

            if (
                typeof body.expectedRevision !== 'number' ||
                typeof body.expectedFingerprint !== 'string' ||
                typeof body.expectedBlindReviewFingerprint !==
                    'string' ||
                typeof body.expectedAdversarialReviewFingerprint !==
                    'string'
            ) {
                throw new CaseFactoryStoreError(
                    'Expected draft and review identity fields are required.',
                    400
                );
            }

            if (!isRecord(body.acknowledgements)) {
                throw new CaseFactoryStoreError(
                    'acknowledgements object is required.',
                    400
                );
            }

            let notes: string | null;

            try {
                notes = normalizeDecisionNotes(body.notes);
            } catch (error) {
                throw new CaseFactoryStoreError(
                    error instanceof Error
                        ? error.message
                        : 'Invalid decision notes.',
                    400
                );
            }

            const context = await approvalContext(draftId);
            const draft = await store.get(draftId);

            if (
                draft.revision !== body.expectedRevision ||
                draft.contentFingerprint !== body.expectedFingerprint
            ) {
                throw new CaseFactoryStoreError(
                    'Draft changed since this decision was prepared. Reload and retry.',
                    409
                );
            }

            const current = await store.getApprovalBundle(
                draftId,
                context
            );

            if (body.decision === 'approve') {
                if (
                    current.readiness.blindReviewFingerprint !==
                        body.expectedBlindReviewFingerprint ||
                    current.readiness.adversarialReviewFingerprint !==
                        body.expectedAdversarialReviewFingerprint
                ) {
                    throw new CaseFactoryStoreError(
                        'Review identity changed since this decision was prepared. Reload and retry.',
                        409
                    );
                }
            }

            const acknowledgements = {
                reviewedMysteryAndSolution:
                    body.acknowledgements
                        .reviewedMysteryAndSolution === true,
                consideredAdvisoryFindings:
                    body.acknowledgements
                        .consideredAdvisoryFindings === true,
                consideredVerdictDisagreement:
                    body.acknowledgements
                        .consideredVerdictDisagreement === true,
            };

            const ackErrors = validateDecisionAcknowledgements({
                decision: body.decision,
                readiness: current.readiness,
                acknowledgements,
            });

            if (ackErrors.length > 0) {
                throw new CaseFactoryStoreError(
                    ackErrors.join(' '),
                    400
                );
            }

            if (body.decision === 'approve') {
                if (!current.readiness.eligible) {
                    throw new CaseFactoryStoreError(
                        current.readiness.blockingReasons[0] ??
                            'Draft is not eligible for approval.',
                        400
                    );
                }

                if (
                    !current.readiness.blindReviewFingerprint ||
                    !current.readiness.adversarialReviewFingerprint
                ) {
                    throw new CaseFactoryStoreError(
                        'Current review fingerprints are required for approval.',
                        400
                    );
                }
            }

            const decision: PersistedHumanDecision = {
                draftId: draft.draftId,
                revision: draft.revision,
                contentFingerprint: draft.contentFingerprint,
                blindReviewFingerprint:
                    current.readiness.blindReviewFingerprint ??
                    body.expectedBlindReviewFingerprint,
                adversarialReviewFingerprint:
                    current.readiness.adversarialReviewFingerprint ??
                    body.expectedAdversarialReviewFingerprint,
                decision: body.decision,
                decidedAt: new Date().toISOString(),
                notes,
                acknowledgements: {
                    reviewedMysteryAndSolution: true,
                    consideredAdvisoryFindings:
                        acknowledgements.consideredAdvisoryFindings,
                    consideredVerdictDisagreement:
                        acknowledgements.consideredVerdictDisagreement,
                },
            };

            if (body.decision === 'approve') {
                decision.blindReviewFingerprint =
                    current.readiness.blindReviewFingerprint!;
                decision.adversarialReviewFingerprint =
                    current.readiness.adversarialReviewFingerprint!;
            }

            const approval = await store.saveDecision({
                draftId,
                expectedRevision: draft.revision,
                expectedFingerprint: draft.contentFingerprint,
                decision,
                context,
            });

            return c.json({ approval }, 201);
        }
    );

    api.get(
        '/playtest/case-factory/drafts/:draftId/export',
        async (c) => {
            const draftId = c.req.param('draftId');
            const includePrompt =
                c.req.query('registrationPrompt') === '1';

            const context = await approvalContext(draftId);
            const draft = await store.get(draftId);
            const approval = await store.getApprovalBundle(
                draftId,
                context
            );

            if (
                !approval.effective.exportEligible ||
                approval.effective.status !== 'approved' ||
                !approval.decision
            ) {
                throw new CaseFactoryStoreError(
                    approval.effective.status === 'rejected'
                        ? 'Rejected drafts cannot be exported.'
                        : approval.effective.status ===
                            'revision-requested'
                          ? 'Revision-requested drafts cannot be exported.'
                          : 'Draft is not eligible for production export.',
                    403
                );
            }

            const exportResult = buildExportResult({
                draft,
                decidedAt: approval.decision.decidedAt,
            });

            const registrationPrompt = includePrompt
                ? buildRegistrationPrompt({
                      caseId: draft.case.public.id,
                      caseNumber: draft.case.public.number,
                      revision: draft.revision,
                      contentFingerprint: draft.contentFingerprint,
                      approvedAt: approval.decision.decidedAt,
                      gameCase: draft.case,
                  })
                : null;

            return c.json({
                export: exportResult,
                registrationPrompt,
                approval,
            });
        }
    );

    return api;
}
