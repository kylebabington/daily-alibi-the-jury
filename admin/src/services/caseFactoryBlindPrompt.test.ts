import { describe, expect, it } from 'vitest';

import { REPRESENTATIVE_AUTHORING_EXAMPLE } from './caseFactoryExample';
import { buildBlindDetectivePrompt } from './caseFactoryBlindPrompt';

describe('buildBlindDetectivePrompt', () => {
    const prompt = buildBlindDetectivePrompt({
        draftId: '11111111-1111-4111-8111-111111111111',
        revision: 1,
        contentFingerprint: 'abc123',
        publicCase: REPRESENTATIVE_AUTHORING_EXAMPLE.case.public,
    });

    it('includes the public case and review contract', () => {
        expect(prompt).toContain('PUBLIC_CASE_BEGIN');
        expect(prompt).toContain('"id": "case-007"');
        expect(prompt).toContain('reviewContractVersion');
        expect(prompt).toContain('blind-detective');
        expect(prompt).toContain('FRESH AI conversation');
    });

    it('excludes the private solution and explanation', () => {
        expect(prompt).not.toContain('"solution"');
        expect(prompt).not.toContain(
            REPRESENTATIVE_AUTHORING_EXAMPLE.case.solution
                .explanation[0]!
        );
        expect(prompt).not.toContain('PRIVATE_CASE_BEGIN');
        // Public motive/suspect ids may appear as candidates.
        expect(prompt).toContain('delay-audit');
    });

    it('is deterministic', () => {
        const again = buildBlindDetectivePrompt({
            draftId: '11111111-1111-4111-8111-111111111111',
            revision: 1,
            contentFingerprint: 'abc123',
            publicCase: REPRESENTATIVE_AUTHORING_EXAMPLE.case.public,
        });
        expect(again).toBe(prompt);
    });
});
