import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    assertSupportedCaptureOptions,
    resolveScreens,
} from './capture.ts';

import { parseCaptureOptions } from './cli.ts';

import {
    DEFAULT_OPTIONS,
    buildScreenshotFilename,
    resolveViewports,
} from './config.ts';

import {
    IMPLEMENTED_SCREENS,
    INVESTIGATION_SCREENS,
    RESULTS_SCREENS,
    VERDICT_SCREENS,
} from './scenarios/registry.ts';

test('parses valid capture arguments', () => {
    const options = parseCaptureOptions([
        '--case',
        'case-004',
        '--viewport',
        'mobile',
        '--screen',
        'introduction',
        '--mode',
        'both',
        '--headed',
    ]);

    assert.deepEqual(options, {
        caseId: 'case-004',
        viewport: 'mobile',
        screen: 'introduction',
        mode: 'both',
        headed: true,
    });
});

test('parses investigation, verdict, results, and all groups', () => {
    assert.equal(
        parseCaptureOptions(['--screen', 'investigation']).screen,
        'investigation'
    );
    assert.equal(
        parseCaptureOptions(['--screen', 'verdict']).screen,
        'verdict'
    );
    assert.equal(
        parseCaptureOptions(['--screen', 'results']).screen,
        'results'
    );
    assert.equal(
        parseCaptureOptions(['--screen', 'all']).screen,
        'all'
    );
});

test('applies default capture options', () => {
    assert.deepEqual(
        parseCaptureOptions([]),
        DEFAULT_OPTIONS
    );
});

test('rejects invalid case IDs', () => {
    assert.throws(
        () => parseCaptureOptions(['--case', 'case-4']),
        /Invalid case ID/
    );
});

test('rejects invalid viewports', () => {
    assert.throws(
        () => parseCaptureOptions(['--viewport', 'watch']),
        /Invalid viewport/
    );
});

test('rejects invalid screens', () => {
    assert.throws(
        () => parseCaptureOptions(['--screen', 'loading']),
        /Invalid screen/
    );
});

test('rejects invalid capture modes', () => {
    assert.throws(
        () => parseCaptureOptions(['--mode', 'clip']),
        /Invalid capture mode/
    );
});

test('resolves a single viewport', () => {
    const viewports = resolveViewports('desktop');

    assert.equal(viewports.length, 1);
    assert.equal(viewports[0]?.name, 'desktop');
    assert.equal(viewports[0]?.width, 1440);
    assert.equal(viewports[0]?.height, 900);
});

test('resolves all standard viewports', () => {
    const viewports = resolveViewports('all');

    assert.deepEqual(
        viewports.map((viewport) => viewport.name),
        ['mobile', 'tablet', 'desktop']
    );
});

test('allows the complete twelve-scenario suite', () => {
    assert.doesNotThrow(() => assertSupportedCaptureOptions({
        caseId: 'case-004',
        viewport: 'mobile',
        screen: 'all',
        mode: 'full-page',
        headed: false,
    }));

    assert.deepEqual(resolveScreens('all'), IMPLEMENTED_SCREENS);
    assert.equal(IMPLEMENTED_SCREENS.length, 12);
});

test('allows verdict and results groups', () => {
    assert.deepEqual(resolveScreens('verdict'), VERDICT_SCREENS);
    assert.deepEqual(resolveScreens('results'), RESULTS_SCREENS);
    assert.deepEqual(
        resolveScreens('investigation'),
        INVESTIGATION_SCREENS
    );
});

test('allows introduction and investigation scenarios', () => {
    assert.doesNotThrow(() => assertSupportedCaptureOptions({
        caseId: 'case-004',
        viewport: 'mobile',
        screen: 'introduction',
        mode: 'full-page',
        headed: false,
    }));

    assert.doesNotThrow(() => assertSupportedCaptureOptions({
        caseId: 'case-004',
        viewport: 'mobile',
        screen: 'evidence',
        mode: 'full-page',
        headed: false,
    }));

    assert.doesNotThrow(() => assertSupportedCaptureOptions({
        caseId: 'case-004',
        viewport: 'mobile',
        screen: 'results-perfect',
        mode: 'full-page',
        headed: false,
    }));
});

test('builds canonical filenames for all twelve screens and viewport variants', () => {
    const expected: Array<[
        Parameters<typeof buildScreenshotFilename>[0],
        string,
        string,
    ]> = [
        ['introduction', '01-introduction.png', '01-introduction-viewport.png'],
        ['evidence', '02-evidence.png', '02-evidence-viewport.png'],
        ['evidence-expanded', '03-evidence-expanded.png', '03-evidence-expanded-viewport.png'],
        ['suspects', '04-suspects.png', '04-suspects-viewport.png'],
        ['suspect-expanded', '05-suspect-expanded.png', '05-suspect-expanded-viewport.png'],
        ['notebook-empty', '06-notebook-empty.png', '06-notebook-empty-viewport.png'],
        ['notebook-populated', '07-notebook-populated.png', '07-notebook-populated-viewport.png'],
        ['verdict-empty', '08-verdict-empty.png', '08-verdict-empty-viewport.png'],
        ['verdict-completed', '09-verdict-completed.png', '09-verdict-completed-viewport.png'],
        ['results-perfect', '10-results-perfect.png', '10-results-perfect-viewport.png'],
        ['results-partial', '11-results-partial.png', '11-results-partial-viewport.png'],
        ['results-incorrect', '12-results-incorrect.png', '12-results-incorrect-viewport.png'],
    ];

    for (const [screen, fullPage, viewport] of expected) {
        assert.equal(
            buildScreenshotFilename(screen, 'full-page'),
            fullPage
        );
        assert.equal(
            buildScreenshotFilename(screen, 'viewport'),
            viewport
        );
    }
});
