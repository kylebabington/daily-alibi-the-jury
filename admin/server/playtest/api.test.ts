import {
    describe,
    expect,
    it,
} from 'vitest';

import {
    createPlaytestApi,
} from './api';

import {
    PlaytestSessionStore,
} from './session';

function setup(caseId = 'case-004') {
    const store = new PlaytestSessionStore();
    const api = createPlaytestApi(store);
    const session = store.create(caseId);

    const headers = {
        'Content-Type': 'application/json',
        'X-Playtest-Session': session.id,
    };

    return {
        store,
        api,
        session,
        headers,
    };
}

describe('Playtest API', () => {
    it('creates a new session', async () => {
        const store = new PlaytestSessionStore();
        const api = createPlaytestApi(store);

        const response = await api.request(
            '/playtest/sessions',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    caseId: 'case-004',
                }),
            }
        );

        expect(response.status).toBe(201);
        expect(await response.json()).toMatchObject({
            caseId: 'case-004',
            progress: null,
            verdict: null,
        });
    });

    it('rejects unknown cases', async () => {
        const { api } = setup();

        const response = await api.request(
            '/playtest/sessions',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    caseId: 'unknown',
                }),
            }
        );

        expect(response.status).toBe(404);
    });

    it('loads the selected case without its solution', async () => {
        const { api, headers } = setup();

        const response = await api.request(
            '/api/case',
            { headers }
        );

        expect(response.status).toBe(200);

        expect(await response.json()).toMatchObject({
            type: 'case',
            caseId: 'case-004',
            username: 'local-detective',
            verdict: null,
            solution: null,
            publicCase: {
                id: 'case-004',
                version: 2,
            },
        });
    });

    it('loads registered case-006 without its private solution', async () => {
        const { api, headers } = setup('case-006');

        const response = await api.request(
            '/api/case',
            { headers }
        );

        expect(response.status).toBe(200);

        const body = await response.json();
        expect(body).toMatchObject({
            type: 'case',
            caseId: 'case-006',
            verdict: null,
            solution: null,
            publicCase: {
                id: 'case-006',
                number: 6,
                title: 'Beneath the Frost',
                version: 2,
            },
        });
        expect(JSON.stringify(body)).not.toContain(
            'Adrian Cole sabotaged'
        );
        expect(body.publicCase).not.toHaveProperty('solution');
    });

    it('loads legacy cases', async () => {
        const { api, headers } = setup('case-001');

        const response = await api.request(
            '/api/case',
            { headers }
        );

        expect(response.status).toBe(200);

        expect(await response.json()).toMatchObject({
            caseId: 'case-001',
            verdict: null,
            solution: null,
        });
    });

    it('rejects missing session identifiers', async () => {
        const { api } = setup();

        const response = await api.request(
            '/api/case'
        );

        expect(response.status).toBe(400);
    });

    it('rejects invalid session identifiers', async () => {
        const { api } = setup();

        const response = await api.request(
            '/api/case',
            {
                headers: {
                    'X-Playtest-Session': 'invalid',
                },
            }
        );

        expect(response.status).toBe(404);
    });

    it('returns empty progress for a fresh session', async () => {
        const { api, headers } = setup();

        const response = await api.request(
            '/api/progress?caseId=case-004',
            { headers }
        );

        expect(response.status).toBe(200);

        expect(await response.json()).toEqual({
            type: 'progress',
            progress: null,
        });
    });

    it('saves and restores investigation progress', async () => {
        const { api, headers } = setup();

        const progress = {
            version: 1,
            caseId: 'case-004',
            notebook: {
                version: 1,
                caseId: 'case-004',
                notes: 'Testing local autosave',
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
        };

        const saved = await api.request(
            '/api/progress',
            {
                method: 'POST',
                headers,
                body: JSON.stringify(progress),
            }
        );

        expect(saved.status).toBe(200);

        const restored = await api.request(
            '/api/progress?caseId=case-004',
            { headers }
        );

        expect(restored.status).toBe(200);

        expect(await restored.json()).toMatchObject({
            type: 'progress',
            progress,
        });
    });

    it('rejects progress for a different case', async () => {
        const { api, headers } = setup();

        const response = await api.request(
            '/api/progress?caseId=case-001',
            { headers }
        );

        expect(response.status).toBe(409);
    });

    it('rejects invalid progress', async () => {
        const { api, headers } = setup();

        const response = await api.request(
            '/api/progress',
            {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    caseId: 'case-004',
                }),
            }
        );

        expect(response.status).toBe(400);
    });

    it('scores an advanced verdict using production logic', async () => {
        const {
            api,
            headers,
            store,
            session,
        } = setup();

        const gameCase = store.getCase(session.id);

        if (!('evidenceIds' in gameCase.solution)) {
            throw new Error('Expected advanced case.');
        }

        const response = await api.request(
            '/api/verdict',
            {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    caseId: session.caseId,
                    suspectId:
                        gameCase.solution.suspectId,
                    motiveId:
                        gameCase.solution.motiveId,
                    evidenceIds:
                        gameCase.solution.evidenceIds,
                }),
            }
        );

        expect(response.status).toBe(200);

        expect(await response.json()).toMatchObject({
            type: 'verdict',
            alreadySubmitted: false,
            verdict: {
                score: 300,
                version: 2,
            },
        });
    });

    it('restores completed verdicts', async () => {
        const {
            api,
            headers,
            store,
            session,
        } = setup();

        const gameCase = store.getCase(session.id);

        if (!('evidenceIds' in gameCase.solution)) {
            throw new Error('Expected advanced case.');
        }

        const submitted = await api.request(
            '/api/verdict',
            {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    caseId: session.caseId,
                    suspectId:
                        gameCase.solution.suspectId,
                    motiveId:
                        gameCase.solution.motiveId,
                    evidenceIds:
                        gameCase.solution.evidenceIds,
                }),
            }
        );

        expect(submitted.status).toBe(200);

        const restored = await api.request(
            '/api/case',
            { headers }
        );

        expect(restored.status).toBe(200);

        expect(await restored.json()).toMatchObject({
            verdict: {
                score: 300,
            },
            solution: gameCase.solution,
        });
    });

    it('restarts and invalidates the previous session', async () => {
        const {
            api,
            session,
            headers,
        } = setup();

        const restarted = await api.request(
            `/playtest/sessions/${session.id}/restart`,
            {
                method: 'POST',
            }
        );

        expect(restarted.status).toBe(201);

        const oldSession = await api.request(
            '/api/case',
            { headers }
        );

        expect(oldSession.status).toBe(404);
    });

    it('deletes a session and blocks gameplay', async () => {
        const {
            api,
            session,
            headers,
        } = setup();

        const deleted = await api.request(
            `/playtest/sessions/${session.id}`,
            {
                method: 'DELETE',
            }
        );

        expect(deleted.status).toBe(204);
        expect(
            deleted.headers.get('Cache-Control')
        ).toBe('no-store');

        const missingSession = await api.request(
            `/playtest/sessions/${session.id}`
        );

        expect(missingSession.status).toBe(404);

        const blockedCase = await api.request(
            '/api/case',
            { headers }
        );

        expect(blockedCase.status).toBe(404);
    });

    it('rejects deleting an unknown session', async () => {
        const { api } = setup();

        const response = await api.request(
            '/playtest/sessions/missing-session',
            {
                method: 'DELETE',
            }
        );

        expect(response.status).toBe(404);
        expect(
            response.headers.get('Cache-Control')
        ).toBe('no-store');
    });

    it('deletes one session without affecting another', async () => {
        const store = new PlaytestSessionStore();
        const api = createPlaytestApi(store);
        const first = store.create('case-004');
        const second = store.create('case-001');

        const deleted = await api.request(
            `/playtest/sessions/${first.id}`,
            {
                method: 'DELETE',
            }
        );

        expect(deleted.status).toBe(204);

        const remaining = await api.request(
            `/playtest/sessions/${second.id}`
        );

        expect(remaining.status).toBe(200);
        expect(await remaining.json()).toMatchObject({
            id: second.id,
            caseId: 'case-001',
        });

        const removed = await api.request(
            `/playtest/sessions/${first.id}`
        );

        expect(removed.status).toBe(404);
    });

    it('returns a local-only verdict plan without mutating the session', async () => {
        const { api, session, store } = setup('case-004');
        const before = store.get(session.id);

        const response = await api.request(
            `/playtest/sessions/${session.id}/verdict-plan`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    outcome: 'perfect',
                }),
            }
        );

        expect(response.status).toBe(200);
        expect(
            response.headers.get('Cache-Control')
        ).toBe('no-store');

        const plan = await response.json();

        expect(plan).toMatchObject({
            applicable: true,
            outcome: 'perfect',
            caseId: 'case-004',
            expectedHeading: 'Perfect Verdict',
        });

        const after = store.get(session.id);

        expect(after.progress).toEqual(before.progress);
        expect(after.verdict).toEqual(before.verdict);

        const caseResponse = await api.request(
            '/api/case',
            {
                headers: {
                    'X-Playtest-Session': session.id,
                },
            }
        );

        expect(caseResponse.status).toBe(200);
        expect(await caseResponse.json()).toMatchObject({
            solution: null,
            verdict: null,
        });
    });

    it('rejects invalid verdict-plan outcomes and unknown sessions', async () => {
        const { api, session } = setup();

        const invalid = await api.request(
            `/playtest/sessions/${session.id}/verdict-plan`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    outcome: 'almost',
                }),
            }
        );

        expect(invalid.status).toBe(400);
        expect(
            invalid.headers.get('Cache-Control')
        ).toBe('no-store');

        const missing = await api.request(
            '/playtest/sessions/missing-session/verdict-plan',
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    outcome: 'perfect',
                }),
            }
        );

        expect(missing.status).toBe(404);
    });

    it('disables response caching', async () => {
        const { api, headers } = setup();

        const response = await api.request(
            '/api/case',
            { headers }
        );

        expect(
            response.headers.get('Cache-Control')
        ).toBe('no-store');
    });
});