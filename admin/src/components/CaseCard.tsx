import type {
    CaseSummary,
} from '../services/caseService';

import ValidationBadge from './ValidationBadge';

interface CaseCardProps {
    gameCase: CaseSummary;
    onInspect: (caseId: string) => void;
}

export default function CaseCard({
    gameCase,
    onInspect,
}: CaseCardProps) {
    return (
        <article
            className="
        flex min-w-0 flex-col
        rounded-xl border border-admin-border
        bg-admin-surface p-5
        transition-colors
        hover:border-admin-accent/40
      "
        >
            <div className="flex flex-wrap items-center gap-2">
                <span
                    className="
            text-xs font-semibold uppercase
            tracking-wider text-admin-accent
          "
                >
                    Case #{String(gameCase.number).padStart(3, '0')}
                </span>

                <span
                    className="
            rounded border border-admin-border
            px-2 py-0.5 text-[10px]
            text-admin-muted
          "
                >
                    V{gameCase.version}
                </span>

                {gameCase.isActive && (
                    <span
                        className="
              rounded-full bg-admin-success/10
              px-2 py-0.5 text-[10px]
              text-admin-success
            "
                    >
                        Currently active
                    </span>
                )}
            </div>

            <h3 className="mt-4 text-xl font-semibold">
                {gameCase.title}
            </h3>

            <p className="mt-1 text-sm text-admin-muted">
                {gameCase.location}
            </p>

            <dl
                className="
          mt-5 grid grid-cols-2 gap-3
          rounded-lg bg-admin-background p-4
        "
            >
                <div>
                    <dt className="text-xs text-admin-muted">
                        Suspects
                    </dt>

                    <dd className="mt-1 font-semibold">
                        {gameCase.suspectCount}
                    </dd>
                </div>

                <div>
                    <dt className="text-xs text-admin-muted">
                        Evidence
                    </dt>

                    <dd className="mt-1 font-semibold">
                        {gameCase.evidenceCount}
                    </dd>
                </div>

                <div>
                    <dt className="text-xs text-admin-muted">
                        Motives
                    </dt>

                    <dd className="mt-1 font-semibold">
                        {gameCase.motiveCount}
                    </dd>
                </div>

                <div>
                    <dt className="text-xs text-admin-muted">
                        Maximum score
                    </dt>

                    <dd className="mt-1 font-semibold">
                        {gameCase.maxScore}
                    </dd>
                </div>
            </dl>

            <div
                className="
          mt-4 flex flex-wrap
          items-center gap-2
        "
            >
                <ValidationBadge
                    status={gameCase.validation.status}
                />

                {gameCase.difficulty && (
                    <span
                        className="
              rounded-full border border-admin-border
              px-2.5 py-1 text-[10px]
              capitalize text-admin-muted
            "
                    >
                        {gameCase.difficulty}
                    </span>
                )}

                {gameCase.estimatedMinutes !== null && (
                    <span className="text-xs text-admin-muted">
                        {gameCase.estimatedMinutes} min
                    </span>
                )}
            </div>

            <div className="mt-auto pt-5">
                <button
                    type="button"
                    onClick={() => onInspect(gameCase.id)}
                    className="
            w-full rounded-lg
            border border-admin-border
            px-4 py-2.5 text-sm font-medium
            text-admin-accent
            transition-colors
            hover:border-admin-accent/50
            hover:bg-admin-accent/10
          "
                >
                    Inspect Case →
                </button>
            </div>
        </article>
    );
}