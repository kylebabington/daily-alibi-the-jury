import type {
    CaptureJobPublic,
    CaptureJobRequest,
    CaptureManifestResponse,
    CaseScreenshotInventoryResponse,
    ScreenshotCaseSummary,
} from '../types/screenshots';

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
            `Screenshot request failed (${response.status}).`;

        try {
            const error = (await response.json()) as {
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

    return (await response.json()) as T;
}

export function listScreenshotCaseSummaries(): Promise<{
    type: 'screenshot-cases';
    cases: ScreenshotCaseSummary[];
}> {
    return request('/playtest/screenshots/cases');
}

export function getCaseScreenshotInventory(
    caseId: string
): Promise<CaseScreenshotInventoryResponse> {
    return request(
        `/playtest/screenshots/cases/${encodeURIComponent(caseId)}`
    );
}

export function getCaseCaptureManifest(
    caseId: string
): Promise<CaptureManifestResponse> {
    return request(
        `/playtest/screenshots/cases/${encodeURIComponent(caseId)}/manifest`
    );
}

export function getScreenshotImageUrl(
    caseId: string,
    viewport: string,
    filename: string
): string {
    return (
        `/playtest/screenshots/cases/` +
        `${encodeURIComponent(caseId)}/` +
        `${encodeURIComponent(viewport)}/` +
        `${encodeURIComponent(filename)}`
    );
}

export function createCaptureJob(
    body: CaptureJobRequest
): Promise<{ type: 'screenshot-job'; job: CaptureJobPublic }> {
    return request('/playtest/screenshots/jobs', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });
}

export function getCaptureJob(
    jobId: string
): Promise<{ type: 'screenshot-job'; job: CaptureJobPublic }> {
    return request(
        `/playtest/screenshots/jobs/${encodeURIComponent(jobId)}`
    );
}

export function getActiveCaptureJob(): Promise<{
    type: 'screenshot-job-active';
    job: CaptureJobPublic | null;
}> {
    return request('/playtest/screenshots/jobs/active');
}
