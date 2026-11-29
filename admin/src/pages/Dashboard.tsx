import MetricCard from '../components/MetricCard';
import type { AdminPage } from '../types/navigation';

interface DashboardProps {
    onNavigate: (page: AdminPage) => void;
}

const metrics = [
    {
        label: 'Total Cases',
        value: null,
        description: 'Case library not connected',
        icon: '▤',
    },
    {
        label: 'Ready to Publish',
        value: null,
        description: 'Publishing pipeline not connected',
        icon: '✓',
    },
    {
        label: 'Daily Players',
        value: null,
        description: 'Live analytics not connected',
        icon: '▥',
    },
    {
        label: 'Completion Rate',
        value: null,
        description: 'Live analytics not connected',
        icon: '◎',
    },
];

const pipeline = [
    {
        label: 'Generate',
        description: 'Create mysteries using AI',
    },
    {
        label: 'Validate',
        description: 'Check structure and consistency',
    },
    {
        label: 'Playtest',
        description: 'Verify the player experience',
    },
    {
        label: 'Approve',
        description: 'Review and authorize release',
    },
    {
        label: 'Publish',
        description: 'Release the daily mystery',
    },
];

const quickActions: {
    page: AdminPage;
    label: string;
    description: string;
    icon: string;
}[] = [
        {
            page: 'case-library',
            label: 'Browse Cases',
            description: 'Explore your mystery collection',
            icon: '▤',
        },
        {
            page: 'case-factory',
            label: 'AI Case Factory',
            description: 'Generate and import new mysteries',
            icon: '✦',
        },
        {
            page: 'playtest-lab',
            label: 'Open Playtest Lab',
            description: 'Test the investigation experience',
            icon: '▷',
        },
        {
            page: 'analytics',
            label: 'View Analytics',
            description: 'Review player and case performance',
            icon: '▥',
        },
    ];

export default function Dashboard({
    onNavigate,
}: DashboardProps) {
    return (
        <div className="space-y-8">
            <section>
                <p
                    className="
            text-xs font-semibold uppercase
            tracking-widest text-admin-accent
          "
                >
                    Operations Overview
                </p>

                <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                    Mystery Operations
                </h2>

                <p className="mt-2 text-sm text-admin-muted">
                    Create, validate, test, and manage your daily
                    mystery experience.
                </p>
            </section>

            {/* Overview metrics */}

            <section
                aria-label="Overview metrics"
                className="
          grid grid-cols-1 gap-4
          sm:grid-cols-2 xl:grid-cols-4
        "
            >
                {metrics.map((metric) => (
                    <MetricCard
                        key={metric.label}
                        {...metric}
                    />
                ))}
            </section>

            {/* Content production pipeline */}

            <section
                className="
          rounded-xl border border-admin-border
          bg-admin-surface p-5 sm:p-6
        "
            >
                <h3 className="text-lg font-semibold">
                    Content Production Pipeline
                </h3>

                <p className="mt-1 text-sm text-admin-muted">
                    From AI-generated mystery to daily publication.
                </p>

                <ol
                    className="
            mt-6 grid grid-cols-1 gap-3
            sm:grid-cols-2 xl:grid-cols-5
          "
                >
                    {pipeline.map((stage, index) => (
                        <li
                            key={stage.label}
                            className="
                rounded-lg border border-admin-border
                bg-admin-background p-4
              "
                        >
                            <span
                                className="
                  flex h-8 w-8 items-center
                  justify-center rounded-full
                  bg-admin-accent/10
                  text-sm font-semibold
                  text-admin-accent
                "
                            >
                                {index + 1}
                            </span>

                            <h4 className="mt-3 font-semibold">
                                {stage.label}
                            </h4>

                            <p className="mt-1 text-xs text-admin-muted">
                                {stage.description}
                            </p>
                        </li>
                    ))}
                </ol>
            </section>

            {/* Quick actions */}

            <section>
                <h3 className="text-lg font-semibold">
                    Quick Actions
                </h3>

                <div
                    className="
            mt-4 grid grid-cols-1 gap-4
            sm:grid-cols-2
          "
                >
                    {quickActions.map((action) => (
                        <button
                            key={action.page}
                            type="button"
                            onClick={() => onNavigate(action.page)}
                            className="
                flex items-center gap-4
                rounded-xl border border-admin-border
                bg-admin-surface p-5 text-left
                transition-colors
                hover:border-admin-accent/50
                hover:bg-admin-elevated
              "
                        >
                            <span
                                aria-hidden="true"
                                className="
                  flex h-12 w-12 shrink-0
                  items-center justify-center
                  rounded-lg bg-admin-accent/10
                  text-xl text-admin-accent
                "
                            >
                                {action.icon}
                            </span>

                            <div className="min-w-0 flex-1">
                                <h4 className="font-semibold">
                                    {action.label}
                                </h4>

                                <p className="mt-1 text-xs text-admin-muted">
                                    {action.description}
                                </p>
                            </div>

                            <span
                                aria-hidden="true"
                                className="text-admin-muted"
                            >
                                →
                            </span>
                        </button>
                    ))}
                </div>
            </section>

            {/* Environment status */}

            <section
                className="
          rounded-xl border border-admin-border
          bg-admin-surface p-5 sm:p-6
        "
            >
                <h3 className="text-lg font-semibold">
                    System Status
                </h3>

                <dl className="mt-4 divide-y divide-admin-border">
                    <div className="flex justify-between gap-4 py-3">
                        <dt className="text-sm text-admin-muted">
                            Administration environment
                        </dt>

                        <dd className="text-sm text-admin-success">
                            Running locally
                        </dd>
                    </div>

                    <div className="flex justify-between gap-4 py-3">
                        <dt className="text-sm text-admin-muted">
                            Case Library
                        </dt>

                        <dd className="text-sm text-admin-warning">
                            Not connected
                        </dd>
                    </div>

                    <div className="flex justify-between gap-4 py-3">
                        <dt className="text-sm text-admin-muted">
                            AI generation
                        </dt>

                        <dd className="text-sm text-admin-warning">
                            Not connected
                        </dd>
                    </div>

                    <div className="flex justify-between gap-4 py-3">
                        <dt className="text-sm text-admin-muted">
                            Production analytics
                        </dt>

                        <dd className="text-sm text-admin-warning">
                            Not connected
                        </dd>
                    </div>
                </dl>
            </section>
        </div>
    );
}