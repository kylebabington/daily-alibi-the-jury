export type ViewportName =
    | 'mobile'
    | 'small-mobile'
    | 'tablet'
    | 'desktop';

export type ViewportSelection =
    | ViewportName
    | 'all';

export type CaptureMode =
    | 'full-page'
    | 'viewport'
    | 'both';

export type ScreenshotScreen =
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

export type ScreenSelection =
    | ScreenshotScreen
    | 'all'
    | 'investigation'
    | 'verdict'
    | 'results';

export type ViewportConfig = {
    name: ViewportName;
    width: number;
    height: number;
    isMobile: boolean;
    hasTouch: boolean;
    deviceScaleFactor: number;
};

export type CaptureOptions = {
    caseId: string;
    viewport: ViewportSelection;
    screen: ScreenSelection;
    mode: CaptureMode;
    headed: boolean;
};

export type ScreenshotArtifact = {
    caseId: string;
    viewport: ViewportName;
    screen: ScreenshotScreen;
    mode: Exclude<CaptureMode, 'both'>;
    filename: string;
    relativePath: string;
    width: number;
    height: number;
    byteLength: number;
    capturedAt: string;
};

export type CaptureFailure = {
    viewport: ViewportName;
    screen: ScreenshotScreen;
    mode?: Exclude<CaptureMode, 'both'>;
    message: string;
};

export type CaptureManifestStatus =
    | 'success'
    | 'partial'
    | 'failed';

export type CaptureManifest = {
    version: 1;
    runId: string;
    caseId: string;
    startedAt: string;
    completedAt: string;
    options: CaptureOptions;
    status: CaptureManifestStatus;
    artifacts: ScreenshotArtifact[];
    failures: CaptureFailure[];
};
