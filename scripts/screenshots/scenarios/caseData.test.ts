import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    POPULATED_NOTEBOOK_NOTES,
    buildExpectedPersistedNotebook,
    buildNotebookPopulationPlan,
    selectEvidenceForExpansion,
    selectEvidenceToPin,
    selectSuspectForExpansion,
    selectSuspectStatusAssignments,
    type PublicCaseSnapshot,
} from './caseData.ts';

function makeCase(
    evidenceCount: number,
    suspectCount: number
): PublicCaseSnapshot {
    return {
        id: 'case-test',
        title: 'Test Case',
        maxScore: 150,
        evidence: Array.from({ length: evidenceCount }, (_, index) => ({
            id: `evidence-${index + 1}`,
            title: `Evidence ${index + 1}`,
            category: 'Physical',
            description: `Description ${index + 1}`,
        })),
        suspects: Array.from({ length: suspectCount }, (_, index) => ({
            id: `suspect-${index + 1}`,
            name: `Suspect ${index + 1}`,
            role: `Role ${index + 1}`,
            statement: `Statement ${index + 1}`,
        })),
        motives: [],
        requiredEvidenceCount: 1,
        requiresMotive: false,
    };
}

test('selects the first evidence and suspect deterministically', () => {
    const gameCase = makeCase(3, 2);

    assert.equal(
        selectEvidenceForExpansion(gameCase).id,
        'evidence-1'
    );
    assert.equal(
        selectSuspectForExpansion(gameCase).id,
        'suspect-1'
    );
});

test('pins up to three evidence items and adapts to fewer', () => {
    assert.deepEqual(
        selectEvidenceToPin(makeCase(5, 1)).map((item) => item.id),
        ['evidence-1', 'evidence-2', 'evidence-3']
    );

    assert.deepEqual(
        selectEvidenceToPin(makeCase(2, 1)).map((item) => item.id),
        ['evidence-1', 'evidence-2']
    );
});

test('assigns statuses to the first two suspects when available', () => {
    assert.deepEqual(
        selectSuspectStatusAssignments(makeCase(1, 3)).map(
            (assignment) => [
                assignment.suspect.id,
                assignment.status,
            ]
        ),
        [
            ['suspect-1', 'investigate'],
            ['suspect-2', 'suspicious'],
        ]
    );

    assert.deepEqual(
        selectSuspectStatusAssignments(makeCase(1, 1)).map(
            (assignment) => [
                assignment.suspect.id,
                assignment.status,
            ]
        ),
        [['suspect-1', 'investigate']]
    );
});

test('builds expected persisted notebook without unmarked statuses', () => {
    const plan = buildNotebookPopulationPlan(makeCase(3, 2));
    const expected = buildExpectedPersistedNotebook(
        'case-test',
        plan
    );

    assert.equal(expected.notes, POPULATED_NOTEBOOK_NOTES);
    assert.deepEqual(expected.pinnedEvidenceIds, [
        'evidence-1',
        'evidence-2',
        'evidence-3',
    ]);
    assert.deepEqual(expected.suspectStatuses, {
        'suspect-1': 'investigate',
        'suspect-2': 'suspicious',
    });
});

test('rejects cases without evidence or suspects for expansion', () => {
    assert.throws(
        () => selectEvidenceForExpansion(makeCase(0, 1)),
        /no evidence/
    );
    assert.throws(
        () => selectSuspectForExpansion(makeCase(1, 0)),
        /no suspects/
    );
});
