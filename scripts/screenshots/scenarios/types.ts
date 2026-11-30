import type { Page } from 'playwright';

import type { PublicCaseSnapshot } from './caseData.ts';

import type { ScreenshotScreen } from '../types.ts';

export type ScenarioContext = {
    page: Page;
    sessionId: string;
    caseId: string;
    publicCase: PublicCaseSnapshot;
    previewUrl: string;
};

export type ScenarioDefinition = {
    id: ScreenshotScreen;
    prepare: (context: ScenarioContext) => Promise<void>;
};
