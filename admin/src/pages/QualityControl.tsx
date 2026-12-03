import { useState } from 'react';

import { listSavedDrafts } from '../services/caseFactoryImportService';
import { buildBlindDetectivePrompt } from '../services/caseFactoryBlindPrompt';
import { buildAdversarialReviewPrompt } from '../services/caseFactoryAdversarialPrompt';
import { buildRevisionPrompt } from '../services/caseFactoryRevisionPrompt';
import {
    CaseFactoryReviewHttpError,
    getDraftWithReviews,
    getProductionExport,
    saveAdversarialReview,
    saveBlindReview,
    saveRevision,
    submitHumanDecision,
    validateRevision,
} from '../services/caseFactoryReviewService';
import type {
    CaseFactoryDraftListItem,
    CaseFactoryValidationResult,
    PersistedCaseFactoryDraft,
} from '../types/caseFactoryDraft';
import type {
    DraftReviewBundle,
    ReviewValidationIssue,
} from '../types/caseFactoryReview';
import type { ApprovalBundle } from '../types/caseFactoryApproval';
import type { AdminPage } from '../types/navigation';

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

type QualityControlProps = {
    onNavigate: (page: AdminPage) => void;
};

type PromptSnapshot = {
    text: string;
    revision: number;
    fingerprint: string;
};

export default function QualityControl({
    onNavigate,
}: QualityControlProps) {
    const [drafts, setDrafts] = useState<CaseFactoryDraftListItem[]>(
        []
    );
    const [selectedDraftId, setSelectedDraftId] = useState<
        string | null
    >(null);
    const [draft, setDraft] =
        useState<PersistedCaseFactoryDraft | null>(null);
    const [reviews, setReviews] = useState<DraftReviewBundle | null>(
        null
    );
    const [approval, setApproval] = useState<ApprovalBundle | null>(
        null
    );
    const [ackSolution, setAckSolution] = useState(false);
    const [ackAdvisory, setAckAdvisory] = useState(false);
    const [ackDisagreement, setAckDisagreement] = useState(false);
    const [decisionNotes, setDecisionNotes] = useState('');
    const [registrationPrompt, setRegistrationPrompt] = useState<
        string | null
    >(null);
    const [registrationPromptKey, setRegistrationPromptKey] =
        useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [statusMessage, setStatusMessage] = useState<string | null>(
        null
    );
    const [errorMessage, setErrorMessage] = useState<string | null>(
        null
    );
    const [reviewImportIssues, setReviewImportIssues] = useState<
        ReviewValidationIssue[] | null
    >(null);
    const [revealSolution, setRevealSolution] = useState(false);

    const [blindPrompt, setBlindPrompt] =
        useState<PromptSnapshot | null>(null);
    const [blindImport, setBlindImport] = useState('');
    const [adversarialPrompt, setAdversarialPrompt] =
        useState<PromptSnapshot | null>(null);
    const [adversarialImport, setAdversarialImport] = useState('');

    const [revisionInstructions, setRevisionInstructions] =
        useState('');
    const [revisionPrompt, setRevisionPrompt] = useState<
        string | null
    >(null);
    const [revisionRaw, setRevisionRaw] = useState('');
    const [revisionValidation, setRevisionValidation] =
        useState<CaseFactoryValidationResult | null>(null);
    const [validatedRevisionRaw, setValidatedRevisionRaw] = useState<
        string | null
    >(null);

    const revisionIsStale =
        revisionValidation !== null &&
        validatedRevisionRaw !== null &&
        validatedRevisionRaw !== revisionRaw;

    async function copyText(text: string, label: string): Promise<void> {
        try {
            await navigator.clipboard.writeText(text);
            setStatusMessage(`${label} copied.`);
            setErrorMessage(null);
        } catch {
            setErrorMessage(
                `Clipboard copy failed for ${label}. Select the preview and copy manually.`
            );
        }
    }

    async function refreshDraftList(): Promise<void> {
        const response = await listSavedDrafts();
        setDrafts(response.drafts);
    }

    async function loadDraft(draftId: string): Promise<void> {
        setBusy(true);
        setErrorMessage(null);
        setReviewImportIssues(null);

        try {
            const response = await getDraftWithReviews(draftId);
            setSelectedDraftId(draftId);
            setDraft(response.draft);
            setReviews(response.reviews);
            setApproval(response.approval ?? null);
            setBlindPrompt(null);
            setAdversarialPrompt(null);
            setBlindImport('');
            setAdversarialImport('');
            setRevisionPrompt(null);
            setRevisionRaw('');
            setRevisionValidation(null);
            setValidatedRevisionRaw(null);
            setRevealSolution(false);
            setAckSolution(false);
            setAckAdvisory(false);
            setAckDisagreement(false);
            setDecisionNotes('');
            setRegistrationPrompt(null);
            setRegistrationPromptKey(null);
            setStatusMessage(`Loaded draft ${draftId}.`);
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to load draft.'
            );
            setDraft(null);
            setReviews(null);
            setApproval(null);
        } finally {
            setBusy(false);
        }
    }

    async function handleRefreshList(): Promise<void> {
        setBusy(true);
        setErrorMessage(null);

        try {
            await refreshDraftList();
            setStatusMessage('Draft list refreshed.');
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to list drafts.'
            );
        } finally {
            setBusy(false);
        }
    }

    function handleGenerateBlindPrompt(): void {
        if (!draft) {
            return;
        }

        const text = buildBlindDetectivePrompt({
            draftId: draft.draftId,
            revision: draft.revision,
            contentFingerprint: draft.contentFingerprint,
            publicCase: draft.case.public,
        });
        setBlindPrompt({
            text,
            revision: draft.revision,
            fingerprint: draft.contentFingerprint,
        });
        setStatusMessage(
            'Blind detective prompt generated. Use a fresh AI conversation.'
        );
    }

    async function handleSaveBlind(): Promise<void> {
        if (!draft || !blindPrompt) {
            return;
        }

        setBusy(true);
        setErrorMessage(null);
        setReviewImportIssues(null);

        try {
            const response = await saveBlindReview({
                draftId: draft.draftId,
                rawText: blindImport,
                expectedRevision: blindPrompt.revision,
                expectedFingerprint: blindPrompt.fingerprint,
            });
            setReviews(response.reviews);
            const refreshed = await getDraftWithReviews(draft.draftId);
            setApproval(refreshed.approval ?? null);
            setRegistrationPrompt(null);
            setRegistrationPromptKey(null);
            setReviewImportIssues(null);
            setStatusMessage(
                'Blind review saved. Agreement does not establish approval.'
            );
        } catch (error) {
            if (error instanceof CaseFactoryReviewHttpError) {
                setErrorMessage(error.message);
                setReviewImportIssues(
                    error.issues.length > 0 ? error.issues : null
                );
            } else {
                setErrorMessage(
                    error instanceof Error
                        ? error.message
                        : 'Unable to save blind review.'
                );
                setReviewImportIssues(null);
            }
        } finally {
            setBusy(false);
        }
    }

    function handleGenerateAdversarialPrompt(): void {
        if (!draft) {
            return;
        }

        const text = buildAdversarialReviewPrompt({
            draftId: draft.draftId,
            revision: draft.revision,
            contentFingerprint: draft.contentFingerprint,
            gameCase: draft.case,
        });
        setAdversarialPrompt({
            text,
            revision: draft.revision,
            fingerprint: draft.contentFingerprint,
        });
        setStatusMessage(
            'Adversarial prompt generated. It contains the private solution.'
        );
    }

    async function handleSaveAdversarial(): Promise<void> {
        if (!draft || !adversarialPrompt) {
            return;
        }

        setBusy(true);
        setErrorMessage(null);
        setReviewImportIssues(null);

        try {
            const response = await saveAdversarialReview({
                draftId: draft.draftId,
                rawText: adversarialImport,
                expectedRevision: adversarialPrompt.revision,
                expectedFingerprint: adversarialPrompt.fingerprint,
            });
            setReviews(response.reviews);
            const refreshed = await getDraftWithReviews(draft.draftId);
            setApproval(refreshed.approval ?? null);
            setRegistrationPrompt(null);
            setRegistrationPromptKey(null);
            setReviewImportIssues(null);
            setStatusMessage('Adversarial review saved.');
        } catch (error) {
            if (error instanceof CaseFactoryReviewHttpError) {
                setErrorMessage(error.message);
                setReviewImportIssues(
                    error.issues.length > 0 ? error.issues : null
                );
            } else {
                setErrorMessage(
                    error instanceof Error
                        ? error.message
                        : 'Unable to save adversarial review.'
                );
                setReviewImportIssues(null);
            }
        } finally {
            setBusy(false);
        }
    }

    function handleGenerateRevisionPrompt(): void {
        if (!draft) {
            return;
        }

        const text = buildRevisionPrompt({
            draftId: draft.draftId,
            revision: draft.revision,
            contentFingerprint: draft.contentFingerprint,
            assignedIdentity: {
                id: draft.case.public.id,
                number: draft.case.public.number,
            },
            authoring: draft.authoring,
            gameCase: draft.case,
            blind:
                reviews?.blindStatus.currency === 'current'
                    ? reviews.blind
                    : null,
            adversarial:
                reviews?.adversarialStatus.currency === 'current'
                    ? reviews.adversarial
                    : null,
            operatorInstructions: revisionInstructions,
            humanDecisionNotes: approval?.decision?.notes ?? null,
        });
        setRevisionPrompt(text);
        setStatusMessage('Revision prompt generated.');
    }

    async function handleValidateRevision(): Promise<void> {
        if (!draft) {
            return;
        }

        setBusy(true);
        setErrorMessage(null);

        try {
            const response = await validateRevision({
                draftId: draft.draftId,
                rawText: revisionRaw,
            });
            setRevisionValidation(response.validation);
            setValidatedRevisionRaw(revisionRaw);

            if (response.validation.valid) {
                setStatusMessage(
                    'Replacement validation passed. Confirm before saving.'
                );
            } else {
                setErrorMessage(
                    `Replacement validation failed with ${response.validation.errorCount} error(s).`
                );
            }
        } catch (error) {
            setRevisionValidation(null);
            setValidatedRevisionRaw(null);
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to validate replacement.'
            );
        } finally {
            setBusy(false);
        }
    }

    async function handleDecision(
        decision: 'approve' | 'request-revision' | 'reject'
    ): Promise<void> {
        if (!draft || !approval) {
            return;
        }

        if (decision === 'approve' && !approval.readiness.eligible) {
            return;
        }

        const confirmed = window.confirm(
            decision === 'approve'
                ? 'Approve this draft for local production export only? This does not register or publish the mystery.'
                : decision === 'reject'
                  ? 'Reject this draft? The draft will be kept, but export will be blocked.'
                  : 'Record a revision request for this draft?'
        );

        if (!confirmed) {
            return;
        }

        setBusy(true);
        setErrorMessage(null);

        try {
            const response = await submitHumanDecision({
                draftId: draft.draftId,
                decision,
                expectedRevision: draft.revision,
                expectedFingerprint: draft.contentFingerprint,
                expectedBlindReviewFingerprint:
                    approval.readiness.blindReviewFingerprint ?? '',
                expectedAdversarialReviewFingerprint:
                    approval.readiness.adversarialReviewFingerprint ??
                    '',
                notes: decisionNotes,
                acknowledgements: {
                    reviewedMysteryAndSolution: ackSolution,
                    consideredAdvisoryFindings: ackAdvisory,
                    consideredVerdictDisagreement: ackDisagreement,
                },
            });
            setApproval(response.approval);
            setRegistrationPrompt(null);
            setRegistrationPromptKey(null);
            await refreshDraftList();
            setStatusMessage(
                `Decision recorded: ${decision}. Export remains unavailable unless status is approved.`
            );
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to record decision.'
            );
        } finally {
            setBusy(false);
        }
    }

    async function handleDownloadExport(): Promise<void> {
        if (!draft || !approval?.effective.exportEligible) {
            return;
        }

        setBusy(true);
        setErrorMessage(null);

        try {
            const response = await getProductionExport(draft.draftId);
            const blob = new Blob(
                [JSON.stringify(response.export.payload, null, 2) + '\n'],
                { type: 'application/json' }
            );
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = response.export.filename;
            anchor.click();
            URL.revokeObjectURL(url);
            setStatusMessage(
                `Downloaded ${response.export.filename}. ${response.export.warning}`
            );
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to export production JSON.'
            );
        } finally {
            setBusy(false);
        }
    }

    async function handleGenerateRegistrationPrompt(): Promise<void> {
        if (!draft || !approval?.effective.exportEligible) {
            return;
        }

        setBusy(true);
        setErrorMessage(null);

        try {
            const response = await getProductionExport(draft.draftId, {
                registrationPrompt: true,
            });
            const key = [
                draft.draftId,
                draft.revision,
                draft.contentFingerprint,
                approval.readiness.blindReviewFingerprint,
                approval.readiness.adversarialReviewFingerprint,
                approval.effective.status,
            ].join(':');
            setRegistrationPrompt(response.registrationPrompt);
            setRegistrationPromptKey(key);
            setStatusMessage(
                'Registration prompt generated. Explicit Cursor authorization is still required before production file changes.'
            );
        } catch (error) {
            setRegistrationPrompt(null);
            setRegistrationPromptKey(null);
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to generate registration prompt.'
            );
        } finally {
            setBusy(false);
        }
    }

    async function handleSaveRevision(): Promise<void> {
        if (
            !draft ||
            !revisionValidation?.valid ||
            revisionIsStale
        ) {
            return;
        }

        const confirmed = window.confirm(
            [
                `Replace draft revision ${draft.revision} with revision ${draft.revision + 1}?`,
                'Previous reviews will become outdated.',
                'Human approval will remain unapproved.',
                'The production registry will not change.',
            ].join('\n')
        );

        if (!confirmed) {
            return;
        }

        setBusy(true);
        setErrorMessage(null);

        try {
            const response = await saveRevision({
                draftId: draft.draftId,
                rawText: revisionRaw,
                expectedRevision: draft.revision,
                expectedFingerprint: draft.contentFingerprint,
            });

            setDraft(response.draft);
            setReviews(response.reviews);
            const refreshed = await getDraftWithReviews(
                response.draft.draftId
            );
            setApproval(refreshed.approval ?? null);
            setRevisionValidation(null);
            setValidatedRevisionRaw(null);
            setBlindPrompt(null);
            setAdversarialPrompt(null);
            setRegistrationPrompt(null);
            setRegistrationPromptKey(null);
            await refreshDraftList();

            if (response.unchanged) {
                setStatusMessage(
                    'Replacement content matched the current draft. No revision bump; reviews remain current.'
                );
            } else {
                setStatusMessage(
                    `Saved revision ${response.draft.revision}. Prior reviews and approval are outdated.`
                );
            }
        } catch (error) {
            setErrorMessage(
                error instanceof Error
                    ? error.message
                    : 'Unable to save revision.'
            );
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="space-y-6">
            <header>
                <h2 className="text-2xl font-semibold">
                    Quality Control
                </h2>
                <p className="mt-2 max-w-3xl text-sm text-admin-muted">
                    Review structurally validated local drafts with
                    independent Stage A and Stage B AI reviews, then
                    request revisions. AI review never establishes
                    human approval.
                </p>
            </header>

            {statusMessage ? (
                <p
                    className="rounded-lg border border-admin-accent/20 bg-admin-accent/10 px-4 py-3 text-sm text-admin-accent"
                    role="status"
                >
                    {statusMessage}
                </p>
            ) : null}

            {errorMessage ? (
                <div
                    className="rounded-lg border border-admin-danger/30 bg-admin-danger/10 px-4 py-3 text-sm text-admin-danger"
                    role="alert"
                >
                    <p>{errorMessage}</p>
                    {reviewImportIssues &&
                    reviewImportIssues.length > 0 ? (
                        <ul className="mt-3 space-y-2">
                            {reviewImportIssues.map((issue) => (
                                <li
                                    key={`${issue.severity}-${issue.code}-${issue.path}-${issue.message}`}
                                    className="rounded-md border border-admin-danger/20 bg-admin-elevated/40 px-3 py-2"
                                >
                                    <div className="font-medium">
                                        [{issue.severity}] {issue.code}
                                    </div>
                                    <div className="font-mono text-xs">
                                        {issue.path}
                                    </div>
                                    <div>{issue.message}</div>
                                </li>
                            ))}
                        </ul>
                    ) : null}
                </div>
            ) : null}

            <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold">
                        Saved drafts
                    </h3>
                    <button
                        type="button"
                        className={buttonClass}
                        disabled={busy}
                        onClick={() => {
                            void handleRefreshList();
                        }}
                    >
                        Refresh Drafts
                    </button>
                </div>

                {drafts.length === 0 ? (
                    <div className="mt-4 space-y-3 text-sm text-admin-muted">
                        <p>No saved drafts yet.</p>
                        <button
                            type="button"
                            className={primaryButtonClass}
                            onClick={() => {
                                onNavigate('case-factory');
                            }}
                        >
                            Open AI Case Factory
                        </button>
                    </div>
                ) : (
                    <ul className="mt-4 space-y-2">
                        {drafts.map((item) => (
                            <li
                                key={item.draftId}
                                className="flex flex-col gap-2 rounded-lg border border-admin-border bg-admin-elevated px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="text-sm">
                                    <div className="font-medium">
                                        {item.caseId} — {item.title}
                                    </div>
                                    <div className="text-admin-muted">
                                        rev {item.revision} · blind{' '}
                                        {item.blindReviewCurrency ??
                                            'pending'}{' '}
                                        · adversarial{' '}
                                        {item.adversarialReviewCurrency ??
                                            'pending'}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    className={buttonClass}
                                    disabled={busy}
                                    onClick={() => {
                                        void loadDraft(item.draftId);
                                    }}
                                >
                                    {selectedDraftId === item.draftId
                                        ? 'Reload'
                                        : 'Select'}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {draft && reviews ? (
                <>
                    <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6">
                        <h3 className="text-lg font-semibold">
                            Draft overview
                        </h3>
                        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
                            {[
                                ['Case ID', draft.case.public.id],
                                [
                                    'Case number',
                                    String(draft.case.public.number),
                                ],
                                ['Title', draft.case.public.title],
                                ['Category', draft.authoring.category],
                                [
                                    'Difficulty',
                                    draft.case.public.investigation
                                        .difficulty,
                                ],
                                ['Revision', String(draft.revision)],
                                [
                                    'Structural validation',
                                    'Historical report on file — revalidate before approval/export',
                                ],
                                [
                                    'Blind review',
                                    reviews.blindStatus.currency,
                                ],
                                [
                                    'Adversarial review',
                                    reviews.adversarialStatus.currency,
                                ],
                                [
                                    'Human approval',
                                    approval?.effective.status ??
                                        draft.approvalStatus,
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
                            Private solution stays hidden unless
                            explicitly revealed. Review completion is
                            not approval.
                        </p>
                        <label className="mt-3 flex items-center gap-2 text-sm">
                            <input
                                type="checkbox"
                                checked={revealSolution}
                                onChange={(event) => {
                                    setRevealSolution(
                                        event.target.checked
                                    );
                                }}
                            />
                            Reveal intended solution
                        </label>
                        {revealSolution ? (
                            <pre className="mt-3 overflow-x-auto rounded-lg border border-admin-border bg-admin-elevated p-3 text-xs whitespace-pre-wrap">
                                {JSON.stringify(
                                    draft.case.solution,
                                    null,
                                    2
                                )}
                            </pre>
                        ) : null}
                    </section>

                    <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6 space-y-4">
                        <h3 className="text-lg font-semibold">
                            Stage A — Blind detective review
                        </h3>
                        <p className="text-sm text-admin-muted">
                            Generate a public-only prompt and import
                            structured JSON from a fresh conversation.
                        </p>
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="button"
                                className={primaryButtonClass}
                                disabled={busy}
                                onClick={handleGenerateBlindPrompt}
                            >
                                Generate Blind Prompt
                            </button>
                            <button
                                type="button"
                                className={buttonClass}
                                disabled={!blindPrompt || busy}
                                onClick={() => {
                                    if (blindPrompt) {
                                        void copyText(
                                            blindPrompt.text,
                                            'Blind prompt'
                                        );
                                    }
                                }}
                            >
                                Copy Blind Prompt
                            </button>
                        </div>
                        {blindPrompt ? (
                            <textarea
                                className={`${fieldClass} min-h-40 font-mono text-xs`}
                                readOnly
                                value={blindPrompt.text}
                                aria-label="Blind detective prompt preview"
                            />
                        ) : null}
                        <label
                            className="block"
                            htmlFor="qc-blind-import"
                        >
                            <span className="text-sm font-medium">
                                Blind review JSON
                            </span>
                            <textarea
                                id="qc-blind-import"
                                className={`${fieldClass} min-h-40 font-mono text-xs`}
                                value={blindImport}
                                onChange={(event) => {
                                    setBlindImport(event.target.value);
                                }}
                            />
                        </label>
                        <button
                            type="button"
                            className={buttonClass}
                            disabled={
                                busy ||
                                !blindPrompt ||
                                blindImport.trim().length === 0
                            }
                            onClick={() => {
                                void handleSaveBlind();
                            }}
                        >
                            Validate and Save Blind Review
                        </button>
                        {reviews.blind &&
                        reviews.blindStatus.currency === 'current' ? (
                            <div className="rounded-lg border border-admin-border bg-admin-elevated p-4 text-sm space-y-2">
                                <div>
                                    Suspect match:{' '}
                                    {String(
                                        reviews.blind.comparison
                                            .suspectMatch
                                    )}
                                </div>
                                <div>
                                    Motive match:{' '}
                                    {String(
                                        reviews.blind.comparison
                                            .motiveMatch
                                    )}
                                </div>
                                <div>
                                    Evidence matches:{' '}
                                    {
                                        reviews.blind.comparison
                                            .evidenceMatchCount
                                    }
                                    /
                                    {
                                        reviews.blind.comparison
                                            .requiredEvidenceCount
                                    }
                                </div>
                                <div>
                                    Confidence:{' '}
                                    {reviews.blind.payload.confidence}
                                </div>
                                <div>
                                    Agreement:{' '}
                                    {reviews.blind.comparison.agreement}{' '}
                                    (does not establish approval)
                                </div>
                            </div>
                        ) : null}
                    </section>

                    <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6 space-y-4">
                        <h3 className="text-lg font-semibold">
                            Stage B — Adversarial review
                        </h3>
                        <p className="text-sm text-admin-muted">
                            This prompt includes the private solution.
                            Use a separate AI conversation.
                        </p>
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="button"
                                className={primaryButtonClass}
                                disabled={busy}
                                onClick={
                                    handleGenerateAdversarialPrompt
                                }
                            >
                                Generate Adversarial Prompt
                            </button>
                            <button
                                type="button"
                                className={buttonClass}
                                disabled={!adversarialPrompt || busy}
                                onClick={() => {
                                    if (adversarialPrompt) {
                                        void copyText(
                                            adversarialPrompt.text,
                                            'Adversarial prompt'
                                        );
                                    }
                                }}
                            >
                                Copy Adversarial Prompt
                            </button>
                        </div>
                        {adversarialPrompt ? (
                            <textarea
                                className={`${fieldClass} min-h-40 font-mono text-xs`}
                                readOnly
                                value={adversarialPrompt.text}
                                aria-label="Adversarial review prompt preview"
                            />
                        ) : null}
                        <label
                            className="block"
                            htmlFor="qc-adversarial-import"
                        >
                            <span className="text-sm font-medium">
                                Adversarial review JSON
                            </span>
                            <textarea
                                id="qc-adversarial-import"
                                className={`${fieldClass} min-h-40 font-mono text-xs`}
                                value={adversarialImport}
                                onChange={(event) => {
                                    setAdversarialImport(
                                        event.target.value
                                    );
                                }}
                            />
                        </label>
                        <button
                            type="button"
                            className={buttonClass}
                            disabled={
                                busy ||
                                !adversarialPrompt ||
                                adversarialImport.trim().length === 0
                            }
                            onClick={() => {
                                void handleSaveAdversarial();
                            }}
                        >
                            Validate and Save Adversarial Review
                        </button>
                        {reviews.adversarial &&
                        reviews.adversarialStatus.currency ===
                            'current' ? (
                            <div className="space-y-3 text-sm">
                                <div>
                                    Blocking findings:{' '}
                                    {
                                        reviews.adversarial.payload
                                            .blockingDefects.length
                                    }
                                </div>
                                <ul className="space-y-2">
                                    {reviews.adversarial.payload.blockingDefects.map(
                                        (item) => (
                                            <li
                                                key={`b-${item.category}-${item.detail}`}
                                                className="rounded-lg border border-admin-danger/30 bg-admin-danger/10 px-3 py-2 text-admin-danger"
                                            >
                                                [blocking]{' '}
                                                {item.category}:{' '}
                                                {item.detail}
                                            </li>
                                        )
                                    )}
                                </ul>
                                <div>
                                    Advisory findings:{' '}
                                    {
                                        reviews.adversarial.payload
                                            .advisorySuggestions
                                            .length
                                    }
                                </div>
                                <ul className="space-y-2">
                                    {reviews.adversarial.payload.advisorySuggestions.map(
                                        (item) => (
                                            <li
                                                key={`a-${item.category}-${item.detail}`}
                                                className="rounded-lg border border-admin-warning/30 bg-admin-warning/10 px-3 py-2 text-admin-warning"
                                            >
                                                [advisory]{' '}
                                                {item.category}:{' '}
                                                {item.detail}
                                            </li>
                                        )
                                    )}
                                </ul>
                            </div>
                        ) : null}
                    </section>

                    <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6 space-y-4">
                        <h3 className="text-lg font-semibold">
                            Revision workflow
                        </h3>
                        <p className="text-sm text-admin-muted">
                            Import corrected complete JSON into this
                            draft. UUID and case identity are
                            preserved. Revision increments only when
                            canonical content changes.
                        </p>
                        <label
                            className="block"
                            htmlFor="qc-revision-instructions"
                        >
                            <span className="text-sm font-medium">
                                Optional operator instructions
                            </span>
                            <textarea
                                id="qc-revision-instructions"
                                className={`${fieldClass} min-h-24`}
                                value={revisionInstructions}
                                onChange={(event) => {
                                    setRevisionInstructions(
                                        event.target.value
                                    );
                                }}
                            />
                        </label>
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="button"
                                className={primaryButtonClass}
                                disabled={busy}
                                onClick={handleGenerateRevisionPrompt}
                            >
                                Generate Revision Prompt
                            </button>
                            <button
                                type="button"
                                className={buttonClass}
                                disabled={!revisionPrompt || busy}
                                onClick={() => {
                                    if (revisionPrompt) {
                                        void copyText(
                                            revisionPrompt,
                                            'Revision prompt'
                                        );
                                    }
                                }}
                            >
                                Copy Revision Prompt
                            </button>
                        </div>
                        {revisionPrompt ? (
                            <textarea
                                className={`${fieldClass} min-h-40 font-mono text-xs`}
                                readOnly
                                value={revisionPrompt}
                                aria-label="Revision prompt preview"
                            />
                        ) : null}
                        <label
                            className="block"
                            htmlFor="qc-revision-json"
                        >
                            <span className="text-sm font-medium">
                                Revised mystery JSON
                            </span>
                            <textarea
                                id="qc-revision-json"
                                className={`${fieldClass} min-h-48 font-mono text-xs`}
                                value={revisionRaw}
                                onChange={(event) => {
                                    setRevisionRaw(event.target.value);
                                }}
                            />
                        </label>
                        {revisionIsStale ? (
                            <p
                                className="rounded-lg border border-admin-warning/30 bg-admin-warning/10 px-4 py-3 text-sm text-admin-warning"
                                role="status"
                            >
                                Replacement JSON changed after
                                validation. Revalidate before saving.
                            </p>
                        ) : null}
                        <div className="flex flex-wrap gap-3">
                            <button
                                type="button"
                                className={buttonClass}
                                disabled={
                                    busy ||
                                    revisionRaw.trim().length === 0
                                }
                                onClick={() => {
                                    void handleValidateRevision();
                                }}
                            >
                                Validate Replacement
                            </button>
                            <button
                                type="button"
                                className={primaryButtonClass}
                                disabled={
                                    busy ||
                                    !revisionValidation?.valid ||
                                    revisionIsStale
                                }
                                onClick={() => {
                                    void handleSaveRevision();
                                }}
                            >
                                Save New Revision
                            </button>
                        </div>
                        <p className="text-xs text-admin-muted">
                            Current revision {draft.revision}. Next
                            content-changing save becomes revision{' '}
                            {draft.revision + 1}.
                        </p>
                    </section>

                    {approval ? (
                        <>
                            <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6 space-y-4">
                                <h3 className="text-lg font-semibold">
                                    Stage C — Human approval
                                </h3>
                                <p className="text-sm text-admin-muted">
                                    AI review is advisory. Only an
                                    explicit human decision may approve
                                    a draft. Approval never registers or
                                    publishes.
                                </p>
                                <dl className="grid gap-3 sm:grid-cols-2 text-sm">
                                    <div>
                                        <dt className="text-admin-muted">
                                            Readiness
                                        </dt>
                                        <dd className="font-medium">
                                            {approval.readiness.eligible
                                                ? 'Eligible'
                                                : 'Not eligible'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-admin-muted">
                                            Effective status
                                        </dt>
                                        <dd className="font-medium">
                                            {approval.effective.status}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-admin-muted">
                                            Advisory findings
                                        </dt>
                                        <dd className="font-medium">
                                            {
                                                approval.readiness
                                                    .advisoryFindingsCount
                                            }
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-admin-muted">
                                            Blind disagreement
                                        </dt>
                                        <dd className="font-medium">
                                            {String(
                                                approval.readiness
                                                    .blindDisagreement
                                            )}
                                        </dd>
                                    </div>
                                </dl>
                                <ul className="space-y-2 text-sm">
                                    {approval.readiness.checks.map(
                                        (check) => (
                                            <li
                                                key={check.id}
                                                className="rounded-lg border border-admin-border bg-admin-elevated px-3 py-2"
                                            >
                                                [{check.passed
                                                    ? 'pass'
                                                    : 'fail'}
                                                ] {check.message}
                                            </li>
                                        )
                                    )}
                                </ul>
                                {approval.readiness.blockingReasons
                                    .length > 0 ? (
                                    <div className="rounded-lg border border-admin-danger/30 bg-admin-danger/10 px-3 py-2 text-sm text-admin-danger">
                                        {approval.readiness.blockingReasons.join(
                                            ' '
                                        )}
                                    </div>
                                ) : null}
                                {approval.decision ? (
                                    <p className="text-sm text-admin-muted">
                                        Last decision:{' '}
                                        {approval.decision.decision} at{' '}
                                        {approval.decision.decidedAt}
                                        {approval.decision.notes
                                            ? ` — ${approval.decision.notes}`
                                            : ''}
                                    </p>
                                ) : null}
                                <div className="space-y-2 text-sm">
                                    <label className="flex items-center gap-2">
                                        <input
                                            type="checkbox"
                                            checked={ackSolution}
                                            onChange={(event) => {
                                                setAckSolution(
                                                    event.target.checked
                                                );
                                            }}
                                        />
                                        I reviewed the mystery and
                                        intended solution
                                    </label>
                                    {approval.readiness
                                        .requiresAdvisoryAcknowledgement ? (
                                        <label className="flex items-center gap-2">
                                            <input
                                                type="checkbox"
                                                checked={ackAdvisory}
                                                onChange={(event) => {
                                                    setAckAdvisory(
                                                        event.target
                                                            .checked
                                                    );
                                                }}
                                            />
                                            I considered advisory
                                            findings
                                        </label>
                                    ) : null}
                                    {approval.readiness
                                        .requiresDisagreementAcknowledgement ? (
                                        <label className="flex items-center gap-2">
                                            <input
                                                type="checkbox"
                                                checked={
                                                    ackDisagreement
                                                }
                                                onChange={(event) => {
                                                    setAckDisagreement(
                                                        event.target
                                                            .checked
                                                    );
                                                }}
                                            />
                                            I considered independent
                                            verdict disagreement
                                        </label>
                                    ) : null}
                                </div>
                                <label
                                    className="block"
                                    htmlFor="qc-decision-notes"
                                >
                                    <span className="text-sm font-medium">
                                        Optional human notes
                                    </span>
                                    <textarea
                                        id="qc-decision-notes"
                                        className={`${fieldClass} min-h-24`}
                                        value={decisionNotes}
                                        onChange={(event) => {
                                            setDecisionNotes(
                                                event.target.value
                                            );
                                        }}
                                    />
                                </label>
                                <div className="flex flex-wrap gap-3">
                                    <button
                                        type="button"
                                        className={primaryButtonClass}
                                        disabled={
                                            busy ||
                                            !approval.readiness
                                                .eligible ||
                                            !ackSolution ||
                                            (approval.readiness
                                                .requiresAdvisoryAcknowledgement &&
                                                !ackAdvisory) ||
                                            (approval.readiness
                                                .requiresDisagreementAcknowledgement &&
                                                !ackDisagreement)
                                        }
                                        onClick={() => {
                                            void handleDecision(
                                                'approve'
                                            );
                                        }}
                                    >
                                        Approve Draft
                                    </button>
                                    <button
                                        type="button"
                                        className={buttonClass}
                                        disabled={busy || !ackSolution}
                                        onClick={() => {
                                            void handleDecision(
                                                'request-revision'
                                            );
                                        }}
                                    >
                                        Request Revision
                                    </button>
                                    <button
                                        type="button"
                                        className={buttonClass}
                                        disabled={busy || !ackSolution}
                                        onClick={() => {
                                            void handleDecision(
                                                'reject'
                                            );
                                        }}
                                    >
                                        Reject Draft
                                    </button>
                                </div>
                            </section>

                            <section className="rounded-xl border border-admin-border bg-admin-surface p-5 sm:p-6 space-y-4">
                                <h3 className="text-lg font-semibold">
                                    Production export
                                </h3>
                                <p className="text-sm text-admin-muted">
                                    Export contains only canonical
                                    public and solution JSON. It is not
                                    automatically registered,
                                    playtested, or published.
                                </p>
                                <dl className="grid gap-3 sm:grid-cols-2 text-sm">
                                    <div>
                                        <dt className="text-admin-muted">
                                            Export eligible
                                        </dt>
                                        <dd className="font-medium">
                                            {String(
                                                approval.effective
                                                    .exportEligible
                                            )}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-admin-muted">
                                            Case identity
                                        </dt>
                                        <dd className="font-medium">
                                            {draft.case.public.id}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-admin-muted">
                                            Approved revision
                                        </dt>
                                        <dd className="font-medium">
                                            {approval.decision
                                                ?.decision === 'approve'
                                                ? approval.decision
                                                      .revision
                                                : '—'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-admin-muted">
                                            Approval timestamp
                                        </dt>
                                        <dd className="font-medium">
                                            {approval.decision
                                                ?.decision === 'approve'
                                                ? approval.decision
                                                      .decidedAt
                                                : '—'}
                                        </dd>
                                    </div>
                                </dl>
                                <div className="flex flex-wrap gap-3">
                                    <button
                                        type="button"
                                        className={primaryButtonClass}
                                        disabled={
                                            busy ||
                                            !approval.effective
                                                .exportEligible
                                        }
                                        onClick={() => {
                                            void handleDownloadExport();
                                        }}
                                    >
                                        Download Production JSON
                                    </button>
                                    <button
                                        type="button"
                                        className={buttonClass}
                                        disabled={
                                            busy ||
                                            !approval.effective
                                                .exportEligible
                                        }
                                        onClick={() => {
                                            void handleGenerateRegistrationPrompt();
                                        }}
                                    >
                                        Generate Cursor Registration
                                        Prompt
                                    </button>
                                    <button
                                        type="button"
                                        className={buttonClass}
                                        disabled={
                                            busy ||
                                            !registrationPrompt ||
                                            registrationPromptKey !==
                                                [
                                                    draft.draftId,
                                                    draft.revision,
                                                    draft.contentFingerprint,
                                                    approval.readiness
                                                        .blindReviewFingerprint,
                                                    approval.readiness
                                                        .adversarialReviewFingerprint,
                                                    approval.effective
                                                        .status,
                                                ].join(':')
                                        }
                                        onClick={() => {
                                            if (registrationPrompt) {
                                                void copyText(
                                                    registrationPrompt,
                                                    'Registration prompt'
                                                );
                                            }
                                        }}
                                    >
                                        Copy Registration Prompt
                                    </button>
                                </div>
                                {registrationPrompt &&
                                registrationPromptKey ===
                                    [
                                        draft.draftId,
                                        draft.revision,
                                        draft.contentFingerprint,
                                        approval.readiness
                                            .blindReviewFingerprint,
                                        approval.readiness
                                            .adversarialReviewFingerprint,
                                        approval.effective.status,
                                    ].join(':') ? (
                                    <textarea
                                        className={`${fieldClass} min-h-40 font-mono text-xs`}
                                        readOnly
                                        value={registrationPrompt}
                                        aria-label="Registration prompt preview"
                                    />
                                ) : null}
                            </section>
                        </>
                    ) : null}
                </>
            ) : null}
        </div>
    );
}
