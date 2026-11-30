import {
    buildPublicCompletedVerdictSelection,
} from './caseData.ts';

import {
    assertEmptyVerdictSelections,
    assertLockInDisabled,
    assertLockInEnabled,
    openVerdictScreen,
    resetScrollPosition,
    selectEvidenceByTitles,
    selectMotiveByTitle,
    selectSuspectByName,
    waitForFonts,
} from './helpers.ts';

import {
    assertNoSavedVerdict,
} from '../sessions.ts';

import type { ScenarioDefinition } from './types.ts';

export const verdictEmptyScenario: ScenarioDefinition = {
    id: 'verdict-empty',

    async prepare(context) {
        await openVerdictScreen(context.page);
        await assertEmptyVerdictSelections(
            context.page,
            context.publicCase.requiresMotive
        );
        await assertLockInDisabled(context.page);
        await assertNoSavedVerdict(context.sessionId);
        await waitForFonts(context.page);
        await resetScrollPosition(context.page);
    },
};

export const verdictCompletedScenario: ScenarioDefinition = {
    id: 'verdict-completed',

    async prepare(context) {
        const selection = buildPublicCompletedVerdictSelection(
            context.publicCase
        );

        await openVerdictScreen(context.page);

        await selectSuspectByName(
            context.page,
            selection.suspectName
        );

        if (
            selection.motiveTitle !== null &&
            context.publicCase.requiresMotive
        ) {
            await selectMotiveByTitle(
                context.page,
                selection.motiveTitle
            );
        }

        await selectEvidenceByTitles(
            context.page,
            selection.evidenceTitles
        );

        await assertLockInEnabled(context.page);
        await assertNoSavedVerdict(context.sessionId);
        await waitForFonts(context.page);
        await resetScrollPosition(context.page);
    },
};
