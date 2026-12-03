import { describe, expect, it } from 'vitest';

import {
    BRIEF_FIELD_LIMITS,
    MYSTERY_CATEGORY_IDS,
} from '../types/caseFactory';

import {
    createSurpriseBriefFields,
    validateCaseBrief,
} from './caseFactoryBrief';

import { DIFFICULTY_OPTIONS } from './caseFactoryProfiles';

function sequenceRandom(
    values: number[]
): () => number {
    let index = 0;

    return () => {
        const value = values[index] ?? 0;
        index += 1;
        return value;
    };
}

describe('caseFactoryBrief', () => {
    it('accepts a valid minimal brief', () => {
        const result = validateCaseBrief({
            caseId: 'case-005',
            caseNumber: 5,
            category: 'theft',
            difficulty: 'detective',
        });

        expect(result.ok).toBe(true);

        if (result.ok) {
            expect(result.brief.setting).toBeNull();
            expect(result.brief.theme).toBeNull();
            expect(result.brief.timePeriod).toBeNull();
            expect(result.brief.creativeDirection).toBeNull();
        }
    });

    it('accepts a valid complete brief', () => {
        const result = validateCaseBrief({
            caseId: 'case-005',
            caseNumber: 5,
            category: 'espionage',
            difficulty: 'inspector',
            setting: 'radio room',
            theme: 'compromised schedule',
            timePeriod: 'present day',
            creativeDirection: 'Focus on forged credentials.',
        });

        expect(result.ok).toBe(true);

        if (result.ok) {
            expect(result.brief.setting).toBe('radio room');
            expect(result.brief.theme).toBe(
                'compromised schedule'
            );
        }
    });

    it('rejects an invalid category', () => {
        const result = validateCaseBrief({
            caseId: 'case-005',
            caseNumber: 5,
            category: 'heist' as 'theft',
            difficulty: 'detective',
        });

        expect(result.ok).toBe(false);

        if (!result.ok) {
            expect(
                result.issues.some(
                    (issue) => issue.path === 'category'
                )
            ).toBe(true);
        }
    });

    it('rejects an invalid difficulty', () => {
        const result = validateCaseBrief({
            caseId: 'case-005',
            caseNumber: 5,
            category: 'theft',
            difficulty: 'expert' as 'detective',
        });

        expect(result.ok).toBe(false);

        if (!result.ok) {
            expect(
                result.issues.some(
                    (issue) => issue.path === 'difficulty'
                )
            ).toBe(true);
        }
    });

    it('rejects oversized creative input', () => {
        const result = validateCaseBrief({
            caseId: 'case-005',
            caseNumber: 5,
            category: 'theft',
            difficulty: 'detective',
            creativeDirection: 'x'.repeat(
                BRIEF_FIELD_LIMITS.creativeDirection + 1
            ),
        });

        expect(result.ok).toBe(false);

        if (!result.ok) {
            expect(
                result.issues.some(
                    (issue) =>
                        issue.path === 'creativeDirection'
                )
            ).toBe(true);
        }
    });

    it('trims blank optional fields to null', () => {
        const result = validateCaseBrief({
            caseId: 'case-005',
            caseNumber: 5,
            category: 'fraud',
            difficulty: 'rookie',
            setting: '   ',
            theme: '',
            timePeriod: '\n',
            creativeDirection: '  keep this  ',
        });

        expect(result.ok).toBe(true);

        if (result.ok) {
            expect(result.brief.setting).toBeNull();
            expect(result.brief.theme).toBeNull();
            expect(result.brief.timePeriod).toBeNull();
            expect(result.brief.creativeDirection).toBe(
                'keep this'
            );
        }
    });

    it('creates deterministic surprise fields with controlled randomness', () => {
        const first = createSurpriseBriefFields(
            sequenceRandom([0, 0, 0, 0, 0])
        );
        const second = createSurpriseBriefFields(
            sequenceRandom([0, 0, 0, 0, 0])
        );

        expect(first).toEqual(second);
        expect(MYSTERY_CATEGORY_IDS).toContain(first.category);
        expect(DIFFICULTY_OPTIONS).toContain(first.difficulty);
    });

    it('surprise selection stays within supported options', () => {
        const values = [
            0.99, 0.99, 0.99, 0.99, 0.99,
        ];
        const surprise = createSurpriseBriefFields(
            sequenceRandom(values)
        );

        expect(MYSTERY_CATEGORY_IDS).toContain(
            surprise.category
        );
        expect(DIFFICULTY_OPTIONS).toContain(
            surprise.difficulty
        );
        expect(surprise.setting.length).toBeGreaterThan(0);
        expect(surprise.theme.length).toBeGreaterThan(0);
        expect(surprise.timePeriod.length).toBeGreaterThan(0);
    });
});
