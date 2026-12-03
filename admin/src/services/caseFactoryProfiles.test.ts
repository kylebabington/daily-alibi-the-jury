import { describe, expect, it } from 'vitest';

import {
    AUTHORING_PROFILES,
    DIFFICULTY_OPTIONS,
    FACTORY_SCORING_POLICY,
    getAuthoringProfile,
} from './caseFactoryProfiles';

describe('caseFactoryProfiles', () => {
    it('defines all four difficulty profiles', () => {
        expect(DIFFICULTY_OPTIONS).toEqual([
            'rookie',
            'detective',
            'inspector',
            'mastermind',
        ]);

        for (const difficulty of DIFFICULTY_OPTIONS) {
            expect(AUTHORING_PROFILES[difficulty]).toBeDefined();
        }
    });

    it('matches approved contract recommendations', () => {
        expect(getAuthoringProfile('rookie')).toMatchObject({
            estimatedMinutesMin: 3,
            estimatedMinutesMax: 5,
            suspectCountMin: 3,
            suspectCountMax: 4,
            evidenceCountMin: 6,
            evidenceCountMax: 8,
            motiveCountMin: 3,
            motiveCountMax: 4,
        });

        expect(getAuthoringProfile('detective')).toMatchObject({
            estimatedMinutesMin: 5,
            estimatedMinutesMax: 8,
            suspectCountMin: 4,
            suspectCountMax: 5,
            evidenceCountMin: 8,
            evidenceCountMax: 12,
            motiveCountMin: 4,
            motiveCountMax: 5,
        });

        expect(getAuthoringProfile('inspector')).toMatchObject({
            estimatedMinutesMin: 8,
            estimatedMinutesMax: 12,
            suspectCountMin: 5,
            suspectCountMax: 6,
            evidenceCountMin: 12,
            evidenceCountMax: 16,
            motiveCountMin: 5,
            motiveCountMax: 6,
        });

        expect(getAuthoringProfile('mastermind')).toMatchObject({
            estimatedMinutesMin: 12,
            estimatedMinutesMax: 18,
            suspectCountMin: 6,
            suspectCountMax: 8,
            evidenceCountMin: 16,
            evidenceCountMax: 20,
            motiveCountMin: 6,
            motiveCountMax: 8,
        });
    });

    it('uses the standard scoring policy for every profile', () => {
        for (const difficulty of DIFFICULTY_OPTIONS) {
            const profile = getAuthoringProfile(difficulty);

            expect(profile.requiredEvidenceCount).toBe(
                FACTORY_SCORING_POLICY.requiredEvidenceCount
            );
            expect(profile.maxScore).toBe(
                FACTORY_SCORING_POLICY.maxScore
            );
            expect(profile.scoring).toEqual({
                suspectPoints:
                    FACTORY_SCORING_POLICY.suspectPoints,
                motivePoints:
                    FACTORY_SCORING_POLICY.motivePoints,
                evidencePointsPerItem:
                    FACTORY_SCORING_POLICY.evidencePointsPerItem,
                requiresMotive: true,
            });
        }
    });
});
