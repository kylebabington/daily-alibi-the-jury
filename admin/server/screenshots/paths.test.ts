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

import {
    ScreenshotPathError,
    parseCaseId,
    parseScreenshotFilename,
    parseViewportId,
    resolveArtifactRoot,
    resolveExistingContainedPath,
    resolvePackageRoot,
    resolveScreenshotFilePath,
} from './paths.ts';

describe('screenshot path security', () => {
    it('accepts canonical identifiers', () => {
        expect(parseCaseId('case-004')).toBe('case-004');
        expect(parseViewportId('mobile')).toBe('mobile');
        expect(
            parseScreenshotFilename('01-introduction.png')
        ).toBe('01-introduction.png');
    });

    it('rejects invalid identifiers and traversal', () => {
        expect(() => parseCaseId('CASE-004')).toThrow(
            ScreenshotPathError
        );
        expect(() => parseCaseId('case-4')).toThrow(
            ScreenshotPathError
        );
        expect(() => parseViewportId('wide')).toThrow(
            ScreenshotPathError
        );
        expect(() =>
            parseScreenshotFilename('../secrets.txt')
        ).toThrow(ScreenshotPathError);
        expect(() =>
            parseScreenshotFilename('01-introduction.jpg')
        ).toThrow(ScreenshotPathError);
        expect(() =>
            parseScreenshotFilename(
                encodeURIComponent('../etc/passwd')
            )
        ).toThrow(ScreenshotPathError);
        expect(() =>
            parseCaseId('C:\\Windows\\System32')
        ).toThrow(ScreenshotPathError);
    });

    it('resolves artifact roots independent of cwd', () => {
        const rootA = resolveArtifactRoot();
        const packageRoot = resolvePackageRoot();
        const previous = process.cwd();

        try {
            process.chdir(tmpdir());
            expect(resolveArtifactRoot()).toBe(rootA);
            expect(rootA.startsWith(packageRoot)).toBe(true);
        } finally {
            process.chdir(previous);
        }
    });

    it('rejects symlink escapes when the platform supports them', async () => {
        const artifactRoot = await mkdtemp(
            join(tmpdir(), 'alibi-path-')
        );
        const caseDirectory = join(artifactRoot, 'case-004');
        const viewportDirectory = join(
            caseDirectory,
            'mobile'
        );
        await mkdir(viewportDirectory, { recursive: true });

        const outsideRoot = await mkdtemp(
            join(tmpdir(), 'alibi-outside-')
        );
        const outsideFile = join(outsideRoot, 'secret.png');
        await writeFile(outsideFile, 'secret');

        const linkPath = join(
            viewportDirectory,
            '01-introduction.png'
        );

        const { symlink } = await import('node:fs/promises');

        try {
            await symlink(outsideFile, linkPath);
        } catch {
            // Windows may require elevated privileges for file symlinks.
            return;
        }

        expect(() =>
            resolveExistingContainedPath(
                resolveScreenshotFilePath(
                    'case-004',
                    'mobile',
                    '01-introduction.png',
                    artifactRoot
                ),
                artifactRoot
            )
        ).toThrow(/escaped|artifact root/i);
    });
});
