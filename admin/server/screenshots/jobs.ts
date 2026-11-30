import { randomUUID } from 'node:crypto';
import {
    spawn,
    type ChildProcess,
    type SpawnOptions,
} from 'node:child_process';
import { resolve } from 'node:path';

import { getCaseById } from '../../../src/server/game/registry';

import {
    SCREENS,
    STANDARD_VIEWPORTS,
    VIEWPORTS,
    resolveViewports,
} from '../../../scripts/screenshots/config.ts';

import {
    IMPLEMENTED_SCREENS,
    INVESTIGATION_SCREENS,
    RESULTS_SCREENS,
    VERDICT_SCREENS,
} from '../../../scripts/screenshots/scenarios/registry.ts';

import type {
    CaptureFailure,
    CaptureManifest,
    CaptureMode,
    CaptureOptions,
    ScreenSelection,
    ScreenshotScreen,
    ViewportSelection,
} from '../../../scripts/screenshots/types.ts';

import {
    readLatestCaptureManifest,
} from './manifestRead.ts';

import {
    resolveArtifactRoot,
    resolvePackageRoot,
} from './paths.ts';

export type CaptureJobStatus =
    | 'queued'
    | 'running'
    | 'success'
    | 'partial'
    | 'failed';

export type ManifestAssociation =
    | 'associated'
    | 'missing'
    | 'stale'
    | 'mismatched'
    | 'unavailable';

export type CaptureJobRequest = {
    caseId: string;
    viewport: ViewportSelection;
    screen: ScreenSelection;
    mode: CaptureMode;
};

export type CaptureJobManifestSummary = {
    runId: string;
    status: CaptureManifest['status'];
    artifactCount: number;
    failureCount: number;
    failures: Array<{
        viewport: string;
        screen: string;
        mode?: string;
        message: string;
    }>;
    startedAt: string;
    completedAt: string;
};

export type CaptureJobPublic = {
    id: string;
    status: CaptureJobStatus;
    options: CaptureJobRequest;
    plannedCaptures: number;
    startedAt: string;
    completedAt?: string;
    exitCode?: number | null;
    signal?: string | null;
    message: string;
    manifestAssociation: ManifestAssociation;
    manifestSummary?: CaptureJobManifestSummary;
};

type CaptureJobInternal = CaptureJobPublic & {
    previousManifestRunId: string | null;
    finalized: boolean;
    stdout: string;
    stderr: string;
};

export class CaptureJobError extends Error {
    readonly status: 400 | 403 | 404 | 409 | 500;

    constructor(
        message: string,
        status: 400 | 403 | 404 | 409 | 500 = 400
    ) {
        super(message);
        this.name = 'CaptureJobError';
        this.status = status;
    }
}

export type SpawnFn = (
    command: string,
    args: readonly string[],
    options: SpawnOptions
) => ChildProcess;

const NODE_FLAGS = [
    '--experimental-strip-types',
    '--no-warnings=ExperimentalWarning',
] as const;

export const CAPTURE_LOG_LIMIT_BYTES = 16_384;
const MANIFEST_SKEW_MS = 5_000;

const ALLOWED_REQUEST_KEYS = new Set([
    'caseId',
    'viewport',
    'screen',
    'mode',
]);

function countScreens(screen: ScreenSelection): number {
    if (screen === 'all') {
        return IMPLEMENTED_SCREENS.length;
    }

    if (screen === 'investigation') {
        return INVESTIGATION_SCREENS.length;
    }

    if (screen === 'verdict') {
        return VERDICT_SCREENS.length;
    }

    if (screen === 'results') {
        return RESULTS_SCREENS.length;
    }

    return 1;
}

export function countPlannedCaptures(
    options: CaptureJobRequest
): number {
    const viewports = resolveViewports(options.viewport).length;
    const screens = countScreens(options.screen);
    const modes = options.mode === 'both' ? 2 : 1;
    return viewports * screens * modes;
}

export function buildCaptureCliArgv(
    options: CaptureJobRequest,
    packageRoot: string
): {
    executable: string;
    args: string[];
    cwd: string;
    cliPath: string;
} {
    const cliPath = resolve(
        packageRoot,
        'scripts/screenshots/cli.ts'
    );

    return {
        executable: process.execPath,
        cwd: packageRoot,
        cliPath,
        args: [
            ...NODE_FLAGS,
            cliPath,
            '--case',
            options.caseId,
            '--viewport',
            options.viewport,
            '--screen',
            options.screen,
            '--mode',
            options.mode,
        ],
    };
}

export function validateCaptureJobRequest(
    body: unknown
): CaptureJobRequest {
    if (typeof body !== 'object' || body === null) {
        throw new CaptureJobError(
            'Capture job body must be a JSON object.'
        );
    }

    const record = body as Record<string, unknown>;

    for (const key of Object.keys(record)) {
        if (!ALLOWED_REQUEST_KEYS.has(key)) {
            throw new CaptureJobError(
                `Unexpected capture job field: ${key}`
            );
        }
    }

    if (
        typeof record.caseId !== 'string' ||
        typeof record.viewport !== 'string' ||
        typeof record.screen !== 'string' ||
        typeof record.mode !== 'string'
    ) {
        throw new CaptureJobError(
            'Capture job requires caseId, viewport, screen, and mode.'
        );
    }

    if (!/^case-\d{3}$/.test(record.caseId)) {
        throw new CaptureJobError(
            `Invalid case ID: ${record.caseId}`
        );
    }

    if (!getCaseById(record.caseId)) {
        throw new CaptureJobError(
            `Unknown case: ${record.caseId}`,
            404
        );
    }

    if (
        record.viewport !== 'all' &&
        !Object.hasOwn(VIEWPORTS, record.viewport)
    ) {
        throw new CaptureJobError(
            `Invalid viewport: ${record.viewport}`
        );
    }

    if (
        record.screen !== 'all' &&
        record.screen !== 'investigation' &&
        record.screen !== 'verdict' &&
        record.screen !== 'results' &&
        !SCREENS.includes(record.screen as ScreenshotScreen)
    ) {
        throw new CaptureJobError(
            `Invalid screen: ${record.screen}`
        );
    }

    if (
        record.mode !== 'full-page' &&
        record.mode !== 'viewport' &&
        record.mode !== 'both'
    ) {
        throw new CaptureJobError(
            `Invalid capture mode: ${record.mode}`
        );
    }

    return {
        caseId: record.caseId,
        viewport: record.viewport as ViewportSelection,
        screen: record.screen as ScreenSelection,
        mode: record.mode as CaptureMode,
    };
}

export function appendBoundedLog(
    current: string,
    chunk: string,
    limit: number = CAPTURE_LOG_LIMIT_BYTES
): string {
    const next = `${current}${chunk}`;

    if (next.length <= limit) {
        return next;
    }

    return next.slice(next.length - limit);
}

function optionsMatch(
    requested: CaptureJobRequest,
    actual: CaptureOptions
): boolean {
    return (
        actual.caseId === requested.caseId &&
        actual.viewport === requested.viewport &&
        actual.screen === requested.screen &&
        actual.mode === requested.mode &&
        actual.headed === false
    );
}

function sanitizeFailureMessage(message: string): string {
    return message
        .replace(
            /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi,
            '[redacted-id]'
        )
        .replace(/[A-Za-z]:\\[^\s)]+/g, '[path]')
        .replace(/\\\\[^\s)]+/g, '[path]')
        .replace(
            /\/(?:Users|home|var|tmp|private)\/[^\s)]+/gi,
            '[path]'
        )
        .replace(/\bat\s+\S+\s+\([^)]+\)/g, '')
        .trim();
}

function toManifestSummary(
    manifest: CaptureManifest
): CaptureJobManifestSummary {
    return {
        runId: manifest.runId,
        status: manifest.status,
        artifactCount: manifest.artifacts.length,
        failureCount: manifest.failures.length,
        failures: manifest.failures.map(
            (failure: CaptureFailure) => ({
                viewport: failure.viewport,
                screen: failure.screen,
                ...(failure.mode
                    ? { mode: failure.mode }
                    : {}),
                message: sanitizeFailureMessage(
                    failure.message
                ),
            })
        ),
        startedAt: manifest.startedAt,
        completedAt: manifest.completedAt,
    };
}

function isActiveStatus(status: CaptureJobStatus): boolean {
    return status === 'queued' || status === 'running';
}

export type CaptureJobManager = {
    startJob: (
        body: unknown
    ) => Promise<CaptureJobPublic>;
    getJob: (jobId: string) => CaptureJobPublic | null;
    getActiveJob: () => CaptureJobPublic | null;
    /** Test helper: inspect bounded server-side logs (never in API). */
    getJobLogsForTests?: (jobId: string) => {
        stdout: string;
        stderr: string;
    } | null;
};

export function createCaptureJobManager(options: {
    artifactRoot?: string;
    packageRoot?: string;
    spawnFn?: SpawnFn;
} = {}): CaptureJobManager {
    const artifactRoot =
        options.artifactRoot ?? resolveArtifactRoot();
    const packageRoot =
        options.packageRoot ?? resolvePackageRoot();
    const spawnFn = options.spawnFn ?? spawn;

    let activeJobId: string | null = null;
    const jobs = new Map<string, CaptureJobInternal>();

    function toPublic(
        job: CaptureJobInternal
    ): CaptureJobPublic {
        const publicJob: CaptureJobPublic = {
            id: job.id,
            status: job.status,
            options: job.options,
            plannedCaptures: job.plannedCaptures,
            startedAt: job.startedAt,
            message: job.message,
            manifestAssociation: job.manifestAssociation,
        };

        if (job.completedAt) {
            publicJob.completedAt = job.completedAt;
        }

        if (job.exitCode !== undefined) {
            publicJob.exitCode = job.exitCode;
        }

        if (job.signal !== undefined) {
            publicJob.signal = job.signal;
        }

        if (job.manifestSummary) {
            publicJob.manifestSummary = job.manifestSummary;
        }

        return publicJob;
    }

    function releaseLock(jobId: string): void {
        if (activeJobId === jobId) {
            activeJobId = null;
        }
    }

    async function associateManifest(
        job: CaptureJobInternal
    ): Promise<void> {
        const result = await readLatestCaptureManifest(
            job.options.caseId,
            artifactRoot
        );

        if (result.status !== 'ok') {
            job.manifestAssociation =
                result.status === 'missing'
                    ? 'missing'
                    : 'unavailable';
            return;
        }

        const manifest = result.manifest;

        if (
            job.previousManifestRunId !== null &&
            manifest.runId === job.previousManifestRunId
        ) {
            job.manifestAssociation = 'stale';
            return;
        }

        if (manifest.caseId !== job.options.caseId) {
            job.manifestAssociation = 'mismatched';
            return;
        }

        if (!optionsMatch(job.options, manifest.options)) {
            job.manifestAssociation = 'mismatched';
            return;
        }

        const startedMs = Date.parse(job.startedAt);
        const completedMs = Date.parse(
            job.completedAt ?? new Date().toISOString()
        );
        const manifestStarted = Date.parse(manifest.startedAt);
        const manifestCompleted = Date.parse(
            manifest.completedAt
        );

        if (
            Number.isNaN(startedMs) ||
            Number.isNaN(completedMs) ||
            Number.isNaN(manifestStarted) ||
            Number.isNaN(manifestCompleted) ||
            manifestStarted < startedMs - MANIFEST_SKEW_MS ||
            manifestCompleted > completedMs + MANIFEST_SKEW_MS
        ) {
            job.manifestAssociation = 'mismatched';
            return;
        }

        job.manifestAssociation = 'associated';
        job.manifestSummary = toManifestSummary(manifest);
    }

    async function finalizeJob(
        job: CaptureJobInternal,
        update: {
            exitCode?: number | null;
            signal?: string | null;
            spawnError?: string;
        }
    ): Promise<void> {
        if (job.finalized) {
            return;
        }

        job.finalized = true;
        job.completedAt = new Date().toISOString();

        if (update.exitCode !== undefined) {
            job.exitCode = update.exitCode;
        }

        if (update.signal !== undefined) {
            job.signal = update.signal;
        }

        try {
            await associateManifest(job);

            if (update.spawnError) {
                job.status = 'failed';
                job.message = update.spawnError;
            } else if (update.signal) {
                job.status = 'failed';
                job.message =
                    `Capture process terminated by signal ${update.signal}.`;
            } else if (
                job.manifestAssociation === 'associated' &&
                job.manifestSummary
            ) {
                const summary = job.manifestSummary;

                if (summary.status === 'success') {
                    job.status = 'success';
                    job.message =
                        `Capture completed with ${summary.artifactCount} artifact(s).`;
                } else if (summary.status === 'partial') {
                    job.status = 'partial';
                    job.message =
                        `Capture finished partially: ${summary.artifactCount} artifact(s), ${summary.failureCount} failure(s).`;
                } else {
                    job.status = 'failed';
                    job.message =
                        `Capture failed with ${summary.failureCount} failure(s).`;
                }
            } else if (
                update.exitCode === 0 &&
                job.manifestAssociation !== 'associated'
            ) {
                job.status = 'failed';
                job.message =
                    `Capture process exited successfully, but a matching latest-run manifest could not be associated (${job.manifestAssociation}).`;
            } else {
                job.status = 'failed';
                job.message =
                    update.exitCode === null ||
                    update.exitCode === undefined
                        ? `Capture process ended without a matching manifest (${job.manifestAssociation}).`
                        : `Capture process exited with code ${update.exitCode}; no matching new manifest was associated (${job.manifestAssociation}).`;
            }
        } catch (error) {
            job.status = 'failed';
            job.manifestAssociation = 'unavailable';
            job.message =
                error instanceof Error
                    ? sanitizeFailureMessage(error.message)
                    : 'Capture job finalization failed.';
        } finally {
            releaseLock(job.id);
        }
    }

    async function startJob(
        body: unknown
    ): Promise<CaptureJobPublic> {
        const request = validateCaptureJobRequest(body);

        if (activeJobId !== null) {
            const active = jobs.get(activeJobId);

            if (active && isActiveStatus(active.status)) {
                throw new CaptureJobError(
                    'A screenshot capture job is already running.',
                    409
                );
            }
        }

        const jobId = randomUUID();
        const startedAt = new Date().toISOString();

        const job: CaptureJobInternal = {
            id: jobId,
            status: 'queued',
            options: request,
            plannedCaptures: countPlannedCaptures(request),
            startedAt,
            message: 'Capture job queued.',
            manifestAssociation: 'unavailable',
            previousManifestRunId: null,
            finalized: false,
            stdout: '',
            stderr: '',
        };

        // Acquire the single-flight lock before any further async work.
        activeJobId = jobId;
        jobs.set(jobId, job);

        try {
            const previous = await readLatestCaptureManifest(
                request.caseId,
                artifactRoot
            );

            job.previousManifestRunId =
                previous.status === 'ok'
                    ? previous.manifest.runId
                    : null;

            const launch = buildCaptureCliArgv(
                request,
                packageRoot
            );

            let child: ChildProcess;

            try {
                child = spawnFn(
                    launch.executable,
                    launch.args,
                    {
                        cwd: launch.cwd,
                        shell: false,
                        windowsHide: true,
                        stdio: ['ignore', 'pipe', 'pipe'],
                        env: process.env,
                    }
                );
            } catch (error) {
                await finalizeJob(job, {
                    exitCode: null,
                    spawnError:
                        error instanceof Error
                            ? sanitizeFailureMessage(
                                error.message
                            )
                            : 'Failed to start capture process.',
                });

                throw new CaptureJobError(job.message, 500);
            }

            job.status = 'running';
            job.message = 'Capture job is running.';

            if (child.stdout) {
                child.stdout.setEncoding?.('utf8');
                child.stdout.on('data', (chunk: string) => {
                    job.stdout = appendBoundedLog(
                        job.stdout,
                        String(chunk)
                    );
                });
            }

            if (child.stderr) {
                child.stderr.setEncoding?.('utf8');
                child.stderr.on('data', (chunk: string) => {
                    job.stderr = appendBoundedLog(
                        job.stderr,
                        String(chunk)
                    );
                });
            }

            child.once('error', (error) => {
                void finalizeJob(job, {
                    exitCode: null,
                    spawnError: sanitizeFailureMessage(
                        error.message
                    ),
                });
            });

            child.once('close', (code, signal) => {
                void finalizeJob(job, {
                    exitCode: code,
                    signal,
                });
            });

            return toPublic(job);
        } catch (error) {
            if (!job.finalized) {
                await finalizeJob(job, {
                    exitCode: null,
                    spawnError:
                        error instanceof CaptureJobError
                            ? error.message
                            : error instanceof Error
                                ? sanitizeFailureMessage(
                                    error.message
                                )
                                : 'Failed to start capture job.',
                });
            }

            if (error instanceof CaptureJobError) {
                throw error;
            }

            throw new CaptureJobError(
                job.message || 'Failed to start capture job.',
                500
            );
        }
    }

    return {
        startJob,
        getJob(jobId) {
            const job = jobs.get(jobId);
            return job ? toPublic(job) : null;
        },
        getActiveJob() {
            if (!activeJobId) {
                return null;
            }

            const job = jobs.get(activeJobId);

            if (!job || !isActiveStatus(job.status)) {
                return null;
            }

            return toPublic(job);
        },
        getJobLogsForTests(jobId) {
            const job = jobs.get(jobId);

            if (!job) {
                return null;
            }

            return {
                stdout: job.stdout,
                stderr: job.stderr,
            };
        },
    };
}

export function describeStandardViewports(): string {
    return STANDARD_VIEWPORTS.join(', ');
}
