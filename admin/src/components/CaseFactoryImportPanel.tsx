import { useState } from 'react';

import {
    CASE_FACTORY_LIMITS,
    utf8ByteLength,
} from '../services/caseFactoryLimits';
import { buildCorrectionPrompt } from '../services/caseFactoryCorrectionPrompt';
import {
    getSavedDraft,
    listSavedDrafts,
    saveValidatedDraft,
    validateImportedMystery,
} from '../services/caseFactoryImportService';
import type {
    CaseFactoryDraftListItem,
    CaseFactoryValidationResult,
    PersistedCaseFactoryDraft,
} from '../types/caseFactoryDraft';

const fieldClass =
    'mt-1.5 w-full rounded-lg border border-admin-border ' +
    'bg-admin-elevated px-3 py-2.5 text-sm text-admin-text ' +
    'outline-none transition-colors ' +
    'focus:border-admin-accent/60';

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

type CaseFactoryImportPanelProps = {
    assignedCaseId: string;
    assignedCaseNumber: number;
};

export default function CaseFactoryImportPanel({
    assignedCaseId,
    assignedCaseNumber,
}: CaseFactoryImportPanelProps) {
    const [rawText, setRawText] = useState('');
    const [busy, setBusy] = useState(false);
    const [statusMessage, setStatusMessage] = useState<string | null>(
        null
    );
    const [errorMessage, setErrorMessage] = useState<string | null>(
        null
    );
    const [validation, setValidation] =
        useState<CaseFactoryValidationResult | null>(null);
    const [validatedRawText, setValidatedRawText] = useState<
        string | null
    >(null);
    const [drafts, setDrafts] = useState<CaseFactoryDraftListItem[]>(
        []
    );
    const [openedDraft, setOpenedDraft] =
        useState<PersistedCaseFactoryDraft | null>(null);

    const validationIsStale =
        validation !== null &&
        validatedRawText !== null &&
        validatedRawText !== rawText;

    const canSave =
        validation?.valid === true &&
        !validationIsStale &&
        !busy;

    const canCopyCorrection =
        validation !== null &&
        validation.valid === false &&
        !validationIsStale &&
        !busy;

    async function refreshDrafts(): Promise<void> {
        const response = await listSavedDrafts();
        setDrafts(response.drafts);
    }

    function clearFeedback(): void {
        setStatusMessage(null);
        setErrorMessage(null);
    }

    function handleRawTextChange(value: string): void {
        setRawText(value);
        clearFeedback();
    }

    function handleClearInput(): void {
        setRawText('');
        setValidation(null);
        setValidatedRawText(null);
        setOpenedDraft(null);
        clearFeedback();
        setStatusMessage('Import input cleared.');
    }

    async function handleFileSelected(
        file: File | null
    ): Promise<void> {
        if (!file) {
            return;
        }

        clearFeedback();

        if (file.size > CASE_FACTORY_LIMITS.maxRawJsonBytes) {
            setErrorMessage(
                `Selected file exceeds the ` +
                `${CASE_FACTORY_LIMITS.maxRawJsonBytes} byte limit.`
            );
            return;
        }

        const text = await file.text();

        if (utf8ByteLength(text) > CASE_FACTORY_LIMITS.maxRawJsonBytes) {
            setErrorMessage(
                'Selected file contents exceed the raw JSON byte limit.'
            );
            return;
        }

        setRawText(text);
        setValidation(null);
        setValidatedRawText(null);
        setOpenedDraft(null);
        setStatusMessage(`Loaded local file ${file.name}.`);
    }

    async function handleValidate(): Promise<void> {
        if (busy) {
            return;
        }

        setBusy(true);
        clearFeedback();

        try {
            const response = await validateImportedMystery(rawText);
            setValidation(response.validation);
            setValidatedRawText(rawText);
            setOpenedDraft(null);

            if (response.validation.valid) {
                setStatusMessage(
                    'Structural validation passed. Narrative review and human approval are still required.'
                );
            } else {
                setErrorMessage(
                    `Validation failed with ${response.validation.errorCount} error(s).`
                );
            }
        } catch (error) {
            setValidation(null);
            setValidatedRawText(null);
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to validate mystery.'
            );
        } finally {
            setBusy(false);
        }
    }

    async function handleSave(): Promise<void> {
        if (!canSave) {
            return;
        }

        setBusy(true);
        clearFeedback();

        try {
            const response = await saveValidatedDraft(rawText);
            setValidation(response.validation);
            setValidatedRawText(rawText);
            setOpenedDraft(response.draft);
            await refreshDrafts();
            setStatusMessage(
                `Saved draft ${response.draft.draftId}. Narrative review remains pending.`
            );
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to save draft.'
            );
        } finally {
            setBusy(false);
        }
    }

    async function handleCopyCorrection(): Promise<void> {
        if (!validation || validation.valid || validationIsStale) {
            return;
        }

        const prompt = buildCorrectionPrompt({
            rawText,
            assignedIdentity: {
                id: assignedCaseId,
                number: assignedCaseNumber,
            },
            validation,
        });

        try {
            await navigator.clipboard.writeText(prompt);
            setStatusMessage('AI correction prompt copied.');
            setErrorMessage(null);
        } catch {
            setErrorMessage(
                'Clipboard copy failed. Select and copy the correction prompt manually after regenerating it in the console if needed.'
            );
        }
    }

    async function handleOpenDraft(draftId: string): Promise<void> {
        setBusy(true);
        clearFeedback();

        try {
            const response = await getSavedDraft(draftId);
            const envelope = {
                authoring: {
                    ...response.draft.authoring,
                    draftId: response.draft.draftId,
                    revision: response.draft.revision,
                    qualityReviewStatus:
                        response.draft.qualityReviewStatus,
                },
                case: response.draft.case,
            };
            const text = JSON.stringify(envelope, null, 2);
            setRawText(text);
            setOpenedDraft(response.draft);
            setValidation(null);
            setValidatedRawText(null);
            setStatusMessage(
                `Opened draft ${draftId}. Revalidate before saving again.`
            );
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to open draft.'
            );
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="space-y-6">
            <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                <h3 className="text-lg font-semibold">
                    JSON import and structural validation
                </h3>

                <p className="mt-2 text-sm text-admin-muted">
                    Paste AI-generated JSON or choose a local file.
                    Imported identity must match the proposed case
                    identity ({assignedCaseId} / {assignedCaseNumber}).
                    Drafts are stored locally and remain unapproved.
                </p>

                <label className="mt-5 block" htmlFor="factory-import-json">
                    <span className="text-sm font-medium">
                        Mystery JSON
                    </span>
                    <textarea
                        id="factory-import-json"
                        className={`${fieldClass} min-h-64 resize-y font-mono text-xs leading-relaxed`}
                        value={rawText}
                        spellCheck={false}
                        onChange={(event) => {
                            handleRawTextChange(event.target.value);
                        }}
                        placeholder="Paste a complete authoring envelope JSON document."
                    />
                </label>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                    <label className={buttonClass + ' cursor-pointer'}>
                        Select JSON file
                        <input
                            type="file"
                            accept="application/json,.json"
                            className="sr-only"
                            onChange={(event) => {
                                const file =
                                    event.target.files?.[0] ?? null;
                                void handleFileSelected(file);
                                event.target.value = '';
                            }}
                        />
                    </label>

                    <button
                        type="button"
                        className={primaryButtonClass}
                        disabled={busy || rawText.trim().length === 0}
                        onClick={() => {
                            void handleValidate();
                        }}
                    >
                        {busy ? 'Working…' : 'Validate Mystery'}
                    </button>

                    <button
                        type="button"
                        className={buttonClass}
                        disabled={busy || rawText.length === 0}
                        onClick={handleClearInput}
                    >
                        Clear Input
                    </button>

                    <button
                        type="button"
                        className={buttonClass}
                        disabled={!canCopyCorrection}
                        onClick={() => {
                            void handleCopyCorrection();
                        }}
                    >
                        Copy AI Correction Prompt
                    </button>

                    <button
                        type="button"
                        className={buttonClass}
                        disabled={!canSave}
                        onClick={() => {
                            void handleSave();
                        }}
                    >
                        Save Validated Draft
                    </button>
                </div>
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

            {validationIsStale ? (
                <p
                    className="rounded-lg border border-admin-warning/30 bg-admin-warning/10 px-4 py-3 text-sm text-admin-warning"
                    role="status"
                >
                    The imported JSON changed after validation.
                    Revalidate before saving. Stale results cannot
                    authorize persistence.
                </p>
            ) : null}

            {validation && !validationIsStale ? (
                <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                    <h3 className="text-lg font-semibold">
                        Validation results
                    </h3>

                    <p className="mt-2 text-sm text-admin-muted">
                        {validation.valid
                            ? 'Structural validation passed. Narrative review and human approval are still required.'
                            : 'Structural validation failed. Use the AI correction prompt, then re-import.'}
                    </p>

                    <dl className="mt-4 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-lg border border-admin-border bg-admin-elevated px-4 py-3">
                            <dt className="text-xs uppercase tracking-wide text-admin-muted">
                                Status
                            </dt>
                            <dd className="mt-1 text-sm font-medium">
                                {validation.valid ? 'Valid' : 'Invalid'}
                            </dd>
                        </div>
                        <div className="rounded-lg border border-admin-border bg-admin-elevated px-4 py-3">
                            <dt className="text-xs uppercase tracking-wide text-admin-muted">
                                Errors
                            </dt>
                            <dd className="mt-1 text-sm font-medium">
                                {validation.errorCount}
                            </dd>
                        </div>
                        <div className="rounded-lg border border-admin-border bg-admin-elevated px-4 py-3">
                            <dt className="text-xs uppercase tracking-wide text-admin-muted">
                                Warnings
                            </dt>
                            <dd className="mt-1 text-sm font-medium">
                                {validation.warningCount}
                            </dd>
                        </div>
                    </dl>

                    <ul className="mt-4 space-y-2 text-sm">
                        {validation.stages.map((stage) => (
                            <li
                                key={stage.stage}
                                className="flex flex-wrap gap-2 rounded-lg border border-admin-border bg-admin-elevated px-3 py-2"
                            >
                                <span className="font-medium">
                                    {stage.stage}
                                </span>
                                <span className="text-admin-muted">
                                    {stage.status}
                                </span>
                            </li>
                        ))}
                    </ul>

                    {validation.issues.length > 0 ? (
                        <div className="mt-4 space-y-2">
                            <h4 className="text-sm font-semibold">
                                Issues
                            </h4>
                            <ul className="space-y-2 text-sm">
                                {validation.issues.map((issue) => (
                                    <li
                                        key={`${issue.code}-${issue.path}-${issue.message}`}
                                        className={
                                            issue.severity === 'error'
                                                ? 'rounded-lg border border-admin-danger/30 bg-admin-danger/10 px-3 py-2 text-admin-danger'
                                                : 'rounded-lg border border-admin-warning/30 bg-admin-warning/10 px-3 py-2 text-admin-warning'
                                        }
                                    >
                                        <div className="font-medium">
                                            [{issue.severity}] {issue.code}
                                        </div>
                                        <div>{issue.path}</div>
                                        <div>{issue.message}</div>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ) : null}

                    {validation.summary ? (
                        <div className="mt-4">
                            <h4 className="text-sm font-semibold">
                                Case summary
                            </h4>
                            <dl className="mt-2 grid gap-2 sm:grid-cols-2 text-sm">
                                {[
                                    ['Case ID', validation.summary.caseId],
                                    [
                                        'Case number',
                                        String(validation.summary.caseNumber),
                                    ],
                                    ['Title', validation.summary.title],
                                    [
                                        'Category',
                                        validation.summary.category,
                                    ],
                                    [
                                        'Difficulty',
                                        validation.summary.difficulty,
                                    ],
                                    [
                                        'Location',
                                        validation.summary.location,
                                    ],
                                    [
                                        'Estimated minutes',
                                        String(
                                            validation.summary
                                                .estimatedMinutes
                                        ),
                                    ],
                                    [
                                        'Suspects',
                                        String(
                                            validation.summary.suspectCount
                                        ),
                                    ],
                                    [
                                        'Evidence',
                                        String(
                                            validation.summary
                                                .evidenceCount
                                        ),
                                    ],
                                    [
                                        'Motives',
                                        String(
                                            validation.summary.motiveCount
                                        ),
                                    ],
                                    [
                                        'Max score',
                                        String(validation.summary.maxScore),
                                    ],
                                ].map(([label, value]) => (
                                    <div key={label}>
                                        <dt className="text-admin-muted">
                                            {label}
                                        </dt>
                                        <dd className="font-medium">
                                            {value}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                            <p className="mt-3 text-xs text-admin-muted">
                                Private solution remains hidden. No approval
                                badge is granted by structural validation.
                            </p>
                        </div>
                    ) : null}
                </section>
            ) : null}

            <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                <h3 className="text-lg font-semibold">
                    Saved drafts
                </h3>

                <p className="mt-2 text-sm text-admin-muted">
                    Local filesystem drafts under
                    artifacts/case-factory/drafts/. Identity checks are
                    machine-local and do not reserve production numbers.
                </p>

                <button
                    type="button"
                    className={`${buttonClass} mt-4`}
                    disabled={busy}
                    onClick={() => {
                        void refreshDrafts()
                            .then(() => {
                                setStatusMessage('Draft list refreshed.');
                                setErrorMessage(null);
                            })
                            .catch((error: unknown) => {
                                setErrorMessage(
                                    error instanceof Error
                                        ? error.message
                                        : 'Unable to list drafts.'
                                );
                            });
                    }}
                >
                    Refresh Drafts
                </button>

                {openedDraft ? (
                    <p className="mt-3 text-sm text-admin-muted">
                        Opened draft {openedDraft.draftId}, revision{' '}
                        {openedDraft.revision}, fingerprint{' '}
                        {openedDraft.contentFingerprint.slice(0, 12)}…
                    </p>
                ) : null}

                {drafts.length === 0 ? (
                    <p className="mt-4 text-sm text-admin-muted">
                        No saved drafts yet.
                    </p>
                ) : (
                    <ul className="mt-4 space-y-2">
                        {drafts.map((draft) => (
                            <li
                                key={draft.draftId}
                                className="flex flex-col gap-2 rounded-lg border border-admin-border bg-admin-elevated px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="text-sm">
                                    <div className="font-medium">
                                        {draft.title}
                                    </div>
                                    <div className="text-admin-muted">
                                        {draft.caseId} · rev {draft.revision} ·{' '}
                                        {draft.approvalStatus}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    className={buttonClass}
                                    disabled={busy}
                                    onClick={() => {
                                        void handleOpenDraft(draft.draftId);
                                    }}
                                >
                                    Open
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
