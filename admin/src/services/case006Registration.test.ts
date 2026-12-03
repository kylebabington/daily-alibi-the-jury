import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    getCaseById,
    validateCaseRegistry,
    CASES,
} from '../../../src/server/game/registry';
import { getDailyCase } from '../../../src/server/game/daily';
import { CASE_006 } from '../../../src/server/game/cases/case-006';
import { listCases, validateRegistry } from './caseService';

const CLIENT_BUNDLE = join(
    dirname(fileURLToPath(import.meta.url)),
    '../../../dist/client/game.js'
);

describe('case-006 local development registration', () => {
    it('registers case-006 without colliding and without case-005', () => {
        expect(() => validateCaseRegistry(CASES)).not.toThrow();
        expect(validateRegistry().passed).toBe(true);
        expect(getCaseById('case-006')).toBe(CASE_006);
        expect(getCaseById('case-005')).toBeUndefined();
        expect(
            CASES.filter((item) => item.public.id === 'case-006')
        ).toHaveLength(1);
        expect(
            CASES.filter((item) => item.public.number === 6)
        ).toHaveLength(1);
    });

    it('preserves the active development case and scheduler hook', () => {
        expect(getDailyCase().public.id).toBe('case-004');
    });

    it('appears in Case Library / Playtest Lab case listings', () => {
        const cases = listCases();
        const summary = cases.find((item) => item.id === 'case-006');

        expect(summary).toEqual(
            expect.objectContaining({
                id: 'case-006',
                number: 6,
                title: 'Beneath the Frost',
                location: 'Black Spruce Environmental Research Station',
                version: 2,
                difficulty: 'detective',
                estimatedMinutes: 7,
                suspectCount: 4,
                evidenceCount: 12,
                motiveCount: 4,
                maxScore: 300,
                isActive: false,
                validation: {
                    status: 'passed',
                    message: 'Advanced integrity validation passed.',
                },
            })
        );

        expect(cases.some((item) => item.id === 'case-005')).toBe(false);
        expect(cases.map((item) => item.id)).toEqual([
            'case-001',
            'case-002',
            'case-003',
            'case-004',
            'case-006',
        ]);
    });

    it('keeps the private solution out of the production client bundle', () => {
        const clientBundle = readFileSync(CLIENT_BUNDLE, 'utf8');

        expect(clientBundle).not.toContain('Adrian Cole sabotaged');
        expect(clientBundle).not.toContain('Beneath the Frost');
        expect(clientBundle).not.toContain(
            'Black Spruce Environmental Research Station'
        );
        expect(clientBundle).not.toContain(
            CASE_006.solution.evidenceIds.join(',')
        );
    });
});
