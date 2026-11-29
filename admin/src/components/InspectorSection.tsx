import type { ReactNode } from 'react';

interface InspectorSectionProps {
    title: string;
    description?: string;
    children: ReactNode;
}

export default function InspectorSection({
    title,
    description,
    children,
}: InspectorSectionProps) {
    return (
        <section
            className="
        min-w-0 rounded-xl
        border border-admin-border
        bg-admin-surface p-5 sm:p-6
      "
        >
            <h3 className="text-lg font-semibold">
                {title}
            </h3>

            {description && (
                <p className="mt-1 text-sm text-admin-muted">
                    {description}
                </p>
            )}

            <div className="mt-5">
                {children}
            </div>
        </section>
    );
}