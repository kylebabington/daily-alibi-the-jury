import { Hono } from 'hono';

import type {
    GameErrorResponse,
} from '../../../src/shared/api';

import {
    getCaseScreenshotInventory,
    listScreenshotCases,
    readScreenshotBytes,
} from './discovery.ts';

import {
    CaptureJobError,
    createCaptureJobManager,
    type CaptureJobManager,
} from './jobs.ts';

import {
    ScreenshotPathError,
    resolveArtifactRoot,
    resolvePackageRoot,
} from './paths.ts';

import {
    readLatestCaptureManifest,
} from './manifestRead.ts';

const LOCAL_JOB_ORIGINS = new Set([
    'http://127.0.0.1:5174',
    'http://localhost:5174',
]);

function isLocalJobOrigin(value: string | undefined): boolean {
    if (!value) {
        return false;
    }

    try {
        const url = new URL(value);
        return LOCAL_JOB_ORIGINS.has(url.origin);
    } catch {
        return false;
    }
}

function assertLocalJobRequest(request: {
    header: (name: string) => string | undefined;
}): void {
    const contentType = request.header('content-type') ?? '';

    if (!contentType.toLowerCase().includes('application/json')) {
        throw new CaptureJobError(
            'Capture jobs require Content-Type: application/json.'
        );
    }

    const origin = request.header('origin');
    const referer = request.header('referer');

    if (
        !isLocalJobOrigin(origin) &&
        !isLocalJobOrigin(referer)
    ) {
        throw new CaptureJobError(
            'Capture jobs are restricted to the local Command Center origin.',
            403
        );
    }
}

export function createScreenshotsApi(
    artifactRoot: string = resolveArtifactRoot(),
    jobManager: CaptureJobManager = createCaptureJobManager({
        artifactRoot,
        packageRoot: resolvePackageRoot(),
    })
) {
    const api = new Hono();

    api.use('*', async (c, next) => {
        c.header('Cache-Control', 'no-store');
        await next();
    });

    api.onError((error, c) => {
        if (error instanceof ScreenshotPathError) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: error.message,
                },
                error.status
            );
        }

        if (error instanceof CaptureJobError) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: error.message,
                },
                error.status
            );
        }

        const code =
            error &&
            typeof error === 'object' &&
            'code' in error
                ? String(error.code)
                : '';

        if (code === 'ENOENT') {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: 'Screenshot artifact not found.',
                },
                404
            );
        }

        console.error('Screenshots API error:', error);

        return c.json<GameErrorResponse>(
            {
                status: 'error',
                message:
                    'An unexpected screenshots API error occurred.',
            },
            500
        );
    });

    api.get('/playtest/screenshots/cases', async (c) => {
        const cases = await listScreenshotCases(artifactRoot);

        return c.json({
            type: 'screenshot-cases',
            cases,
        });
    });

    api.get(
        '/playtest/screenshots/cases/:caseId',
        async (c) => {
            const inventory = await getCaseScreenshotInventory(
                c.req.param('caseId'),
                artifactRoot
            );

            return c.json({
                type: 'screenshot-case',
                caseId: inventory.caseId,
                screenshots: inventory.screenshots,
                manifestStatus: inventory.manifestStatus,
                ...(inventory.manifestMessage
                    ? {
                        manifestMessage:
                            inventory.manifestMessage,
                    }
                    : {}),
            });
        }
    );

    api.get(
        '/playtest/screenshots/cases/:caseId/manifest',
        async (c) => {
            const caseId = c.req.param('caseId');
            const result = await readLatestCaptureManifest(
                caseId,
                artifactRoot
            );

            if (result.status === 'missing') {
                return c.json<GameErrorResponse>(
                    {
                        status: 'error',
                        message:
                            'No capture manifest found for this case.',
                    },
                    404
                );
            }

            if (result.status === 'invalid') {
                return c.json<GameErrorResponse>(
                    {
                        status: 'error',
                        message: result.message,
                    },
                    400
                );
            }

            return c.json({
                type: 'screenshot-manifest',
                manifest: result.manifest,
            });
        }
    );

    api.get('/playtest/screenshots/jobs/active', (c) => {
        return c.json({
            type: 'screenshot-job-active',
            job: jobManager.getActiveJob(),
        });
    });

    api.get('/playtest/screenshots/jobs/:jobId', (c) => {
        const job = jobManager.getJob(c.req.param('jobId'));

        if (!job) {
            return c.json<GameErrorResponse>(
                {
                    status: 'error',
                    message: 'Capture job not found.',
                },
                404
            );
        }

        return c.json({
            type: 'screenshot-job',
            job,
        });
    });

    api.post('/playtest/screenshots/jobs', async (c) => {
        assertLocalJobRequest(c.req);

        let body: unknown;

        try {
            body = await c.req.json();
        } catch {
            throw new CaptureJobError('Invalid JSON request.');
        }

        const job = await jobManager.startJob(body);

        return c.json(
            {
                type: 'screenshot-job',
                job,
            },
            201
        );
    });

    api.get(
        '/playtest/screenshots/cases/:caseId/:viewport/:filename',
        async (c) => {
            const artifact = await readScreenshotBytes(
                c.req.param('caseId'),
                c.req.param('viewport'),
                c.req.param('filename'),
                artifactRoot
            );

            c.header('Content-Type', 'image/png');
            c.header('Cache-Control', 'no-store');

            return c.body(
                Uint8Array.from(artifact.bytes),
                200
            );
        }
    );

    return api;
}
