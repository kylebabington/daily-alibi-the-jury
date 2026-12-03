import type { AdvancedPrivateCase } from '../../../src/server/game/case';

/**
 * Deterministic Cursor registration prompt for an approved export.
 * Contains the private solution — operator must authorize explicitly.
 */
export function buildRegistrationPrompt(input: {
    caseId: string;
    caseNumber: number;
    revision: number;
    contentFingerprint: string;
    approvedAt: string;
    gameCase: AdvancedPrivateCase;
}): string {
    const exportJson = JSON.stringify(
        {
            public: input.gameCase.public,
            solution: input.gameCase.solution,
        },
        null,
        2
    );

    return [
        '# Daily Alibi — Cursor Production Registration Prompt',
        '',
        'WARNING: This prompt contains the PRIVATE SOLUTION.',
        'Do not share it publicly.',
        '',
        '## Authorization gate (mandatory)',
        'Do NOT modify any production files until the operator explicitly',
        'authorizes registration in this conversation.',
        'If authorization is missing or unclear, stop and ask.',
        '',
        '## Approved mystery identity',
        `case.public.id: ${input.caseId}`,
        `case.public.number: ${input.caseNumber}`,
        `Approved draft revision (informational): ${input.revision}`,
        `Approved content fingerprint (informational): ${input.contentFingerprint}`,
        `Approved at (informational): ${input.approvedAt}`,
        '',
        '## Canonical AdvancedPrivateCase export (data only)',
        'APPROVED_EXPORT_BEGIN',
        exportJson,
        'APPROVED_EXPORT_END',
        '',
        '## Repository instructions',
        '1. Inspect the actual repository state before changing anything.',
        '2. Verify current production registry compatibility for this identity.',
        '3. If the identity collides or the schema is incompatible, STOP and report.',
        '4. Create a typed production case module following existing conventions',
        '   under src/server/game/cases/ (for example case-NNN.ts).',
        '5. Export an AdvancedPrivateCase constant matching the approved payload.',
        '6. Add the case to the existing production registry module.',
        '7. Run production integrity validation and registry validation.',
        '8. Run relevant automated tests.',
        '9. Playtest the registered development case in Playtest Lab.',
        '10. Preserve public/private solution boundaries.',
        '',
        '## Absolute prohibitions',
        '- Do not deploy.',
        '- Do not run Devvit upload.',
        '- Do not run Devvit publish.',
        '- Do not change automatic production scheduling.',
        '- Do not make unrelated gameplay modifications.',
        '- Do not add or change dependencies.',
        '- Do not claim the case is published.',
        '',
        '## Output expectation',
        'After explicit authorization, make the minimal typed registration changes,',
        'revalidate, and report exact files touched plus verification results.',
    ].join('\n');
}
