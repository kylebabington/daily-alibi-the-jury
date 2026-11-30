import {
    readFile,
    readdir,
    stat,
} from 'node:fs/promises';
import { basename } from 'node:path';

import {
    SCREEN_FILENAMES,
} from '../../../scripts/screenshots/config.ts';

import {
    readPngDimensions,
} from '../../../scripts/screenshots/png.ts';

import type {
    CaptureManifest,
    ScreenshotArtifact,
    ScreenshotScreen,
    ViewportName,
} from '../../../scripts/screenshots/types.ts';

import {
    readLatestCaptureManifest,
} from './manifestRead.ts';

import {
    isCanonicalScreenshotFilename,
    isPathInside,
    parseCaseId,
    parseViewportId,
    resolveArtifactRoot,
    resolveCaseDirectory,
    resolveExistingContainedPath,
    resolveScreenshotFilePath,
    resolveViewportDirectory,
} from './paths.ts';

export type TimestampSource = 'manifest' | 'mtime';

export type DiscoveredScreenshot = {
    caseId: string;
    viewport: ViewportName;
    screen: ScreenshotScreen;
    mode: 'full-page' | 'viewport';
    filename: string;
    relativePath: string;
    width: number;
    height: number;
    byteLength: number;
    modifiedAt: string;
    capturedAt: string;
    timestampSource: TimestampSource;
    runId?: string;
};

export type CaseScreenshotInventory = {
    caseId: string;
    screenshots: DiscoveredScreenshot[];
    manifest: CaptureManifest | null;
    manifestStatus:
        | 'ok'
        | 'missing'
        | 'invalid';
    manifestMessage?: string;
};

export type CaseSummary = {
    caseId: string;
    screenshotCount: number;
    hasManifest: boolean;
};

const SCREEN_BY_FILENAME = new Map<string, {
    screen: ScreenshotScreen;
    mode: 'full-page' | 'viewport';
}>(
    (Object.keys(SCREEN_FILENAMES) as ScreenshotScreen[]).flatMap(
        (screen) => [
            [
                `${SCREEN_FILENAMES[screen]}.png`,
                { screen, mode: 'full-page' as const },
            ],
            [
                `${SCREEN_FILENAMES[screen]}-viewport.png`,
                { screen, mode: 'viewport' as const },
            ],
        ]
    )
);

const VIEWPORT_ORDER: ViewportName[] = [
    'mobile',
    'small-mobile',
    'tablet',
    'desktop',
];

const MTIME_ASSOCIATION_SKEW_MS = 5_000;

function buildRelativePath(
    caseId: string,
    viewport: ViewportName,
    filename: string
): string {
    return `artifacts/screenshots/${caseId}/${viewport}/${filename}`;
}

function compareScreenshots(
    left: DiscoveredScreenshot,
    right: DiscoveredScreenshot
): number {
    if (left.caseId !== right.caseId) {
        return left.caseId.localeCompare(right.caseId);
    }

    const leftViewport =
        VIEWPORT_ORDER.indexOf(left.viewport);
    const rightViewport =
        VIEWPORT_ORDER.indexOf(right.viewport);

    if (leftViewport !== rightViewport) {
        return leftViewport - rightViewport;
    }

    if (left.filename !== right.filename) {
        return left.filename.localeCompare(right.filename);
    }

    return left.mode.localeCompare(right.mode);
}

/**
 * Associates latest-run manifest metadata with a discovered file
 * only when size/dimensions match and mtime is consistent with the
 * recorded capture window. Filename match alone is insufficient.
 *
 * Limitation: without content hashing or historical manifests, a
 * replaced file with identical dimensions/size and a close mtime
 * can still be associated incorrectly.
 */
export function associateManifestMetadata(
    file: {
        byteLength: number;
        width: number;
        height: number;
        mtimeMs: number;
    },
    manifest: CaptureManifest | null,
    candidate: ScreenshotArtifact | undefined
): {
    capturedAt: string;
    timestampSource: TimestampSource;
    runId?: string;
} {
    const mtimeIso = new Date(file.mtimeMs).toISOString();

    if (!manifest || !candidate) {
        return {
            capturedAt: mtimeIso,
            timestampSource: 'mtime',
        };
    }

    if (
        candidate.byteLength !== file.byteLength ||
        candidate.width !== file.width ||
        candidate.height !== file.height
    ) {
        return {
            capturedAt: mtimeIso,
            timestampSource: 'mtime',
        };
    }

    const startedMs = Date.parse(manifest.startedAt);
    const completedMs = Date.parse(manifest.completedAt);
    const capturedMs = Date.parse(candidate.capturedAt);

    if (
        Number.isNaN(startedMs) ||
        Number.isNaN(completedMs) ||
        Number.isNaN(capturedMs)
    ) {
        return {
            capturedAt: mtimeIso,
            timestampSource: 'mtime',
        };
    }

    if (
        file.mtimeMs < startedMs - MTIME_ASSOCIATION_SKEW_MS ||
        file.mtimeMs > completedMs + MTIME_ASSOCIATION_SKEW_MS
    ) {
        return {
            capturedAt: mtimeIso,
            timestampSource: 'mtime',
        };
    }

    if (
        Math.abs(file.mtimeMs - capturedMs) >
        MTIME_ASSOCIATION_SKEW_MS
    ) {
        return {
            capturedAt: mtimeIso,
            timestampSource: 'mtime',
        };
    }

    return {
        capturedAt: candidate.capturedAt,
        timestampSource: 'manifest',
        runId: manifest.runId,
    };
}

async function discoverViewportScreenshots(
    caseId: string,
    viewport: ViewportName,
    artifactRoot: string,
    manifest: CaptureManifest | null
): Promise<DiscoveredScreenshot[]> {
    const viewportDirectory = resolveViewportDirectory(
        caseId,
        viewport,
        artifactRoot
    );

    let entries: string[];

    try {
        entries = await readdir(viewportDirectory);
    } catch (error) {
        const code =
            error &&
            typeof error === 'object' &&
            'code' in error
                ? String(error.code)
                : '';

        if (code === 'ENOENT') {
            return [];
        }

        throw error;
    }

    const screenshots: DiscoveredScreenshot[] = [];

    for (const entry of entries.sort()) {
        if (
            entry.startsWith('.') ||
            entry.endsWith('.tmp') ||
            !entry.endsWith('.png') ||
            !isCanonicalScreenshotFilename(entry)
        ) {
            continue;
        }

        const identity = SCREEN_BY_FILENAME.get(entry);

        if (!identity) {
            continue;
        }

        const absolutePath = resolveScreenshotFilePath(
            caseId,
            viewport,
            entry,
            artifactRoot
        );

        let containedPath: string;

        try {
            containedPath = resolveExistingContainedPath(
                absolutePath,
                artifactRoot
            );
        } catch {
            continue;
        }

        if (!isPathInside(containedPath, artifactRoot)) {
            continue;
        }

        let dimensions;
        let fileStat;

        try {
            dimensions = await readPngDimensions(containedPath);
            fileStat = await stat(containedPath);
        } catch {
            continue;
        }

        if (!fileStat.isFile()) {
            continue;
        }

        const manifestArtifact = manifest?.artifacts.find(
            (artifact) =>
                artifact.caseId === caseId &&
                artifact.viewport === viewport &&
                artifact.filename === entry &&
                artifact.screen === identity.screen &&
                artifact.mode === identity.mode
        );

        const association = associateManifestMetadata(
            {
                byteLength: dimensions.byteLength,
                width: dimensions.width,
                height: dimensions.height,
                mtimeMs: fileStat.mtimeMs,
            },
            manifest,
            manifestArtifact
        );

        screenshots.push({
            caseId,
            viewport,
            screen: identity.screen,
            mode: identity.mode,
            filename: entry,
            relativePath: buildRelativePath(
                caseId,
                viewport,
                entry
            ),
            width: dimensions.width,
            height: dimensions.height,
            byteLength: dimensions.byteLength,
            modifiedAt: fileStat.mtime.toISOString(),
            capturedAt: association.capturedAt,
            timestampSource: association.timestampSource,
            ...(association.runId
                ? { runId: association.runId }
                : {}),
        });
    }

    return screenshots;
}

export async function listScreenshotCases(
    artifactRoot: string = resolveArtifactRoot()
): Promise<CaseSummary[]> {
    let entries: string[];

    try {
        entries = await readdir(artifactRoot);
    } catch (error) {
        const code =
            error &&
            typeof error === 'object' &&
            'code' in error
                ? String(error.code)
                : '';

        if (code === 'ENOENT') {
            return [];
        }

        throw error;
    }

    const summaries: CaseSummary[] = [];

    for (const entry of entries.sort()) {
        if (!/^case-\d{3}$/.test(entry)) {
            continue;
        }

        try {
            parseCaseId(entry);
            const inventory = await getCaseScreenshotInventory(
                entry,
                artifactRoot
            );

            if (inventory.screenshots.length === 0) {
                continue;
            }

            summaries.push({
                caseId: entry,
                screenshotCount: inventory.screenshots.length,
                hasManifest: inventory.manifestStatus === 'ok',
            });
        } catch {
            continue;
        }
    }

    return summaries;
}

export async function getCaseScreenshotInventory(
    caseId: string,
    artifactRoot: string = resolveArtifactRoot()
): Promise<CaseScreenshotInventory> {
    const parsedCaseId = parseCaseId(caseId);
    resolveCaseDirectory(parsedCaseId, artifactRoot);

    const manifestResult = await readLatestCaptureManifest(
        parsedCaseId,
        artifactRoot
    );

    const manifest =
        manifestResult.status === 'ok'
            ? manifestResult.manifest
            : null;

    const screenshots: DiscoveredScreenshot[] = [];

    for (const viewport of VIEWPORT_ORDER) {
        const discovered = await discoverViewportScreenshots(
            parsedCaseId,
            viewport,
            artifactRoot,
            manifest
        );
        screenshots.push(...discovered);
    }

    screenshots.sort(compareScreenshots);

    const inventory: CaseScreenshotInventory = {
        caseId: parsedCaseId,
        screenshots,
        manifest,
        manifestStatus: manifestResult.status,
    };

    if (manifestResult.status === 'invalid') {
        inventory.manifestMessage = manifestResult.message;
    }

    return inventory;
}

export async function readScreenshotBytes(
    caseId: string,
    viewport: string,
    filename: string,
    artifactRoot: string = resolveArtifactRoot()
): Promise<{
    bytes: Buffer;
    filename: string;
    relativePath: string;
}> {
    const absolutePath = resolveScreenshotFilePath(
        caseId,
        viewport,
        filename,
        artifactRoot
    );

    const containedPath = resolveExistingContainedPath(
        absolutePath,
        artifactRoot
    );

    const dimensions = await readPngDimensions(containedPath);
    const bytes = await readFile(containedPath);

    if (bytes.byteLength !== dimensions.byteLength) {
        throw new Error('Screenshot byte length mismatch.');
    }

    const parsedCaseId = parseCaseId(caseId);
    const parsedViewport = parseViewportId(viewport);

    return {
        bytes,
        filename: basename(containedPath),
        relativePath: buildRelativePath(
            parsedCaseId,
            parsedViewport,
            basename(containedPath)
        ),
    };
}
