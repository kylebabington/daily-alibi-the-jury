import {
    existsSync,
    lstatSync,
    realpathSync,
} from 'node:fs';
import {
    dirname,
    join,
    resolve,
    sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    ARTIFACT_DIRECTORY,
    SCREEN_FILENAMES,
    VIEWPORTS,
} from '../../../scripts/screenshots/config.ts';

import type {
    ScreenshotScreen,
    ViewportName,
} from '../../../scripts/screenshots/types.ts';

export class ScreenshotPathError extends Error {
    readonly status: 400 | 403 | 404;

    constructor(message: string, status: 400 | 403 | 404 = 400) {
        super(message);
        this.name = 'ScreenshotPathError';
        this.status = status;
    }
}

const CASE_ID_PATTERN = /^case-\d{3}$/;

const CANONICAL_FILENAMES = new Set<string>(
    (Object.keys(SCREEN_FILENAMES) as ScreenshotScreen[]).flatMap(
        (screen) => [
            `${SCREEN_FILENAMES[screen]}.png`,
            `${SCREEN_FILENAMES[screen]}-viewport.png`,
        ]
    )
);

export function resolvePackageRoot(
    fromUrl: string = import.meta.url
): string {
    return resolve(dirname(fileURLToPath(fromUrl)), '../../..');
}

export function resolveArtifactRoot(
    packageRoot: string = resolvePackageRoot()
): string {
    return resolve(packageRoot, ARTIFACT_DIRECTORY);
}

export function parseCaseId(raw: string): string {
    const caseId = decodeURIComponent(raw);

    if (!CASE_ID_PATTERN.test(caseId)) {
        throw new ScreenshotPathError(
            `Invalid case ID: ${caseId}`
        );
    }

    return caseId;
}

export function parseViewportId(raw: string): ViewportName {
    const viewport = decodeURIComponent(raw);

    if (!Object.hasOwn(VIEWPORTS, viewport)) {
        throw new ScreenshotPathError(
            `Invalid viewport: ${viewport}`
        );
    }

    return viewport as ViewportName;
}

export function parseScreenshotFilename(raw: string): string {
    const filename = decodeURIComponent(raw);

    if (
        filename.includes('/') ||
        filename.includes('\\') ||
        filename.includes('\0') ||
        filename.includes('..')
    ) {
        throw new ScreenshotPathError(
            `Invalid screenshot filename: ${filename}`
        );
    }

    if (!CANONICAL_FILENAMES.has(filename)) {
        throw new ScreenshotPathError(
            `Unrecognized screenshot filename: ${filename}`
        );
    }

    return filename;
}

export function isCanonicalScreenshotFilename(
    filename: string
): boolean {
    return CANONICAL_FILENAMES.has(filename);
}

export function listCanonicalScreenshotFilenames(): string[] {
    return [...CANONICAL_FILENAMES].sort();
}

function rejectUnsafePathInput(value: string): void {
    if (
        value.includes('\0') ||
        /^[a-zA-Z]:[\\/]/.test(value) ||
        value.startsWith('\\\\') ||
        value.startsWith('//') ||
        value.includes('..')
    ) {
        throw new ScreenshotPathError(
            'Path traversal or absolute path rejected.'
        );
    }
}

export function isPathInside(
    candidate: string,
    root: string
): boolean {
    const resolvedCandidate = resolve(candidate);
    const resolvedRoot = resolve(root);
    const boundary = resolvedRoot.endsWith(sep)
        ? resolvedRoot
        : `${resolvedRoot}${sep}`;

    return (
        resolvedCandidate === resolvedRoot ||
        resolvedCandidate.startsWith(boundary)
    );
}

export function assertContainedPath(
    candidate: string,
    root: string
): string {
    const resolvedCandidate = resolve(candidate);
    const resolvedRoot = resolve(root);

    if (!isPathInside(resolvedCandidate, resolvedRoot)) {
        throw new ScreenshotPathError(
            'Resolved path escaped the artifact root.',
            403
        );
    }

    return resolvedCandidate;
}

export function resolveCaseDirectory(
    caseId: string,
    artifactRoot: string = resolveArtifactRoot()
): string {
    rejectUnsafePathInput(caseId);
    const parsed = parseCaseId(caseId);
    const caseDirectory = join(artifactRoot, parsed);
    return assertContainedPath(caseDirectory, artifactRoot);
}

export function resolveViewportDirectory(
    caseId: string,
    viewport: string,
    artifactRoot: string = resolveArtifactRoot()
): string {
    const parsedCaseId = parseCaseId(caseId);
    const parsedViewport = parseViewportId(viewport);
    rejectUnsafePathInput(parsedCaseId);
    rejectUnsafePathInput(parsedViewport);

    const caseDirectory = resolveCaseDirectory(
        parsedCaseId,
        artifactRoot
    );
    const viewportDirectory = join(
        caseDirectory,
        parsedViewport
    );

    return assertContainedPath(
        viewportDirectory,
        artifactRoot
    );
}

export function resolveScreenshotFilePath(
    caseId: string,
    viewport: string,
    filename: string,
    artifactRoot: string = resolveArtifactRoot()
): string {
    const parsedCaseId = parseCaseId(caseId);
    const parsedViewport = parseViewportId(viewport);
    const parsedFilename = parseScreenshotFilename(filename);

    rejectUnsafePathInput(parsedCaseId);
    rejectUnsafePathInput(parsedViewport);
    rejectUnsafePathInput(parsedFilename);

    const filePath = join(
        resolveViewportDirectory(
            parsedCaseId,
            parsedViewport,
            artifactRoot
        ),
        parsedFilename
    );

    return assertContainedPath(filePath, artifactRoot);
}

export function resolveManifestPath(
    caseId: string,
    artifactRoot: string = resolveArtifactRoot()
): string {
    const caseDirectory = resolveCaseDirectory(
        caseId,
        artifactRoot
    );
    const manifestPath = join(caseDirectory, 'manifest.json');
    return assertContainedPath(manifestPath, artifactRoot);
}

/**
 * Ensures a path that already exists stays inside the artifact root
 * after resolving symlinks/junctions. Missing paths use lexical
 * containment only (TOCTOU remains a documented limitation).
 */
export function resolveExistingContainedPath(
    candidate: string,
    artifactRoot: string
): string {
    const lexical = assertContainedPath(candidate, artifactRoot);

    if (!existsSync(lexical)) {
        return lexical;
    }

    const stats = lstatSync(lexical);

    if (stats.isSymbolicLink()) {
        const realTarget = realpathSync(lexical);
        assertContainedPath(realTarget, artifactRoot);
        return realTarget;
    }

    const realCandidate = realpathSync(lexical);
    const realRoot = existsSync(artifactRoot)
        ? realpathSync(artifactRoot)
        : resolve(artifactRoot);

    assertContainedPath(realCandidate, realRoot);
    return realCandidate;
}
