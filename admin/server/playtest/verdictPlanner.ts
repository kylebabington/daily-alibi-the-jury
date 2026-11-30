import {
    isAdvancedCase,
    scoreCase,
    type AnyPrivateCase,
} from '../../../src/server/game/case';

import {
    calculateMaximumScore,
    scoreAdvancedVerdict,
} from '../../../src/server/game/scoring';

import {
    createSavedVerdict,
} from '../../../src/server/game/submission';

export type VerdictPlanOutcome =
    | 'perfect'
    | 'partial'
    | 'incorrect';

export type ResultHeading =
    | 'Perfect Verdict'
    | 'Correct Suspect'
    | 'Incorrect Verdict';

export type VerdictPlan = {
    applicable: true;
    outcome: VerdictPlanOutcome;
    caseId: string;
    format: 'legacy' | 'advanced';
    maxScore: number;
    expectedScore: number;
    expectedHeading: ResultHeading;
    suspectId: string;
    motiveId: string | null;
    evidenceIds: string[];
};

export type VerdictPlanUnavailable = {
    applicable: false;
    outcome: VerdictPlanOutcome;
    caseId: string;
    reason: string;
    constructible: false;
};

export type VerdictPlanResult =
    | VerdictPlan
    | VerdictPlanUnavailable;

function classifyHeading(
    score: number,
    maxScore: number,
    suspectId: string,
    solutionSuspectId: string
): ResultHeading {
    if (score === maxScore) {
        return 'Perfect Verdict';
    }

    if (suspectId === solutionSuspectId) {
        return 'Correct Suspect';
    }

    return 'Incorrect Verdict';
}

function uniqueIds(ids: string[]): string[] {
    return [...new Set(ids)];
}

function pickFirstN(
    ids: string[],
    count: number
): string[] | null {
    if (ids.length < count) {
        return null;
    }

    return ids.slice(0, count);
}

function buildPayload(
    gameCase: AnyPrivateCase,
    suspectId: string,
    motiveId: string | null,
    evidenceIds: string[]
): unknown {
    if (isAdvancedCase(gameCase)) {
        return {
            caseId: gameCase.public.id,
            suspectId,
            motiveId,
            evidenceIds,
        };
    }

    const evidenceId = evidenceIds[0];

    if (!evidenceId || evidenceIds.length !== 1) {
        throw new Error(
            'Legacy verdicts require exactly one evidence ID.'
        );
    }

    return {
        caseId: gameCase.public.id,
        suspectId,
        evidenceId,
    };
}

function scoreValidatedSelection(
    gameCase: AnyPrivateCase,
    suspectId: string,
    motiveId: string | null,
    evidenceIds: string[]
): {
    score: number;
    maxScore: number;
    heading: ResultHeading;
} {
    const payload = buildPayload(
        gameCase,
        suspectId,
        motiveId,
        evidenceIds
    );

    // Production submission validation must accept the payload.
    const saved = createSavedVerdict(gameCase, payload);
    const score = saved.score;

    const maxScore = isAdvancedCase(gameCase)
        ? calculateMaximumScore(gameCase)
        : gameCase.public.maxScore;

    // Cross-check with production scoring helpers.
    if (isAdvancedCase(gameCase)) {
        const breakdown = scoreAdvancedVerdict(gameCase, {
            caseId: gameCase.public.id,
            suspectId,
            motiveId,
            evidenceIds,
        });

        if (breakdown.total !== score) {
            throw new Error(
                `Score mismatch between submission and scoring engine: ${score} vs ${breakdown.total}.`
            );
        }
    } else {
        const evidenceId = evidenceIds[0]!;
        const computed = scoreCase(
            gameCase,
            suspectId,
            evidenceId
        );

        if (computed !== score) {
            throw new Error(
                `Score mismatch between submission and scoring engine: ${score} vs ${computed}.`
            );
        }
    }

    const solutionSuspectId = isAdvancedCase(gameCase)
        ? gameCase.solution.suspectId
        : gameCase.solution.suspectId;

    return {
        score,
        maxScore,
        heading: classifyHeading(
            score,
            maxScore,
            suspectId,
            solutionSuspectId
        ),
    };
}

function planPerfect(
    gameCase: AnyPrivateCase
): VerdictPlanResult {
    if (isAdvancedCase(gameCase)) {
        const evidenceIds = [
            ...gameCase.solution.evidenceIds,
        ];
        const motiveId = gameCase.public.investigation.requiresMotive
            ? gameCase.solution.motiveId
            : null;

        const scored = scoreValidatedSelection(
            gameCase,
            gameCase.solution.suspectId,
            motiveId,
            evidenceIds
        );

        if (scored.score !== scored.maxScore) {
            return {
                applicable: false,
                outcome: 'perfect',
                caseId: gameCase.public.id,
                reason:
                    'Solution selection did not produce a perfect score under production scoring.',
                constructible: false,
            };
        }

        return {
            applicable: true,
            outcome: 'perfect',
            caseId: gameCase.public.id,
            format: 'advanced',
            maxScore: scored.maxScore,
            expectedScore: scored.score,
            expectedHeading: 'Perfect Verdict',
            suspectId: gameCase.solution.suspectId,
            motiveId,
            evidenceIds,
        };
    }

    const scored = scoreValidatedSelection(
        gameCase,
        gameCase.solution.suspectId,
        null,
        [gameCase.solution.evidenceId]
    );

    if (scored.score !== scored.maxScore) {
        return {
            applicable: false,
            outcome: 'perfect',
            caseId: gameCase.public.id,
            reason:
                'Legacy solution selection did not produce a perfect score.',
            constructible: false,
        };
    }

    return {
        applicable: true,
        outcome: 'perfect',
        caseId: gameCase.public.id,
        format: 'legacy',
        maxScore: scored.maxScore,
        expectedScore: scored.score,
        expectedHeading: 'Perfect Verdict',
        suspectId: gameCase.solution.suspectId,
        motiveId: null,
        evidenceIds: [gameCase.solution.evidenceId],
    };
}

function planPartial(
    gameCase: AnyPrivateCase
): VerdictPlanResult {
    if (isAdvancedCase(gameCase)) {
        const required =
            gameCase.public.investigation.requiredEvidenceCount;
        const solutionEvidence = new Set(
            gameCase.solution.evidenceIds
        );
        const wrongEvidence = gameCase.public.evidence
            .map((item) => item.id)
            .filter((id) => !solutionEvidence.has(id));

        const evidenceIds = pickFirstN(wrongEvidence, required);

        if (!evidenceIds) {
            return {
                applicable: false,
                outcome: 'partial',
                caseId: gameCase.public.id,
                reason:
                    `Not enough non-solution evidence to fill required count (${required}).`,
                constructible: false,
            };
        }

        let motiveId: string | null = null;

        if (gameCase.public.investigation.requiresMotive) {
            const wrongMotive = gameCase.public.motives.find(
                (motive) =>
                    motive.id !== gameCase.solution.motiveId
            );

            if (!wrongMotive) {
                return {
                    applicable: false,
                    outcome: 'partial',
                    caseId: gameCase.public.id,
                    reason:
                        'No incorrect motive available for a correct-suspect partial plan.',
                    constructible: false,
                };
            }

            motiveId = wrongMotive.id;
        }

        const scored = scoreValidatedSelection(
            gameCase,
            gameCase.solution.suspectId,
            motiveId,
            evidenceIds
        );

        if (
            scored.score <= 0 ||
            scored.score >= scored.maxScore ||
            scored.heading !== 'Correct Suspect'
        ) {
            return {
                applicable: false,
                outcome: 'partial',
                caseId: gameCase.public.id,
                reason:
                    `Constructed advanced selection scored ${scored.score}/${scored.maxScore} ` +
                    `with heading "${scored.heading}", which is not a valid Correct Suspect partial.`,
                constructible: false,
            };
        }

        return {
            applicable: true,
            outcome: 'partial',
            caseId: gameCase.public.id,
            format: 'advanced',
            maxScore: scored.maxScore,
            expectedScore: scored.score,
            expectedHeading: 'Correct Suspect',
            suspectId: gameCase.solution.suspectId,
            motiveId,
            evidenceIds,
        };
    }

    const wrongEvidence = gameCase.public.evidence.find(
        (item) => item.id !== gameCase.solution.evidenceId
    );

    if (!wrongEvidence) {
        return {
            applicable: false,
            outcome: 'partial',
            caseId: gameCase.public.id,
            reason:
                'No incorrect evidence available for a legacy correct-suspect partial plan.',
            constructible: false,
        };
    }

    const scored = scoreValidatedSelection(
        gameCase,
        gameCase.solution.suspectId,
        null,
        [wrongEvidence.id]
    );

    if (
        scored.score <= 0 ||
        scored.score >= scored.maxScore ||
        scored.heading !== 'Correct Suspect'
    ) {
        return {
            applicable: false,
            outcome: 'partial',
            caseId: gameCase.public.id,
            reason:
                `Constructed legacy selection scored ${scored.score}/${scored.maxScore} ` +
                `with heading "${scored.heading}", which is not a valid Correct Suspect partial.`,
            constructible: false,
        };
    }

    return {
        applicable: true,
        outcome: 'partial',
        caseId: gameCase.public.id,
        format: 'legacy',
        maxScore: scored.maxScore,
        expectedScore: scored.score,
        expectedHeading: 'Correct Suspect',
        suspectId: gameCase.solution.suspectId,
        motiveId: null,
        evidenceIds: [wrongEvidence.id],
    };
}

function planIncorrect(
    gameCase: AnyPrivateCase
): VerdictPlanResult {
    if (isAdvancedCase(gameCase)) {
        const required =
            gameCase.public.investigation.requiredEvidenceCount;
        const wrongSuspect = gameCase.public.suspects.find(
            (suspect) =>
                suspect.id !== gameCase.solution.suspectId
        );

        if (!wrongSuspect) {
            return {
                applicable: false,
                outcome: 'incorrect',
                caseId: gameCase.public.id,
                reason: 'No incorrect suspect available.',
                constructible: false,
            };
        }

        const solutionEvidence = new Set(
            gameCase.solution.evidenceIds
        );
        const wrongEvidence = gameCase.public.evidence
            .map((item) => item.id)
            .filter((id) => !solutionEvidence.has(id));

        const evidenceIds = pickFirstN(wrongEvidence, required);

        if (!evidenceIds) {
            return {
                applicable: false,
                outcome: 'incorrect',
                caseId: gameCase.public.id,
                reason:
                    `Not enough non-solution evidence to construct a zero-point advanced verdict ` +
                    `(need ${required}).`,
                constructible: false,
            };
        }

        let motiveId: string | null = null;

        if (gameCase.public.investigation.requiresMotive) {
            const wrongMotive = gameCase.public.motives.find(
                (motive) =>
                    motive.id !== gameCase.solution.motiveId
            );

            if (!wrongMotive) {
                return {
                    applicable: false,
                    outcome: 'incorrect',
                    caseId: gameCase.public.id,
                    reason:
                        'No incorrect motive available for a zero-point advanced verdict.',
                    constructible: false,
                };
            }

            motiveId = wrongMotive.id;
        }

        const scored = scoreValidatedSelection(
            gameCase,
            wrongSuspect.id,
            motiveId,
            evidenceIds
        );

        if (
            scored.score !== 0 ||
            scored.heading !== 'Incorrect Verdict'
        ) {
            return {
                applicable: false,
                outcome: 'incorrect',
                caseId: gameCase.public.id,
                reason:
                    `Constructed advanced selection scored ${scored.score} ` +
                    `with heading "${scored.heading}", not a zero-point Incorrect Verdict.`,
                constructible: false,
            };
        }

        return {
            applicable: true,
            outcome: 'incorrect',
            caseId: gameCase.public.id,
            format: 'advanced',
            maxScore: scored.maxScore,
            expectedScore: 0,
            expectedHeading: 'Incorrect Verdict',
            suspectId: wrongSuspect.id,
            motiveId,
            evidenceIds: uniqueIds(evidenceIds),
        };
    }

    const wrongSuspect = gameCase.public.suspects.find(
        (suspect) =>
            suspect.id !== gameCase.solution.suspectId
    );
    const wrongEvidence = gameCase.public.evidence.find(
        (item) => item.id !== gameCase.solution.evidenceId
    );

    if (!wrongSuspect || !wrongEvidence) {
        return {
            applicable: false,
            outcome: 'incorrect',
            caseId: gameCase.public.id,
            reason:
                'Not enough incorrect suspect/evidence options for a zero-point legacy verdict.',
            constructible: false,
        };
    }

    const scored = scoreValidatedSelection(
        gameCase,
        wrongSuspect.id,
        null,
        [wrongEvidence.id]
    );

    if (
        scored.score !== 0 ||
        scored.heading !== 'Incorrect Verdict'
    ) {
        return {
            applicable: false,
            outcome: 'incorrect',
            caseId: gameCase.public.id,
            reason:
                `Constructed legacy selection scored ${scored.score} ` +
                `with heading "${scored.heading}", not a zero-point Incorrect Verdict.`,
            constructible: false,
        };
    }

    return {
        applicable: true,
        outcome: 'incorrect',
        caseId: gameCase.public.id,
        format: 'legacy',
        maxScore: scored.maxScore,
        expectedScore: 0,
        expectedHeading: 'Incorrect Verdict',
        suspectId: wrongSuspect.id,
        motiveId: null,
        evidenceIds: [wrongEvidence.id],
    };
}

export function planVerdict(
    gameCase: AnyPrivateCase,
    outcome: VerdictPlanOutcome
): VerdictPlanResult {
    switch (outcome) {
        case 'perfect':
            return planPerfect(gameCase);
        case 'partial':
            return planPartial(gameCase);
        case 'incorrect':
            return planIncorrect(gameCase);
        default: {
            const exhaustive: never = outcome;
            return exhaustive;
        }
    }
}

export function isVerdictPlanOutcome(
    value: unknown
): value is VerdictPlanOutcome {
    return (
        value === 'perfect' ||
        value === 'partial' ||
        value === 'incorrect'
    );
}
