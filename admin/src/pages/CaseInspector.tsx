import { useState } from 'react';

import InspectorSection from '../components/InspectorSection';
import ValidationBadge from '../components/ValidationBadge';

import {
    getCaseDetails,
    validateCase,
} from '../services/caseService';

import {
    isAdvancedCase,
} from '../../../src/server/game/case';

interface CaseInspectorProps {
    caseId: string;
    onBack: () => void;
}

type InspectorTab =
    | 'overview'
    | 'suspects'
    | 'evidence'
    | 'motives'
    | 'scoring'
    | 'solution'
    | 'validation';

const tabs: {
    id: InspectorTab;
    label: string;
}[] = [
        { id: 'overview', label: 'Overview' },
        { id: 'suspects', label: 'Suspects' },
        { id: 'evidence', label: 'Evidence' },
        { id: 'motives', label: 'Motives' },
        { id: 'scoring', label: 'Scoring' },
        { id: 'solution', label: 'Solution' },
        { id: 'validation', label: 'Validation' },
    ];

export default function CaseInspector({
    caseId,
    onBack,
}: CaseInspectorProps) {
    const [activeTab, setActiveTab] =
        useState<InspectorTab>('overview');

    const [solutionVisible, setSolutionVisible] =
        useState(false);

    const gameCase = getCaseDetails(caseId);

    if (!gameCase) {
        return (
            <InspectorSection title="Case not found">
                <p className="text-admin-muted">
                    No registered case matches {caseId}.
                </p>

                <button
                    type="button"
                    onClick={onBack}
                    className="mt-4 text-admin-accent"
                >
                    ← Back to Case Library
                </button>
            </InspectorSection>
        );
    }

    const data = gameCase.public;
    const advanced = isAdvancedCase(gameCase);
    const validation = validateCase(gameCase);

    const solution = gameCase.solution;

    const correctSuspect = data.suspects.find(
        (suspect) => suspect.id === solution.suspectId
    );

    const correctEvidenceIds = isAdvancedCase(gameCase)
        ? gameCase.solution.evidenceIds
        : [gameCase.solution.evidenceId];

    const correctEvidence = data.evidence.filter(
        (evidence) => correctEvidenceIds.includes(evidence.id)
    );

    const correctMotive = isAdvancedCase(gameCase)
        ? gameCase.public.motives.find(
            (motive) =>
                motive.id === gameCase.solution.motiveId
        )
        : undefined;

    function handleTabChange(tab: InspectorTab) {
        setActiveTab(tab);
        setSolutionVisible(false);
    }

    return (
        <div className="space-y-6">

            {/* Inspector header */}

            <button
                type="button"
                onClick={onBack}
                className="
          text-sm text-admin-accent
          hover:underline
        "
            >
                ← Back to Case Library
            </button>

            <section
                className="
          rounded-xl border border-admin-border
          bg-admin-surface p-5 sm:p-6
        "
            >
                <div className="flex flex-wrap items-center gap-3">
                    <span
                        className="
              text-xs font-semibold uppercase
              tracking-widest text-admin-accent
            "
                    >
                        Case #{String(data.number).padStart(3, '0')}
                    </span>

                    <ValidationBadge status={validation.status} />

                    <span
                        className="
              rounded border border-admin-border
              px-2 py-1 text-xs text-admin-muted
            "
                    >
                        Version {advanced ? 2 : 1}
                    </span>
                </div>

                <h2 className="mt-4 text-2xl font-bold sm:text-3xl">
                    {data.title}
                </h2>

                <p className="mt-2 text-admin-muted">
                    {data.location} · {data.time}
                </p>

                <p className="mt-2 text-xs text-admin-muted">
                    Case ID: {data.id}
                </p>
            </section>

            {/* Inspector navigation */}

            <nav
                aria-label="Case inspector sections"
                className="
          flex flex-wrap gap-2
          rounded-xl border border-admin-border
          bg-admin-surface p-3
        "
            >
                {tabs.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        aria-pressed={activeTab === tab.id}
                        onClick={() => handleTabChange(tab.id)}
                        className={`
              rounded-lg px-4 py-2
              text-sm transition-colors
              ${activeTab === tab.id
                                ? 'bg-admin-accent/10 text-admin-accent'
                                : 'text-admin-muted hover:bg-admin-elevated'
                            }
            `}
                    >
                        {tab.label}
                    </button>
                ))}
            </nav>

            {/* Overview */}

            {activeTab === 'overview' && (
                <>
                    <InspectorSection title="Case Introduction">
                        <div className="space-y-4">
                            {data.introduction.map((paragraph, index) => (
                                <p
                                    key={index}
                                    className="leading-relaxed text-admin-text"
                                >
                                    {paragraph}
                                </p>
                            ))}
                        </div>
                    </InspectorSection>

                    <InspectorSection title="Case Statistics">
                        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                            {[
                                {
                                    label: 'Suspects',
                                    value: data.suspects.length,
                                },
                                {
                                    label: 'Evidence',
                                    value: data.evidence.length,
                                },
                                {
                                    label: 'Motives',
                                    value: isAdvancedCase(gameCase)
                                        ? gameCase.public.motives.length
                                        : 0,
                                },
                                {
                                    label: 'Maximum score',
                                    value: data.maxScore,
                                },
                            ].map((metric) => (
                                <div
                                    key={metric.label}
                                    className="
                    rounded-lg bg-admin-background p-4
                  "
                                >
                                    <dt className="text-xs text-admin-muted">
                                        {metric.label}
                                    </dt>

                                    <dd className="mt-2 text-2xl font-bold">
                                        {metric.value}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </InspectorSection>

                    {isAdvancedCase(gameCase) && (
                        <InspectorSection title="Investigation Rules">
                            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                {[
                                    {
                                        label: 'Difficulty',
                                        value:
                                            gameCase.public.investigation.difficulty,
                                    },
                                    {
                                        label: 'Estimated duration',
                                        value:
                                            `${gameCase.public.investigation.estimatedMinutes} minutes`,
                                    },
                                    {
                                        label: 'Required evidence',
                                        value:
                                            gameCase.public.investigation.requiredEvidenceCount,
                                    },
                                    {
                                        label: 'Requires motive',
                                        value:
                                            gameCase.public.investigation.requiresMotive
                                                ? 'Yes'
                                                : 'No',
                                    },
                                ].map((rule) => (
                                    <div
                                        key={rule.label}
                                        className="
                      rounded-lg bg-admin-background p-4
                    "
                                    >
                                        <dt className="text-xs text-admin-muted">
                                            {rule.label}
                                        </dt>

                                        <dd className="mt-2 font-semibold capitalize">
                                            {rule.value}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        </InspectorSection>
                    )}
                </>
            )}

            {/* Suspects */}

            {activeTab === 'suspects' && (
                <InspectorSection
                    title={`Suspects (${data.suspects.length})`}
                    description="All registered suspects and their statements."
                >
                    <div className="grid gap-4 xl:grid-cols-2">
                        {data.suspects.map((suspect) => (
                            <article
                                key={suspect.id}
                                className="
                  rounded-lg border border-admin-border
                  bg-admin-background p-5
                "
                            >
                                <h4 className="text-lg font-semibold">
                                    {suspect.name}
                                </h4>

                                <p className="mt-1 text-sm text-admin-accent">
                                    {suspect.role}
                                </p>

                                <blockquote
                                    className="
                    mt-4 border-l-2
                    border-admin-accent/40 pl-4
                    text-sm leading-relaxed
                    text-admin-text
                  "
                                >
                                    {suspect.statement}
                                </blockquote>

                                <p className="mt-4 text-xs text-admin-muted">
                                    ID: {suspect.id}
                                </p>
                            </article>
                        ))}
                    </div>
                </InspectorSection>
            )}

            {/* Evidence */}

            {activeTab === 'evidence' && (
                <InspectorSection
                    title={`Evidence (${data.evidence.length})`}
                    description="All evidence available during the investigation."
                >
                    <div className="grid gap-4 xl:grid-cols-2">
                        {data.evidence.map((evidence) => (
                            <article
                                key={evidence.id}
                                className="
                  rounded-lg border border-admin-border
                  bg-admin-background p-5
                "
                            >
                                <span
                                    className="
                    text-xs font-semibold uppercase
                    tracking-wider text-admin-accent
                  "
                                >
                                    {evidence.category}
                                </span>

                                <h4 className="mt-2 text-lg font-semibold">
                                    {evidence.title}
                                </h4>

                                <p
                                    className="
                    mt-3 text-sm leading-relaxed
                    text-admin-text
                  "
                                >
                                    {evidence.description}
                                </p>

                                <p className="mt-4 text-xs text-admin-muted">
                                    ID: {evidence.id}
                                </p>
                            </article>
                        ))}
                    </div>
                </InspectorSection>
            )}

            {/* Motives */}

            {activeTab === 'motives' && (
                <InspectorSection title="Motive Options">
                    {isAdvancedCase(gameCase) ? (
                        gameCase.public.motives.length > 0 ? (
                            <div className="grid gap-4 xl:grid-cols-2">
                                {gameCase.public.motives.map((motive) => (
                                    <article
                                        key={motive.id}
                                        className="
                      rounded-lg border border-admin-border
                      bg-admin-background p-5
                    "
                                    >
                                        <h4 className="font-semibold">
                                            {motive.title}
                                        </h4>

                                        <p
                                            className="
                        mt-3 text-sm leading-relaxed
                        text-admin-text
                      "
                                        >
                                            {motive.description}
                                        </p>

                                        <p className="mt-4 text-xs text-admin-muted">
                                            ID: {motive.id}
                                        </p>
                                    </article>
                                ))}
                            </div>
                        ) : (
                            <p className="text-admin-muted">
                                This case does not include motive options.
                            </p>
                        )
                    ) : (
                        <p className="text-admin-muted">
                            Legacy cases do not include motive selection.
                        </p>
                    )}
                </InspectorSection>
            )}

            {/* Scoring */}

            {activeTab === 'scoring' && (
                <InspectorSection title="Scoring Configuration">
                    <dl className="space-y-3">
                        {(
                            isAdvancedCase(gameCase)
                                ? [
                                    {
                                        label: 'Correct suspect',
                                        value:
                                            gameCase.public.scoring.suspectPoints,
                                    },
                                    {
                                        label: 'Correct motive',
                                        value:
                                            gameCase.public.scoring.motivePoints,
                                    },
                                    {
                                        label: 'Points per correct evidence item',
                                        value:
                                            gameCase.public.scoring.evidencePointsPerItem,
                                    },
                                    {
                                        label: 'Required evidence items',
                                        value:
                                            gameCase.public.investigation.requiredEvidenceCount,
                                    },
                                ]
                                : [
                                    {
                                        label: 'Correct suspect',
                                        value: 100,
                                    },
                                    {
                                        label: 'Correct evidence',
                                        value: 50,
                                    },
                                ]
                        ).map((rule) => (
                            <div
                                key={rule.label}
                                className="
                  flex justify-between gap-4
                  rounded-lg bg-admin-background p-4
                "
                            >
                                <dt className="text-sm text-admin-muted">
                                    {rule.label}
                                </dt>

                                <dd className="font-semibold">
                                    {rule.value}
                                </dd>
                            </div>
                        ))}

                        <div
                            className="
                flex justify-between gap-4
                rounded-lg border border-admin-accent/30
                bg-admin-accent/5 p-4
              "
                        >
                            <dt className="font-semibold">
                                Maximum score
                            </dt>

                            <dd className="text-xl font-bold text-admin-accent">
                                {data.maxScore}
                            </dd>
                        </div>
                    </dl>
                </InspectorSection>
            )}

            {/* Private solution */}

            {activeTab === 'solution' && (
                <InspectorSection
                    title="Private Solution"
                    description="Administrator-only mystery solution."
                >
                    <div
                        className="
              rounded-lg border border-admin-warning/30
              bg-admin-warning/5 p-4
            "
                    >
                        <p className="text-sm font-semibold text-admin-warning">
                            Spoiler warning
                        </p>

                        <p className="mt-2 text-sm text-admin-muted">
                            Revealing the solution will expose the correct
                            suspect, evidence, motive, and explanation.
                        </p>

                        <button
                            type="button"
                            onClick={() =>
                                setSolutionVisible((visible) => !visible)
                            }
                            className="
                mt-4 rounded-lg
                border border-admin-warning/30
                px-4 py-2 text-sm
                text-admin-warning
                hover:bg-admin-warning/10
              "
                        >
                            {solutionVisible
                                ? 'Hide Solution'
                                : 'Reveal Solution'}
                        </button>
                    </div>

                    {solutionVisible && (
                        <div className="mt-6 space-y-5">
                            <article className="rounded-lg bg-admin-background p-5">
                                <p className="text-xs text-admin-muted">
                                    Correct suspect
                                </p>

                                <h4 className="mt-2 text-xl font-bold text-admin-accent">
                                    {correctSuspect?.name ?? solution.suspectId}
                                </h4>

                                <p className="mt-1 text-sm text-admin-muted">
                                    {correctSuspect?.role}
                                </p>
                            </article>

                            {advanced && (
                                <article className="rounded-lg bg-admin-background p-5">
                                    <p className="text-xs text-admin-muted">
                                        Correct motive
                                    </p>

                                    <h4 className="mt-2 font-semibold">
                                        {correctMotive?.title ?? 'No motive required'}
                                    </h4>

                                    {correctMotive && (
                                        <p className="mt-2 text-sm text-admin-text">
                                            {correctMotive.description}
                                        </p>
                                    )}
                                </article>
                            )}

                            <article className="rounded-lg bg-admin-background p-5">
                                <h4 className="font-semibold">
                                    Correct Evidence
                                </h4>

                                <div className="mt-4 space-y-4">
                                    {correctEvidence.map((evidence) => (
                                        <div
                                            key={evidence.id}
                                            className="
                        border-l-2
                        border-admin-success/40 pl-4
                      "
                                        >
                                            <p className="font-semibold text-admin-success">
                                                {evidence.title}
                                            </p>

                                            <p className="mt-2 text-sm text-admin-text">
                                                {evidence.description}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </article>

                            <article className="rounded-lg bg-admin-background p-5">
                                <h4 className="font-semibold">
                                    Solution Explanation
                                </h4>

                                <div className="mt-4 space-y-4">
                                    {solution.explanation.map((paragraph, index) => (
                                        <p
                                            key={index}
                                            className="text-sm leading-relaxed"
                                        >
                                            {paragraph}
                                        </p>
                                    ))}
                                </div>
                            </article>
                        </div>
                    )}
                </InspectorSection>
            )}

            {/* Validation */}

            {activeTab === 'validation' && (
                <InspectorSection title="Case Validation">
                    <ValidationBadge status={validation.status} />

                    <p className="mt-4 text-sm text-admin-text">
                        {validation.message}
                    </p>

                    <div className="mt-5 space-y-3">
                        <div className="rounded-lg bg-admin-background p-4">
                            <h4 className="font-semibold">
                                Structural integrity
                            </h4>

                            <p className="mt-2 text-sm text-admin-muted">
                                {advanced
                                    ? 'Checked using the existing advanced case integrity validator.'
                                    : 'Comprehensive advanced validation is unavailable for legacy cases.'}
                            </p>
                        </div>

                        <div className="rounded-lg bg-admin-background p-4">
                            <h4 className="font-semibold">
                                Narrative consistency
                            </h4>

                            <p className="mt-2 text-sm text-admin-warning">
                                Not evaluated by the structural validator.
                            </p>
                        </div>

                        <div className="rounded-lg bg-admin-background p-4">
                            <h4 className="font-semibold">
                                Blind detective solvability
                            </h4>

                            <p className="mt-2 text-sm text-admin-warning">
                                Review workflow not implemented yet.
                            </p>
                        </div>

                        <div className="rounded-lg bg-admin-background p-4">
                            <h4 className="font-semibold">
                                Publication approval
                            </h4>

                            <p className="mt-2 text-sm text-admin-warning">
                                Approval workflow not implemented yet.
                            </p>
                        </div>
                    </div>
                </InspectorSection>
            )}
        </div>
    );
}