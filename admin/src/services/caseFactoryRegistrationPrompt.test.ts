import { describe, expect, it } from 'vitest';

import { REPRESENTATIVE_AUTHORING_EXAMPLE } from './caseFactoryExample';
import { buildRegistrationPrompt } from './caseFactoryRegistrationPrompt';

describe('buildRegistrationPrompt', () => {
    const prompt = buildRegistrationPrompt({
        caseId: 'case-005',
        caseNumber: 5,
        revision: 2,
        contentFingerprint: 'abc',
        approvedAt: '2026-01-01T00:00:00.000Z',
        gameCase: REPRESENTATIVE_AUTHORING_EXAMPLE.case,
    });

    it('includes approved payload, identity, and registration restrictions', () => {
        expect(prompt).toContain('PRIVATE SOLUTION');
        expect(prompt).toContain('case.public.id: case-005');
        expect(prompt).toContain('APPROVED_EXPORT_BEGIN');
        expect(prompt).toContain('"suspectId": "lena"');
        expect(prompt).toContain('explicitly');
        expect(prompt).toContain('authorizes registration');
        expect(prompt).toContain('Do not deploy');
        expect(prompt).toContain('Do not run Devvit upload');
        expect(prompt).toContain('Do not run Devvit publish');
        expect(prompt).not.toContain('qualityReviewStatus');
        expect(prompt).not.toContain('approval.json');
    });
});
