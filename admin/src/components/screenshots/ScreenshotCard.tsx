import {
    SCREEN_LABELS,
    VIEWPORT_LABELS,
    formatBytes,
    type DiscoveredScreenshot,
} from '../../types/screenshots';

import { getScreenshotImageUrl } from '../../services/screenshotService';

type ScreenshotCardProps = {
    screenshot: DiscoveredScreenshot;
    onOpen: (
        screenshot: DiscoveredScreenshot,
        trigger: HTMLElement
    ) => void;
};

export default function ScreenshotCard({
    screenshot,
    onOpen,
}: ScreenshotCardProps) {
    const imageUrl = getScreenshotImageUrl(
        screenshot.caseId,
        screenshot.viewport,
        screenshot.filename
    );

    const scenarioLabel =
        SCREEN_LABELS[screenshot.screen] ?? screenshot.screen;

    const viewportLabel =
        VIEWPORT_LABELS[screenshot.viewport] ??
        screenshot.viewport;

    const timestampLabel =
        screenshot.timestampSource === 'manifest'
            ? `Captured ${new Date(screenshot.capturedAt).toLocaleString()}`
            : `Modified ${new Date(screenshot.modifiedAt).toLocaleString()}`;

    return (
        <button
            type="button"
            onClick={(event) => {
                onOpen(screenshot, event.currentTarget);
            }}
            className="
                group w-full overflow-hidden rounded-xl
                border border-admin-border bg-admin-background
                text-left transition-colors
                hover:border-admin-accent/50
            "
        >
            <div className="flex h-44 items-start justify-center overflow-hidden bg-admin-elevated/40 p-3">
                <img
                    src={imageUrl}
                    alt={scenarioLabel}
                    loading="lazy"
                    className="
                        max-h-full max-w-full object-contain
                        shadow-sm transition-transform
                        group-hover:scale-[1.01]
                    "
                />
            </div>

            <div className="space-y-2 border-t border-admin-border p-4">
                <div className="font-medium">
                    {scenarioLabel}
                </div>

                <div className="text-xs text-admin-muted">
                    {viewportLabel}
                    {' · '}
                    {screenshot.mode === 'full-page'
                        ? 'Full page'
                        : 'Viewport'}
                </div>

                <div className="text-xs text-admin-muted">
                    {screenshot.width}×{screenshot.height}
                    {' · '}
                    {formatBytes(screenshot.byteLength)}
                </div>

                <div className="text-[11px] text-admin-muted">
                    {timestampLabel}
                    {screenshot.timestampSource === 'manifest'
                        ? ' · verified capture'
                        : ' · filesystem mtime'}
                </div>
            </div>
        </button>
    );
}
