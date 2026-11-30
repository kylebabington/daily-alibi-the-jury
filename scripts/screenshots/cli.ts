import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import {
    assertSupportedCaptureOptions,
    runCapture,
} from './capture.ts';

import {
    BASE_URL,
    DEFAULT_OPTIONS,
    SCREENS,
    VIEWPORTS,
    resolveViewports,
} from './config.ts';

import {
    IMPLEMENTED_SCREENS,
    INVESTIGATION_SCREENS,
    RESULTS_SCREENS,
    VERDICT_SCREENS,
} from './scenarios/registry.ts';

import type {
    CaptureMode,
    CaptureOptions,
    ScreenSelection,
    ScreenshotScreen,
    ViewportSelection,
} from './types.ts';

export function parseCaptureOptions(
    args: string[]
): CaptureOptions {
    const { values } = parseArgs({
        args,

        options: {
            case: {
                type: 'string',
            },

            viewport: {
                type: 'string',
            },

            screen: {
                type: 'string',
            },

            mode: {
                type: 'string',
            },

            headed: {
                type: 'boolean',
            },
        },

        strict: true,
        allowPositionals: false,
    });

    const caseId =
        values.case ?? DEFAULT_OPTIONS.caseId;

    const viewport =
        values.viewport ?? DEFAULT_OPTIONS.viewport;

    const screen =
        values.screen ?? DEFAULT_OPTIONS.screen;

    const mode =
        values.mode ?? DEFAULT_OPTIONS.mode;

    if (!/^case-\d{3}$/.test(caseId)) {
        throw new Error(
            `Invalid case ID: ${caseId}`
        );
    }

    if (
        viewport !== 'all' &&
        !Object.hasOwn(VIEWPORTS, viewport)
    ) {
        throw new Error(
            `Invalid viewport: ${viewport}`
        );
    }

    if (
        screen !== 'all' &&
        screen !== 'investigation' &&
        screen !== 'verdict' &&
        screen !== 'results' &&
        !SCREENS.includes(
            screen as ScreenshotScreen
        )
    ) {
        throw new Error(
            `Invalid screen: ${screen}`
        );
    }

    if (
        mode !== 'full-page' &&
        mode !== 'viewport' &&
        mode !== 'both'
    ) {
        throw new Error(
            `Invalid capture mode: ${mode}`
        );
    }

    return {
        caseId,
        viewport: viewport as ViewportSelection,
        screen: screen as ScreenSelection,
        mode: mode as CaptureMode,
        headed:
            values.headed ?? DEFAULT_OPTIONS.headed,
    };
}

function plannedScreens(
    selection: ScreenSelection
): string[] {
    if (selection === 'all') {
        return IMPLEMENTED_SCREENS;
    }

    if (selection === 'investigation') {
        return INVESTIGATION_SCREENS;
    }

    if (selection === 'verdict') {
        return VERDICT_SCREENS;
    }

    if (selection === 'results') {
        return RESULTS_SCREENS;
    }

    return [selection];
}

function printCapturePlan(
    options: CaptureOptions
): void {
    const viewports = resolveViewports(
        options.viewport
    );

    const screens = plannedScreens(options.screen);

    const capturesPerScreen =
        options.mode === 'both' ? 2 : 1;

    console.log('');
    console.log('DAILY ALIBI — SCREENSHOT STUDIO');
    console.log('================================');
    console.log('');

    console.log(`Case:       ${options.caseId}`);
    console.log(`Server:     ${BASE_URL}`);
    console.log(`Mode:       ${options.mode}`);
    console.log(`Headed:     ${options.headed}`);
    console.log('');

    console.log('Viewports:');

    for (const viewport of viewports) {
        console.log(
            `  ${viewport.name}: ` +
            `${viewport.width}x${viewport.height}`
        );
    }

    console.log('');
    console.log('Screens:');

    for (const screen of screens) {
        console.log(`  - ${screen}`);
    }

    console.log('');

    console.log(
        `Planned captures: ${viewports.length *
        screens.length *
        capturesPerScreen
        }`
    );

    console.log('');
}

function printCaptureResult(
    result: Awaited<ReturnType<typeof runCapture>>
): void {
    const { manifest, sessionCleanup, manifestRelativePath } =
        result;

    console.log(`Run ID:     ${manifest.runId}`);
    console.log(`Status:     ${manifest.status}`);

    if (manifestRelativePath) {
        console.log(`Manifest:   ${manifestRelativePath}`);
    }

    console.log('');
    console.log('Artifacts:');

    if (manifest.artifacts.length === 0) {
        console.log('  (none)');
    } else {
        for (const artifact of manifest.artifacts) {
            console.log(
                `  ${artifact.relativePath} ` +
                `(${artifact.width}x${artifact.height}, ${artifact.byteLength} bytes)`
            );
        }
    }

    console.log('');
    console.log('Session cleanup:');

    for (const cleanup of sessionCleanup) {
        const status = cleanup.verifiedAbsent
            ? 'deleted and verified absent'
            : 'NOT verified absent';

        console.log(
            `  ${cleanup.viewport}/${cleanup.screen}: ${cleanup.sessionId} — ${status}`
        );

        if (cleanup.error) {
            console.log(`    cleanup error: ${cleanup.error}`);
        }
    }

    if (manifest.failures.length > 0) {
        console.log('');
        console.log('Failures:');

        for (const failure of manifest.failures) {
            const modeLabel = failure.mode
                ? `/${failure.mode}`
                : '';

            console.log(
                `  ${failure.viewport}/${failure.screen}${modeLabel}: ${failure.message}`
            );
        }
    }

    console.log('');
}

export async function executeCaptureCli(
    args: string[]
): Promise<void> {
    const options = parseCaptureOptions(args);

    printCapturePlan(options);
    assertSupportedCaptureOptions(options);

    const result = await runCapture(options);
    printCaptureResult(result);

    if (
        result.manifest.status !== 'success' ||
        result.manifest.failures.length > 0
    ) {
        process.exitCode = 1;
        console.log('Capture finished with failures.');
        console.log('');
        return;
    }

    console.log('Capture complete.');
    console.log('');
}

function isDirectCliExecution(): boolean {
    const entry = process.argv[1];

    if (!entry) {
        return false;
    }

    return import.meta.url === pathToFileURL(entry).href;
}

async function main(): Promise<void> {
    try {
        await executeCaptureCli(process.argv.slice(2));
    } catch (error) {
        console.error(
            error instanceof Error
                ? error.message
                : String(error)
        );

        process.exitCode = 1;
    }
}

if (isDirectCliExecution()) {
    void main();
}
