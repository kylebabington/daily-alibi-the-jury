import type {
    ScreenSelection,
    ScreenshotScreen,
} from '../types.ts';

import { introductionScenario } from './introduction.ts';
import {
    evidenceExpandedScenario,
    evidenceScenario,
    suspectExpandedScenario,
    suspectsScenario,
} from './investigation.ts';
import {
    notebookEmptyScenario,
    notebookPopulatedScenario,
} from './notebook.ts';
import {
    resultsIncorrectScenario,
    resultsPartialScenario,
    resultsPerfectScenario,
} from './results.ts';
import {
    verdictCompletedScenario,
    verdictEmptyScenario,
} from './verdict.ts';
import type { ScenarioDefinition } from './types.ts';

export const INVESTIGATION_SCREENS: ScreenshotScreen[] = [
    'evidence',
    'evidence-expanded',
    'suspects',
    'suspect-expanded',
    'notebook-empty',
    'notebook-populated',
];

export const VERDICT_SCREENS: ScreenshotScreen[] = [
    'verdict-empty',
    'verdict-completed',
];

export const RESULTS_SCREENS: ScreenshotScreen[] = [
    'results-perfect',
    'results-partial',
    'results-incorrect',
];

export const IMPLEMENTED_SCREENS: ScreenshotScreen[] = [
    'introduction',
    ...INVESTIGATION_SCREENS,
    ...VERDICT_SCREENS,
    ...RESULTS_SCREENS,
];

const SCENARIOS: Record<string, ScenarioDefinition> = {
    [introductionScenario.id]: introductionScenario,
    [evidenceScenario.id]: evidenceScenario,
    [evidenceExpandedScenario.id]: evidenceExpandedScenario,
    [suspectsScenario.id]: suspectsScenario,
    [suspectExpandedScenario.id]: suspectExpandedScenario,
    [notebookEmptyScenario.id]: notebookEmptyScenario,
    [notebookPopulatedScenario.id]: notebookPopulatedScenario,
    [verdictEmptyScenario.id]: verdictEmptyScenario,
    [verdictCompletedScenario.id]: verdictCompletedScenario,
    [resultsPerfectScenario.id]: resultsPerfectScenario,
    [resultsPartialScenario.id]: resultsPartialScenario,
    [resultsIncorrectScenario.id]: resultsIncorrectScenario,
};

export function getScenario(
    screen: ScreenshotScreen
): ScenarioDefinition {
    const scenario = SCENARIOS[screen];

    if (!scenario) {
        throw new Error(
            `Unsupported screenshot scenario: ${screen}. ` +
            `Implemented scenarios: ${IMPLEMENTED_SCREENS.join(', ')}.`
        );
    }

    return scenario;
}

export function resolveScreens(
    selection: ScreenSelection
): ScreenshotScreen[] {
    if (selection === 'all') {
        return [...IMPLEMENTED_SCREENS];
    }

    if (selection === 'investigation') {
        return [...INVESTIGATION_SCREENS];
    }

    if (selection === 'verdict') {
        return [...VERDICT_SCREENS];
    }

    if (selection === 'results') {
        return [...RESULTS_SCREENS];
    }

    if (!IMPLEMENTED_SCREENS.includes(selection)) {
        throw new Error(
            `Unsupported screenshot scenario: ${selection}. ` +
            `Implemented scenarios: ${IMPLEMENTED_SCREENS.join(', ')}.`
        );
    }

    return [selection];
}

export function isImplementedScreen(
    screen: ScreenshotScreen
): boolean {
    return IMPLEMENTED_SCREENS.includes(screen);
}
