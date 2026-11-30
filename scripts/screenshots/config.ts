import type {
    CaptureOptions,
    ScreenshotScreen,
    ViewportConfig,
    ViewportName,
    ViewportSelection,
} from './types.ts';

export const BASE_URL =
    'http://127.0.0.1:5174';

export const ARTIFACT_DIRECTORY =
    'artifacts/screenshots';

export const NAVIGATION_TIMEOUT = 30_000;

export const ACTION_TIMEOUT = 10_000;

export const AUTOSAVE_TIMEOUT = 10_000;

export const PROGRESS_POLL_INTERVAL_MS = 250;

export const VIEWPORTS: Record<
    ViewportName,
    ViewportConfig
> = {
    mobile: {
        name: 'mobile',
        width: 390,
        height: 844,
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
    },

    'small-mobile': {
        name: 'small-mobile',
        width: 320,
        height: 568,
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
    },

    tablet: {
        name: 'tablet',
        width: 768,
        height: 1024,
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
    },

    desktop: {
        name: 'desktop',
        width: 1440,
        height: 900,
        isMobile: false,
        hasTouch: false,
        deviceScaleFactor: 1,
    },
};

export const STANDARD_VIEWPORTS: ViewportName[] = [
    'mobile',
    'tablet',
    'desktop',
];

export const SCREENS: ScreenshotScreen[] = [
    'introduction',
    'evidence',
    'evidence-expanded',
    'suspects',
    'suspect-expanded',
    'notebook-empty',
    'notebook-populated',
    'verdict-empty',
    'verdict-completed',
    'results-perfect',
    'results-partial',
    'results-incorrect',
];

export const SCREEN_FILENAMES: Record<
    ScreenshotScreen,
    string
> = {
    introduction: '01-introduction',
    evidence: '02-evidence',
    'evidence-expanded': '03-evidence-expanded',
    suspects: '04-suspects',
    'suspect-expanded': '05-suspect-expanded',
    'notebook-empty': '06-notebook-empty',
    'notebook-populated': '07-notebook-populated',
    'verdict-empty': '08-verdict-empty',
    'verdict-completed': '09-verdict-completed',
    'results-perfect': '10-results-perfect',
    'results-partial': '11-results-partial',
    'results-incorrect': '12-results-incorrect',
};

export const DEFAULT_OPTIONS: CaptureOptions = {
    caseId: 'case-004',
    viewport: 'mobile',
    screen: 'all',
    mode: 'full-page',
    headed: false,
};

export function resolveViewports(
    selection: ViewportSelection
): ViewportConfig[] {
    if (selection === 'all') {
        return STANDARD_VIEWPORTS.map(
            (name) => VIEWPORTS[name]
        );
    }

    return [VIEWPORTS[selection]];
}

/**
 * Screenshot Studio desktop is 1440x900.
 * Playtest Lab desktop remains 1280x800 — intentional
 * difference; shared viewport config is out of scope.
 */
export function buildScreenshotDirectory(
    caseId: string,
    viewport: ViewportName
): string {
    return `${ARTIFACT_DIRECTORY}/${caseId}/${viewport}`;
}

export function buildScreenshotFilename(
    screen: ScreenshotScreen,
    mode: 'full-page' | 'viewport'
): string {
    const base = SCREEN_FILENAMES[screen];

    return mode === 'viewport'
        ? `${base}-viewport.png`
        : `${base}.png`;
}

export function buildScreenshotPath(
    caseId: string,
    viewport: ViewportName,
    screen: ScreenshotScreen,
    mode: 'full-page' | 'viewport'
): string {
    return `${buildScreenshotDirectory(caseId, viewport)}/${buildScreenshotFilename(screen, mode)}`;
}