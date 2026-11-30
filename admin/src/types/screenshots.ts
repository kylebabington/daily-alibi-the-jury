export type ScreenshotViewport =
    | 'mobile'
    | 'small-mobile'
    | 'tablet'
    | 'desktop'
    | 'all';

export type ScreenshotScreenSelection =
    | 'all'
    | 'investigation'
    | 'verdict'
    | 'results'
    | 'introduction'
    | 'evidence'
    | 'evidence-expanded'
    | 'suspects'
    | 'suspect-expanded'
    | 'notebook-empty'
    | 'notebook-populated'
    | 'verdict-empty'
    | 'verdict-completed'
    | 'results-perfect'
    | 'results-partial'
    | 'results-incorrect';

export type ScreenshotCaptureMode =
    | 'full-page'
    | 'viewport'
    | 'both';

export type CaptureJobRequest = {
    caseId: string;
    viewport: ScreenshotViewport;
    screen: ScreenshotScreenSelection;
    mode: ScreenshotCaptureMode;
};

export type DiscoveredScreenshot = {
    caseId: string;
    viewport: Exclude<ScreenshotViewport, 'all'>;
    screen: Exclude<
        ScreenshotScreenSelection,
        'all' | 'investigation' | 'verdict' | 'results'
    >;
    mode: 'full-page' | 'viewport';
    filename: string;
    relativePath: string;
    width: number;
    height: number;
    byteLength: number;
    modifiedAt: string;
    capturedAt: string;
    timestampSource: 'manifest' | 'mtime';
    runId?: string;
};

export type ScreenshotCaseSummary = {
    caseId: string;
    screenshotCount: number;
    hasManifest: boolean;
};

export type CaseScreenshotInventoryResponse = {
    type: 'screenshot-case';
    caseId: string;
    screenshots: DiscoveredScreenshot[];
    manifestStatus: 'ok' | 'missing' | 'invalid';
    manifestMessage?: string;
};

export type CaptureManifestResponse = {
    type: 'screenshot-manifest';
    manifest: {
        version: 1;
        runId: string;
        caseId: string;
        startedAt: string;
        completedAt: string;
        options: CaptureJobRequest & { headed: boolean };
        status: 'success' | 'partial' | 'failed';
        artifacts: Array<{
            filename: string;
            viewport: string;
            screen: string;
            mode: string;
            width: number;
            height: number;
            byteLength: number;
        }>;
        failures: Array<{
            viewport: string;
            screen: string;
            mode?: string;
            message: string;
        }>;
    };
};

export type CaptureJobPublic = {
    id: string;
    status:
        | 'queued'
        | 'running'
        | 'success'
        | 'partial'
        | 'failed';
    options: CaptureJobRequest;
    plannedCaptures: number;
    startedAt: string;
    completedAt?: string;
    exitCode?: number | null;
    signal?: string | null;
    message: string;
    manifestAssociation:
        | 'associated'
        | 'missing'
        | 'stale'
        | 'mismatched'
        | 'unavailable';
    manifestSummary?: {
        runId: string;
        status: 'success' | 'partial' | 'failed';
        artifactCount: number;
        failureCount: number;
        failures: Array<{
            viewport: string;
            screen: string;
            mode?: string;
            message: string;
        }>;
        startedAt: string;
        completedAt: string;
    };
};

export const VIEWPORT_LABELS: Record<
    Exclude<ScreenshotViewport, 'all'>,
    string
> = {
    mobile: 'Mobile (390×844)',
    'small-mobile': 'Small mobile (320×568)',
    tablet: 'Tablet (768×1024)',
    desktop: 'Desktop (1440×900)',
};

export const SCREEN_LABELS: Record<
    Exclude<
        ScreenshotScreenSelection,
        'all' | 'investigation' | 'verdict' | 'results'
    >,
    string
> = {
    introduction: 'Introduction',
    evidence: 'Evidence',
    'evidence-expanded': 'Evidence expanded',
    suspects: 'Suspects',
    'suspect-expanded': 'Suspect expanded',
    'notebook-empty': 'Notebook empty',
    'notebook-populated': 'Notebook populated',
    'verdict-empty': 'Verdict empty',
    'verdict-completed': 'Verdict completed',
    'results-perfect': 'Results — Perfect Verdict',
    'results-partial': 'Results — Correct Suspect',
    'results-incorrect': 'Results — Incorrect Verdict',
};

export const SCREEN_OPTIONS: Array<{
    value: ScreenshotScreenSelection;
    label: string;
}> = [
    { value: 'all', label: 'All twelve scenarios' },
    { value: 'introduction', label: 'Introduction' },
    { value: 'investigation', label: 'Investigation group' },
    { value: 'verdict', label: 'Verdict group' },
    { value: 'results', label: 'Results group' },
    { value: 'evidence', label: 'Evidence' },
    { value: 'evidence-expanded', label: 'Evidence expanded' },
    { value: 'suspects', label: 'Suspects' },
    { value: 'suspect-expanded', label: 'Suspect expanded' },
    { value: 'notebook-empty', label: 'Notebook empty' },
    {
        value: 'notebook-populated',
        label: 'Notebook populated',
    },
    { value: 'verdict-empty', label: 'Verdict empty' },
    {
        value: 'verdict-completed',
        label: 'Verdict completed',
    },
    {
        value: 'results-perfect',
        label: 'Results — Perfect Verdict',
    },
    {
        value: 'results-partial',
        label: 'Results — Correct Suspect',
    },
    {
        value: 'results-incorrect',
        label: 'Results — Incorrect Verdict',
    },
];

const SCREEN_COUNTS: Record<
    ScreenshotScreenSelection,
    number
> = {
    all: 12,
    investigation: 6,
    verdict: 2,
    results: 3,
    introduction: 1,
    evidence: 1,
    'evidence-expanded': 1,
    suspects: 1,
    'suspect-expanded': 1,
    'notebook-empty': 1,
    'notebook-populated': 1,
    'verdict-empty': 1,
    'verdict-completed': 1,
    'results-perfect': 1,
    'results-partial': 1,
    'results-incorrect': 1,
};

export function countPlannedCaptures(
    options: CaptureJobRequest
): number {
    const viewports =
        options.viewport === 'all' ? 3 : 1;
    const screens = SCREEN_COUNTS[options.screen] ?? 1;
    const modes = options.mode === 'both' ? 2 : 1;
    return viewports * screens * modes;
}

export function formatBytes(byteLength: number): string {
    if (byteLength < 1024) {
        return `${byteLength} B`;
    }

    if (byteLength < 1024 * 1024) {
        return `${(byteLength / 1024).toFixed(1)} KB`;
    }

    return `${(byteLength / (1024 * 1024)).toFixed(1)} MB`;
}
