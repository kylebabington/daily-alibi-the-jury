import type {
    PlaytestViewport,
} from '../types/playtest';

type GamePreviewProps = {
    previewUrl: string | null;
    viewport: PlaytestViewport;
    reloadKey: number;
};

export default function GamePreview({
    previewUrl,
    viewport,
    reloadKey,
}: GamePreviewProps) {
    if (!previewUrl) {
        return (
            <div className="flex min-h-[500px] items-center justify-center rounded-xl border border-dashed border-admin-border bg-admin-background p-8">
                <div className="max-w-md text-center">
                    <div
                        aria-hidden="true"
                        className="text-5xl text-admin-accent"
                    >
                        ◎
                    </div>

                    <h3 className="mt-5 text-xl font-semibold">
                        No investigation running
                    </h3>

                    <p className="mt-3 text-sm leading-relaxed text-admin-muted">
                        Select a mystery and start an
                        investigation to preview the
                        actual Daily Alibi game.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <section className="overflow-hidden rounded-xl border border-admin-border bg-admin-background">
            <div className="flex items-center justify-between border-b border-admin-border bg-admin-surface px-4 py-3">
                <span className="text-sm font-medium">
                    Game Preview
                </span>

                <span className="font-mono text-xs text-admin-muted">
                    {viewport.width} × {viewport.height}
                </span>
            </div>

            <div className="overflow-auto p-4">
                <div
                    className="mx-auto overflow-hidden rounded-lg border border-admin-border bg-[#111820]"
                    style={{
                        width: viewport.width,
                        height: viewport.height,
                    }}
                >
                    <iframe
                        key={reloadKey}
                        title="Daily Alibi game preview"
                        src={previewUrl}
                        className="block h-full w-full border-0"
                    />
                </div>
            </div>
        </section>
    );
}