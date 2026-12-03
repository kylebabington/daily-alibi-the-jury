import { describe, expect, it } from 'vitest';

import { validateAdvancedCase } from '../../../src/server/game/integrity';

import type { NormalizedCaseBrief } from '../types/caseFactory';

import {
    REPRESENTATIVE_AUTHORING_EXAMPLE,
} from './caseFactoryExample';

import {
    FACTORY_SCORING_POLICY,
} from './caseFactoryProfiles';

import {
    buildAuthoringPrompt,
    buildPromptDownloadFilename,
} from './caseFactoryPrompt';

const baseBrief: NormalizedCaseBrief = {
    caseId: 'case-005',
    caseNumber: 5,
    category: 'sabotage',
    difficulty: 'inspector',
    setting: 'university robotics lab',
    theme: 'tampered competition scores',
    timePeriod: 'overnight maintenance window',
    creativeDirection: 'Keep stakes non-lethal.',
};

const variety = [
    {
        id: 'case-001',
        title: 'Last Train Out',
        location: 'Union Station',
        difficulty: null,
    },
    {
        id: 'case-003',
        title: 'The Midnight Paradox',
        location: 'Ashford Manor',
        difficulty: 'inspector' as const,
    },
];

describe('caseFactoryPrompt', () => {
    it('produces deterministic output for the same inputs', () => {
        const first = buildAuthoringPrompt(baseBrief, variety);
        const second = buildAuthoringPrompt(baseBrief, variety);

        expect(first).toBe(second);
    });

    it('includes assigned identity, brief, scoring, and contract requirements', () => {
        const prompt = buildAuthoringPrompt(baseBrief, variety);

        expect(prompt).toContain('case-005');
        expect(prompt).toContain('Assigned case number: 5');
        expect(prompt).toContain('Category ID: sabotage');
        expect(prompt).toContain('Difficulty: inspector');
        expect(prompt).toContain('university robotics lab');
        expect(prompt).toContain('tampered competition scores');
        expect(prompt).toContain(
            'overnight maintenance window'
        );
        expect(prompt).toContain('Keep stakes non-lethal.');
        expect(prompt).toContain(
            `suspectPoints: ${FACTORY_SCORING_POLICY.suspectPoints}`
        );
        expect(prompt).toContain(
            `motivePoints: ${FACTORY_SCORING_POLICY.motivePoints}`
        );
        expect(prompt).toContain(
            `evidencePointsPerItem: ${FACTORY_SCORING_POLICY.evidencePointsPerItem}`
        );
        expect(prompt).toContain(
            `requiredEvidenceCount: ${FACTORY_SCORING_POLICY.requiredEvidenceCount}`
        );
        expect(prompt).toContain(
            `maxScore: ${FACTORY_SCORING_POLICY.maxScore}`
        );
        expect(prompt).toContain('public.version: 2');
        expect(prompt).toContain(
            'qualityReviewStatus: string (must be exactly "pending")'
        );
        expect(prompt).toContain(
            'Return exactly one complete JSON document.'
        );
        expect(prompt).toContain('No Markdown fences.');
        expect(prompt).toContain(
            'Players must select exactly three scored evidence items.'
        );
        expect(prompt).toContain('EXAMPLE_JSON_BEGIN');
        expect(prompt).toContain('The Missing Ledger');
        expect(prompt).toContain('Last Train Out');
        expect(prompt).toContain('Ashford Manor');
    });

    it('handles missing optional creative direction', () => {
        const prompt = buildAuthoringPrompt(
            {
                ...baseBrief,
                setting: null,
                theme: null,
                timePeriod: null,
                creativeDirection: null,
            },
            variety
        );

        expect(prompt).toContain(
            '(not provided — invent appropriate original details)'
        );
        expect(prompt).toContain(
            'Operator creative direction: (not provided).'
        );
    });

    it('does not include private solutions from registered variety cases', () => {
        const prompt = buildAuthoringPrompt(baseBrief, variety);

        expect(prompt).not.toContain('suspectId: \'nina\'');
        expect(prompt).not.toContain('key-cabinet');
        expect(prompt).not.toContain('financial-fraud');
        expect(prompt).not.toContain('audit-memorandum');
        expect(prompt).toContain(
            'Do not claim the draft passed validation, review, or human approval.'
        );
    });

    it('builds safe download filenames', () => {
        expect(
            buildPromptDownloadFilename('case-005')
        ).toBe('case-005-authoring-prompt.txt');

        expect(
            buildPromptDownloadFilename('../evil')
        ).toBe('case-draft-authoring-prompt.txt');
    });

    it('keeps the representative example integrity-valid', () => {
        expect(() => {
            validateAdvancedCase(
                structuredClone(
                    REPRESENTATIVE_AUTHORING_EXAMPLE.case
                )
            );
        }).not.toThrow();
    });
});
