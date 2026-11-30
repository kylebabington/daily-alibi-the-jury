import type { Page } from 'playwright';

import {
    getProgress,
} from '../sessions.ts';

import {
    buildExpectedPersistedNotebook,
    buildNotebookPopulationPlan,
} from './caseData.ts';

import {
    notebookSuspectArticle,
    openCaseFile,
    pinEvidence,
    progressMatchesExpectation,
    resetScrollPosition,
    selectInvestigationTab,
    setSuspectStatus,
    waitForFonts,
    waitForPersistedProgress,
} from './helpers.ts';

import type { ScenarioDefinition } from './types.ts';

async function assertEmptyNotebook(page: Page): Promise<void> {
    await page.getByRole('heading', {
        level: 2,
        name: 'Detective Notebook',
        exact: true,
    }).waitFor({ state: 'visible' });

    await page.getByText('No evidence pinned yet.', {
        exact: true,
    }).waitFor({ state: 'visible' });

    const notes = page.locator('#detective-notes');
    await notes.waitFor({ state: 'visible' });

    const value = await notes.inputValue();

    if (value !== '') {
        throw new Error(
            `Expected empty notebook notes, found ${JSON.stringify(value)}.`
        );
    }
}

export const notebookEmptyScenario: ScenarioDefinition = {
    id: 'notebook-empty',

    async prepare(context) {
        await openCaseFile(context.page);
        await selectInvestigationTab(context.page, 'notebook');
        await assertEmptyNotebook(context.page);
        await waitForFonts(context.page);
        await resetScrollPosition(context.page);
    },
};

export const notebookPopulatedScenario: ScenarioDefinition = {
    id: 'notebook-populated',

    async prepare(context) {
        const plan = buildNotebookPopulationPlan(
            context.publicCase
        );
        const expectedNotebook = buildExpectedPersistedNotebook(
            context.caseId,
            plan
        );

        await openCaseFile(context.page);
        await selectInvestigationTab(context.page, 'evidence');

        for (const evidence of plan.evidenceToPin) {
            await pinEvidence(context.page, evidence);
        }

        await selectInvestigationTab(context.page, 'notebook');

        const notes = context.page.locator('#detective-notes');
        await notes.fill(plan.notes);

        for (const assignment of plan.statusAssignments) {
            await setSuspectStatus(
                context.page,
                assignment.suspect,
                assignment.label
            );
        }

        const expectedProgress = {
            caseId: context.caseId,
            notes: expectedNotebook.notes,
            pinnedEvidenceIds: expectedNotebook.pinnedEvidenceIds,
            suspectStatuses: expectedNotebook.suspectStatuses,
            activeTab: 'notebook' as const,
            screen: 'investigate' as const,
        };

        await waitForPersistedProgress(
            context.sessionId,
            context.caseId,
            expectedProgress
        );

        const response = await context.page.goto(
            context.previewUrl,
            {
                waitUntil: 'networkidle',
            }
        );

        if (!response?.ok()) {
            throw new Error(
                `Failed to reload preview for session ${context.sessionId}.`
            );
        }

        // Restoration must land on investigate + notebook automatically.
        await context.page.getByRole('button', {
            name: 'OPEN CASE FILE',
        }).waitFor({ state: 'hidden' });

        await context.page.getByRole('button', {
            name: 'notebook',
            pressed: true,
        }).waitFor({ state: 'visible' });

        await context.page.getByRole('heading', {
            level: 2,
            name: 'Detective Notebook',
            exact: true,
        }).waitFor({ state: 'visible' });

        const restoredNotes = context.page.locator(
            '#detective-notes'
        );
        const restoredValue = await restoredNotes.inputValue();

        if (restoredValue !== plan.notes) {
            throw new Error(
                'Restored notebook notes did not match expected notes.\n' +
                `Expected: ${JSON.stringify(plan.notes)}\n` +
                `Actual: ${JSON.stringify(restoredValue)}`
            );
        }

        const pinnedSection = context.page
            .locator('section')
            .filter({
                has: context.page.getByRole('heading', {
                    level: 3,
                    name: 'Pinned Evidence',
                    exact: true,
                }),
            });

        for (const evidence of plan.evidenceToPin) {
            await pinnedSection.getByRole('button', {
                name: evidence.title,
                exact: true,
            }).waitFor({ state: 'visible' });
        }

        for (const assignment of plan.statusAssignments) {
            const article = notebookSuspectArticle(
                context.page,
                assignment.suspect
            );

            await article.getByRole('button', {
                name: assignment.label,
                pressed: true,
            }).waitFor({ state: 'visible' });
        }

        const persisted = await getProgress(
            context.sessionId,
            context.caseId
        );

        if (
            !persisted ||
            !progressMatchesExpectation(persisted, expectedProgress)
        ) {
            throw new Error(
                'Persisted progress no longer matched after reload.\n' +
                `Expected: ${JSON.stringify(expectedProgress, null, 2)}\n` +
                `Actual: ${JSON.stringify(persisted, null, 2)}`
            );
        }

        await waitForFonts(context.page);
        await resetScrollPosition(context.page);
    },
};
