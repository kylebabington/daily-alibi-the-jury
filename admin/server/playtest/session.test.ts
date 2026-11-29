import { describe, expect, it } from 'vitest';

import {
    PlaytestSessionStore,
    PlaytestSessionError,
} from './session';

import {
    createSavedVerdict,
} from '../../../src/server/game/submission';

import {
    createSavedProgress,
} from '../../../src/server/game/progress';

describe('PlaytestSessionStore', () => {
    it('creates a fresh investigation', () => {
        const store = new PlaytestSessionStore();

        const session = store.create('case-004');

        expect(session.caseId).toBe('case-004');
        expect(session.id).toBeTruthy();
        expect(session.progress).toBeNull();
        expect(session.verdict).toBeNull();
        expect(store.count()).toBe(1);
    });

    it('rejects unknown cases', () => {
        const store = new PlaytestSessionStore();

        expect(() => store.create('unknown-case'))
            .toThrow(PlaytestSessionError);
    });

    it('creates independent sessions for the same case', () => {
        const store = new PlaytestSessionStore();

        const first = store.create('case-004');
        const second = store.create('case-004');

        expect(first.id).not.toBe(second.id);
        expect(store.count()).toBe(2);
    });

    it('retrieves the selected case', () => {
        const store = new PlaytestSessionStore();

        const session = store.create('case-002');

        expect(store.getCase(session.id).public.id)
            .toBe('case-002');
    });

    it('protects stored state from external mutations', () => {
        const store = new PlaytestSessionStore();

        const session = store.create('case-004');

        session.caseId = 'case-001';

        expect(store.get(session.id).caseId)
            .toBe('case-004');
    });

    it('saves investigation progress independently', () => {
        const store = new PlaytestSessionStore();

        const first = store.create('case-004');
        const second = store.create('case-004');

        const gameCase = store.getCase(first.id);

        const progress = createSavedProgress(
            gameCase.public,
            {
                version: 1,
                caseId: first.caseId,
                notebook: {
                    version: 1,
                    caseId: first.caseId,
                    notes: 'Local investigation notes',
                    pinnedEvidenceIds: [],
                    suspectStatuses: {},
                },
                selections: {
                    suspectId: '',
                    motiveId: null,
                    evidenceIds: [],
                },
                activeTab: 'notebook',
                screen: 'investigate',
            }
        );

        store.saveProgress(first.id, progress);

        expect(
            store.get(first.id).progress?.notebook.notes
        ).toBe('Local investigation notes');

        expect(store.get(second.id).progress)
            .toBeNull();
    });

    it('restarts with a fresh session identifier', () => {
        const store = new PlaytestSessionStore();

        const original = store.create('case-004');

        const restarted = store.restart(original.id);

        expect(restarted.id).not.toBe(original.id);
        expect(restarted.caseId).toBe(original.caseId);
        expect(restarted.progress).toBeNull();
        expect(restarted.verdict).toBeNull();
        expect(store.count()).toBe(1);

        expect(() => store.get(original.id))
            .toThrow(PlaytestSessionError);
    });

    it('preserves the first submitted verdict', () => {
        const store = new PlaytestSessionStore();

        const session = store.create('case-001');
        const gameCase = store.getCase(session.id);

        if (!('evidenceId' in gameCase.solution)) {
            throw new Error('Expected legacy case.');
        }

        const verdict = createSavedVerdict(
            gameCase,
            {
                caseId: session.caseId,
                suspectId: gameCase.solution.suspectId,
                evidenceId: gameCase.solution.evidenceId,
            }
        );

        const first = store.saveVerdict(
            session.id,
            verdict
        );

        const second = store.saveVerdict(
            session.id,
            verdict
        );

        expect(first.alreadySubmitted).toBe(false);
        expect(second.alreadySubmitted).toBe(true);
        expect(second.verdict).toEqual(first.verdict);
        expect(first.verdict.score).toBe(150);
    });

    it('removes individual sessions', () => {
        const store = new PlaytestSessionStore();

        const session = store.create('case-004');

        expect(store.remove(session.id)).toBe(true);
        expect(store.count()).toBe(0);

        expect(() => store.get(session.id))
            .toThrow(PlaytestSessionError);
    });

    it('clears all sessions', () => {
        const store = new PlaytestSessionStore();

        store.create('case-001');
        store.create('case-004');

        store.clear();

        expect(store.count()).toBe(0);
    });
});