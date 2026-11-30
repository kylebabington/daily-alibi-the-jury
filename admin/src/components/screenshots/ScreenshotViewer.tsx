import {
    useEffect,
    useId,
    useRef,
} from 'react';

import {
    SCREEN_LABELS,
    VIEWPORT_LABELS,
    formatBytes,
    type DiscoveredScreenshot,
} from '../../types/screenshots';

import { getScreenshotImageUrl } from '../../services/screenshotService';

type ScreenshotViewerProps = {
    screenshot: DiscoveredScreenshot;
    onClose: () => void;
    returnFocusTo?: HTMLElement | null;
};

export default function ScreenshotViewer({
    screenshot,
    onClose,
    returnFocusTo = null,
}: ScreenshotViewerProps) {
    const titleId = useId();
    const closeRef = useRef<HTMLButtonElement>(null);

    const imageUrl = getScreenshotImageUrl(
        screenshot.caseId,
        screenshot.viewport,
        screenshot.filename
    );

    const scenarioLabel =
        SCREEN_LABELS[screenshot.screen] ?? screenshot.screen;

    useEffect(() => {
        closeRef.current?.focus();

        function onKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                onClose();
            }
        }

        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            returnFocusTo?.focus();
        };
    }, [onClose, returnFocusTo]);

    return (
        <div
            className="
                fixed inset-0 z-50 flex items-center
                justify-center bg-black/70 p-4
            "
            role="presentation"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="
                    flex max-h-[90vh] w-full max-w-5xl
                    flex-col overflow-hidden rounded-xl
                    border border-admin-border bg-admin-surface
                "
                onClick={(event) => {
                    event.stopPropagation();
                }}
            >
                <div className="flex items-start justify-between gap-4 border-b border-admin-border p-4">
                    <div className="min-w-0">
                        <h3
                            id={titleId}
                            className="text-lg font-semibold"
                        >
                            {scenarioLabel}
                        </h3>

                        <p className="mt-1 text-sm text-admin-muted">
                            {VIEWPORT_LABELS[screenshot.viewport]}
                            {' · '}
                            {screenshot.mode === 'full-page'
                                ? 'Full page'
                                : 'Viewport'}
                            {' · '}
                            {screenshot.width}×{screenshot.height}
                            {' · '}
                            {formatBytes(screenshot.byteLength)}
                        </p>
                    </div>

                    <div className="flex shrink-0 gap-2">
                        <a
                            href={imageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="
                                rounded-lg border border-admin-border
                                bg-admin-elevated px-3 py-2 text-sm
                                hover:border-admin-accent/50
                            "
                        >
                            Open original
                        </a>

                        <button
                            ref={closeRef}
                            type="button"
                            onClick={onClose}
                            className="
                                rounded-lg border border-admin-border
                                bg-admin-elevated px-3 py-2 text-sm
                                hover:border-admin-accent/50
                            "
                        >
                            Close
                        </button>
                    </div>
                </div>

                <div className="overflow-auto bg-admin-background p-4">
                    <img
                        src={imageUrl}
                        alt={scenarioLabel}
                        className="mx-auto max-w-none"
                        style={{
                            width: screenshot.width,
                            height: 'auto',
                        }}
                    />
                </div>
            </div>
        </div>
    );
}
