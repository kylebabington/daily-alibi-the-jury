import type {
    ValidationStatus,
} from '../services/caseService';

interface ValidationBadgeProps {
    status: ValidationStatus;
}

const configuration = {
    passed: {
        label: 'Validated',
        className:
            'border-admin-success/20 bg-admin-success/10 text-admin-success',
    },

    failed: {
        label: 'Failed',
        className:
            'border-admin-danger/20 bg-admin-danger/10 text-admin-danger',
    },

    limited: {
        label: 'Limited validation',
        className:
            'border-admin-warning/20 bg-admin-warning/10 text-admin-warning',
    },
};

export default function ValidationBadge({
    status,
}: ValidationBadgeProps) {
    const config = configuration[status];

    return (
        <span
            className={`
        inline-flex rounded-full border
        px-2.5 py-1 text-[10px]
        font-semibold
        ${config.className}
      `}
        >
            {config.label}
        </span>
    );
}