import {
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import ScreenshotCard from '../components/screenshots/ScreenshotCard';
import ScreenshotViewer from '../components/screenshots/ScreenshotViewer';

import { listCases } from '../services/caseService';

import {
    createCaptureJob,
    getActiveCaptureJob,
    getCaptureJob,
    getCaseCaptureManifest,
    getCaseScreenshotInventory,
    listScreenshotCaseSummaries,
} from '../services/screenshotService';

import {
    SCREEN_LABELS,
    SCREEN_OPTIONS,
    VIEWPORT_LABELS,
    countPlannedCaptures,
    type CaptureJobPublic,
    type CaptureJobRequest,
    type CaptureManifestResponse,
    type DiscoveredScreenshot,
    type ScreenshotCaptureMode,
    type ScreenshotCaseSummary,
    type ScreenshotScreenSelection,
    type ScreenshotViewport,
} from '../types/screenshots';

const selectClass =
    'w-full rounded-lg border border-admin-border ' +
    'bg-admin-background px-4 py-3 text-sm';

function isTerminalJob(
    status: CaptureJobPublic['status']
): boolean {
    return (
        status === 'success' ||
        status === 'partial' ||
        status === 'failed'
    );
}

function formatElapsed(startedAt: string, now: number): string {
    const started = Date.parse(startedAt);
    if (Number.isNaN(started)) {
        return '—';
    }

    const seconds = Math.max(
        0,
        Math.floor((now - started) / 1000)
    );
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

export default function ScreenshotStudio() {
    const cases = listCases();

    const [selectedCaseId, setSelectedCaseId] = useState(
        cases.find((item) => item.isActive)?.id ??
            cases[0]?.id ??
            ''
    );

    const [viewport, setViewport] =
        useState<ScreenshotViewport>('mobile');
    const [screen, setScreen] =
        useState<ScreenshotScreenSelection>('all');
    const [mode, setMode] =
        useState<ScreenshotCaptureMode>('full-page');

    const [filterViewport, setFilterViewport] = useState<
        'all' | Exclude<ScreenshotViewport, 'all'>
    >('all');
    const [filterScreen, setFilterScreen] = useState<
        'all' | DiscoveredScreenshot['screen']
    >('all');
    const [filterMode, setFilterMode] = useState<
        'all' | 'full-page' | 'viewport'
    >('all');

    const [summaries, setSummaries] = useState<
        ScreenshotCaseSummary[]
    >([]);
    const [screenshots, setScreenshots] = useState<
        DiscoveredScreenshot[]
    >([]);
    const [manifestStatus, setManifestStatus] = useState<
        'ok' | 'missing' | 'invalid' | 'loading'
    >('loading');
    const [manifestMessage, setManifestMessage] = useState<
        string | null
    >(null);
    const [manifest, setManifest] = useState<
        CaptureManifestResponse['manifest'] | null
    >(null);

    const [inventoryLoading, setInventoryLoading] =
        useState(false);
    const [inventoryError, setInventoryError] = useState<
        string | null
    >(null);

    const [job, setJob] = useState<CaptureJobPublic | null>(
        null
    );
    const [jobError, setJobError] = useState<string | null>(
        null
    );
    const [now, setNow] = useState(0);
    const [viewer, setViewer] =
        useState<DiscoveredScreenshot | null>(null);
    const [viewerTrigger, setViewerTrigger] =
        useState<HTMLElement | null>(null);

    const inventoryRequestId = useRef(0);
    const selectedCase = cases.find(
        (item) => item.id === selectedCaseId
    );
    const summary = summaries.find(
        (item) => item.caseId === selectedCaseId
    );

    const captureRequest: CaptureJobRequest = {
        caseId: selectedCaseId,
        viewport,
        screen,
        mode,
    };

    const plannedCaptures = countPlannedCaptures(
        captureRequest
    );

    const jobActive =
        job !== null && !isTerminalJob(job.status);

    const filteredScreenshots = useMemo(() => {
        return screenshots.filter((item) => {
            if (
                filterViewport !== 'all' &&
                item.viewport !== filterViewport
            ) {
                return false;
            }

            if (
                filterScreen !== 'all' &&
                item.screen !== filterScreen
            ) {
                return false;
            }

            if (
                filterMode !== 'all' &&
                item.mode !== filterMode
            ) {
                return false;
            }

            return true;
        });
    }, [
        screenshots,
        filterViewport,
        filterScreen,
        filterMode,
    ]);

    async function refreshInventory(
        caseId: string
    ): Promise<void> {
        const requestId = ++inventoryRequestId.current;
        setInventoryLoading(true);
        setInventoryError(null);

        try {
            const [caseSummaries, inventory] =
                await Promise.all([
                    listScreenshotCaseSummaries(),
                    getCaseScreenshotInventory(caseId),
                ]);

            if (requestId !== inventoryRequestId.current) {
                return;
            }

            setSummaries(caseSummaries.cases);
            setScreenshots(inventory.screenshots);
            setManifestStatus(inventory.manifestStatus);
            setManifestMessage(
                inventory.manifestMessage ?? null
            );

            if (inventory.manifestStatus === 'ok') {
                try {
                    const response =
                        await getCaseCaptureManifest(caseId);

                    if (
                        requestId !==
                        inventoryRequestId.current
                    ) {
                        return;
                    }

                    setManifest(response.manifest);
                } catch {
                    if (
                        requestId !==
                        inventoryRequestId.current
                    ) {
                        return;
                    }

                    setManifest(null);
                }
            } else {
                setManifest(null);
            }
        } catch (error) {
            if (requestId !== inventoryRequestId.current) {
                return;
            }

            setInventoryError(
                error instanceof Error
                    ? error.message
                    : 'Unable to load screenshot inventory.'
            );
            setScreenshots([]);
            setManifest(null);
            setManifestStatus('missing');
        } finally {
            if (requestId === inventoryRequestId.current) {
                setInventoryLoading(false);
            }
        }
    }

    useEffect(() => {
        const handle = window.setTimeout(() => {
            void refreshInventory(selectedCaseId);
        }, 0);

        return () => {
            window.clearTimeout(handle);
        };
    }, [selectedCaseId]);

    useEffect(() => {
        let cancelled = false;

        const handle = window.setTimeout(() => {
            void (async () => {
                try {
                    const response = await getActiveCaptureJob();

                    if (!cancelled && response.job) {
                        setJob(response.job);
                    }
                } catch {
                    // Active-job rediscovery is best-effort.
                }
            })();
        }, 0);

        return () => {
            cancelled = true;
            window.clearTimeout(handle);
        };
    }, []);

    const activeJobId =
        job && !isTerminalJob(job.status) ? job.id : null;
    const activeJobStartedAt =
        job && !isTerminalJob(job.status)
            ? job.startedAt
            : null;

    useEffect(() => {
        if (!activeJobId || !activeJobStartedAt) {
            return;
        }

        let cancelled = false;

        const elapsedTimer = window.setInterval(() => {
            setNow(Date.now());
        }, 1000);

        const pollTimer = window.setInterval(() => {
            void (async () => {
                try {
                    const response = await getCaptureJob(
                        activeJobId
                    );

                    if (cancelled) {
                        return;
                    }

                    setJob(response.job);

                    if (isTerminalJob(response.job.status)) {
                        await refreshInventory(
                            response.job.options.caseId
                        );
                    }
                } catch (error) {
                    if (cancelled) {
                        return;
                    }

                    setJobError(
                        error instanceof Error
                            ? error.message
                            : 'Unable to poll capture job.'
                    );
                }
            })();
        }, 1000);

        return () => {
            cancelled = true;
            window.clearInterval(elapsedTimer);
            window.clearInterval(pollTimer);
        };
    }, [activeJobId, activeJobStartedAt]);

    async function handleGenerate(): Promise<void> {
        if (!selectedCaseId || jobActive) {
            return;
        }

        setJobError(null);

        try {
            const response = await createCaptureJob(
                captureRequest
            );
            setJob(response.job);
            setNow(0);
            window.setTimeout(() => {
                setNow(Date.now());
            }, 0);
        } catch (error) {
            setJobError(
                error instanceof Error
                    ? error.message
                    : 'Unable to start capture job.'
            );
        }
    }

    function caseBadge(
        caseId: string
    ): string {
        const item = summaries.find(
            (entry) => entry.caseId === caseId
        );

        if (!item || item.screenshotCount === 0) {
            return 'No screenshots';
        }

        if (!item.hasManifest) {
            return `${item.screenshotCount} screenshots · no latest-run manifest`;
        }

        return `${item.screenshotCount} screenshots · has manifest`;
    }

    return (
        <div className="space-y-6">
            <section className="rounded-xl border border-admin-border bg-admin-surface p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h2 className="text-xl font-semibold">
                            Screenshot Studio
                        </h2>

                        <p className="mt-2 max-w-2xl text-sm text-admin-muted">
                            Capture and review local game
                            screenshots using the existing
                            Playwright screenshot engine.
                        </p>
                    </div>

                    <span className="rounded-full border border-admin-success/20 bg-admin-success/10 px-3 py-1 text-xs text-admin-success">
                        Local development
                    </span>
                </div>

                <div className="mt-6 grid gap-4 lg:grid-cols-2">
                    <div>
                        <label
                            htmlFor="screenshot-case"
                            className="mb-2 block text-sm font-medium"
                        >
                            Case
                        </label>

                        <select
                            id="screenshot-case"
                            className={selectClass}
                            value={selectedCaseId}
                            disabled={jobActive}
                            onChange={(event) => {
                                setSelectedCaseId(
                                    event.target.value
                                );
                            }}
                        >
                            {cases.map((item) => (
                                <option
                                    key={item.id}
                                    value={item.id}
                                >
                                    Case{' '}
                                    {String(
                                        item.number
                                    ).padStart(3, '0')}
                                    {' — '}
                                    {item.title}
                                    {item.isActive
                                        ? ' (Active)'
                                        : ''}
                                    {' · '}
                                    {caseBadge(item.id)}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label
                            htmlFor="screenshot-viewport"
                            className="mb-2 block text-sm font-medium"
                        >
                            Viewport
                        </label>

                        <select
                            id="screenshot-viewport"
                            className={selectClass}
                            value={viewport}
                            disabled={jobActive}
                            onChange={(event) => {
                                setViewport(
                                    event.target
                                        .value as ScreenshotViewport
                                );
                            }}
                        >
                            <option value="mobile">
                                {VIEWPORT_LABELS.mobile}
                            </option>
                            <option value="small-mobile">
                                {VIEWPORT_LABELS['small-mobile']}
                            </option>
                            <option value="tablet">
                                {VIEWPORT_LABELS.tablet}
                            </option>
                            <option value="desktop">
                                {VIEWPORT_LABELS.desktop}
                            </option>
                            <option value="all">
                                All standard (mobile, tablet,
                                desktop)
                            </option>
                        </select>
                    </div>

                    <div>
                        <label
                            htmlFor="screenshot-screen"
                            className="mb-2 block text-sm font-medium"
                        >
                            Scenario
                        </label>

                        <select
                            id="screenshot-screen"
                            className={selectClass}
                            value={screen}
                            disabled={jobActive}
                            onChange={(event) => {
                                setScreen(
                                    event.target
                                        .value as ScreenshotScreenSelection
                                );
                            }}
                        >
                            {SCREEN_OPTIONS.map((option) => (
                                <option
                                    key={option.value}
                                    value={option.value}
                                >
                                    {option.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label
                            htmlFor="screenshot-mode"
                            className="mb-2 block text-sm font-medium"
                        >
                            Capture mode
                        </label>

                        <select
                            id="screenshot-mode"
                            className={selectClass}
                            value={mode}
                            disabled={jobActive}
                            onChange={(event) => {
                                setMode(
                                    event.target
                                        .value as ScreenshotCaptureMode
                                );
                            }}
                        >
                            <option value="full-page">
                                Full page
                            </option>
                            <option value="viewport">
                                Viewport
                            </option>
                            <option value="both">Both</option>
                        </select>
                    </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        className="rounded-lg bg-admin-accent px-5 py-2.5 text-sm font-bold text-admin-background transition-colors hover:bg-admin-accent-hover disabled:opacity-40"
                        disabled={
                            !selectedCaseId || jobActive
                        }
                        onClick={() => {
                            void handleGenerate();
                        }}
                    >
                        {jobActive
                            ? 'Capture in progress...'
                            : 'Generate Screenshots'}
                    </button>

                    <span className="text-sm text-admin-muted">
                        Expected maximum:{' '}
                        {plannedCaptures} image
                        {plannedCaptures === 1 ? '' : 's'}
                    </span>
                </div>

                {jobError && (
                    <div className="mt-4 rounded-lg border border-admin-danger/20 bg-admin-danger/10 p-3 text-sm text-admin-danger">
                        {jobError}
                    </div>
                )}
            </section>

            <section className="rounded-xl border border-admin-border bg-admin-surface p-6">
                <h3 className="text-lg font-semibold">
                    Capture job status
                </h3>

                {!job ? (
                    <p className="mt-3 text-sm text-admin-muted">
                        No capture job is active. Configure
                        options above and generate screenshots.
                    </p>
                ) : (
                    <div className="mt-4 space-y-3 text-sm">
                        <div className="flex flex-wrap gap-2">
                            <span
                                className={
                                    job.status === 'success'
                                        ? 'rounded-full border border-admin-success/20 bg-admin-success/10 px-3 py-1 text-xs text-admin-success'
                                        : job.status ===
                                            'partial'
                                          ? 'rounded-full border border-admin-warning/20 bg-admin-warning/10 px-3 py-1 text-xs text-admin-warning'
                                          : job.status ===
                                              'failed'
                                            ? 'rounded-full border border-admin-danger/20 bg-admin-danger/10 px-3 py-1 text-xs text-admin-danger'
                                            : 'rounded-full border border-admin-accent/20 bg-admin-accent/10 px-3 py-1 text-xs text-admin-accent'
                                }
                            >
                                {job.status}
                            </span>

                            {jobActive && (
                                <span className="rounded-full border border-admin-border px-3 py-1 text-xs text-admin-muted">
                                    Elapsed{' '}
                                    {formatElapsed(
                                        job.startedAt,
                                        now
                                    )}
                                </span>
                            )}
                        </div>

                        <p>
                            Case {job.options.caseId} ·{' '}
                            {job.options.viewport} ·{' '}
                            {job.options.screen} ·{' '}
                            {job.options.mode}
                        </p>

                        <p className="text-admin-muted">
                            Planned captures:{' '}
                            {job.plannedCaptures}
                        </p>

                        {jobActive && (
                            <div
                                className="h-2 overflow-hidden rounded-full bg-admin-elevated"
                                aria-label="Capture running"
                            >
                                <div className="h-full w-1/3 animate-pulse rounded-full bg-admin-accent/70" />
                            </div>
                        )}

                        <p>{job.message}</p>

                        {job.manifestAssociation !==
                            'associated' &&
                            isTerminalJob(job.status) && (
                                <p className="text-xs text-admin-warning">
                                    Manifest association:{' '}
                                    {job.manifestAssociation}
                                </p>
                            )}
                    </div>
                )}
            </section>

            <section className="rounded-xl border border-admin-border bg-admin-surface p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h3 className="text-lg font-semibold">
                            Screenshot inventory
                        </h3>

                        <p className="mt-2 text-sm text-admin-muted">
                            {selectedCase
                                ? `Case ${String(selectedCase.number).padStart(3, '0')} — ${selectedCase.title}`
                                : selectedCaseId}
                            {' · '}
                            {summary
                                ? `${summary.screenshotCount} discovered`
                                : `${screenshots.length} discovered`}
                            {manifestStatus === 'missing'
                                ? ' · no latest-run manifest'
                                : manifestStatus === 'invalid'
                                  ? ' · invalid latest-run manifest'
                                  : ''}
                        </p>
                    </div>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-3">
                    <div>
                        <label
                            htmlFor="filter-viewport"
                            className="mb-2 block text-xs text-admin-muted"
                        >
                            Filter viewport
                        </label>
                        <select
                            id="filter-viewport"
                            className={selectClass}
                            value={filterViewport}
                            onChange={(event) => {
                                setFilterViewport(
                                    event.target.value as
                                        | 'all'
                                        | Exclude<
                                              ScreenshotViewport,
                                              'all'
                                          >
                                );
                            }}
                        >
                            <option value="all">All</option>
                            <option value="mobile">
                                Mobile
                            </option>
                            <option value="small-mobile">
                                Small mobile
                            </option>
                            <option value="tablet">
                                Tablet
                            </option>
                            <option value="desktop">
                                Desktop
                            </option>
                        </select>
                    </div>

                    <div>
                        <label
                            htmlFor="filter-screen"
                            className="mb-2 block text-xs text-admin-muted"
                        >
                            Filter scenario
                        </label>
                        <select
                            id="filter-screen"
                            className={selectClass}
                            value={filterScreen}
                            onChange={(event) => {
                                setFilterScreen(
                                    event.target.value as
                                        | 'all'
                                        | DiscoveredScreenshot['screen']
                                );
                            }}
                        >
                            <option value="all">All</option>
                            {Object.entries(SCREEN_LABELS).map(
                                ([value, label]) => (
                                    <option
                                        key={value}
                                        value={value}
                                    >
                                        {label}
                                    </option>
                                )
                            )}
                        </select>
                    </div>

                    <div>
                        <label
                            htmlFor="filter-mode"
                            className="mb-2 block text-xs text-admin-muted"
                        >
                            Filter mode
                        </label>
                        <select
                            id="filter-mode"
                            className={selectClass}
                            value={filterMode}
                            onChange={(event) => {
                                setFilterMode(
                                    event.target.value as
                                        | 'all'
                                        | 'full-page'
                                        | 'viewport'
                                );
                            }}
                        >
                            <option value="all">All</option>
                            <option value="full-page">
                                Full page
                            </option>
                            <option value="viewport">
                                Viewport
                            </option>
                        </select>
                    </div>
                </div>

                {inventoryLoading ? (
                    <p className="mt-6 text-sm text-admin-muted">
                        Loading screenshots…
                    </p>
                ) : inventoryError ? (
                    <div className="mt-6 rounded-lg border border-admin-danger/20 bg-admin-danger/10 p-4 text-sm text-admin-danger">
                        {inventoryError}
                    </div>
                ) : filteredScreenshots.length === 0 ? (
                    <div className="mt-6 rounded-lg border border-dashed border-admin-border bg-admin-background p-8 text-center text-sm text-admin-muted">
                        No screenshots match the current filters
                        for this case.
                    </div>
                ) : (
                    <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {filteredScreenshots.map((item) => (
                            <ScreenshotCard
                                key={`${item.viewport}-${item.filename}`}
                                screenshot={item}
                                onOpen={(
                                    screenshot,
                                    trigger
                                ) => {
                                    setViewerTrigger(trigger);
                                    setViewer(screenshot);
                                }}
                            />
                        ))}
                    </div>
                )}
            </section>

            <section className="rounded-xl border border-admin-border bg-admin-surface p-6">
                <h3 className="text-lg font-semibold">
                    Latest Capture
                </h3>

                <p className="mt-2 text-sm text-admin-muted">
                    Describes only the latest capture
                    invocation for this case. The gallery above
                    may include older screenshots from previous
                    runs.
                </p>

                {manifestStatus === 'loading' ? (
                    <p className="mt-4 text-sm text-admin-muted">
                        Loading latest capture…
                    </p>
                ) : manifestStatus === 'missing' ? (
                    <p className="mt-4 text-sm text-admin-muted">
                        No latest-run manifest is available for
                        this case.
                    </p>
                ) : manifestStatus === 'invalid' ? (
                    <p className="mt-4 text-sm text-admin-warning">
                        {manifestMessage ??
                            'The latest-run manifest is malformed.'}
                    </p>
                ) : manifest ? (
                    <div className="mt-4 space-y-3 text-sm">
                        <div className="flex flex-wrap gap-2">
                            <span className="rounded-full border border-admin-border px-3 py-1 text-xs">
                                {manifest.status}
                            </span>
                            <span className="rounded-full border border-admin-border px-3 py-1 text-xs text-admin-muted">
                                run {manifest.runId.slice(0, 8)}
                                …
                            </span>
                        </div>

                        <p>
                            {new Date(
                                manifest.startedAt
                            ).toLocaleString()}
                            {' → '}
                            {new Date(
                                manifest.completedAt
                            ).toLocaleString()}
                        </p>

                        <p className="text-admin-muted">
                            Options: {manifest.options.viewport}{' '}
                            · {manifest.options.screen} ·{' '}
                            {manifest.options.mode}
                        </p>

                        <p>
                            Artifacts:{' '}
                            {manifest.artifacts.length}
                            {' · '}
                            Failures: {manifest.failures.length}
                        </p>

                        {manifest.failures.length > 0 && (
                            <ul className="space-y-1 text-admin-danger">
                                {manifest.failures.map(
                                    (failure) => (
                                        <li
                                            key={`${failure.viewport}-${failure.screen}-${failure.mode ?? 'any'}-${failure.message}`}
                                        >
                                            {failure.viewport}/
                                            {failure.screen}
                                            {failure.mode
                                                ? `/${failure.mode}`
                                                : ''}
                                            : {failure.message}
                                        </li>
                                    )
                                )}
                            </ul>
                        )}
                    </div>
                ) : (
                    <p className="mt-4 text-sm text-admin-muted">
                        Latest capture details are unavailable.
                    </p>
                )}
            </section>

            {viewer && (
                <ScreenshotViewer
                    screenshot={viewer}
                    returnFocusTo={viewerTrigger}
                    onClose={() => {
                        setViewer(null);
                        setViewerTrigger(null);
                    }}
                />
            )}
        </div>
    );
}
