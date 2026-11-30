import assert from 'node:assert/strict';
import {
    mkdtemp,
    mkdir,
    readFile,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
    buildCaptureManifest,
    deriveManifestStatus,
    validateCaptureManifest,
    writeCaptureManifestAtomic,
} from './manifest.ts';

import {
    resolveArtifactRoot,
    resolvePackageRoot,
} from './artifactRoot.ts';

import type {
    CaptureManifest,
    CaptureOptions,
    ScreenshotArtifact,
} from './types.ts';

const options: CaptureOptions = {
    caseId: 'case-004',
    viewport: 'mobile',
    screen: 'introduction',
    mode: 'full-page',
    headed: false,
};

function sampleArtifact(
    overrides: Partial<ScreenshotArtifact> = {}
): ScreenshotArtifact {
    return {
        caseId: 'case-004',
        viewport: 'mobile',
        screen: 'introduction',
        mode: 'full-page',
        filename: '01-introduction.png',
        relativePath:
            'artifacts/screenshots/case-004/mobile/01-introduction.png',
        width: 390,
        height: 844,
        byteLength: 1200,
        capturedAt: '2026-11-29T12:00:00.000Z',
        ...overrides,
    };
}

test('derives success, partial, and failed statuses', () => {
    assert.equal(
        deriveManifestStatus([sampleArtifact()], []),
        'success'
    );
    assert.equal(
        deriveManifestStatus(
            [sampleArtifact()],
            [
                {
                    viewport: 'mobile',
                    screen: 'evidence',
                    message: 'failed',
                },
            ]
        ),
        'partial'
    );
    assert.equal(deriveManifestStatus([], []), 'failed');
    assert.equal(
        deriveManifestStatus(
            [],
            [
                {
                    viewport: 'mobile',
                    screen: 'introduction',
                    message: 'failed',
                },
            ]
        ),
        'failed'
    );

    const empty = buildCaptureManifest({
        caseId: 'case-004',
        startedAt: '2026-11-29T12:00:00.000Z',
        completedAt: '2026-11-29T12:00:01.000Z',
        options,
        artifacts: [],
        failures: [
            {
                viewport: 'mobile',
                screen: 'introduction',
                message: 'boom',
            },
        ],
    });

    assert.equal(empty.status, 'failed');
});

test('rejects empty invocations marked successful', () => {
    const invalid: CaptureManifest = {
        version: 1,
        runId: 'run-1',
        caseId: 'case-004',
        startedAt: '2026-11-29T12:00:00.000Z',
        completedAt: '2026-11-29T12:00:01.000Z',
        options,
        status: 'success',
        artifacts: [],
        failures: [],
    };

    assert.throws(
        () => validateCaptureManifest(invalid),
        /successful manifest/i
    );
});

test('records mixed capture-mode outcomes as partial', () => {
    const manifest = buildCaptureManifest({
        caseId: 'case-004',
        startedAt: '2026-11-29T12:00:00.000Z',
        completedAt: '2026-11-29T12:00:01.000Z',
        options: {
            ...options,
            mode: 'both',
        },
        artifacts: [sampleArtifact()],
        failures: [
            {
                viewport: 'mobile',
                screen: 'introduction',
                mode: 'viewport',
                message: 'viewport capture failed',
            },
        ],
    });

    assert.equal(manifest.status, 'partial');
    assert.equal(manifest.artifacts.length, 1);
    assert.equal(manifest.failures[0]?.mode, 'viewport');
});

test('writes manifests atomically without deleting sibling screenshots', async () => {
    const artifactRoot = await mkdtemp(
        join(tmpdir(), 'alibi-manifest-')
    );
    const caseDirectory = join(artifactRoot, 'case-004');
    const viewportDirectory = join(caseDirectory, 'mobile');
    await mkdir(viewportDirectory, { recursive: true });

    const screenshotPath = join(
        viewportDirectory,
        '01-introduction.png'
    );
    await writeFile(screenshotPath, Buffer.from('preserved'));

    const previous = buildCaptureManifest({
        runId: 'previous-run',
        caseId: 'case-004',
        startedAt: '2026-11-29T11:00:00.000Z',
        completedAt: '2026-11-29T11:00:01.000Z',
        options,
        artifacts: [sampleArtifact()],
        failures: [],
    });

    await writeCaptureManifestAtomic(previous, artifactRoot);

    const next = buildCaptureManifest({
        runId: 'next-run',
        caseId: 'case-004',
        startedAt: '2026-11-29T12:00:00.000Z',
        completedAt: '2026-11-29T12:00:01.000Z',
        options,
        artifacts: [
            sampleArtifact({
                capturedAt: '2026-11-29T12:00:00.500Z',
            }),
        ],
        failures: [],
    });

    await writeCaptureManifestAtomic(next, artifactRoot);

    const written = JSON.parse(
        await readFile(
            join(caseDirectory, 'manifest.json'),
            'utf8'
        )
    ) as CaptureManifest;

    assert.equal(written.runId, 'next-run');
    assert.equal(
        (await readFile(screenshotPath)).toString(),
        'preserved'
    );
});

test('artifact root resolves independent of cwd', () => {
    const rootA = resolveArtifactRoot();
    const packageRoot = resolvePackageRoot();
    const previous = process.cwd();

    try {
        process.chdir(tmpdir());
        const rootB = resolveArtifactRoot();
        assert.equal(rootA, rootB);
        assert.ok(rootB.startsWith(packageRoot));
    } finally {
        process.chdir(previous);
    }
});
