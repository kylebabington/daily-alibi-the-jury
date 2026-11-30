import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    IMPLEMENTED_SCREENS,
    INVESTIGATION_SCREENS,
    RESULTS_SCREENS,
    VERDICT_SCREENS,
    getScenario,
    isImplementedScreen,
    resolveScreens,
} from './registry.ts';

test('registers all twelve implemented scenarios in order', () => {
    assert.deepEqual(IMPLEMENTED_SCREENS, [
        'introduction',
        'evidence',
        'evidence-expanded',
        'suspects',
        'suspect-expanded',
        'notebook-empty',
        'notebook-populated',
        'verdict-empty',
        'verdict-completed',
        'results-perfect',
        'results-partial',
        'results-incorrect',
    ]);

    for (const screen of IMPLEMENTED_SCREENS) {
        assert.equal(getScenario(screen).id, screen);
        assert.equal(isImplementedScreen(screen), true);
    }
});

test('investigation, verdict, and results groups have expected membership', () => {
    assert.deepEqual(INVESTIGATION_SCREENS, [
        'evidence',
        'evidence-expanded',
        'suspects',
        'suspect-expanded',
        'notebook-empty',
        'notebook-populated',
    ]);

    assert.deepEqual(VERDICT_SCREENS, [
        'verdict-empty',
        'verdict-completed',
    ]);

    assert.deepEqual(RESULTS_SCREENS, [
        'results-perfect',
        'results-partial',
        'results-incorrect',
    ]);
});

test('resolveScreens maps selection modes', () => {
    assert.deepEqual(resolveScreens('introduction'), [
        'introduction',
    ]);
    assert.deepEqual(
        resolveScreens('investigation'),
        INVESTIGATION_SCREENS
    );
    assert.deepEqual(resolveScreens('verdict'), VERDICT_SCREENS);
    assert.deepEqual(resolveScreens('results'), RESULTS_SCREENS);
    assert.deepEqual(resolveScreens('all'), IMPLEMENTED_SCREENS);
});
