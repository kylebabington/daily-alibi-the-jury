import { useEffect, useMemo, useState } from 'react';

import {
    MYSTERY_CATEGORIES,
    type CaseBriefInput,
    type CaseIdentity,
    type MysteryCategoryId,
} from '../types/caseFactory';

import type { Difficulty } from '../../../src/shared/investigation';

import {
    createDefaultBriefInput,
    createSurpriseBriefFields,
    validateCaseBrief,
} from '../services/caseFactoryBrief';

import {
    DIFFICULTY_OPTIONS,
    formatProfileRange,
    getAuthoringProfile,
} from '../services/caseFactoryProfiles';

import {
    buildAuthoringPrompt,
    buildPromptDownloadFilename,
} from '../services/caseFactoryPrompt';

import { getCaseVarietyContext } from '../services/caseFactoryService';
import { fetchProposedCaseIdentity } from '../services/caseFactoryImportService';

import CaseFactoryImportPanel from '../components/CaseFactoryImportPanel';

const fieldClass =
    'mt-1.5 w-full rounded-lg border border-admin-border ' +
    'bg-admin-elevated px-3 py-2.5 text-sm text-admin-text ' +
    'outline-none transition-colors ' +
    'focus:border-admin-accent/60';

const labelClass = 'text-sm font-medium text-admin-text';

const buttonClass =
    'rounded-lg border border-admin-border ' +
    'bg-admin-elevated px-4 py-2.5 text-sm ' +
    'font-medium transition-colors ' +
    'hover:border-admin-accent/50 ' +
    'disabled:cursor-not-allowed disabled:opacity-40';

const primaryButtonClass =
    'rounded-lg border border-admin-accent/40 ' +
    'bg-admin-accent/15 px-4 py-2.5 text-sm ' +
    'font-medium text-admin-accent transition-colors ' +
    'hover:bg-admin-accent/25 ' +
    'disabled:cursor-not-allowed disabled:opacity-40';

function downloadTextFile(
    filename: string,
    contents: string
): void {
    const blob = new Blob([contents], {
        type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
}

export default function CaseFactory() {
    const varietyCases = useMemo(
        () => getCaseVarietyContext(),
        []
    );

    const [proposedIdentity, setProposedIdentity] =
        useState<CaseIdentity | null>(null);
    const [identityError, setIdentityError] = useState<string | null>(
        null
    );
    const [brief, setBrief] = useState<CaseBriefInput | null>(null);

    const [prompt, setPrompt] = useState<string | null>(null);
    const [promptBriefKey, setPromptBriefKey] =
        useState<string | null>(null);
    const [statusMessage, setStatusMessage] =
        useState<string | null>(null);
    const [errorMessage, setErrorMessage] =
        useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        void fetchProposedCaseIdentity()
            .then((response) => {
                if (cancelled) {
                    return;
                }

                setProposedIdentity(response.assignedIdentity);
                setBrief(
                    createDefaultBriefInput(
                        response.assignedIdentity.id,
                        response.assignedIdentity.number
                    )
                );
                setIdentityError(null);
            })
            .catch((error: unknown) => {
                if (cancelled) {
                    return;
                }

                setIdentityError(
                    error instanceof Error
                        ? error.message
                        : 'Failed to load proposed case identity.'
                );
            });

        return () => {
            cancelled = true;
        };
    }, []);

    if (identityError) {
        return (
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
                <header>
                    <p className="text-sm uppercase tracking-[0.18em] text-admin-muted">
                        Command Center
                    </p>
                    <h2 className="mt-2 text-3xl font-semibold tracking-tight">
                        Case Factory
                    </h2>
                </header>
                <p
                    className="rounded-lg border border-admin-danger/40 bg-admin-danger/10 px-4 py-3 text-sm text-admin-danger"
                    role="alert"
                >
                    {identityError}
                </p>
            </div>
        );
    }

    if (!proposedIdentity || !brief) {
        return (
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
                <header>
                    <p className="text-sm uppercase tracking-[0.18em] text-admin-muted">
                        Command Center
                    </p>
                    <h2 className="mt-2 text-3xl font-semibold tracking-tight">
                        Case Factory
                    </h2>
                </header>
                <p className="text-sm text-admin-muted">
                    Loading proposed case identity from the local
                    Case Factory server…
                </p>
            </div>
        );
    }

    const identity = proposedIdentity;
    const activeBrief = brief;
    const profile = getAuthoringProfile(activeBrief.difficulty);
    const validation = validateCaseBrief(activeBrief);

    const currentBriefKey = JSON.stringify(
        validation.ok ? validation.brief : activeBrief
    );

    const promptIsStale =
        prompt !== null &&
        promptBriefKey !== null &&
        promptBriefKey !== currentBriefKey;

    function updateBrief(
        patch: Partial<CaseBriefInput>
    ): void {
        setBrief((current) => {
            if (!current) {
                return current;
            }

            return {
                ...current,
                ...patch,
                caseId: identity.id,
                caseNumber: identity.number,
            };
        });
        setStatusMessage(null);
        setErrorMessage(null);
    }

    function handleSurprise(): void {
        const surprise = createSurpriseBriefFields();

        updateBrief({
            category: surprise.category,
            difficulty: surprise.difficulty,
            setting: surprise.setting,
            theme: surprise.theme,
            timePeriod: surprise.timePeriod,
        });

        setStatusMessage(
            'Surprise brief applied. Review the fields, then generate a prompt.'
        );
    }

    function handleGenerate(): void {
        const result = validateCaseBrief(activeBrief);

        if (!result.ok) {
            setErrorMessage(
                result.issues
                    .map((issue) => issue.message)
                    .join(' ')
            );
            setStatusMessage(null);
            return;
        }

        const generated = buildAuthoringPrompt(
            result.brief,
            varietyCases
        );

        setPrompt(generated);
        setPromptBriefKey(JSON.stringify(result.brief));
        setErrorMessage(null);
        setStatusMessage(
            'Authoring prompt generated. Copy or download it for an external AI conversation.'
        );
    }

    async function handleCopy(): Promise<void> {
        if (!prompt || promptIsStale) {
            return;
        }

        try {
            await navigator.clipboard.writeText(prompt);
            setStatusMessage('Prompt copied to clipboard.');
            setErrorMessage(null);
        } catch {
            setErrorMessage(
                'Clipboard copy failed. Select the prompt text manually and copy it.'
            );
            setStatusMessage(null);
        }
    }

    function handleDownload(): void {
        if (!prompt || promptIsStale) {
            return;
        }

        downloadTextFile(
            buildPromptDownloadFilename(activeBrief.caseId),
            prompt
        );

        setStatusMessage(
            `Downloaded ${buildPromptDownloadFilename(activeBrief.caseId)}.`
        );
        setErrorMessage(null);
    }

    return (
        <div className="space-y-6">
            <section>
                <p className="text-xs font-semibold uppercase tracking-widest text-admin-accent">
                    Content Pipeline
                </p>

                <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                    AI Case Factory
                </h2>

                <p className="mt-2 max-w-3xl text-sm text-admin-muted">
                    Configure a creative brief and generate a
                    self-contained authoring prompt for ChatGPT,
                    Cursor, or another external AI tool. JSON
                    import, validation, review, and registration
                    are not available yet.
                </p>
            </section>

            <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                <h3 className="text-lg font-semibold">
                    Proposed case identity
                </h3>

                <p className="mt-2 text-sm text-admin-muted">
                    Proposed by the local Case Factory server from
                    registered cases and saved drafts. This identity
                    is not reserved until a later workflow stage.
                </p>

                <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-admin-border bg-admin-elevated px-4 py-3">
                        <dt className="text-xs uppercase tracking-wide text-admin-muted">
                            Case ID
                        </dt>
                        <dd className="mt-1 font-mono text-sm">
                            {proposedIdentity.id}
                        </dd>
                    </div>

                    <div className="rounded-lg border border-admin-border bg-admin-elevated px-4 py-3">
                        <dt className="text-xs uppercase tracking-wide text-admin-muted">
                            Case number
                        </dt>
                        <dd className="mt-1 font-mono text-sm">
                            {proposedIdentity.number}
                        </dd>
                    </div>
                </dl>
            </section>

            <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h3 className="text-lg font-semibold">
                            Creative brief
                        </h3>
                        <p className="mt-2 text-sm text-admin-muted">
                            Optional fields may be left blank.
                            AI will invent original details when
                            guidance is absent.
                        </p>
                    </div>

                    <button
                        type="button"
                        className={buttonClass}
                        onClick={handleSurprise}
                    >
                        Surprise Me
                    </button>
                </div>

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <label className="block" htmlFor="factory-category">
                        <span className={labelClass}>Category</span>
                        <select
                            id="factory-category"
                            className={fieldClass}
                            value={brief.category}
                            onChange={(event) => {
                                updateBrief({
                                    category: event.target
                                        .value as MysteryCategoryId,
                                });
                            }}
                        >
                            {MYSTERY_CATEGORIES.map((item) => (
                                <option
                                    key={item.id}
                                    value={item.id}
                                >
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="block" htmlFor="factory-difficulty">
                        <span className={labelClass}>Difficulty</span>
                        <select
                            id="factory-difficulty"
                            className={fieldClass}
                            value={brief.difficulty}
                            onChange={(event) => {
                                updateBrief({
                                    difficulty: event.target
                                        .value as Difficulty,
                                });
                            }}
                        >
                            {DIFFICULTY_OPTIONS.map((item) => (
                                <option key={item} value={item}>
                                    {getAuthoringProfile(item).label}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="block" htmlFor="factory-setting">
                        <span className={labelClass}>
                            Setting
                            <span className="font-normal text-admin-muted">
                                {' '}(optional)
                            </span>
                        </span>
                        <input
                            id="factory-setting"
                            className={fieldClass}
                            value={brief.setting ?? ''}
                            maxLength={120}
                            onChange={(event) => {
                                updateBrief({
                                    setting: event.target.value,
                                });
                            }}
                            placeholder="e.g. overnight freight sorting hub"
                        />
                    </label>

                    <label className="block" htmlFor="factory-theme">
                        <span className={labelClass}>
                            Theme
                            <span className="font-normal text-admin-muted">
                                {' '}(optional)
                            </span>
                        </span>
                        <input
                            id="factory-theme"
                            className={fieldClass}
                            value={brief.theme ?? ''}
                            maxLength={160}
                            onChange={(event) => {
                                updateBrief({
                                    theme: event.target.value,
                                });
                            }}
                            placeholder="e.g. sabotaged sensor calibration"
                        />
                    </label>

                    <label className="block md:col-span-2" htmlFor="factory-time-period">
                        <span className={labelClass}>
                            Time period
                            <span className="font-normal text-admin-muted">
                                {' '}(optional)
                            </span>
                        </span>
                        <input
                            id="factory-time-period"
                            className={fieldClass}
                            value={brief.timePeriod ?? ''}
                            maxLength={80}
                            onChange={(event) => {
                                updateBrief({
                                    timePeriod: event.target.value,
                                });
                            }}
                            placeholder="e.g. present day, winter storm lockdown"
                        />
                    </label>

                    <label className="block md:col-span-2" htmlFor="factory-creative-direction">
                        <span className={labelClass}>
                            Creative direction
                            <span className="font-normal text-admin-muted">
                                {' '}(optional)
                            </span>
                        </span>
                        <textarea
                            id="factory-creative-direction"
                            className={`${fieldClass} min-h-28 resize-y`}
                            value={brief.creativeDirection ?? ''}
                            maxLength={2000}
                            onChange={(event) => {
                                updateBrief({
                                    creativeDirection:
                                        event.target.value,
                                });
                            }}
                            placeholder="Any additional creative guidance for the AI author."
                        />
                    </label>
                </div>
            </section>

            <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                <h3 className="text-lg font-semibold">
                    Authoring profile
                </h3>

                <p className="mt-2 text-sm text-admin-muted">
                    Advisory recommendations from the approved
                    contract. All initial prompts use the standard
                    300-point scoring policy.
                </p>

                <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                        {
                            label: 'Completion time',
                            value: formatProfileRange(
                                profile.estimatedMinutesMin,
                                profile.estimatedMinutesMax,
                                'min'
                            ),
                        },
                        {
                            label: 'Suspects',
                            value: formatProfileRange(
                                profile.suspectCountMin,
                                profile.suspectCountMax,
                                ''
                            ).trim(),
                        },
                        {
                            label: 'Evidence',
                            value: formatProfileRange(
                                profile.evidenceCountMin,
                                profile.evidenceCountMax,
                                ''
                            ).trim(),
                        },
                        {
                            label: 'Motives',
                            value: formatProfileRange(
                                profile.motiveCountMin,
                                profile.motiveCountMax,
                                ''
                            ).trim(),
                        },
                        {
                            label: 'Required evidence',
                            value: String(
                                profile.requiredEvidenceCount
                            ),
                        },
                        {
                            label: 'Maximum score',
                            value: String(profile.maxScore),
                        },
                    ].map((item) => (
                        <div
                            key={item.label}
                            className="rounded-lg border border-admin-border bg-admin-elevated px-4 py-3"
                        >
                            <dt className="text-xs uppercase tracking-wide text-admin-muted">
                                {item.label}
                            </dt>
                            <dd className="mt-1 text-sm font-medium">
                                {item.value}
                            </dd>
                        </div>
                    ))}
                </dl>

                <p className="mt-4 text-sm text-admin-muted">
                    {profile.deductionGuidance}
                </p>
            </section>

            <section className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <button
                    type="button"
                    className={primaryButtonClass}
                    onClick={handleGenerate}
                    disabled={!validation.ok}
                >
                    Generate Authoring Prompt
                </button>

                <button
                    type="button"
                    className={buttonClass}
                    onClick={() => {
                        void handleCopy();
                    }}
                    disabled={!prompt || promptIsStale}
                >
                    Copy Prompt
                </button>

                <button
                    type="button"
                    className={buttonClass}
                    onClick={handleDownload}
                    disabled={!prompt || promptIsStale}
                >
                    Download Prompt
                </button>
            </section>

            {statusMessage ? (
                <p
                    className="rounded-lg border border-admin-accent/20 bg-admin-accent/10 px-4 py-3 text-sm text-admin-accent"
                    role="status"
                >
                    {statusMessage}
                </p>
            ) : null}

            {errorMessage ? (
                <p
                    className="rounded-lg border border-admin-danger/30 bg-admin-danger/10 px-4 py-3 text-sm text-admin-danger"
                    role="alert"
                >
                    {errorMessage}
                </p>
            ) : null}

            {promptIsStale ? (
                <p
                    className="rounded-lg border border-admin-warning/30 bg-admin-warning/10 px-4 py-3 text-sm text-admin-warning"
                    role="status"
                >
                    The brief changed after this prompt was
                    generated. Regenerate before copying or
                    downloading so the preview matches the current
                    brief.
                </p>
            ) : null}

            {prompt ? (
                <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                    <h3 className="text-lg font-semibold">
                        Generated prompt preview
                    </h3>

                    <p className="mt-2 text-sm text-admin-muted">
                        Paste this into a fresh external AI
                        conversation. Do not treat local
                        generation as completed mystery authoring.
                    </p>

                    <textarea
                        className={`${fieldClass} mt-4 min-h-[28rem] resize-y font-mono text-xs leading-relaxed`}
                        value={prompt}
                        readOnly
                        spellCheck={false}
                        aria-label="Generated authoring prompt"
                    />
                </section>
            ) : null}

            <CaseFactoryImportPanel
                assignedCaseId={proposedIdentity.id}
                assignedCaseNumber={proposedIdentity.number}
            />
        </div>
    );
}
