import {
    mkdtemp,
    mkdir,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    describe,
    expect,
    it,
} from 'vitest';

import { createScreenshotsApi } from './api.ts';
import { createMinimalPng } from './testPng.ts';

async function seedCase(artifactRoot: string) {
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
}

describe('screenshots API', () => {
    it('lists cases and serves validated PNG bytes', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-api-')
        );
        await seedCase(artifactRoot);

        const api = createScreenshotsApi(artifactRoot);

        const casesResponse = await api.request(
            '/playtest/screenshots/cases'
        );
        expect(casesResponse.status).toBe(200);
        expect(casesResponse.headers.get('Cache-Control')).toBe(
            'no-store'
        );

        const casesBody = await casesResponse.json();
        expect(casesBody).toMatchObject({
            type: 'screenshot-cases',
            cases: [
                {
                    caseId: 'case-004',
                    screenshotCount: 1,
                    hasManifest: false,
                },
            ],
        });

        const imageResponse = await api.request(
            '/playtest/screenshots/cases/case-004/mobile/01-introduction.png'
        );

        expect(imageResponse.status).toBe(200);
        expect(imageResponse.headers.get('Content-Type')).toBe(
            'image/png'
        );
        expect(imageResponse.headers.get('Cache-Control')).toBe(
            'no-store'
        );

        const bytes = Buffer.from(
            await imageResponse.arrayBuffer()
        );
        expect(bytes.subarray(0, 8)).toEqual(
            Buffer.from([
                0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
            ])
        );
    });

    it('returns 404 for missing manifests and 400 for invalid ids', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-api-missing-')
        );
        await seedCase(artifactRoot);
        const api = createScreenshotsApi(artifactRoot);

        const missingManifest = await api.request(
            '/playtest/screenshots/cases/case-004/manifest'
        );
        expect(missingManifest.status).toBe(404);

        const invalidCase = await api.request(
            '/playtest/screenshots/cases/not-a-case'
        );
        expect(invalidCase.status).toBe(400);

        const traversal = await api.request(
            '/playtest/screenshots/cases/case-004/mobile/%2e%2e%2f%2e%2e%2fsecret.txt'
        );
        expect(traversal.status).toBe(400);

        const unknownFile = await api.request(
            '/playtest/screenshots/cases/case-004/mobile/notes.txt'
        );
        expect(unknownFile.status).toBe(400);
    });

    it('handles malformed manifests without blocking inventory', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-api-bad-manifest-')
        );
        await seedCase(artifactRoot);
        await writeFile(
            join(artifactRoot, 'case-004', 'manifest.json'),
            '{"version":999}'
        );

        const api = createScreenshotsApi(artifactRoot);
        const inventory = await api.request(
            '/playtest/screenshots/cases/case-004'
        );

        expect(inventory.status).toBe(200);

        const body = await inventory.json();
        expect(body.manifestStatus).toBe('invalid');
        expect(body.screenshots).toHaveLength(1);

        const manifest = await api.request(
            '/playtest/screenshots/cases/case-004/manifest'
        );
        expect(manifest.status).toBe(400);
    });

    it('creates and polls capture jobs with local origin safeguards', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-api-jobs-')
        );
        await seedCase(artifactRoot);

        const job = {
            id: 'job-1',
            status: 'running' as const,
            options: {
                caseId: 'case-004',
                viewport: 'mobile' as const,
                screen: 'introduction' as const,
                mode: 'full-page' as const,
            },
            plannedCaptures: 1,
            startedAt: '2026-11-29T12:00:00.000Z',
            message: 'Capture job is running.',
            manifestAssociation: 'unavailable' as const,
        };

        const jobManager = {
            startJob: async () => job,
            getJob: (id: string) =>
                id === 'job-1' ? job : null,
            getActiveJob: () => job,
        };

        const api = createScreenshotsApi(
            artifactRoot,
            jobManager
        );

        const rejectedOrigin = await api.request(
            '/playtest/screenshots/jobs',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Origin: 'https://evil.example',
                },
                body: JSON.stringify({
                    caseId: 'case-004',
                    viewport: 'mobile',
                    screen: 'introduction',
                    mode: 'full-page',
                }),
            }
        );
        expect(rejectedOrigin.status).toBe(403);

        const created = await api.request(
            '/playtest/screenshots/jobs',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Origin: 'http://127.0.0.1:5174',
                },
                body: JSON.stringify({
                    caseId: 'case-004',
                    viewport: 'mobile',
                    screen: 'introduction',
                    mode: 'full-page',
                }),
            }
        );

        expect(created.status).toBe(201);
        expect(await created.json()).toMatchObject({
            type: 'screenshot-job',
            job: { id: 'job-1', status: 'running' },
        });

        const active = await api.request(
            '/playtest/screenshots/jobs/active'
        );
        expect(active.status).toBe(200);
        expect(await active.json()).toMatchObject({
            type: 'screenshot-job-active',
            job: { id: 'job-1' },
        });

        const byId = await api.request(
            '/playtest/screenshots/jobs/job-1'
        );
        expect(byId.status).toBe(200);
    });
});
