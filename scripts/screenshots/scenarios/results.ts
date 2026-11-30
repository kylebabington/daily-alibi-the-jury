import {
    getCaseVerdictState,
    requestVerdictPlan,
    type VerdictPlanOutcome,
    type VerdictPlanSnapshot,
} from '../sessions.ts';

import {
    assertLockInEnabled,
    openVerdictScreen,
    resetScrollPosition,
    selectEvidenceByTitles,
    selectMotiveByTitle,
    selectSuspectByName,
    submitAccusation,
    waitForFonts,
    waitForResultsScreen,
} from './helpers.ts';

import type { ScenarioDefinition } from './types.ts';

function requireApplicablePlan(
    plan: Awaited<ReturnType<typeof requestVerdictPlan>>,
    outcome: VerdictPlanOutcome
): VerdictPlanSnapshot {
    if (!plan.applicable) {
        throw new Error(
            `Verdict plan for ${outcome} is not applicable: ${plan.reason}`
        );
    }

    return plan;
}

async function prepareResultsScenario(
    context: Parameters<ScenarioDefinition['prepare']>[0],
    outcome: VerdictPlanOutcome
): Promise<void> {
    const plan = requireApplicablePlan(
        await requestVerdictPlan(context.sessionId, outcome),
        outcome
    );

    const suspect = context.publicCase.suspects.find(
        (person) => person.id === plan.suspectId
    );

    if (!suspect) {
        throw new Error(
            `Plan suspect ${plan.suspectId} not found in public case.`
        );
    }

    const evidenceTitles = plan.evidenceIds.map((evidenceId) => {
        const evidence = context.publicCase.evidence.find(
            (item) => item.id === evidenceId
        );

        if (!evidence) {
            throw new Error(
                `Plan evidence ${evidenceId} not found in public case.`
            );
        }

        return evidence.title;
    });

    let motiveTitle: string | null = null;

    if (plan.motiveId !== null) {
        const motive = context.publicCase.motives.find(
            (item) => item.id === plan.motiveId
        );

        if (!motive) {
            throw new Error(
                `Plan motive ${plan.motiveId} not found in public case.`
            );
        }

        motiveTitle = motive.title;
    }

    await openVerdictScreen(context.page);
    await selectSuspectByName(context.page, suspect.name);

    if (motiveTitle !== null) {
        await selectMotiveByTitle(context.page, motiveTitle);
    }

    await selectEvidenceByTitles(context.page, evidenceTitles);
    await assertLockInEnabled(context.page);
    await submitAccusation(context.page);

    await waitForResultsScreen(
        context.page,
        plan.expectedHeading,
        plan.expectedScore,
        plan.maxScore
    );

    const persisted = await getCaseVerdictState(context.sessionId);

    if (persisted.verdict.score !== plan.expectedScore) {
        throw new Error(
            `Persisted score mismatch.\n` +
            `Expected: ${plan.expectedScore}\n` +
            `Actual: ${persisted.verdict.score}`
        );
    }

    if (persisted.verdict.suspectId !== plan.suspectId) {
        throw new Error(
            `Persisted suspect mismatch.\n` +
            `Expected: ${plan.suspectId}\n` +
            `Actual: ${persisted.verdict.suspectId}`
        );
    }

    if (plan.format === 'advanced') {
        if (
            persisted.verdict.motiveId !== plan.motiveId
        ) {
            throw new Error(
                `Persisted motive mismatch.\n` +
                `Expected: ${plan.motiveId}\n` +
                `Actual: ${persisted.verdict.motiveId}`
            );
        }

        const actualEvidence = [
            ...(persisted.verdict.evidenceIds ?? []),
        ].sort();
        const expectedEvidence = [...plan.evidenceIds].sort();

        if (
            actualEvidence.length !== expectedEvidence.length ||
            actualEvidence.some(
                (id, index) => id !== expectedEvidence[index]
            )
        ) {
            throw new Error(
                `Persisted evidence mismatch.\n` +
                `Expected: ${expectedEvidence.join(', ')}\n` +
                `Actual: ${actualEvidence.join(', ')}`
            );
        }

        if (!persisted.verdict.breakdown) {
            throw new Error(
                'Advanced verdict is missing score breakdown.'
            );
        }

        if (
            persisted.verdict.breakdown.total !==
            plan.expectedScore ||
            persisted.verdict.breakdown.maximum !== plan.maxScore
        ) {
            throw new Error(
                `Breakdown score mismatch.\n` +
                `Expected total/max: ${plan.expectedScore}/${plan.maxScore}\n` +
                `Actual: ${persisted.verdict.breakdown.total}/${persisted.verdict.breakdown.maximum}`
            );
        }
    } else {
        const evidenceId = plan.evidenceIds[0];

        if (persisted.verdict.evidenceId !== evidenceId) {
            throw new Error(
                `Persisted legacy evidence mismatch.\n` +
                `Expected: ${evidenceId}\n` +
                `Actual: ${persisted.verdict.evidenceId}`
            );
        }
    }

    console.log(
        `Results score verification (${outcome}): ` +
        `expected ${plan.expectedScore}/${plan.maxScore}, ` +
        `actual ${persisted.verdict.score}/${persisted.maxScore}, ` +
        `heading ${plan.expectedHeading}`
    );

    const reload = await context.page.goto(context.previewUrl, {
        waitUntil: 'networkidle',
    });

    if (!reload?.ok()) {
        throw new Error(
            `Failed to reload preview for results restoration (${context.sessionId}).`
        );
    }

    // Automatic restoration must land on results without re-submission.
    await context.page.getByRole('button', {
        name: 'OPEN CASE FILE',
    }).waitFor({ state: 'hidden' });

    await context.page.getByRole('button', {
        name: 'LOCK IN ACCUSATION',
    }).waitFor({ state: 'hidden' });

    await waitForResultsScreen(
        context.page,
        plan.expectedHeading,
        plan.expectedScore,
        plan.maxScore
    );

    const restored = await getCaseVerdictState(context.sessionId);

    if (
        restored.verdict.score !== persisted.verdict.score ||
        restored.verdict.suspectId !== persisted.verdict.suspectId
    ) {
        throw new Error(
            'Persisted verdict changed after results reload.'
        );
    }

    await waitForFonts(context.page);
    await resetScrollPosition(context.page);

    await context.page.getByRole('heading', {
        level: 2,
        name: plan.expectedHeading,
        exact: true,
    }).scrollIntoViewIfNeeded();
}

export const resultsPerfectScenario: ScenarioDefinition = {
    id: 'results-perfect',
    prepare: (context) =>
        prepareResultsScenario(context, 'perfect'),
};

export const resultsPartialScenario: ScenarioDefinition = {
    id: 'results-partial',
    prepare: (context) =>
        prepareResultsScenario(context, 'partial'),
};

export const resultsIncorrectScenario: ScenarioDefinition = {
    id: 'results-incorrect',
    prepare: (context) =>
        prepareResultsScenario(context, 'incorrect'),
};
