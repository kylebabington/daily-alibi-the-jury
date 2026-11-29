import { useState } from 'react';

import GamePreview from '../components/GamePreview';

import {
    listCases,
} from '../services/caseService';

import {
    createPlaytestSession,
    restartPlaytestSession,
    getPlaytestPreviewUrl,
    type PlaytestSession,
} from '../services/playtestService';

import {
    playtestViewports,
    type ViewportId,
} from '../types/playtest';

const buttonClass =
    'rounded-lg border border-admin-border ' +
    'bg-admin-elevated px-4 py-2.5 text-sm ' +
    'font-medium transition-colors ' +
    'hover:border-admin-accent/50 ' +
    'disabled:cursor-not-allowed disabled:opacity-40';

export default function PlaytestLab() {
    const cases = listCases();

    const [selectedCaseId, setSelectedCaseId] =
        useState(
            cases.find((item) => item.isActive)?.id ??
            cases[0]?.id ??
            ''
        );

    const [session, setSession] =
        useState<PlaytestSession | null>(null);

    const [viewportId, setViewportId] =
        useState<ViewportId>('mobile');

    const [reloadKey, setReloadKey] =
        useState(0);

    const [busy, setBusy] =
        useState(false);

    const [error, setError] =
        useState<string | null>(null);

    const viewport =
        playtestViewports.find(
            (item) => item.id === viewportId
        ) ?? playtestViewports[2];

    const selectedCase = cases.find(
        (item) => item.id === selectedCaseId
    );

    const runningCase = cases.find(
        (item) => item.id === session?.caseId
    );

    const previewUrl = session
        ? getPlaytestPreviewUrl(session.id)
        : null;

    async function handleStart(): Promise<void> {
        if (!selectedCaseId || busy) {
            return;
        }

        setBusy(true);
        setError(null);

        try {
            const created =
                await createPlaytestSession(
                    selectedCaseId
                );

            setSession(created);
            setReloadKey((value) => value + 1);
        } catch (failure) {
            setError(
                failure instanceof Error
                    ? failure.message
                    : 'Unable to start investigation.'
            );
        } finally {
            setBusy(false);
        }
    }

    async function handleRestart(): Promise<void> {
        if (!session || busy) {
            return;
        }

        setBusy(true);
        setError(null);

        try {
            const restarted =
                await restartPlaytestSession(
                    session.id
                );

            setSession(restarted);
            setReloadKey((value) => value + 1);
        } catch (failure) {
            setError(
                failure instanceof Error
                    ? failure.message
                    : 'Unable to restart investigation.'
            );
        } finally {
            setBusy(false);
        }
    }

    function handleOpenPreview(): void {
        if (!previewUrl) {
            return;
        }

        window.open(
            previewUrl,
            '_blank',
            'noopener,noreferrer'
        );
    }

    return (
        <div className="space-y-6">
            <section className="rounded-xl border border-admin-border bg-admin-surface p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h2 className="text-xl font-semibold">
                            Investigation Simulator
                        </h2>

                        <p className="mt-2 max-w-2xl text-sm text-admin-muted">
                            Play any registered mystery using
                            the real game interface and
                            production scoring logic.
                        </p>
                    </div>

                    <span className="rounded-full border border-admin-success/20 bg-admin-success/10 px-3 py-1 text-xs text-admin-success">
                        Local environment
                    </span>
                </div>

                <div className="mt-6 rounded-lg border border-admin-warning/20 bg-admin-warning/5 p-4 text-sm text-admin-muted">
                    Playtest investigations are isolated from
                    Reddit. No live player progress, scores,
                    or production data will be modified.
                    Sessions are cleared when the local
                    server restarts.
                </div>

                <div className="mt-6">
                    <label
                        htmlFor="playtest-case"
                        className="mb-2 block text-sm font-medium"
                    >
                        Select mystery
                    </label>

                    <select
                        id="playtest-case"
                        value={selectedCaseId}
                        disabled={busy}
                        onChange={(event) => {
                            setSelectedCaseId(
                                event.target.value
                            );
                        }}
                        className="w-full rounded-lg border border-admin-border bg-admin-background px-4 py-3 text-sm"
                    >
                        {cases.map((item) => (
                            <option
                                key={item.id}
                                value={item.id}
                            >
                                Case {String(item.number).padStart(3, '0')}
                                {' — '}
                                {item.title}
                                {item.isActive
                                    ? ' (Active)'
                                    : ''}
                            </option>
                        ))}
                    </select>
                </div>

                {selectedCase && (
                    <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                        {[
                            {
                                label: 'Difficulty',
                                value:
                                    selectedCase.difficulty ??
                                    'Legacy',
                            },
                            {
                                label: 'Suspects',
                                value:
                                    selectedCase.suspectCount,
                            },
                            {
                                label: 'Evidence',
                                value:
                                    selectedCase.evidenceCount,
                            },
                            {
                                label: 'Maximum score',
                                value:
                                    selectedCase.maxScore,
                            },
                        ].map((metric) => (
                            <div
                                key={metric.label}
                                className="rounded-lg border border-admin-border bg-admin-background p-4"
                            >
                                <div className="text-xs text-admin-muted">
                                    {metric.label}
                                </div>

                                <div className="mt-1 font-semibold capitalize">
                                    {metric.value}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                <div className="mt-6 flex flex-wrap gap-3">
                    <button
                        type="button"
                        disabled={busy || !selectedCaseId}
                        onClick={() => {
                            void handleStart();
                        }}
                        className="rounded-lg bg-admin-accent px-5 py-2.5 text-sm font-bold text-admin-background transition-colors hover:bg-admin-accent-hover disabled:opacity-40"
                    >
                        {busy
                            ? 'Please wait...'
                            : 'Start Investigation'}
                    </button>

                    <button
                        type="button"
                        disabled={!session || busy}
                        onClick={() => {
                            void handleRestart();
                        }}
                        className={buttonClass}
                    >
                        Restart
                    </button>

                    <button
                        type="button"
                        disabled={!session || busy}
                        onClick={() => {
                            setReloadKey(
                                (value) => value + 1
                            );
                        }}
                        className={buttonClass}
                    >
                        Reload Preview
                    </button>

                    <button
                        type="button"
                        disabled={!session || busy}
                        onClick={handleOpenPreview}
                        className={buttonClass}
                    >
                        Open in Browser
                    </button>
                </div>

                {error && (
                    <div
                        role="alert"
                        className="mt-4 rounded-lg border border-admin-danger/30 bg-admin-danger/10 p-4 text-sm text-admin-danger"
                    >
                        {error}
                    </div>
                )}
            </section>

            <section className="rounded-xl border border-admin-border bg-admin-surface p-5">
                <h3 className="font-semibold">
                    Preview Viewport
                </h3>

                <div className="mt-4 flex flex-wrap gap-2">
                    {playtestViewports.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            aria-pressed={
                                viewportId === item.id
                            }
                            onClick={() => {
                                setViewportId(item.id);
                            }}
                            className={
                                viewportId === item.id
                                    ? 'rounded-lg border border-admin-accent bg-admin-accent/10 px-4 py-2 text-sm text-admin-accent'
                                    : buttonClass
                            }
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            </section>

            {session && (
                <section className="rounded-xl border border-admin-border bg-admin-surface p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <div className="text-xs text-admin-muted">
                                Running investigation
                            </div>

                            <div className="mt-1 font-semibold">
                                {runningCase?.title ??
                                    session.caseId}
                            </div>
                        </div>

                        <span className="rounded-full bg-admin-success/10 px-3 py-1 text-xs text-admin-success">
                            Session created
                        </span>
                    </div>

                    <div className="mt-3 break-all font-mono text-xs text-admin-muted">
                        Session: {session.id}
                    </div>
                </section>
            )}

            <GamePreview
                previewUrl={previewUrl}
                viewport={viewport}
                reloadKey={reloadKey}
            />
        </div>
    );
}