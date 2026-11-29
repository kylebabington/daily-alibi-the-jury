interface MetricCardProps {
    label: string;
    value: string | number | null;
    description: string;
    icon: string;
}

export default function MetricCard({
    label,
    value,
    description,
    icon,
}: MetricCardProps) {
    return (
        <article
            className="
        min-w-0 rounded-xl
        border border-admin-border
        bg-admin-surface p-5
      "
        >
            <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium text-admin-muted">
                    {label}
                </h3>

                <span
                    aria-hidden="true"
                    className="
            flex h-9 w-9 shrink-0
            items-center justify-center
            rounded-lg bg-admin-accent/10
            text-lg text-admin-accent
          "
                >
                    {icon}
                </span>
            </div>

            <p className="mt-4 text-3xl font-bold">
                {value ?? '—'}
            </p>

            <p className="mt-2 text-xs text-admin-muted">
                {description}
            </p>
        </article>
    );
}