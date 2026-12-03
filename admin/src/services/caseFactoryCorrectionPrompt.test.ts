import { describe, expect, it } from 'vitest';

import { CASE_FACTORY_LIMITS } from './caseFactoryLimits';
import { buildCorrectionPrompt } from './caseFactoryCorrectionPrompt';

import type {
    CaseFactoryValidationResult,
} from '../types/caseFactoryDraft';

const failure: CaseFactoryValidationResult = {
    valid: false,
    errorCount: 1,
    warningCount: 0,
    issues: [
        {
            severity: 'error',
            stage: 'production-integrity',
            code: 'INTEGRITY_FAILURE',
            path: 'case.solution.evidenceIds',
            message: 'Solution references unknown evidence.',
        },
    ],
    stages: [],
    summary: null,
    canonicalDraft: null,
};

describe('buildCorrectionPrompt', () => {
    it('includes identity, scoring, errors, and JSON-only instructions', () => {
        const prompt = buildCorrectionPrompt({
            rawText: '{"broken":true}',
            assignedIdentity: { id: 'case-005', number: 5 },
            validation: failure,
        });

        expect(prompt).toContain('case-005');
        expect(prompt).toContain('suspectPoints: 100');
        expect(prompt).toContain('INTEGRITY_FAILURE');
        expect(prompt).toContain('No Markdown fences.');
        expect(prompt).toContain('ORIGINAL_INPUT_BEGIN');
        expect(prompt).not.toContain(
            'Structural validation passed'
        );
    });

    it('omits oversized original input bodies', () => {
        const prompt = buildCorrectionPrompt({
            rawText: 'x'.repeat(
                CASE_FACTORY_LIMITS.maxCorrectionEmbedBytes + 10
            ),
            assignedIdentity: { id: 'case-005', number: 5 },
            validation: failure,
        });

        expect(prompt).toContain(
            'exceeded the safe correction embed size'
        );
        expect(prompt).not.toContain('ORIGINAL_INPUT_BEGIN');
    });
});
