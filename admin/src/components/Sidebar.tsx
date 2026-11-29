import {
    navigationGroups,
    type AdminPage,
} from '../types/navigation';

interface SidebarProps {
    activePage: AdminPage;
    onNavigate: (page: AdminPage) => void;
}

export default function Sidebar({
    activePage,
    onNavigate,
}: SidebarProps) {
    return (
        <aside
            className="
        flex w-64 shrink-0 flex-col
        border-r border-admin-border
        bg-admin-sidebar
      "
        >
            <div className="border-b border-admin-border p-6">
                <p
                    className="
            text-xs font-semibold uppercase
            tracking-widest text-admin-accent
          "
                >
                    Daily Alibi
                </p>

                <h1 className="mt-2 text-xl font-bold">
                    Command Center
                </h1>

                <p className="mt-1 text-xs text-admin-muted">
                    Mystery operations
                </p>
            </div>

            <nav
                aria-label="Administration navigation"
                className="flex-1 overflow-y-auto px-3 py-5"
            >
                {navigationGroups.map((group) => (
                    <section key={group.label} className="mb-6">
                        <h2
                            className="
                mb-2 px-3 text-[10px]
                font-semibold uppercase
                tracking-widest text-admin-muted
              "
                        >
                            {group.label}
                        </h2>

                        <div className="space-y-1">
                            {group.items.map((item) => {
                                const isActive = activePage === item.id;

                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        aria-current={
                                            isActive ? 'page' : undefined
                                        }
                                        onClick={() => onNavigate(item.id)}
                                        className={`
                      flex w-full items-center gap-3
                      rounded-lg px-3 py-2.5
                      text-left text-sm transition-colors
                      ${isActive
                                                ? 'bg-admin-accent/10 text-admin-accent'
                                                : 'text-admin-muted hover:bg-admin-elevated hover:text-admin-text'
                                            }
                    `}
                                    >
                                        <span
                                            aria-hidden="true"
                                            className="w-5 text-center text-lg"
                                        >
                                            {item.icon}
                                        </span>

                                        <span>{item.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </nav>

            <div className="border-t border-admin-border p-4">
                <div className="flex items-center gap-2">
                    <span
                        aria-hidden="true"
                        className="
              h-2 w-2 rounded-full
              bg-admin-success
            "
                    />

                    <span className="text-xs text-admin-muted">
                        Local environment
                    </span>
                </div>

                <p className="mt-2 text-[10px] text-admin-muted">
                    Daily Alibi Command Center
                </p>
            </div>
        </aside>
    );
}