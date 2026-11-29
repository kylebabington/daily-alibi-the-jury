import { useState } from 'react';

import CaseCard from '../components/CaseCard';

import {
    listCases,
    getLibraryStatistics,
    validateRegistry,
} from '../services/caseService';

type VersionFilter = 'all' | '1' | '2';

interface CaseLibraryProps {
    onInspect: (caseId: string) => void;
}

export default function CaseLibrary({
    onInspect,
}: CaseLibraryProps) {
    const [search, setSearch] = useState('');

    const [versionFilter, setVersionFilter] =
        useState<VersionFilter>('all');

    const cases = listCases();
    const statistics = getLibraryStatistics();
    const registry = validateRegistry();

    const query = search.trim().toLowerCase();

    const filteredCases = cases.filter((gameCase) => {
        const matchesSearch =
            gameCase.title.toLowerCase().includes(query) ||
            gameCase.id.toLowerCase().includes(query) ||
            gameCase.location.toLowerCase().includes(query);

        const matchesVersion =
            versionFilter === 'all' ||
            String(gameCase.version) === versionFilter;

        return matchesSearch && matchesVersion;
    });

    return (
        <div className="space-y-6">
            <section>
                <p
                    className="
            text-xs font-semibold uppercase
            tracking-widest text-admin-accent
          "
                >
                    Content Management
                </p>

                <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
                    Case Library
                </h2>

                <p className="mt-2 text-sm text-admin-muted">
                    Browse, inspect, and validate registered mysteries.
                </p>
            </section>

            <section
                className="
          grid grid-cols-2 gap-3
          xl:grid-cols-4
        "
            >
                {[
                    {
                        label: 'Registered Cases',
                        value: statistics.total,
                    },
                    {
                        label: 'Legacy Cases',
                        value: statistics.legacy,
                    },
                    {
                        label: 'Advanced Cases',
                        value: statistics.advanced,
                    },
                    {
                        label: 'Validated Advanced Cases',
                        value: statistics.validated,
                    },
                ].map((metric) => (
                    <article
                        key={metric.label}
                        className="
              rounded-xl border border-admin-border
              bg-admin-surface p-4
            "
                    >
                        <p className="text-xs text-admin-muted">
                            {metric.label}
                        </p>

                        <p className="mt-2 text-2xl font-bold">
                            {metric.value}
                        </p>
                    </article>
                ))}
            </section>

            <section
                className={`
          rounded-lg border p-4 text-sm
          ${registry.passed
                        ? 'border-admin-success/20 bg-admin-success/5 text-admin-success'
                        : 'border-admin-danger/20 bg-admin-danger/5 text-admin-danger'
                    }
        `}
            >
                {registry.passed ? '✓ ' : '✕ '}
                {registry.message}
            </section>

            <section
                aria-label="Case filters"
                className="
          flex flex-col gap-3
          rounded-xl border border-admin-border
          bg-admin-surface p-4
          sm:flex-row
        "
            >
                <div className="flex-1">
                    <label
                        htmlFor="case-search"
                        className="text-xs text-admin-muted"
                    >
                        Search mysteries
                    </label>

                    <input
                        id="case-search"
                        type="search"
                        value={search}
                        onChange={(event) =>
                            setSearch(event.target.value)
                        }
                        placeholder="Search by title, ID, or location..."
                        className="
              mt-1 w-full rounded-lg
              border border-admin-border
              bg-admin-background
              px-3 py-2.5 text-sm
            "
                    />
                </div>

                <div className="sm:w-48">
                    <label
                        htmlFor="version-filter"
                        className="text-xs text-admin-muted"
                    >
                        Case version
                    </label>

                    <select
                        id="version-filter"
                        value={versionFilter}
                        onChange={(event) =>
                            setVersionFilter(
                                event.target.value as VersionFilter
                            )
                        }
                        className="
              mt-1 w-full rounded-lg
              border border-admin-border
              bg-admin-background
              px-3 py-2.5 text-sm
            "
                    >
                        <option value="all">All versions</option>
                        <option value="1">Legacy V1</option>
                        <option value="2">Advanced V2</option>
                    </select>
                </div>
            </section>

            <p className="text-sm text-admin-muted">
                Showing {filteredCases.length} of {cases.length} cases
            </p>

            {filteredCases.length > 0 ? (
                <section
                    className="
            grid grid-cols-1 gap-4
            md:grid-cols-2
            2xl:grid-cols-3
          "
                >
                    {filteredCases.map((gameCase) => (
                        <CaseCard
                            key={gameCase.id}
                            gameCase={gameCase}
                            onInspect={onInspect}
                        />
                    ))}
                </section>
            ) : (
                <section
                    className="
            rounded-xl border border-admin-border
            bg-admin-surface p-10 text-center
          "
                >
                    <h3 className="font-semibold">
                        No matching cases
                    </h3>

                    <p className="mt-2 text-sm text-admin-muted">
                        Try changing your search or version filter.
                    </p>

                    <button
                        type="button"
                        onClick={() => {
                            setSearch('');
                            setVersionFilter('all');
                        }}
                        className="
              mt-4 text-sm
              text-admin-accent
              hover:underline
            "
                    >
                        Clear filters
                    </button>
                </section>
            )}
        </div>
    );
}