import { EventEmitter } from 'node:events';
import {
    mkdtemp,
    mkdir,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import type { SpawnOptions } from 'node:child_process';

import {
    appendBoundedLog,
    buildCaptureCliArgv,
    CAPTURE_LOG_LIMIT_BYTES,
    createCaptureJobManager,
    countPlannedCaptures,
    validateCaptureJobRequest,
    CaptureJobError,
} from './jobs.ts';

function createFakeChild() {
    const child = new EventEmitter() as EventEmitter & {
        stdout: EventEmitter & {
            setEncoding?: (encoding: string) => void;
        };
        stderr: EventEmitter & {
            setEncoding?: (encoding: string) => void;
        };
    };

    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdout.setEncoding = () => undefined;
    child.stderr.setEncoding = () => undefined;
    return child;
}

describe('capture job validation and argv', () => {
    it('validates registered capture options', () => {
        expect(
            validateCaptureJobRequest({
                caseId: 'case-004',
                viewport: 'mobile',
                screen: 'introduction',
                mode: 'full-page',
            })
        ).toEqual({
            caseId: 'case-004',
            viewport: 'mobile',
            screen: 'introduction',
            mode: 'full-page',
        });
    });

    it('rejects unknown cases and unexpected fields', () => {
        expect(() =>
            validateCaptureJobRequest({
                caseId: 'case-999',
                viewport: 'mobile',
                screen: 'introduction',
                mode: 'full-page',
            })
        ).toThrow(CaptureJobError);

        expect(() =>
            validateCaptureJobRequest({
                caseId: 'case-004',
                viewport: 'mobile',
                screen: 'introduction',
                mode: 'full-page',
                headed: true,
            })
        ).toThrow(/Unexpected capture job field/);
    });

    it('builds a safe argv array without shell concatenation', () => {
        const launch = buildCaptureCliArgv(
            {
                caseId: 'case-004',
                viewport: 'all',
                screen: 'verdict',
                mode: 'full-page',
            },
            'C:\\repo'
        );

        expect(launch.executable).toBe(process.execPath);
        expect(launch.cwd).toBe('C:\\repo');
        expect(launch.args).toEqual([
            '--experimental-strip-types',
            '--no-warnings=ExperimentalWarning',
            join('C:\\repo', 'scripts/screenshots/cli.ts'),
            '--case',
            'case-004',
            '--viewport',
            'all',
            '--screen',
            'verdict',
            '--mode',
            'full-page',
        ]);
        expect(launch.args.includes('--headed')).toBe(false);
    });

    it('counts planned captures using standard viewports for all', () => {
        expect(
            countPlannedCaptures({
                caseId: 'case-004',
                viewport: 'all',
                screen: 'introduction',
                mode: 'full-page',
            })
        ).toBe(3);

        expect(
            countPlannedCaptures({
                caseId: 'case-004',
                viewport: 'mobile',
                screen: 'verdict',
                mode: 'both',
            })
        ).toBe(4);
    });

    it('bounds retained process logs', () => {
        const oversized = 'x'.repeat(CAPTURE_LOG_LIMIT_BYTES + 50);
        const bounded = appendBoundedLog('', oversized);
        expect(bounded.length).toBe(CAPTURE_LOG_LIMIT_BYTES);
    });
});

describe('capture job manager', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('rejects concurrent jobs and releases the lock after completion', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-jobs-')
        );
        await mkdir(join(artifactRoot, 'case-004'), {
            recursive: true,
        });

        const child = createFakeChild();
        let capturedOptions: SpawnOptions | undefined;

        const manager = createCaptureJobManager({
            artifactRoot,
            packageRoot: artifactRoot,
            spawnFn: ((_command, _args, options) => {
                capturedOptions = options;
                return child as never;
            }),
        });

        const first = await manager.startJob({
            caseId: 'case-004',
            viewport: 'mobile',
            screen: 'introduction',
            mode: 'full-page',
        });

        expect(first.status).toBe('running');
        expect(manager.getActiveJob()?.id).toBe(first.id);

        await expect(
            manager.startJob({
                caseId: 'case-004',
                viewport: 'mobile',
                screen: 'introduction',
                mode: 'full-page',
            })
        ).rejects.toMatchObject({ status: 409 });

        expect(capturedOptions?.shell).toBe(false);

        child.emit('close', 1, null);

        await vi.waitFor(() => {
            const job = manager.getJob(first.id);
            expect(job?.status).toBe('failed');
            expect(manager.getActiveJob()).toBeNull();
        });
    });

    it('handles synchronous spawn failure', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-spawn-fail-')
        );

        const manager = createCaptureJobManager({
            artifactRoot,
            packageRoot: artifactRoot,
            spawnFn: () => {
                throw new Error('spawn blocked');
            },
        });

        await expect(
            manager.startJob({
                caseId: 'case-004',
                viewport: 'mobile',
                screen: 'introduction',
                mode: 'full-page',
            })
        ).rejects.toThrow(/spawn blocked/);

        expect(manager.getActiveJob()).toBeNull();
    });

    it('associates a new matching manifest and ignores a stale previous one', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-assoc-')
        );
        const caseDirectory = join(artifactRoot, 'case-004');
        await mkdir(caseDirectory, { recursive: true });

        const previous = {
            version: 1,
            runId: 'previous-run',
            caseId: 'case-004',
            startedAt: '2026-11-29T10:00:00.000Z',
            completedAt: '2026-11-29T10:00:01.000Z',
            options: {
                caseId: 'case-004',
                viewport: 'mobile',
                screen: 'introduction',
                mode: 'full-page',
                headed: false,
            },
            status: 'success',
            artifacts: [
                {
                    caseId: 'case-004',
                    viewport: 'mobile',
                    screen: 'introduction',
                    mode: 'full-page',
                    filename: '01-introduction.png',
                    relativePath:
                        'artifacts/screenshots/case-004/mobile/01-introduction.png',
                    width: 390,
                    height: 844,
                    byteLength: 33,
                    capturedAt: '2026-11-29T10:00:00.500Z',
                },
            ],
            failures: [],
        };

        await writeFile(
            join(caseDirectory, 'manifest.json'),
            `${JSON.stringify(previous, null, 2)}\n`
        );

        const child = createFakeChild();
        const manager = createCaptureJobManager({
            artifactRoot,
            packageRoot: artifactRoot,
            spawnFn: (() => child) as never,
        });

        const job = await manager.startJob({
            caseId: 'case-004',
            viewport: 'mobile',
            screen: 'introduction',
            mode: 'full-page',
        });

        const next = {
            ...previous,
            runId: 'next-run',
            startedAt: new Date(
                Date.now() - 1000
            ).toISOString(),
            completedAt: new Date().toISOString(),
            artifacts: [
                {
                    ...previous.artifacts[0],
                    capturedAt: new Date().toISOString(),
                },
            ],
        };

        await writeFile(
            join(caseDirectory, 'manifest.json'),
            `${JSON.stringify(next, null, 2)}\n`
        );

        child.emit('close', 0, null);

        await vi.waitFor(() => {
            const completed = manager.getJob(job.id);
            expect(completed?.status).toBe('success');
            expect(completed?.manifestAssociation).toBe(
                'associated'
            );
            expect(completed?.manifestSummary?.runId).toBe(
                'next-run'
            );
            expect(completed).not.toHaveProperty('stdout');
            expect(completed).not.toHaveProperty('stderr');
        });
    });

    it('does not treat a nonzero exit with a stale manifest as success', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-stale-job-')
        );
        const caseDirectory = join(artifactRoot, 'case-004');
        await mkdir(caseDirectory, { recursive: true });

        const previous = {
            version: 1,
            runId: 'old-run',
            caseId: 'case-004',
            startedAt: '2026-11-29T10:00:00.000Z',
            completedAt: '2026-11-29T10:00:01.000Z',
            options: {
                caseId: 'case-004',
                viewport: 'mobile',
                screen: 'introduction',
                mode: 'full-page',
                headed: false,
            },
            status: 'success',
            artifacts: [
                {
                    caseId: 'case-004',
                    viewport: 'mobile',
                    screen: 'introduction',
                    mode: 'full-page',
                    filename: '01-introduction.png',
                    relativePath:
                        'artifacts/screenshots/case-004/mobile/01-introduction.png',
                    width: 390,
                    height: 844,
                    byteLength: 33,
                    capturedAt: '2026-11-29T10:00:00.500Z',
                },
            ],
            failures: [],
        };

        await writeFile(
            join(caseDirectory, 'manifest.json'),
            `${JSON.stringify(previous, null, 2)}\n`
        );

        const child = createFakeChild();
        const manager = createCaptureJobManager({
            artifactRoot,
            packageRoot: artifactRoot,
            spawnFn: (() => child) as never,
        });

        const job = await manager.startJob({
            caseId: 'case-004',
            viewport: 'mobile',
            screen: 'introduction',
            mode: 'full-page',
        });

        child.emit('close', 1, null);

        await vi.waitFor(() => {
            const completed = manager.getJob(job.id);
            expect(completed?.status).toBe('failed');
            expect(completed?.manifestAssociation).toBe(
                'stale'
            );
            expect(completed?.manifestSummary).toBeUndefined();
        });
    });

    it('finalizes only once when error and close both fire', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-once-')
        );
        const child = createFakeChild();
        const manager = createCaptureJobManager({
            artifactRoot,
            packageRoot: artifactRoot,
            spawnFn: (() => child) as never,
        });

        const job = await manager.startJob({
            caseId: 'case-004',
            viewport: 'mobile',
            screen: 'introduction',
            mode: 'full-page',
        });

        child.emit('error', new Error('broken pipe'));
        child.emit('close', 1, null);

        await vi.waitFor(() => {
            const completed = manager.getJob(job.id);
            expect(completed?.status).toBe('failed');
            expect(completed?.message).toMatch(/broken pipe/);
            expect(manager.getActiveJob()).toBeNull();
        });
    });
});
