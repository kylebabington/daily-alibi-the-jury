import { randomUUID } from 'node:crypto';

import type { AnySavedVerdict } from '../../../src/shared/api';

import type {
    SavedInvestigationProgress,
} from '../../../src/shared/progress';

import type {
    AnyPrivateCase,
} from '../../../src/server/game/case';

import {
    getCaseById,
} from '../../../src/server/game/registry';

export type PlaytestSession = {
    id: string;
    caseId: string;
    createdAt: string;
    progress: SavedInvestigationProgress | null;
    verdict: AnySavedVerdict | null;
};

export class PlaytestSessionError extends Error {
    constructor(
        message: string,
        public readonly status: 400 | 404 | 409
    ) {
        super(message);
        this.name = 'PlaytestSessionError';
    }
}

export class PlaytestSessionStore {
    private readonly sessions =
        new Map<string, PlaytestSession>();

    create(caseId: string): PlaytestSession {
        const gameCase = getCaseById(caseId);

        if (!gameCase) {
            throw new PlaytestSessionError(
                `Unknown case: ${caseId}`,
                404
            );
        }

        const session: PlaytestSession = {
            id: randomUUID(),
            caseId: gameCase.public.id,
            createdAt: new Date().toISOString(),
            progress: null,
            verdict: null,
        };

        this.sessions.set(session.id, session);

        return structuredClone(session);
    }

    get(sessionId: string): PlaytestSession {
        const session = this.sessions.get(sessionId);

        if (!session) {
            throw new PlaytestSessionError(
                'Playtest session not found.',
                404
            );
        }

        return structuredClone(session);
    }

    getCase(sessionId: string): AnyPrivateCase {
        const session = this.get(sessionId);

        const gameCase = getCaseById(session.caseId);

        if (!gameCase) {
            throw new PlaytestSessionError(
                'The selected case is no longer available.',
                404
            );
        }

        return gameCase;
    }

    saveProgress(
        sessionId: string,
        progress: SavedInvestigationProgress
    ): SavedInvestigationProgress {
        const session = this.get(sessionId);

        if (session.verdict) {
            throw new PlaytestSessionError(
                'This investigation is already complete.',
                409
            );
        }

        if (progress.caseId !== session.caseId) {
            throw new PlaytestSessionError(
                'Progress belongs to a different case.',
                409
            );
        }

        session.progress = structuredClone(progress);

        this.sessions.set(sessionId, session);

        return structuredClone(session.progress);
    }

    saveVerdict(
        sessionId: string,
        candidate: AnySavedVerdict
    ): {
        verdict: AnySavedVerdict;
        alreadySubmitted: boolean;
    } {
        const session = this.get(sessionId);

        if (candidate.caseId !== session.caseId) {
            throw new PlaytestSessionError(
                'Verdict belongs to a different case.',
                409
            );
        }

        if (session.verdict) {
            return {
                verdict: structuredClone(session.verdict),
                alreadySubmitted: true,
            };
        }

        session.verdict = structuredClone(candidate);
        session.progress = null;

        this.sessions.set(sessionId, session);

        return {
            verdict: structuredClone(session.verdict),
            alreadySubmitted: false,
        };
    }

    restart(sessionId: string): PlaytestSession {
        const previous = this.get(sessionId);

        const replacement = this.create(previous.caseId);

        this.sessions.delete(sessionId);

        return replacement;
    }

    remove(sessionId: string): boolean {
        return this.sessions.delete(sessionId);
    }

    count(): number {
        return this.sessions.size;
    }

    clear(): void {
        this.sessions.clear();
    }
}

export const playtestSessions =
    new PlaytestSessionStore();