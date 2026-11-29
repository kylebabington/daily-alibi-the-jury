import { useState, type ReactNode } from 'react';

import Sidebar from './Sidebar';
import Header from './Header';

import {
    navigationItems,
    type AdminPage,
} from '../types/navigation';

interface AdminLayoutProps {
    activePage: AdminPage;
    onNavigate: (page: AdminPage) => void;
    children: ReactNode;
}

export default function AdminLayout({
    activePage,
    onNavigate,
    children,
}: AdminLayoutProps) {
    const [navigationOpen, setNavigationOpen] =
        useState(false);

    const currentPage =
        navigationItems.find(
            (item) => item.id === activePage
        ) ?? navigationItems[0];

    function handleNavigate(page: AdminPage) {
        onNavigate(page);
        setNavigationOpen(false);
    }

    return (
        <div
            className="
        flex min-h-screen
        bg-admin-background text-admin-text
      "
        >
            <div
                className="
                hidden lg:block lg:sticky lg:top-0
                lg:flex lg:h-screen lg:self-start
                "
            >
                <Sidebar
                    activePage={activePage}
                    onNavigate={handleNavigate}
                />
            </div>

            {navigationOpen && (
                <div className="fixed inset-0 z-50 flex lg:hidden">
                    <button
                        type="button"
                        aria-label="Close navigation"
                        onClick={() => setNavigationOpen(false)}
                        className="
              absolute inset-0
              bg-black/70
            "
                    />

                    <div className="relative z-10 flex">
                        <Sidebar
                            activePage={activePage}
                            onNavigate={handleNavigate}
                        />
                    </div>
                </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col">
                <Header
                    page={currentPage}
                    onToggleNavigation={() =>
                        setNavigationOpen((open) => !open)
                    }
                />

                <main
                    className="
            mx-auto w-full max-w-400
            flex-1 p-4 sm:p-6 lg:p-8
          "
                >
                    {children}
                </main>
            </div>
        </div>
    );
}