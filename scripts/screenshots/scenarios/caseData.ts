export type PublicEvidence = {
    id: string;
    title: string;
    category: string;
    description: string;
};

export type PublicSuspect = {
    id: string;
    name: string;
    role: string;
    statement: string;
};

export type PublicMotive = {
    id: string;
    title: string;
    description: string;
};

export type PublicCaseSnapshot = {
    id: string;
    title: string;
    maxScore: number;
    version?: 2;
    evidence: PublicEvidence[];
    suspects: PublicSuspect[];
    motives: PublicMotive[];
    requiredEvidenceCount: number;
    requiresMotive: boolean;
};

export type PublicVerdictSelection = {
    suspectId: string;
    suspectName: string;
    motiveId: string | null;
    motiveTitle: string | null;
    evidenceIds: string[];
    evidenceTitles: string[];
};

export function buildPublicCompletedVerdictSelection(
    gameCase: PublicCaseSnapshot
): PublicVerdictSelection {
    const suspect = gameCase.suspects[0];

    if (!suspect) {
        throw new Error(
            `Case ${gameCase.id} has no suspects for a completed verdict.`
        );
    }

    let motiveId: string | null = null;
    let motiveTitle: string | null = null;

    if (gameCase.requiresMotive) {
        const motive = gameCase.motives[0];

        if (!motive) {
            throw new Error(
                `Case ${gameCase.id} requires a motive but none are available.`
            );
        }

        motiveId = motive.id;
        motiveTitle = motive.title;
    }

    const evidence = gameCase.evidence.slice(
        0,
        gameCase.requiredEvidenceCount
    );

    if (evidence.length < gameCase.requiredEvidenceCount) {
        throw new Error(
            `Case ${gameCase.id} does not have enough evidence for a completed verdict.`
        );
    }

    return {
        suspectId: suspect.id,
        suspectName: suspect.name,
        motiveId,
        motiveTitle,
        evidenceIds: evidence.map((item) => item.id),
        evidenceTitles: evidence.map((item) => item.title),
    };
}

export type SuspectStatusAssignment = {
    suspect: PublicSuspect;
    status: 'investigate' | 'suspicious';
    label: 'Investigate' | 'Suspicious';
};

export type NotebookPopulationPlan = {
    evidenceToPin: PublicEvidence[];
    statusAssignments: SuspectStatusAssignment[];
    notes: string;
};

export const POPULATED_NOTEBOOK_NOTES = [
    'Review the witness statements against the timeline.',
    'Compare the physical evidence with the reported sequence of events.',
    'Revisit inconsistencies before delivering a verdict.',
].join('\n');

export function selectEvidenceForExpansion(
    gameCase: PublicCaseSnapshot
): PublicEvidence {
    const evidence = gameCase.evidence[0];

    if (!evidence) {
        throw new Error(
            `Case ${gameCase.id} has no evidence to expand.`
        );
    }

    return evidence;
}

export function selectSuspectForExpansion(
    gameCase: PublicCaseSnapshot
): PublicSuspect {
    const suspect = gameCase.suspects[0];

    if (!suspect) {
        throw new Error(
            `Case ${gameCase.id} has no suspects to expand.`
        );
    }

    return suspect;
}

export function selectEvidenceToPin(
    gameCase: PublicCaseSnapshot,
    count = 3
): PublicEvidence[] {
    if (gameCase.evidence.length === 0) {
        throw new Error(
            `Case ${gameCase.id} has no evidence to pin.`
        );
    }

    return gameCase.evidence.slice(0, count);
}

export function selectSuspectStatusAssignments(
    gameCase: PublicCaseSnapshot
): SuspectStatusAssignment[] {
    const assignments: SuspectStatusAssignment[] = [];
    const first = gameCase.suspects[0];
    const second = gameCase.suspects[1];

    if (first) {
        assignments.push({
            suspect: first,
            status: 'investigate',
            label: 'Investigate',
        });
    }

    if (second) {
        assignments.push({
            suspect: second,
            status: 'suspicious',
            label: 'Suspicious',
        });
    }

    return assignments;
}

export function buildNotebookPopulationPlan(
    gameCase: PublicCaseSnapshot
): NotebookPopulationPlan {
    return {
        evidenceToPin: selectEvidenceToPin(gameCase),
        statusAssignments: selectSuspectStatusAssignments(gameCase),
        notes: POPULATED_NOTEBOOK_NOTES,
    };
}

export function buildExpectedPersistedNotebook(
    caseId: string,
    plan: NotebookPopulationPlan
): {
    version: 1;
    caseId: string;
    notes: string;
    pinnedEvidenceIds: string[];
    suspectStatuses: Record<string, 'investigate' | 'suspicious'>;
} {
    const suspectStatuses: Record<
        string,
        'investigate' | 'suspicious'
    > = {};

    for (const assignment of plan.statusAssignments) {
        // Production progress validation drops unmarked statuses.
        suspectStatuses[assignment.suspect.id] = assignment.status;
    }

    return {
        version: 1,
        caseId,
        notes: plan.notes,
        pinnedEvidenceIds: plan.evidenceToPin.map(
            (item) => item.id
        ),
        suspectStatuses,
    };
}
