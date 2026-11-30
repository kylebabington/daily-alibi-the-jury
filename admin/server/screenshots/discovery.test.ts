import {
    mkdtemp,
    mkdir,
    utimes,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    describe,
    expect,
    it,
} from 'vitest';

import type {
    CaptureManifest,
} from '../../../scripts/screenshots/types.ts';

import {
    associateManifestMetadata,
    getCaseScreenshotInventory,
} from './discovery.ts';

import { createMinimalPng } from './testPng.ts';

function buildManifest(
    overrides: Partial<CaptureManifest> = {}
): CaptureManifest {
    return {
        version: 1,
        runId: 'run-live',
        caseId: 'case-004',
        startedAt: '2026-11-29T12:00:00.000Z',
        completedAt: '2026-11-29T12:00:05.000Z',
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
                capturedAt: '2026-11-29T12:00:01.000Z',
            },
        ],
        failures: [],
        ...overrides,
    };
}

describe('screenshot discovery', () => {
    it('discovers valid PNGs when the manifest is missing or malformed', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-discover-')
        );
        const directory = join(
            artifactRoot,
            'case-004',
            'mobile'
        );
        await mkdir(directory, { recursive: true });
        await writeFile(
            join(directory, '01-introduction.png'),
            createMinimalPng(390, 844)
        );
        await writeFile(
            join(artifactRoot, 'case-004', 'manifest.json'),
            '{ not-json'
        );
        await writeFile(
            join(directory, 'notes.txt'),
            'ignore me'
        );

        const inventory = await getCaseScreenshotInventory(
            'case-004',
            artifactRoot
        );

        expect(inventory.manifestStatus).toBe('invalid');
        expect(inventory.screenshots).toHaveLength(1);
        expect(inventory.screenshots[0]?.filename).toBe(
            '01-introduction.png'
        );
        expect(inventory.screenshots[0]?.timestampSource).toBe(
            'mtime'
        );
        expect(inventory.screenshots[0]?.runId).toBeUndefined();
    });

    it('does not treat stale manifest metadata as a fresh capture', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-stale-')
        );
        const directory = join(
            artifactRoot,
            'case-004',
            'mobile'
        );
        await mkdir(directory, { recursive: true });

        const png = createMinimalPng(390, 844);
        const filePath = join(
            directory,
            '01-introduction.png'
        );
        await writeFile(filePath, png);

        // File rewritten long after the recorded capture window.
        const late = new Date('2026-11-29T18:00:00.000Z');
        await utimes(filePath, late, late);

        await writeFile(
            join(artifactRoot, 'case-004', 'manifest.json'),
            `${JSON.stringify(buildManifest(), null, 2)}\n`
        );

        const inventory = await getCaseScreenshotInventory(
            'case-004',
            artifactRoot
        );

        expect(inventory.manifestStatus).toBe('ok');
        expect(inventory.screenshots).toHaveLength(1);
        expect(inventory.screenshots[0]?.timestampSource).toBe(
            'mtime'
        );
        expect(inventory.screenshots[0]?.runId).toBeUndefined();
    });

    it('associates matching metadata within the capture window', () => {
        const manifest = buildManifest();
        const association = associateManifestMetadata(
            {
                byteLength: 33,
                width: 390,
                height: 844,
                mtimeMs: Date.parse(
                    '2026-11-29T12:00:01.000Z'
                ),
            },
            manifest,
            manifest.artifacts[0]
        );

        expect(association.timestampSource).toBe('manifest');
        expect(association.runId).toBe('run-live');
        expect(association.capturedAt).toBe(
            '2026-11-29T12:00:01.000Z'
        );
    });
});
