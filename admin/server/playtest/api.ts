import { Hono } from 'hono';

import type {
    AnyCaseResponse,
    AnyVerdictResponse,
    GameErrorResponse,
} from '../../../src/shared/api';

import type {
    ProgressResponse,
    SaveProgressResponse,
} from '../../../src/shared/progress';

import {
    isAdvancedCase,
} from '../../../src/server/game/case';

import {
    getNextReset,
} from '../../../src/server/game/daily';

import {
    createSavedProgress,
    validateProgress,
} from '../../../src/server/game/progress';

import {
    createSavedVerdict,
    SubmissionError,
} from '../../../src/server/game/submission';

import {
    PlaytestSessionStore,
    PlaytestSessionError,
    playtestSessions,
} from './session';

import {
    isVerdictPlanOutcome,
    planVerdict,
} from './verdictPlanner';

import {
    createScreenshotsApi,
} from '../screenshots/api';

import {
    createCaseFactoryApi,
} from '../case-factory/api';

import {
    createDraftStore,
} from '../case-factory/store';

export function createPlaytestApi(
    store: PlaytestSessionStore = playtestSessions,
    options: {
        artifactRoot?: string;
        caseFactoryDraftRoot?: string;
    } = {}
) {
    const api = new Hono();
    api.route(
        '/',
        createScreenshotsApi(options.artifactRoot)
    );

    api.route(
        '/',
        createCaseFactoryApi(
            options.caseFactoryDraftRoot
                ? createDraftStore(options.caseFactoryDraftRoot)
                : undefined
        )
    );

    // All playtest responses must remain uncached.

    api.use('*', async (c, next) => {
        c.header('Cache-Control', 'no-store');
        await next();
    });

    // Centralized error handling.

    api.onError((error, c) => {
        if (
            error instanceof PlaytestSessionError ||
            error instanceof SubmissionError
        ) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: error.message,
                },
                error.status
            );
        }

        console.error('Playtest API error:', error);

        return c.json<GameErrorResponse>(
            {
                status: 'error',
                message: 'An unexpected playtest error occurred.',
            },
            500
        );
    });

    function requireSessionId(
        value: string | undefined
    ): string {
        if (!value) {
            throw new PlaytestSessionError(
                'A playtest session ID is required.',
                400
            );
        }

        return value;
    }

    // ========================================
    // SESSION MANAGEMENT
    // ========================================

    api.post('/playtest/sessions', async (c) => {
        let body: unknown;

        try {
            body = await c.req.json<unknown>();
        } catch {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: 'Invalid JSON request.',
                },
                400
            );
        }

        if (
            typeof body !== 'object' ||
            body === null ||
            !('caseId' in body) ||
            typeof body.caseId !== 'string'
        ) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: 'A case ID is required.',
                },
                400
            );
        }

        const session = store.create(body.caseId);

        return c.json(session, 201);
    });

    api.get('/playtest/sessions/:sessionId', (c) => {
        const session = store.get(
            c.req.param('sessionId')
        );

        return c.json(session);
    });

    api.delete('/playtest/sessions/:sessionId', (c) => {
        const removed = store.remove(
            c.req.param('sessionId')
        );

        if (!removed) {
            throw new PlaytestSessionError(
                'Playtest session not found.',
                404
            );
        }

        return c.body(null, 204);
    });

    api.post(
        '/playtest/sessions/:sessionId/restart',
        (c) => {
            const session = store.restart(
                c.req.param('sessionId')
            );

            return c.json(session, 201);
        }
    );

    // Local-only screenshot tooling: deterministic verdict plans.
    // Never mutate progress or submit a verdict.

    api.post(
        '/playtest/sessions/:sessionId/verdict-plan',
        async (c) => {
            const sessionId = c.req.param('sessionId');
            const session = store.get(sessionId);
            const gameCase = store.getCase(sessionId);

            let body: unknown;

            try {
                body = await c.req.json<unknown>();
            } catch {
                return c.json<GameErrorResponse>(
                    {
                        status: 'error',
                        message: 'Invalid JSON request.',
                    },
                    400
                );
            }

            if (
                typeof body !== 'object' ||
                body === null ||
                !('outcome' in body) ||
                !isVerdictPlanOutcome(body.outcome)
            ) {
                return c.json<GameErrorResponse>(
                    {
                        status: 'error',
                        message:
                            'A valid verdict-plan outcome is required ' +
                            '(perfect, partial, or incorrect).',
                    },
                    400
                );
            }

            const plan = planVerdict(gameCase, body.outcome);

            // Read-only guarantee: session progress/verdict unchanged.
            const after = store.get(sessionId);

            if (
                JSON.stringify(after.progress) !==
                JSON.stringify(session.progress)
            ) {
                throw new Error(
                    'Verdict planner mutated session progress.'
                );
            }

            if (
                JSON.stringify(after.verdict) !==
                JSON.stringify(session.verdict)
            ) {
                throw new Error(
                    'Verdict planner mutated session verdict.'
                );
            }

            return c.json(plan);
        }
    );

    // ========================================
    // LOAD CASE
    // ========================================

    api.get('/api/case', (c) => {
        const sessionId = requireSessionId(
            c.req.header('X-Playtest-Session')
        );

        const session = store.get(sessionId);
        const gameCase = store.getCase(sessionId);

        const common = {
            type: 'case' as const,
            caseId: gameCase.public.id,
            username: 'local-detective',
            nextResetAt: getNextReset(),
        };

        const verdict = session.verdict;

        if (isAdvancedCase(gameCase)) {
            if (verdict && verdict.version !== 2) {
                throw new Error(
                    'Unexpected verdict version.'
                );
            }

            return c.json<AnyCaseResponse>({
                ...common,
                publicCase: gameCase.public,
                verdict,
                solution: verdict
                    ? gameCase.solution
                    : null,
            });
        }

        if (verdict?.version === 2) {
            throw new Error(
                'Unexpected verdict version.'
            );
        }

        return c.json<AnyCaseResponse>({
            ...common,
            publicCase: gameCase.public,
            verdict,
            solution: verdict
                ? gameCase.solution
                : null,
        });
    });

    // ========================================
    // RESTORE PROGRESS
    // ========================================

    api.get('/api/progress', (c) => {
        const sessionId = requireSessionId(
            c.req.header('X-Playtest-Session')
        );

        const session = store.get(sessionId);

        const requestedCaseId =
            c.req.query('caseId');

        if (!requestedCaseId) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: 'A case ID is required.',
                },
                400
            );
        }

        if (requestedCaseId !== session.caseId) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message:
                        'The daily case has changed. Reload the game to continue.',
                },
                409
            );
        }

        if (session.verdict) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message:
                        'This investigation is already complete. Reload the game to view your verdict.',
                },
                409
            );
        }

        return c.json<ProgressResponse>({
            type: 'progress',
            progress: session.progress,
        });
    });

    // ========================================
    // SAVE PROGRESS
    // ========================================

    api.post('/api/progress', async (c) => {
        const sessionId = requireSessionId(
            c.req.header('X-Playtest-Session')
        );

        const session = store.get(sessionId);
        const gameCase = store.getCase(sessionId);

        let body: unknown;

        try {
            const raw = await c.req.text();

            if (
                new TextEncoder().encode(raw)
                    .byteLength > 65536
            ) {
                return c.json<GameErrorResponse>(
                    {
                        status: 'error',
                        message:
                            'Investigation progress is too large.',
                    },
                    413
                );
            }

            body = JSON.parse(raw) as unknown;
        } catch {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: 'Invalid JSON request.',
                },
                400
            );
        }

        if (
            typeof body === 'object' &&
            body !== null &&
            'caseId' in body &&
            typeof body.caseId === 'string' &&
            body.caseId !== session.caseId
        ) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message:
                        'The daily case has changed. Reload the game to continue.',
                },
                409
            );
        }

        if (!validateProgress(gameCase.public, body)) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message:
                        'Invalid investigation progress.',
                },
                400
            );
        }

        const progress = createSavedProgress(
            gameCase.public,
            body
        );

        const saved = store.saveProgress(
            sessionId,
            progress
        );

        return c.json<SaveProgressResponse>({
            type: 'progress-saved',
            updatedAt: saved.updatedAt,
        });
    });

    // ========================================
    // SUBMIT VERDICT
    // ========================================

    api.post('/api/verdict', async (c) => {
        const sessionId = requireSessionId(
            c.req.header('X-Playtest-Session')
        );

        const gameCase = store.getCase(sessionId);

        let body: unknown;

        try {
            body = await c.req.json<unknown>();
        } catch {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: 'Invalid JSON request.',
                },
                400
            );
        }

        const candidate = createSavedVerdict(
            gameCase,
            body
        );

        const {
            verdict,
            alreadySubmitted,
        } = store.saveVerdict(
            sessionId,
            candidate
        );

        if (isAdvancedCase(gameCase)) {
            if (verdict.version !== 2) {
                throw new Error(
                    'Unexpected verdict version.'
                );
            }

            return c.json<AnyVerdictResponse>({
                type: 'verdict',
                verdict,
                solution: gameCase.solution,
                alreadySubmitted,
            });
        }

        if (verdict.version === 2) {
            throw new Error(
                'Unexpected verdict version.'
            );
        }

        return c.json<AnyVerdictResponse>({
            type: 'verdict',
            verdict,
            solution: gameCase.solution,
            alreadySubmitted,
        });
    });

    return api;
}

export const playtestApi = createPlaytestApi();