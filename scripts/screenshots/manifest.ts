import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import {
    mkdir,
    rename,
    rm,
    writeFile,
} from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

import {
    resolveCaseArtifactDirectory,
} from './artifactRoot.ts';

import {
    SCREEN_FILENAMES,
    SCREENS,
    VIEWPORTS,
} from './config.ts';

import type {
    CaptureFailure,
    CaptureManifest,
    CaptureManifestStatus,
    CaptureOptions,
    ScreenshotArtifact,
    ScreenshotScreen,
    ViewportName,
} from './types.ts';

function isRecord(
    value: unknown
): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

export function deriveManifestStatus(
    artifacts: ScreenshotArtifact[],
    failures: CaptureFailure[]
): CaptureManifestStatus {
    if (artifacts.length === 0) {
        return 'failed';
    }

    if (failures.length > 0) {
        return 'partial';
    }

    return 'success';
}

export function buildCaptureManifest(input: {
    runId?: string;
    caseId: string;
    startedAt: string;
    completedAt: string;
    options: CaptureOptions;
    artifacts: ScreenshotArtifact[];
    failures: CaptureFailure[];
}): CaptureManifest {
    const manifest: CaptureManifest = {
        version: 1,
        runId: input.runId ?? randomUUID(),
        caseId: input.caseId,
        startedAt: input.startedAt,
        completedAt: input.completedAt,
        options: input.options,
        status: deriveManifestStatus(
            input.artifacts,
            input.failures
        ),
        artifacts: input.artifacts,
        failures: input.failures,
    };

    return validateCaptureManifest(manifest);
}

export function validateCaptureManifest(
    value: unknown
): CaptureManifest {
    if (!isRecord(value)) {
        throw new Error('Manifest must be an object.');
    }

    if (value.version !== 1) {
        throw new Error('Unsupported manifest version.');
    }

    if (
        typeof value.runId !== 'string' ||
        value.runId.length === 0
    ) {
        throw new Error('Manifest runId is required.');
    }

    if (
        typeof value.caseId !== 'string' ||
        !/^case-\d{3}$/.test(value.caseId)
    ) {
        throw new Error('Manifest caseId is invalid.');
    }

    if (
        typeof value.startedAt !== 'string' ||
        typeof value.completedAt !== 'string'
    ) {
        throw new Error('Manifest timestamps are required.');
    }

    if (
        value.status !== 'success' &&
        value.status !== 'partial' &&
        value.status !== 'failed'
    ) {
        throw new Error('Manifest status is invalid.');
    }

    if (!isRecord(value.options)) {
        throw new Error('Manifest options are required.');
    }

    const options = validateCaptureOptions(value.options);

    if (!Array.isArray(value.artifacts)) {
        throw new Error('Manifest artifacts must be an array.');
    }

    if (!Array.isArray(value.failures)) {
        throw new Error('Manifest failures must be an array.');
    }

    const artifacts = value.artifacts.map(validateArtifact);
    const failures = value.failures.map(validateFailure);
    const status = value.status as CaptureManifestStatus;

    if (status === 'success') {
        if (artifacts.length === 0 || failures.length > 0) {
            throw new Error(
                'A successful manifest must include artifacts and no failures.'
            );
        }
    }

    if (status === 'failed' && artifacts.length > 0) {
        throw new Error(
            'A failed manifest must not include successful artifacts.'
        );
    }

    if (
        status === 'partial' &&
        (artifacts.length === 0 || failures.length === 0)
    ) {
        throw new Error(
            'A partial manifest requires both artifacts and failures.'
        );
    }

    return {
        version: 1,
        runId: value.runId,
        caseId: value.caseId,
        startedAt: value.startedAt,
        completedAt: value.completedAt,
        options,
        status,
        artifacts,
        failures,
    };
}

function validateCaptureOptions(
    value: Record<string, unknown>
): CaptureOptions {
    if (
        typeof value.caseId !== 'string' ||
        typeof value.viewport !== 'string' ||
        typeof value.screen !== 'string' ||
        typeof value.mode !== 'string' ||
        typeof value.headed !== 'boolean'
    ) {
        throw new Error('Manifest capture options are invalid.');
    }

    if (
        value.mode !== 'full-page' &&
        value.mode !== 'viewport' &&
        value.mode !== 'both'
    ) {
        throw new Error('Manifest capture mode is invalid.');
    }

    return {
        caseId: value.caseId,
        viewport: value.viewport as CaptureOptions['viewport'],
        screen: value.screen as CaptureOptions['screen'],
        mode: value.mode,
        headed: value.headed,
    };
}

function validateArtifact(
    value: unknown
): ScreenshotArtifact {
    if (!isRecord(value)) {
        throw new Error('Manifest artifact must be an object.');
    }

    if (
        typeof value.caseId !== 'string' ||
        typeof value.viewport !== 'string' ||
        typeof value.screen !== 'string' ||
        typeof value.mode !== 'string' ||
        typeof value.filename !== 'string' ||
        typeof value.relativePath !== 'string' ||
        typeof value.width !== 'number' ||
        typeof value.height !== 'number' ||
        typeof value.byteLength !== 'number' ||
        typeof value.capturedAt !== 'string'
    ) {
        throw new Error('Manifest artifact fields are invalid.');
    }

    if (!Object.hasOwn(VIEWPORTS, value.viewport)) {
        throw new Error(
            `Manifest artifact viewport is invalid: ${value.viewport}`
        );
    }

    if (!SCREENS.includes(value.screen as ScreenshotScreen)) {
        throw new Error(
            `Manifest artifact screen is invalid: ${value.screen}`
        );
    }

    if (value.mode !== 'full-page' && value.mode !== 'viewport') {
        throw new Error('Manifest artifact mode is invalid.');
    }

    if (value.width <= 0 || value.height <= 0 || value.byteLength <= 0) {
        throw new Error(
            'Manifest artifact dimensions and byteLength must be positive.'
        );
    }

    const expectedFilename =
        value.mode === 'viewport'
            ? `${SCREEN_FILENAMES[value.screen as ScreenshotScreen]}-viewport.png`
            : `${SCREEN_FILENAMES[value.screen as ScreenshotScreen]}.png`;

    if (value.filename !== expectedFilename) {
        throw new Error(
            `Manifest artifact filename mismatch: ${value.filename}`
        );
    }

    if (value.relativePath.includes('..') || value.relativePath.startsWith('/')) {
        throw new Error(
            'Manifest artifact relativePath must stay under the artifact root.'
        );
    }

    return {
        caseId: value.caseId,
        viewport: value.viewport as ViewportName,
        screen: value.screen as ScreenshotScreen,
        mode: value.mode,
        filename: value.filename,
        relativePath: value.relativePath,
        width: value.width,
        height: value.height,
        byteLength: value.byteLength,
        capturedAt: value.capturedAt,
    };
}

function validateFailure(value: unknown): CaptureFailure {
    if (!isRecord(value)) {
        throw new Error('Manifest failure must be an object.');
    }

    if (
        typeof value.viewport !== 'string' ||
        typeof value.screen !== 'string' ||
        typeof value.message !== 'string'
    ) {
        throw new Error('Manifest failure fields are invalid.');
    }

    if (!Object.hasOwn(VIEWPORTS, value.viewport)) {
        throw new Error('Manifest failure viewport is invalid.');
    }

    if (!SCREENS.includes(value.screen as ScreenshotScreen)) {
        throw new Error('Manifest failure screen is invalid.');
    }

    const failure: CaptureFailure = {
        viewport: value.viewport as ViewportName,
        screen: value.screen as ScreenshotScreen,
        message: value.message,
    };

    if (value.mode !== undefined) {
        if (value.mode !== 'full-page' && value.mode !== 'viewport') {
            throw new Error('Manifest failure mode is invalid.');
        }

        failure.mode = value.mode;
    }

    return failure;
}

export function buildManifestRelativePath(caseId: string): string {
    return `artifacts/screenshots/${caseId}/manifest.json`;
}

function assertPathInsideDirectory(
    candidate: string,
    directory: string
): void {
    const resolvedCandidate = resolve(candidate);
    const resolvedDirectory = resolve(directory);
    const boundary = resolvedDirectory.endsWith(sep)
        ? resolvedDirectory
        : `${resolvedDirectory}${sep}`;

    if (
        resolvedCandidate !== resolvedDirectory &&
        !resolvedCandidate.startsWith(boundary)
    ) {
        throw new Error(
            'Manifest path escaped the case artifact directory.'
        );
    }
}

export async function writeCaptureManifestAtomic(
    manifest: CaptureManifest,
    artifactRoot?: string
): Promise<string> {
    const validated = validateCaptureManifest(manifest);
    const caseDirectory = artifactRoot
        ? join(artifactRoot, validated.caseId)
        : resolveCaseArtifactDirectory(validated.caseId);
    const destination = join(caseDirectory, 'manifest.json');
    const temporaryPath = join(
        caseDirectory,
        `.${validated.runId}.manifest.json.tmp`
    );

    assertPathInsideDirectory(destination, caseDirectory);
    assertPathInsideDirectory(temporaryPath, caseDirectory);

    await mkdir(caseDirectory, { recursive: true });

    const realCaseDirectory = realpathSync(caseDirectory);
    assertPathInsideDirectory(destination, realCaseDirectory);
    assertPathInsideDirectory(temporaryPath, realCaseDirectory);

    try {
        await writeFile(
            temporaryPath,
            `${JSON.stringify(validated, null, 2)}\n`,
            'utf8'
        );
        await rename(temporaryPath, destination);
    } catch (error) {
        await rm(temporaryPath, { force: true }).catch(
            () => undefined
        );
        throw error;
    }

    return buildManifestRelativePath(validated.caseId);
}
