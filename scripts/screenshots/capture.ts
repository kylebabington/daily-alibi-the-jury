import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import {
    resolvePackageRoot,
} from './artifactRoot.ts';

import {
    closeCaptureBrowser,
    openCaptureBrowser,
    type CaptureBrowser,
} from './browser.ts';

import {
    BASE_URL,
    buildScreenshotDirectory,
    buildScreenshotFilename,
    buildScreenshotPath,
    resolveViewports,
    SCREENS,
} from './config.ts';

import {
    buildCaptureManifest,
    writeCaptureManifestAtomic,
} from './manifest.ts';

import {
    readPngDimensions,
    readPngDimensionsFromBuffer,
} from './png.ts';

import {
    getScenario,
    resolveScreens,
} from './scenarios/registry.ts';

import type { ScenarioContext } from './scenarios/types.ts';

import {
    buildPreviewUrl,
    createSession,
    deleteSession,
    getPublicCase,
    sessionExists,
    verifyServerAvailable,
} from './sessions.ts';

import type {
    CaptureFailure,
    CaptureManifest,
    CaptureMode,
    CaptureOptions,
    ScreenshotArtifact,
    ScreenshotScreen,
    ViewportConfig,
    ViewportName,
} from './types.ts';

export type SessionCleanupResult = {
    sessionId: string;
    viewport: ViewportName;
    screen: ScreenshotScreen;
    deleted: boolean;
    verifiedAbsent: boolean;
    error?: string;
};

export type CaptureResult = {
    manifest: CaptureManifest;
    sessionCleanup: SessionCleanupResult[];
    manifestRelativePath?: string;
};

function formatError(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }

    return String(error);
}

export function assertSupportedCaptureOptions(
    options: CaptureOptions
): void {
    resolveScreens(options.screen);
}

function resolveModes(
    mode: CaptureMode
): Array<'full-page' | 'viewport'> {
    if (mode === 'both') {
        return ['full-page', 'viewport'];
    }

    return [mode];
}

function resolveAbsoluteArtifactPath(
    relativePath: string
): string {
    return resolve(resolvePackageRoot(), relativePath);
}

async function writeScreenshotAtomically(
    destination: string,
    bytes: Buffer
): Promise<void> {
    await mkdir(dirname(destination), { recursive: true });

    const temporaryPath = join(
        dirname(destination),
        `.${randomUUID()}.png.tmp`
    );

    try {
        await writeFile(temporaryPath, bytes);
        await rename(temporaryPath, destination);
    } catch (error) {
        await rm(temporaryPath, { force: true }).catch(
            () => undefined
        );
        throw error;
    }
}

function validateCapturedPng(
    dimensions: {
        width: number;
        height: number;
        byteLength: number;
    },
    mode: 'full-page' | 'viewport',
    viewport: ViewportConfig
): void {
    if (dimensions.byteLength <= 0) {
        throw new Error('Captured PNG has zero file size.');
    }

    if (mode === 'viewport') {
        if (
            dimensions.width !== viewport.width ||
            dimensions.height !== viewport.height
        ) {
            throw new Error(
                `Viewport PNG dimensions mismatch: expected ${viewport.width}x${viewport.height}, ` +
                `got ${dimensions.width}x${dimensions.height}.`
            );
        }

        return;
    }

    if (dimensions.width !== viewport.width) {
        throw new Error(
            `Full-page PNG width mismatch: expected ${viewport.width}, got ${dimensions.width}.`
        );
    }

    if (dimensions.height <= 0) {
        throw new Error(
            `Full-page PNG has invalid height: ${dimensions.height}.`
        );
    }
}

type ModeCaptureResult = {
    artifacts: ScreenshotArtifact[];
    failures: CaptureFailure[];
};

async function captureModesForViewport(
    capture: CaptureBrowser,
    options: CaptureOptions,
    viewport: ViewportConfig,
    screen: ScreenshotScreen
): Promise<ModeCaptureResult> {
    const artifacts: ScreenshotArtifact[] = [];
    const failures: CaptureFailure[] = [];
    const modes = resolveModes(options.mode);
    const relativeDirectory = buildScreenshotDirectory(
        options.caseId,
        viewport.name
    );
    const directory = resolveAbsoluteArtifactPath(
        relativeDirectory
    );

    await mkdir(directory, { recursive: true });

    for (const mode of modes) {
        const relativePath = buildScreenshotPath(
            options.caseId,
            viewport.name,
            screen,
            mode
        );
        const absolutePath = resolveAbsoluteArtifactPath(
            relativePath
        );

        try {
            const bytes = await capture.page.screenshot({
                fullPage: mode === 'full-page',
                type: 'png',
            });

            const buffer = Buffer.from(bytes);
            const preview = readPngDimensionsFromBuffer(buffer);
            validateCapturedPng(preview, mode, viewport);

            await writeScreenshotAtomically(
                absolutePath,
                buffer
            );

            const onDisk = await readPngDimensions(
                absolutePath
            );
            validateCapturedPng(onDisk, mode, viewport);

            artifacts.push({
                caseId: options.caseId,
                viewport: viewport.name,
                screen,
                mode,
                filename: buildScreenshotFilename(screen, mode),
                relativePath,
                width: onDisk.width,
                height: onDisk.height,
                byteLength: onDisk.byteLength,
                capturedAt: new Date().toISOString(),
            });
        } catch (error) {
            failures.push({
                viewport: viewport.name,
                screen,
                mode,
                message: formatError(error),
            });
        }
    }

    return {
        artifacts,
        failures,
    };
}

async function cleanupSession(
    sessionId: string,
    viewport: ViewportName,
    screen: ScreenshotScreen
): Promise<SessionCleanupResult> {
    try {
        await deleteSession(sessionId);
    } catch (error) {
        const stillPresent = await sessionExists(sessionId).catch(
            () => true
        );

        return {
            sessionId,
            viewport,
            screen,
            deleted: false,
            verifiedAbsent: !stillPresent,
            error: formatError(error),
        };
    }

    const stillPresent = await sessionExists(sessionId);

    return {
        sessionId,
        viewport,
        screen,
        deleted: true,
        verifiedAbsent: !stillPresent,
        ...(stillPresent
            ? { error: 'Session still exists after delete.' }
            : {}),
    };
}

type ScenarioCaptureOutcome = {
    artifacts: ScreenshotArtifact[];
    modeFailures: CaptureFailure[];
    cleanup: SessionCleanupResult;
    pageErrors: string[];
    error?: string;
};

async function captureScenarioForViewport(
    options: CaptureOptions,
    viewport: ViewportConfig,
    screen: ScreenshotScreen
): Promise<ScenarioCaptureOutcome> {
    await verifyServerAvailable();

    const scenario = getScenario(screen);
    const session = await createSession(options.caseId);
    let artifacts: ScreenshotArtifact[] = [];
    let modeFailures: CaptureFailure[] = [];
    let pageErrors: string[] = [];
    let captureError: unknown;
    let browserCleanupError: unknown;
    let cleanup: SessionCleanupResult | undefined;

    try {
        try {
            const publicCase = await getPublicCase(session.id);
            const previewUrl = buildPreviewUrl(session.id);
            let capture: CaptureBrowser | null = null;

            try {
                capture = await openCaptureBrowser(
                    options.headed,
                    viewport
                );
                pageErrors = capture.pageErrors;

                const response = await capture.page.goto(
                    previewUrl,
                    {
                        waitUntil: 'networkidle',
                    }
                );

                if (!response) {
                    throw new Error(
                        `Navigation to preview failed: no response from ${previewUrl}.`
                    );
                }

                if (!response.ok()) {
                    throw new Error(
                        `Navigation to preview failed (${response.status()}): ${previewUrl}.`
                    );
                }

                const finalUrl = new URL(capture.page.url());

                if (
                    finalUrl.origin !==
                    new URL(BASE_URL).origin
                ) {
                    throw new Error(
                        `Unexpected navigation away from local origin: ${finalUrl.href}`
                    );
                }

                const context: ScenarioContext = {
                    page: capture.page,
                    sessionId: session.id,
                    caseId: options.caseId,
                    publicCase,
                    previewUrl,
                };

                await scenario.prepare(context);

                if (capture.pageErrors.length > 0) {
                    throw new Error(
                        `Page errors before capture: ${capture.pageErrors.join('; ')}`
                    );
                }

                const modeResult = await captureModesForViewport(
                    capture,
                    options,
                    viewport,
                    screen
                );

                artifacts = modeResult.artifacts;
                modeFailures = modeResult.failures;

                if (
                    artifacts.length === 0 &&
                    modeFailures.length > 0
                ) {
                    captureError = new Error(
                        modeFailures
                            .map((failure) => failure.message)
                            .join('; ')
                    );
                }
            } catch (error) {
                captureError = error;
            } finally {
                try {
                    await closeCaptureBrowser(capture);
                } catch (error) {
                    browserCleanupError = error;
                }
            }
        } catch (error) {
            captureError ??= error;
        }
    } finally {
        cleanup = await cleanupSession(
            session.id,
            viewport.name,
            screen
        );
    }

    if (!cleanup) {
        cleanup = {
            sessionId: session.id,
            viewport: viewport.name,
            screen,
            deleted: false,
            verifiedAbsent: false,
            error: 'Session cleanup did not run after capture.',
        };
    }

    const errorParts: string[] = [];

    if (captureError && modeFailures.length === 0) {
        errorParts.push(formatError(captureError));
    }

    if (browserCleanupError) {
        errorParts.push(
            `browser cleanup also failed: ${formatError(browserCleanupError)}`
        );
    }

    if (cleanup.error) {
        errorParts.push(
            `session cleanup also failed: ${cleanup.error}`
        );
    }

    return {
        artifacts,
        modeFailures,
        cleanup,
        pageErrors,
        ...(errorParts.length > 0
            ? { error: errorParts.join(' ') }
            : {}),
    };
}

export async function runCapture(
    options: CaptureOptions
): Promise<CaptureResult> {
    const screens = resolveScreens(options.screen);
    const runId = randomUUID();
    const startedAt = new Date().toISOString();
    const viewports = resolveViewports(options.viewport);
    const artifacts: ScreenshotArtifact[] = [];
    const failures: CaptureFailure[] = [];
    const sessionCleanup: SessionCleanupResult[] = [];

    for (const viewport of viewports) {
        for (const screen of screens) {
            const result = await captureScenarioForViewport(
                options,
                viewport,
                screen
            );

            sessionCleanup.push(result.cleanup);

            if (result.pageErrors.length > 0) {
                console.warn(
                    `Page diagnostics (${viewport.name}/${screen}): ${result.pageErrors.join('; ')}`
                );
            }

            artifacts.push(...result.artifacts);
            failures.push(...result.modeFailures);

            if (result.error) {
                failures.push({
                    viewport: viewport.name,
                    screen,
                    message: result.error,
                });
            }
        }
    }

    const completedAt = new Date().toISOString();

    const manifest = buildCaptureManifest({
        runId,
        caseId: options.caseId,
        startedAt,
        completedAt,
        options,
        artifacts,
        failures,
    });

    let manifestRelativePath: string | undefined;
    let manifestWriteError: string | undefined;

    try {
        manifestRelativePath =
            await writeCaptureManifestAtomic(manifest);
    } catch (error) {
        manifestWriteError = formatError(error);
    }

    if (manifest.status === 'failed') {
        const details = failures
            .map((failure) => {
                const modeLabel = failure.mode
                    ? `/${failure.mode}`
                    : '';

                return `${failure.viewport}/${failure.screen}${modeLabel}: ${failure.message}`;
            })
            .join('\n');

        const manifestNote = manifestWriteError
            ? `\nManifest write also failed: ${manifestWriteError}`
            : manifestRelativePath
                ? `\nManifest written: ${manifestRelativePath}`
                : '';

        throw new Error(
            `Screenshot capture failed for ${options.caseId}.\n${details}${manifestNote}`
        );
    }

    if (manifestWriteError) {
        throw new Error(
            `Screenshots were preserved, but manifest write failed for ${options.caseId}: ${manifestWriteError}`
        );
    }

    return {
        manifest,
        sessionCleanup,
        ...(manifestRelativePath
            ? { manifestRelativePath }
            : {}),
    };
}

export function listConfiguredScreens(): ScreenshotScreen[] {
    return [...SCREENS];
}

export { resolveScreens } from './scenarios/registry.ts';
