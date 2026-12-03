import { describe, expect, it } from 'vitest';

import { CASE_FACTORY_LIMITS } from './caseFactoryLimits';
import { REPRESENTATIVE_AUTHORING_EXAMPLE } from './caseFactoryExample';
import { buildAdversarialReviewPrompt } from './caseFactoryAdversarialPrompt';
import { REVIEW_CONTRACT_VERSION } from '../types/caseFactoryReview';
import { validateAdversarialReviewImport } from '../../server/case-factory/reviews';

describe('buildAdversarialReviewPrompt', () => {
    const prompt = buildAdversarialReviewPrompt({
        draftId: '11111111-1111-4111-8111-111111111111',
        revision: 1,
        contentFingerprint: 'abc123',
        gameCase: REPRESENTATIVE_AUTHORING_EXAMPLE.case,
    });

    it('includes the intended solution and fairness requirements', () => {
        expect(prompt).toContain('PRIVATE SOLUTION');
        expect(prompt).toContain('"suspectId": "lena"');
        expect(prompt).toContain('scoringEvidenceDistinguishable');
        expect(prompt).toContain('alternative-valid-verdict');
        expect(prompt).toContain(
            'Could another suspect reasonably satisfy'
        );
    });

    it('matches runtime schema for combinations, severity, and limits', () => {
        expect(prompt).toContain(
            `"reviewContractVersion": "${REVIEW_CONTRACT_VERSION}"`
        );
        expect(prompt).toContain('"stage": "adversarial"');
        expect(prompt).toContain(
            'Each combination is an array of exactly 3 unique public evidence ids.'
        );
        expect(prompt).toContain(
            '["vault-camera","key-log","cardigan-photo"]'
        );
        expect(prompt).toContain(
            'severity must be exactly one of: low, moderate, high.'
        );
        expect(prompt).toContain(
            `max ${CASE_FACTORY_LIMITS.maxStringLength} characters each`
        );
        expect(prompt).toContain('max 48 items each');
        expect(prompt).toContain('max 32 items each');
        expect(prompt).toContain(
            `must not exceed ${CASE_FACTORY_LIMITS.maxRawJsonBytes} bytes`
        );

        const requiredShapeMatch = prompt.match(
            /Required shape:\n(\{[\s\S]*?\n\})\n\nField rules:/
        );
        expect(requiredShapeMatch).not.toBeNull();
        const shape = JSON.parse(requiredShapeMatch![1]!) as {
            alternativeEvidenceCombinations: string[][];
            severity: string;
        };
        expect(shape.alternativeEvidenceCombinations[0]).toHaveLength(3);
        expect(['low', 'moderate', 'high']).toContain(shape.severity);

        const validated = validateAdversarialReviewImport({
            rawText: JSON.stringify({
                ...shape,
                blockingDefects: [],
                advisorySuggestions: [],
                alternativeEvidenceCombinations: [],
                summary: 'Prompt shape is structurally importable.',
            }),
            gameCase: REPRESENTATIVE_AUTHORING_EXAMPLE.case,
        });
        expect(validated.valid).toBe(true);
    });
});
