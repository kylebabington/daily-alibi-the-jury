import {
    describe,
    expect,
    it,
} from 'vitest';

import {
    getCaseById,
} from '../../../src/server/game/registry';

import {
    isVerdictPlanOutcome,
    planVerdict,
} from './verdictPlanner';

describe('verdictPlanner', () => {
    it('recognizes valid outcomes', () => {
        expect(isVerdictPlanOutcome('perfect')).toBe(true);
        expect(isVerdictPlanOutcome('partial')).toBe(true);
        expect(isVerdictPlanOutcome('incorrect')).toBe(true);
        expect(isVerdictPlanOutcome('other')).toBe(false);
    });

    it('plans a perfect advanced verdict for case-004', () => {
        const gameCase = getCaseById('case-004');
        expect(gameCase).toBeTruthy();

        const plan = planVerdict(gameCase!, 'perfect');

        expect(plan.applicable).toBe(true);
        if (!plan.applicable) return;

        expect(plan.format).toBe('advanced');
        expect(plan.expectedScore).toBe(plan.maxScore);
        expect(plan.expectedHeading).toBe('Perfect Verdict');
        expect(plan.evidenceIds).toHaveLength(3);
        expect(plan.motiveId).toBeTruthy();
    });

    it('plans a correct-suspect partial advanced verdict for case-004', () => {
        const gameCase = getCaseById('case-004');
        const plan = planVerdict(gameCase!, 'partial');

        expect(plan.applicable).toBe(true);
        if (!plan.applicable) return;

        expect(plan.expectedHeading).toBe('Correct Suspect');
        expect(plan.expectedScore).toBeGreaterThan(0);
        expect(plan.expectedScore).toBeLessThan(plan.maxScore);
        expect(plan.suspectId).toBe(gameCase!.solution.suspectId);
    });

    it('plans a zero-point incorrect advanced verdict for case-004', () => {
        const gameCase = getCaseById('case-004');
        const plan = planVerdict(gameCase!, 'incorrect');

        expect(plan.applicable).toBe(true);
        if (!plan.applicable) return;

        expect(plan.expectedScore).toBe(0);
        expect(plan.expectedHeading).toBe('Incorrect Verdict');
        expect(plan.suspectId).not.toBe(
            gameCase!.solution.suspectId
        );
    });

    it('plans perfect, partial, and incorrect legacy verdicts for case-001', () => {
        const gameCase = getCaseById('case-001');
        expect(gameCase).toBeTruthy();

        const perfect = planVerdict(gameCase!, 'perfect');
        expect(perfect.applicable).toBe(true);
        if (perfect.applicable) {
            expect(perfect.format).toBe('legacy');
            expect(perfect.expectedScore).toBe(150);
            expect(perfect.expectedHeading).toBe('Perfect Verdict');
            expect(perfect.evidenceIds).toHaveLength(1);
            expect(perfect.motiveId).toBeNull();
        }

        const partial = planVerdict(gameCase!, 'partial');
        expect(partial.applicable).toBe(true);
        if (partial.applicable) {
            expect(partial.expectedScore).toBe(100);
            expect(partial.expectedHeading).toBe('Correct Suspect');
        }

        const incorrect = planVerdict(gameCase!, 'incorrect');
        expect(incorrect.applicable).toBe(true);
        if (incorrect.applicable) {
            expect(incorrect.expectedScore).toBe(0);
            expect(incorrect.expectedHeading).toBe(
                'Incorrect Verdict'
            );
        }
    });
});
