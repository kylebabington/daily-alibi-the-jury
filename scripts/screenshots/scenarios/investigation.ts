import {
    selectEvidenceForExpansion,
    selectSuspectForExpansion,
} from './caseData.ts';

import {
    expandEvidenceCard,
    expandSuspectCard,
    openCaseFile,
    resetScrollPosition,
    selectInvestigationTab,
    waitForFonts,
} from './helpers.ts';

import type { ScenarioDefinition } from './types.ts';

export const evidenceScenario: ScenarioDefinition = {
    id: 'evidence',

    async prepare(context) {
        const evidence = selectEvidenceForExpansion(
            context.publicCase
        );

        await openCaseFile(context.page);
        await selectInvestigationTab(context.page, 'evidence');

        await context.page.getByRole('heading', {
            level: 3,
            name: evidence.title,
            exact: true,
        }).waitFor({ state: 'visible' });

        await waitForFonts(context.page);
        await resetScrollPosition(context.page);
    },
};

export const evidenceExpandedScenario: ScenarioDefinition = {
    id: 'evidence-expanded',

    async prepare(context) {
        const evidence = selectEvidenceForExpansion(
            context.publicCase
        );

        await openCaseFile(context.page);
        await selectInvestigationTab(context.page, 'evidence');
        await expandEvidenceCard(context.page, evidence);
        await waitForFonts(context.page);
    },
};

export const suspectsScenario: ScenarioDefinition = {
    id: 'suspects',

    async prepare(context) {
        const suspect = selectSuspectForExpansion(
            context.publicCase
        );

        await openCaseFile(context.page);
        await selectInvestigationTab(context.page, 'suspects');

        await context.page.getByRole('heading', {
            level: 3,
            name: suspect.name,
            exact: true,
        }).waitFor({ state: 'visible' });

        await waitForFonts(context.page);
        await resetScrollPosition(context.page);
    },
};

export const suspectExpandedScenario: ScenarioDefinition = {
    id: 'suspect-expanded',

    async prepare(context) {
        const suspect = selectSuspectForExpansion(
            context.publicCase
        );

        await openCaseFile(context.page);
        await selectInvestigationTab(context.page, 'suspects');
        await expandSuspectCard(context.page, suspect);
        await waitForFonts(context.page);
    },
};
