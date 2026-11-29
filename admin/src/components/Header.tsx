import type { NavigationItem } from '../types/navigation';

interface HeaderProps {
    page: NavigationItem;
    onToggleNavigation: () => void;
}

export default function Header({
    page,
    onToggleNavigation,
}: HeaderProps) {
    return (
        <header
            className="
        flex min-h-20 items-center
        justify-between gap-4
        border-b border-admin-border
        bg-admin-sidebar px-4 py-4
        lg:px-8
      "
        >
            <div className="flex min-w-0 items-center gap-4">
                <button
                    type="button"
                    onClick={onToggleNavigation}
                    aria-label="Toggle navigation"
                    className="
            rounded-lg border border-admin-border
            p-2 text-admin-muted
            hover:text-admin-text lg:hidden
          "
                >
                    ☰
                </button>

                <div className="min-w-0">
                    <h2 className="text-base font-semibold sm:text-xl">
                        {page.label}
                    </h2>

                    <p className="mt-1 hidden text-xs text-admin-muted sm:block">
                        {page.description}
                    </p>
                </div>
            </div>

            <div
                className="
          shrink-0 rounded-full
          border border-admin-success/20
          bg-admin-success/10 px-3 py-1
          text-[10px] font-semibold uppercase
          tracking-wider text-admin-success
        "
            >
                Local mode
            </div>
        </header>
    );
}