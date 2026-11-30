import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    SessionRequestError,
    validateSessionPayload,
} from './sessions.ts';

test('validates a complete session payload', () => {
    const session = validateSessionPayload({
        id: 'session-1',
        caseId: 'case-004',
        createdAt: '2026-11-29T00:00:00.000Z',
        progress: null,
        verdict: null,
    });

    assert.deepEqual(session, {
        id: 'session-1',
        caseId: 'case-004',
        createdAt: '2026-11-29T00:00:00.000Z',
        progress: null,
        verdict: null,
    });
});

test('rejects non-object session payloads', () => {
    assert.throws(
        () => validateSessionPayload(null),
        (error: unknown) =>
            error instanceof SessionRequestError &&
            /expected an object/.test(error.message)
    );
});

test('rejects session payloads missing required fields', () => {
    assert.throws(
        () => validateSessionPayload({
            caseId: 'case-004',
            createdAt: '2026-11-29T00:00:00.000Z',
        }),
        /missing id/
    );

    assert.throws(
        () => validateSessionPayload({
            id: 'session-1',
            createdAt: '2026-11-29T00:00:00.000Z',
        }),
        /missing caseId/
    );

    assert.throws(
        () => validateSessionPayload({
            id: 'session-1',
            caseId: 'case-004',
        }),
        /missing createdAt/
    );
});
