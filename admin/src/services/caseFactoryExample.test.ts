import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { validateAdvancedCase } from '../../../src/server/game/integrity';

import {
    REPRESENTATIVE_AUTHORING_EXAMPLE,
} from './caseFactoryExample';
import { FACTORY_SCORING_POLICY } from './caseFactoryProfiles';

describe('caseFactory representative example consistency', () => {
    it('remains integrity-valid and factory-policy compliant', () => {
        expect(() => {
            validateAdvancedCase(
                structuredClone(
                    REPRESENTATIVE_AUTHORING_EXAMPLE.case
                )
            );
        }).not.toThrow();

        const scoring =
            REPRESENTATIVE_AUTHORING_EXAMPLE.case.public.scoring;
        const investigation =
            REPRESENTATIVE_AUTHORING_EXAMPLE.case.public
                .investigation;

        expect(
            REPRESENTATIVE_AUTHORING_EXAMPLE.case.public.version
        ).toBe(FACTORY_SCORING_POLICY.publicVersion);
        expect(scoring.suspectPoints).toBe(
            FACTORY_SCORING_POLICY.suspectPoints
        );
        expect(scoring.motivePoints).toBe(
            FACTORY_SCORING_POLICY.motivePoints
        );
        expect(scoring.evidencePointsPerItem).toBe(
            FACTORY_SCORING_POLICY.evidencePointsPerItem
        );
        expect(investigation.requiredEvidenceCount).toBe(
            FACTORY_SCORING_POLICY.requiredEvidenceCount
        );
        expect(investigation.requiresMotive).toBe(
            FACTORY_SCORING_POLICY.requiresMotive
        );
        expect(
            REPRESENTATIVE_AUTHORING_EXAMPLE.case.public.maxScore
        ).toBe(FACTORY_SCORING_POLICY.maxScore);
    });

    it('keeps key markers aligned with the contract document', () => {
        const contractPath = resolve(
            dirname(fileURLToPath(import.meta.url)),
            '../../../docs/case-factory/AI_CASE_AUTHORING_CONTRACT.md'
        );
        const contract = readFileSync(contractPath, 'utf8');

        expect(contract).toContain('The Missing Ledger');
        expect(contract).toContain('Harborline Credit Union');
        expect(contract).toContain('"id": "case-007"');
        expect(
            REPRESENTATIVE_AUTHORING_EXAMPLE.case.public.title
        ).toBe('The Missing Ledger');
        expect(
            REPRESENTATIVE_AUTHORING_EXAMPLE.case.public.location
        ).toBe('Harborline Credit Union');
    });
});
