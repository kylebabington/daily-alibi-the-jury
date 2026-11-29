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