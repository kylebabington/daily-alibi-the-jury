import {
    resetScrollPosition,
    waitForFonts,
} from './helpers.ts';

import type { ScenarioDefinition } from './types.ts';

export const introductionScenario: ScenarioDefinition = {
    id: 'introduction',

    async prepare(context) {
        const title = context.page.getByRole('heading', {
            level: 2,
            name: context.publicCase.title,
            exact: true,
        });

        const openCaseFile = context.page.getByRole('button', {
            name: 'OPEN CASE FILE',
        });

        await title.waitFor({ state: 'visible' });
        await openCaseFile.waitFor({ state: 'visible' });
        await waitForFonts(context.page);
        await resetScrollPosition(context.page);
    },
};
