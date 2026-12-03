import { useState } from 'react';

import AdminLayout from './components/AdminLayout';
import Dashboard from './pages/Dashboard';
import CaseLibrary from './pages/CaseLibrary';
import CaseInspector from './pages/CaseInspector';
import PlaytestLab from './pages/PlaytestLab';
import ScreenshotStudio from './pages/ScreenshotStudio';
import CaseFactory from './pages/CaseFactory';
import QualityControl from './pages/QualityControl';

import {
    navigationItems,
    type AdminPage,
} from './types/navigation';

export default function App() {
    const [activePage, setActivePage] =
        useState<AdminPage>('dashboard');

    const [selectedCaseId, setSelectedCaseId] =
        useState<string | null>(null);

    const currentPage =
        navigationItems.find(
            (item) => item.id === activePage
        ) ?? navigationItems[0];

    function handleNavigate(page: AdminPage) {
        setSelectedCaseId(null);
        setActivePage(page);
    }

    return (
        <AdminLayout
            activePage={activePage}
            onNavigate={handleNavigate}
        >
            {activePage === 'dashboard' ? (
                <Dashboard
                    onNavigate={handleNavigate}
                />
            ) : activePage === 'case-library' ? (
                selectedCaseId ? (
                    <CaseInspector
                        key={selectedCaseId}
                        caseId={selectedCaseId}
                        onBack={() => {
                            setSelectedCaseId(null);
                        }}
                    />
                ) : (
                    <CaseLibrary
                        onInspect={setSelectedCaseId}
                    />
                )
            ) : activePage === 'case-factory' ? (
                <CaseFactory />
            ) : activePage === 'quality-control' ? (
                <QualityControl onNavigate={handleNavigate} />
            ) : activePage === 'playtest-lab' ? (
                <PlaytestLab />
            ) : activePage === 'screenshots' ? (
                <ScreenshotStudio />
            ) : (
                <section className="rounded-xl border border-admin-border bg-admin-surface p-8">
                    <span
                        aria-hidden="true"
                        className="text-4xl text-admin-accent"
                    >
                        {currentPage.icon}
                    </span>

                    <h2 className="mt-4 text-2xl font-semibold">
                        {currentPage.label}
                    </h2>

                    <p className="mt-2 text-admin-muted">
                        {currentPage.description}
                    </p>

                    <div className="mt-6 inline-flex rounded-full border border-admin-warning/20 bg-admin-warning/10 px-3 py-1 text-xs text-admin-warning">
                        Not implemented yet
                    </div>
                </section>
            )}
        </AdminLayout>
    );
}