import {
    ACTION_TIMEOUT,
    BASE_URL,
} from './config.ts';

export type PlaytestSessionPayload = {
    id: string;
    caseId: string;
    createdAt: string;
    progress: unknown;
    verdict: unknown;
};

export class SessionRequestError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'SessionRequestError';
    }
}

function isRecord(
    value: unknown
): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

export function validateSessionPayload(
    value: unknown
): PlaytestSessionPayload {
    if (!isRecord(value)) {
        throw new SessionRequestError(
            'Invalid session response: expected an object.'
        );
    }

    if (typeof value.id !== 'string' || value.id.length === 0) {
        throw new SessionRequestError(
            'Invalid session response: missing id.'
        );
    }

    if (
        typeof value.caseId !== 'string' ||
        value.caseId.length === 0
    ) {
        throw new SessionRequestError(
            'Invalid session response: missing caseId.'
        );
    }

    if (
        typeof value.createdAt !== 'string' ||
        value.createdAt.length === 0
    ) {
        throw new SessionRequestError(
            'Invalid session response: missing createdAt.'
        );
    }

    return {
        id: value.id,
        caseId: value.caseId,
        createdAt: value.createdAt,
        progress: value.progress ?? null,
        verdict: value.verdict ?? null,
    };
}

function errorMessageFromBody(
    body: unknown,
    status: number
): string {
    if (
        isRecord(body) &&
        typeof body.message === 'string' &&
        body.message.length > 0
    ) {
        return body.message;
    }

    return `Playtest request failed (${status}).`;
}

async function requestJson(
    path: string,
    options?: RequestInit
): Promise<{
    response: Response;
    body: unknown;
}> {
    let response: Response;

    try {
        response = await fetch(`${BASE_URL}${path}`, {
            ...options,
            redirect: 'error',
            cache: 'no-store',
            signal: AbortSignal.timeout(ACTION_TIMEOUT),
        });
    } catch (error) {
        if (
            error instanceof Error &&
            (error.name === 'TimeoutError' ||
                error.name === 'AbortError')
        ) {
            throw new SessionRequestError(
                `Playtest request timed out talking to ${BASE_URL}.`
            );
        }

        throw new SessionRequestError(
            `Admin server unavailable at ${BASE_URL}. ` +
            'Start it with `npm run admin:dev`.'
        );
    }

    let body: unknown = null;

    if (response.status !== 204) {
        const text = await response.text();

        if (text.length > 0) {
            try {
                body = JSON.parse(text) as unknown;
            } catch {
                throw new SessionRequestError(
                    `Invalid JSON response from ${path} (${response.status}).`
                );
            }
        }
    }

    return { response, body };
}

export async function verifyServerAvailable(): Promise<void> {
    let response: Response;

    try {
        response = await fetch(`${BASE_URL}/`, {
            method: 'GET',
            redirect: 'error',
            cache: 'no-store',
            signal: AbortSignal.timeout(ACTION_TIMEOUT),
        });
    } catch (error) {
        if (
            error instanceof Error &&
            (error.name === 'TimeoutError' ||
                error.name === 'AbortError')
        ) {
            throw new SessionRequestError(
                `Admin server timed out at ${BASE_URL}.`
            );
        }

        throw new SessionRequestError(
            `Admin server unavailable at ${BASE_URL}. ` +
            'Start it with `npm run admin:dev`.'
        );
    }

    // Any HTTP response proves the origin is reachable.
    void response;
}

export async function createSession(
    caseId: string
): Promise<PlaytestSessionPayload> {
    const { response, body } = await requestJson(
        '/playtest/sessions',
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ caseId }),
        }
    );

    if (response.status === 404) {
        throw new SessionRequestError(
            `Unknown case: ${caseId}`
        );
    }

    if (response.status !== 201) {
        throw new SessionRequestError(
            errorMessageFromBody(body, response.status)
        );
    }

    const session = validateSessionPayload(body);

    if (session.caseId !== caseId) {
        throw new SessionRequestError(
            `Session case mismatch: expected ${caseId}, got ${session.caseId}.`
        );
    }

    return session;
}

export async function getSession(
    sessionId: string
): Promise<PlaytestSessionPayload> {
    const { response, body } = await requestJson(
        `/playtest/sessions/${encodeURIComponent(sessionId)}`
    );

    if (response.status === 404) {
        throw new SessionRequestError(
            `Playtest session not found: ${sessionId}`
        );
    }

    if (!response.ok) {
        throw new SessionRequestError(
            errorMessageFromBody(body, response.status)
        );
    }

    return validateSessionPayload(body);
}

export async function deleteSession(
    sessionId: string
): Promise<void> {
    const { response, body } = await requestJson(
        `/playtest/sessions/${encodeURIComponent(sessionId)}`,
        {
            method: 'DELETE',
        }
    );

    if (response.status === 204) {
        return;
    }

    if (response.status === 404) {
        throw new SessionRequestError(
            `Playtest session not found: ${sessionId}`
        );
    }

    throw new SessionRequestError(
        errorMessageFromBody(body, response.status)
    );
}

export async function sessionExists(
    sessionId: string
): Promise<boolean> {
    try {
        await getSession(sessionId);
        return true;
    } catch (error) {
        if (
            error instanceof SessionRequestError &&
            error.message.includes('not found')
        ) {
            return false;
        }

        throw error;
    }
}

export type PublicCaseSnapshot = {
    id: string;
    title: string;
    maxScore: number;
    version?: 2;
    evidence: Array<{
        id: string;
        title: string;
        category: string;
        description: string;
    }>;
    suspects: Array<{
        id: string;
        name: string;
        role: string;
        statement: string;
    }>;
    motives: Array<{
        id: string;
        title: string;
        description: string;
    }>;
    requiredEvidenceCount: number;
    requiresMotive: boolean;
};

export type VerdictPlanOutcome =
    | 'perfect'
    | 'partial'
    | 'incorrect';

export type VerdictPlanSnapshot = {
    applicable: true;
    outcome: VerdictPlanOutcome;
    caseId: string;
    format: 'legacy' | 'advanced';
    maxScore: number;
    expectedScore: number;
    expectedHeading:
        | 'Perfect Verdict'
        | 'Correct Suspect'
        | 'Incorrect Verdict';
    suspectId: string;
    motiveId: string | null;
    evidenceIds: string[];
};

export type VerdictPlanUnavailableSnapshot = {
    applicable: false;
    outcome: VerdictPlanOutcome;
    caseId: string;
    reason: string;
    constructible: false;
};

export type VerdictPlanResponse =
    | VerdictPlanSnapshot
    | VerdictPlanUnavailableSnapshot;

export type CaseVerdictSnapshot = {
    caseId: string;
    maxScore: number;
    verdict: {
        suspectId: string;
        motiveId?: string | null;
        evidenceId?: string;
        evidenceIds?: string[];
        score: number;
        breakdown?: {
            suspect: number;
            motive: number;
            evidence: number;
            total: number;
            maximum: number;
        };
    };
    solution: {
        suspectId: string;
    } | null;
};

export type SavedProgressSnapshot = {
    version: 1;
    caseId: string;
    notebook: {
        version: 1;
        caseId: string;
        notes: string;
        pinnedEvidenceIds: string[];
        suspectStatuses: Record<string, string>;
    };
    selections: {
        suspectId: string;
        motiveId: string | null;
        evidenceIds: string[];
    };
    activeTab: string;
    screen: string;
    updatedAt: string;
};

function parseEvidenceItem(
    value: unknown,
    index: number
): PublicCaseSnapshot['evidence'][number] {
    if (!isRecord(value)) {
        throw new SessionRequestError(
            `Invalid evidence item at index ${index}.`
        );
    }

    if (
        typeof value.id !== 'string' ||
        typeof value.title !== 'string' ||
        typeof value.category !== 'string' ||
        typeof value.description !== 'string'
    ) {
        throw new SessionRequestError(
            `Invalid evidence fields at index ${index}.`
        );
    }

    return {
        id: value.id,
        title: value.title,
        category: value.category,
        description: value.description,
    };
}

function parseSuspectItem(
    value: unknown,
    index: number
): PublicCaseSnapshot['suspects'][number] {
    if (!isRecord(value)) {
        throw new SessionRequestError(
            `Invalid suspect item at index ${index}.`
        );
    }

    if (
        typeof value.id !== 'string' ||
        typeof value.name !== 'string' ||
        typeof value.role !== 'string' ||
        typeof value.statement !== 'string'
    ) {
        throw new SessionRequestError(
            `Invalid suspect fields at index ${index}.`
        );
    }

    return {
        id: value.id,
        name: value.name,
        role: value.role,
        statement: value.statement,
    };
}

export function validatePublicCase(
    value: unknown
): PublicCaseSnapshot {
    if (!isRecord(value)) {
        throw new SessionRequestError(
            'Invalid case response: missing publicCase object.'
        );
    }

    if (
        typeof value.id !== 'string' ||
        typeof value.title !== 'string'
    ) {
        throw new SessionRequestError(
            'Invalid case response: missing id or title.'
        );
    }

    if (!Array.isArray(value.evidence)) {
        throw new SessionRequestError(
            'Invalid case response: evidence must be an array.'
        );
    }

    if (!Array.isArray(value.suspects)) {
        throw new SessionRequestError(
            'Invalid case response: suspects must be an array.'
        );
    }

    if (typeof value.maxScore !== 'number') {
        throw new SessionRequestError(
            'Invalid case response: missing maxScore.'
        );
    }

    const motives = Array.isArray(value.motives)
        ? value.motives.map((motive, index) => {
            if (!isRecord(motive)) {
                throw new SessionRequestError(
                    `Invalid motive item at index ${index}.`
                );
            }

            if (
                typeof motive.id !== 'string' ||
                typeof motive.title !== 'string' ||
                typeof motive.description !== 'string'
            ) {
                throw new SessionRequestError(
                    `Invalid motive fields at index ${index}.`
                );
            }

            return {
                id: motive.id,
                title: motive.title,
                description: motive.description,
            };
        })
        : [];

    const isAdvanced = value.version === 2;
    let requiredEvidenceCount = 1;
    let requiresMotive = false;

    if (isAdvanced) {
        if (!isRecord(value.investigation)) {
            throw new SessionRequestError(
                'Invalid advanced case: missing investigation.'
            );
        }

        if (
            typeof value.investigation.requiredEvidenceCount !==
            'number' ||
            typeof value.investigation.requiresMotive !==
            'boolean'
        ) {
            throw new SessionRequestError(
                'Invalid advanced case: investigation fields are invalid.'
            );
        }

        requiredEvidenceCount =
            value.investigation.requiredEvidenceCount;
        requiresMotive = value.investigation.requiresMotive;
    }

    return {
        id: value.id,
        title: value.title,
        maxScore: value.maxScore,
        ...(isAdvanced ? { version: 2 as const } : {}),
        evidence: value.evidence.map(parseEvidenceItem),
        suspects: value.suspects.map(parseSuspectItem),
        motives,
        requiredEvidenceCount,
        requiresMotive,
    };
}

export async function getPublicCase(
    sessionId: string
): Promise<PublicCaseSnapshot> {
    const { response, body } = await requestJson(
        '/api/case',
        {
            method: 'GET',
            headers: {
                'X-Playtest-Session': sessionId,
            },
        }
    );

    if (!response.ok) {
        throw new SessionRequestError(
            errorMessageFromBody(body, response.status)
        );
    }

    if (!isRecord(body) || !('publicCase' in body)) {
        throw new SessionRequestError(
            'Invalid case response: missing publicCase.'
        );
    }

    return validatePublicCase(body.publicCase);
}

export async function getCaseTitle(
    sessionId: string
): Promise<string> {
    const gameCase = await getPublicCase(sessionId);
    return gameCase.title;
}

export function validateSavedProgress(
    value: unknown
): SavedProgressSnapshot | null {
    if (value === null) {
        return null;
    }

    if (!isRecord(value)) {
        throw new SessionRequestError(
            'Invalid progress response: expected an object or null.'
        );
    }

    if (
        value.version !== 1 ||
        typeof value.caseId !== 'string' ||
        typeof value.activeTab !== 'string' ||
        typeof value.screen !== 'string' ||
        typeof value.updatedAt !== 'string' ||
        !isRecord(value.notebook) ||
        !isRecord(value.selections)
    ) {
        throw new SessionRequestError(
            'Invalid progress response: missing required fields.'
        );
    }

    if (
        value.notebook.version !== 1 ||
        typeof value.notebook.caseId !== 'string' ||
        typeof value.notebook.notes !== 'string' ||
        !Array.isArray(value.notebook.pinnedEvidenceIds) ||
        !isRecord(value.notebook.suspectStatuses)
    ) {
        throw new SessionRequestError(
            'Invalid progress response: notebook shape is invalid.'
        );
    }

    const pinnedEvidenceIds = value.notebook.pinnedEvidenceIds;

    if (
        pinnedEvidenceIds.some((id) => typeof id !== 'string')
    ) {
        throw new SessionRequestError(
            'Invalid progress response: pinnedEvidenceIds must be strings.'
        );
    }

    const suspectStatuses: Record<string, string> = {};

    for (const [key, status] of Object.entries(
        value.notebook.suspectStatuses
    )) {
        if (typeof status !== 'string') {
            throw new SessionRequestError(
                'Invalid progress response: suspectStatuses values must be strings.'
            );
        }

        suspectStatuses[key] = status;
    }

    if (
        typeof value.selections.suspectId !== 'string' ||
        !(
            value.selections.motiveId === null ||
            typeof value.selections.motiveId === 'string'
        ) ||
        !Array.isArray(value.selections.evidenceIds)
    ) {
        throw new SessionRequestError(
            'Invalid progress response: selections shape is invalid.'
        );
    }

    return {
        version: 1,
        caseId: value.caseId,
        notebook: {
            version: 1,
            caseId: value.notebook.caseId,
            notes: value.notebook.notes,
            pinnedEvidenceIds: pinnedEvidenceIds as string[],
            suspectStatuses,
        },
        selections: {
            suspectId: value.selections.suspectId,
            motiveId: value.selections.motiveId,
            evidenceIds: value.selections.evidenceIds.filter(
                (id): id is string => typeof id === 'string'
            ),
        },
        activeTab: value.activeTab,
        screen: value.screen,
        updatedAt: value.updatedAt,
    };
}

export async function getProgress(
    sessionId: string,
    caseId: string
): Promise<SavedProgressSnapshot | null> {
    const parameters = new URLSearchParams({ caseId });
    const { response, body } = await requestJson(
        `/api/progress?${parameters.toString()}`,
        {
            method: 'GET',
            headers: {
                'X-Playtest-Session': sessionId,
            },
        }
    );

    if (!response.ok) {
        throw new SessionRequestError(
            errorMessageFromBody(body, response.status)
        );
    }

    if (!isRecord(body) || body.type !== 'progress') {
        throw new SessionRequestError(
            'Invalid progress response: expected type "progress".'
        );
    }

    return validateSavedProgress(body.progress);
}

export function buildPreviewUrl(sessionId: string): string {
    const parameters = new URLSearchParams({
        sessionId,
    });

    return `${BASE_URL}/playtest/game.html?${parameters.toString()}`;
}

export function validateVerdictPlan(
    value: unknown
): VerdictPlanResponse {
    if (!isRecord(value) || typeof value.applicable !== 'boolean') {
        throw new SessionRequestError(
            'Invalid verdict-plan response: missing applicable flag.'
        );
    }

    if (
        value.outcome !== 'perfect' &&
        value.outcome !== 'partial' &&
        value.outcome !== 'incorrect'
    ) {
        throw new SessionRequestError(
            'Invalid verdict-plan response: invalid outcome.'
        );
    }

    if (typeof value.caseId !== 'string') {
        throw new SessionRequestError(
            'Invalid verdict-plan response: missing caseId.'
        );
    }

    if (!value.applicable) {
        if (
            typeof value.reason !== 'string' ||
            value.constructible !== false
        ) {
            throw new SessionRequestError(
                'Invalid unavailable verdict-plan response.'
            );
        }

        return {
            applicable: false,
            outcome: value.outcome,
            caseId: value.caseId,
            reason: value.reason,
            constructible: false,
        };
    }

    if (
        (value.format !== 'legacy' && value.format !== 'advanced') ||
        typeof value.maxScore !== 'number' ||
        typeof value.expectedScore !== 'number' ||
        typeof value.suspectId !== 'string' ||
        !Array.isArray(value.evidenceIds) ||
        (
            value.expectedHeading !== 'Perfect Verdict' &&
            value.expectedHeading !== 'Correct Suspect' &&
            value.expectedHeading !== 'Incorrect Verdict'
        ) ||
        !(
            value.motiveId === null ||
            typeof value.motiveId === 'string'
        )
    ) {
        throw new SessionRequestError(
            'Invalid applicable verdict-plan response fields.'
        );
    }

    if (
        value.evidenceIds.some((id) => typeof id !== 'string')
    ) {
        throw new SessionRequestError(
            'Invalid verdict-plan evidenceIds.'
        );
    }

    return {
        applicable: true,
        outcome: value.outcome,
        caseId: value.caseId,
        format: value.format,
        maxScore: value.maxScore,
        expectedScore: value.expectedScore,
        expectedHeading: value.expectedHeading,
        suspectId: value.suspectId,
        motiveId: value.motiveId,
        evidenceIds: value.evidenceIds as string[],
    };
}

export async function requestVerdictPlan(
    sessionId: string,
    outcome: VerdictPlanOutcome
): Promise<VerdictPlanResponse> {
    const { response, body } = await requestJson(
        `/playtest/sessions/${encodeURIComponent(sessionId)}/verdict-plan`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ outcome }),
        }
    );

    if (!response.ok) {
        throw new SessionRequestError(
            errorMessageFromBody(body, response.status)
        );
    }

    return validateVerdictPlan(body);
}

export async function assertNoSavedVerdict(
    sessionId: string
): Promise<void> {
    const { response, body } = await requestJson(
        '/api/case',
        {
            method: 'GET',
            headers: {
                'X-Playtest-Session': sessionId,
            },
        }
    );

    if (!response.ok) {
        throw new SessionRequestError(
            errorMessageFromBody(body, response.status)
        );
    }

    if (!isRecord(body)) {
        throw new SessionRequestError(
            'Invalid case response while checking for saved verdict.'
        );
    }

    if (body.verdict !== null) {
        throw new SessionRequestError(
            'Expected no saved verdict for this session.'
        );
    }
}

export async function getCaseVerdictState(
    sessionId: string
): Promise<CaseVerdictSnapshot> {
    const { response, body } = await requestJson(
        '/api/case',
        {
            method: 'GET',
            headers: {
                'X-Playtest-Session': sessionId,
            },
        }
    );

    if (!response.ok) {
        throw new SessionRequestError(
            errorMessageFromBody(body, response.status)
        );
    }

    if (!isRecord(body) || !isRecord(body.publicCase)) {
        throw new SessionRequestError(
            'Invalid case response while reading verdict state.'
        );
    }

    if (typeof body.publicCase.maxScore !== 'number') {
        throw new SessionRequestError(
            'Invalid case response: missing maxScore.'
        );
    }

    if (body.verdict === null || body.verdict === undefined) {
        throw new SessionRequestError(
            'Expected a saved verdict, but none was present.'
        );
    }

    if (!isRecord(body.verdict)) {
        throw new SessionRequestError(
            'Invalid saved verdict shape.'
        );
    }

    if (
        typeof body.verdict.suspectId !== 'string' ||
        typeof body.verdict.score !== 'number'
    ) {
        throw new SessionRequestError(
            'Invalid saved verdict fields.'
        );
    }

    let solution: { suspectId: string } | null = null;

    if (body.solution !== null && body.solution !== undefined) {
        if (
            !isRecord(body.solution) ||
            typeof body.solution.suspectId !== 'string'
        ) {
            throw new SessionRequestError(
                'Invalid solution shape after verdict.'
            );
        }

        solution = { suspectId: body.solution.suspectId };
    }

    const verdict: CaseVerdictSnapshot['verdict'] = {
        suspectId: body.verdict.suspectId,
        score: body.verdict.score,
    };

    if ('motiveId' in body.verdict) {
        verdict.motiveId =
            body.verdict.motiveId === null ||
            typeof body.verdict.motiveId === 'string'
                ? body.verdict.motiveId
                : null;
    }

    if (typeof body.verdict.evidenceId === 'string') {
        verdict.evidenceId = body.verdict.evidenceId;
    }

    if (Array.isArray(body.verdict.evidenceIds)) {
        verdict.evidenceIds = body.verdict.evidenceIds.filter(
            (id): id is string => typeof id === 'string'
        );
    }

    if (isRecord(body.verdict.breakdown)) {
        verdict.breakdown = {
            suspect: Number(body.verdict.breakdown.suspect),
            motive: Number(body.verdict.breakdown.motive),
            evidence: Number(body.verdict.breakdown.evidence),
            total: Number(body.verdict.breakdown.total),
            maximum: Number(body.verdict.breakdown.maximum),
        };
    }

    return {
        caseId:
            typeof body.caseId === 'string'
                ? body.caseId
                : String(body.publicCase.id),
        maxScore: body.publicCase.maxScore,
        verdict,
        solution,
    };
}
