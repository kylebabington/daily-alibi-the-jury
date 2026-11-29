export type PlaytestSession = {
    id: string;
    caseId: string;
    createdAt: string;
    progress: unknown;
    verdict: unknown;
};

async function request<T>(
    path: string,
    options?: RequestInit
): Promise<T> {
    const response = await fetch(path, {
        ...options,
        cache: 'no-store',
    });

    if (!response.ok) {
        let message =
            `Playtest request failed (${response.status}).`;

        try {
            const error = await response.json() as {
                message?: string;
            };

            if (error.message) {
                message = error.message;
            }
        } catch {
            // Keep the default error message.
        }

        throw new Error(message);
    }

    return await response.json() as T;
}

export function createPlaytestSession(
    caseId: string
): Promise<PlaytestSession> {
    return request<PlaytestSession>(
        '/playtest/sessions',
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                caseId,
            }),
        }
    );
}

export function getPlaytestSession(
    sessionId: string
): Promise<PlaytestSession> {
    return request<PlaytestSession>(
        `/playtest/sessions/${encodeURIComponent(sessionId)}`
    );
}

export function restartPlaytestSession(
    sessionId: string
): Promise<PlaytestSession> {
    return request<PlaytestSession>(
        `/playtest/sessions/${encodeURIComponent(sessionId)}/restart`,
        {
            method: 'POST',
        }
    );
}

export function getPlaytestPreviewUrl(
    sessionId: string
): string {
    const parameters = new URLSearchParams({
        sessionId,
    });

    return `/playtest/game.html?${parameters.toString()}`;
}