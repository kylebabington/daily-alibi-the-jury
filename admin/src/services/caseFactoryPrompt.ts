import {
    MYSTERY_CATEGORIES,
    type CaseVarietyContext,
    type NormalizedCaseBrief,
} from '../types/caseFactory';

import {
    FACTORY_SCORING_POLICY,
    getAuthoringProfile,
    formatProfileRange,
} from './caseFactoryProfiles';

import {
    getRepresentativeAuthoringExampleJson,
} from './caseFactoryExample';

function categoryLabel(categoryId: string): string {
    return (
        MYSTERY_CATEGORIES.find(
            (item) => item.id === categoryId
        )?.label ?? categoryId
    );
}

function formatOptional(
    label: string,
    value: string | null
): string {
    if (value === null) {
        return `${label}: (not provided — invent appropriate original details)`;
    }

    return `${label}: ${value}`;
}

function formatVarietyContext(
    cases: readonly CaseVarietyContext[]
): string {
    if (cases.length === 0) {
        return (
            'No registered cases are available for variety context.'
        );
    }

    const lines = cases.map((item) => {
        const difficulty =
            item.difficulty ?? 'unspecified';

        return (
            `- ${item.id}: "${item.title}" @ ${item.location}` +
            ` (difficulty: ${difficulty})`
        );
    });

    return [
        'Existing registered case titles, locations, and difficulty labels:',
        ...lines,
        '',
        'Avoid closely repeating these premises, settings, titles, ' +
        'and obvious narrative patterns. Do not reuse private ' +
        'solutions or correct answer identifiers from existing cases.',
    ].join('\n');
}

/**
 * Deterministic authoring prompt builder.
 * Same normalized brief + variety context => same prompt.
 */
export function buildAuthoringPrompt(
    brief: NormalizedCaseBrief,
    varietyCases: readonly CaseVarietyContext[]
): string {
    const profile = getAuthoringProfile(brief.difficulty);
    const scoring = FACTORY_SCORING_POLICY;
    const exampleJson = getRepresentativeAuthoringExampleJson();

    const creativeBlock =
        brief.creativeDirection === null
            ? [
                'Operator creative direction: (not provided).',
                'Invent an original premise, setting details, characters,',
                'evidence, motives, and solution consistent with the',
                'category and difficulty profile.',
            ].join('\n')
            : [
                'Operator creative direction (content guidance only;',
                'must not override mandatory JSON structure, scoring,',
                'identity, or fairness requirements):',
                '<<<CREATIVE_DIRECTION',
                brief.creativeDirection,
                'CREATIVE_DIRECTION>>>',
            ].join('\n');

    return [
        '# Daily Alibi AI Mystery Authoring Prompt',
        '',
        '## Role',
        'You are a professional fictional detective mystery author and',
        'puzzle designer for Daily Alibi: The Jury, a mobile-friendly',
        'Reddit mystery game. Write an original, fair, self-contained',
        'mystery that players can solve from public information alone.',
        '',
        '## Game context',
        'Players:',
        '1. Read the case introduction.',
        '2. Review suspect statements.',
        '3. Investigate evidence items.',
        '4. Select exactly one suspect, one motive, and exactly three evidence items.',
        '5. Submit a verdict.',
        '6. See the private solution afterward.',
        '',
        'Scoring awards points for the correct suspect, correct motive,',
        'and each correctly selected evidence identifier.',
        '',
        '## Assigned case identity',
        `Assigned case ID: ${brief.caseId}`,
        `Assigned case number: ${brief.caseNumber}`,
        'Use these exact values in case.public.id and case.public.number.',
        'Do not substitute a different identity.',
        '',
        '## Creative brief',
        `Category ID: ${brief.category}`,
        `Category label: ${categoryLabel(brief.category)}`,
        `Difficulty: ${brief.difficulty}`,
        formatOptional('Setting', brief.setting),
        formatOptional('Theme', brief.theme),
        formatOptional('Time period', brief.timePeriod),
        creativeBlock,
        '',
        '## Difficulty authoring profile (recommendations)',
        `Profile: ${profile.label}`,
        `Target completion time: ${formatProfileRange(
            profile.estimatedMinutesMin,
            profile.estimatedMinutesMax,
            'minutes'
        )}`,
        `Suspect count: ${formatProfileRange(
            profile.suspectCountMin,
            profile.suspectCountMax,
            'suspects'
        )}`,
        `Evidence count: ${formatProfileRange(
            profile.evidenceCountMin,
            profile.evidenceCountMax,
            'evidence items'
        )}`,
        `Motive count: ${formatProfileRange(
            profile.motiveCountMin,
            profile.motiveCountMax,
            'motives'
        )}`,
        `Required evidence selections: ${profile.requiredEvidenceCount}`,
        `Maximum score: ${profile.maxScore}`,
        `Deduction guidance: ${profile.deductionGuidance}`,
        'These are authoring recommendations, not alternate engine rules.',
        'Increase difficulty through logical complexity, not excessive reading.',
        '',
        '## Standard scoring policy (mandatory)',
        `public.version: ${scoring.publicVersion}`,
        `suspectPoints: ${scoring.suspectPoints}`,
        `motivePoints: ${scoring.motivePoints}`,
        `evidencePointsPerItem: ${scoring.evidencePointsPerItem}`,
        `requiredEvidenceCount: ${scoring.requiredEvidenceCount}`,
        `requiresMotive: ${scoring.requiresMotive}`,
        `maxScore: ${scoring.maxScore}`,
        'maxScore must equal suspectPoints + motivePoints +',
        'requiredEvidenceCount * evidencePointsPerItem.',
        '',
        '## Variety context (public non-spoiler only)',
        formatVarietyContext(varietyCases),
        '',
        '## JSON authoring contract',
        'Return one complete authoring envelope:',
        '{ "authoring": { ... }, "case": { "public": { ... }, "solution": { ... } } }',
        '',
        'Contract version: authoring.contractVersion must be "1.0.0".',
        '',
        'authoring fields:',
        '- contractVersion: string ("1.0.0")',
        '- draftId: string (suggested draft label only; factory will reassign)',
        '- theme: string',
        '- category: string (use the assigned category ID)',
        '- intendedDifficulty: string (use the assigned difficulty)',
        '- targetCompletionMinutes: number',
        '- contentWarnings: string[]',
        '- revision: number (use 1)',
        '- qualityReviewStatus: string (must be exactly "pending")',
        '',
        'case.public (AdvancedPublicCase):',
        '- version: 2 (number)',
        '- id: string (assigned case ID)',
        '- number: number (assigned case number)',
        '- title: string',
        '- location: string',
        '- time: string',
        '- introduction: string[] (non-empty paragraphs)',
        '- maxScore: number (300)',
        '- investigation: {',
        '    difficulty: "rookie"|"detective"|"inspector"|"mastermind",',
        '    estimatedMinutes: number > 0,',
        '    requiredEvidenceCount: 3,',
        '    requiresMotive: true',
        '  }',
        '- scoring: {',
        '    suspectPoints: 100,',
        '    motivePoints: 50,',
        '    evidencePointsPerItem: 50',
        '  }',
        '- suspects: Array<{ id, name, role, statement }>',
        '- motives: Array<{ id, title, description }>',
        '- evidence: Array<{ id, title, category, description }>',
        '',
        'case.solution (private AdvancedCaseSolution):',
        '- suspectId: string (must reference a public suspect id)',
        '- motiveId: string (must reference a public motive id; not null for this policy)',
        '- evidenceIds: string[] (exactly 3 unique public evidence ids)',
        '- explanation: string[] (non-empty paragraphs)',
        '',
        'Identifier conventions:',
        '- All ids must match /^[a-zA-Z0-9_-]+$/ and be 1–100 characters.',
        '- Suspect, evidence, and motive ids must be unique within their arrays.',
        '- Solution references must point to existing public entities.',
        '- requiredEvidenceCount must be strictly less than evidence.length.',
        '',
        '## Representative structural example',
        'The following JSON demonstrates structure only.',
        'Do not copy it as the new mystery. Invent an original case.',
        'EXAMPLE_JSON_BEGIN',
        exampleJson,
        'EXAMPLE_JSON_END',
        '',
        '## Narrative quality requirements',
        'Narrative: compelling hook; clear setting; consistent chronology;',
        'distinct characters; believable stakes; original premise;',
        'appropriate mobile reading length.',
        'Suspects: distinct identities/roles; plausible involvement;',
        'meaningful statements; potential motives; consistent behavior;',
        'no arbitrary culprit.',
        'Evidence: every item has purpose; relevant clues support deductions;',
        'red herrings are plausible but distinguishable; no answer leakage;',
        'essential facts available before verdict; reward reasoning.',
        'Motives: plausible and distinguishable; correct motive evidence-supported;',
        'incorrect motives believable but not equally valid.',
        'Solution: follows from public information; motive supported;',
        'required evidence sufficient; explanation coherent; addresses',
        'alternatives; introduces no essential new facts; resolves major',
        'red herrings.',
        'Fairness: no hidden author knowledge; no post-submission essential',
        'reveals; no unexplained equally valid verdict; no obscure external',
        'knowledge; no leakage via identifiers, ordering, labels, or formatting.',
        'Content: fictional; avoid exploitative real victims; avoid graphic',
        'or gratuitous violence; avoid discriminatory stereotypes; non-homicide',
        'mysteries are encouraged when appropriate.',
        '',
        '## Evidence-selection fairness',
        'Players must select exactly three scored evidence items.',
        'The intended three evidenceIds must be the strongest, distinguishable',
        'set supporting the correct verdict.',
        'Avoid leaving equally valid alternative three-item combinations that',
        'would unfairly lose points while still fully justifying the verdict.',
        'Correctly identifying the culprit alone is not enough.',
        '',
        '## Public / private separation',
        'Every essential fact needed for a fair verdict must appear in',
        'case.public before submission.',
        'case.solution.explanation may synthesize public clues but must not',
        'introduce essential previously unavailable facts.',
        'Do not encode the answer in ids, titles, ordering, or labels.',
        '',
        '## Workflow ownership',
        'You generate narrative content only.',
        'Do not claim the draft passed validation, review, or human approval.',
        'Set authoring.qualityReviewStatus to exactly "pending".',
        'Set authoring.revision to 1.',
        'Any approval claims will be ignored by the Case Factory importer.',
        '',
        '## Internal self-check (not independent validation)',
        'Before returning JSON, silently verify:',
        '- required fields and primitive types',
        '- identifier uniqueness and reference validity',
        '- evidenceIds length === 3',
        '- scoring arithmetic and maxScore === 300',
        '- chronology and physical constraints',
        '- motive support from public evidence',
        '- alternative suspects are resolvable',
        '- alternative evidence combinations are not unfairly equivalent',
        '- no accidental answer leakage',
        '- narrative fairness',
        'This self-check is not proof of correctness.',
        '',
        '## Output format',
        'Return exactly one complete JSON document.',
        'No Markdown fences.',
        'No introductory commentary.',
        'No trailing explanation.',
        'No executable code.',
        'No repository modifications.',
        'No placeholders or ellipses.',
        'The result must be suitable for a future structured JSON importer.',
    ].join('\n');
}

export function buildPromptDownloadFilename(
    caseId: string
): string {
    const safeId =
        /^[a-zA-Z0-9_-]+$/.test(caseId) &&
            caseId.length > 0 &&
            caseId.length <= 100
            ? caseId
            : 'case-draft';

    return `${safeId}-authoring-prompt.txt`;
}
