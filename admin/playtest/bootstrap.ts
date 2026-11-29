const parameters = new URLSearchParams(
    window.location.search
);

const sessionId = parameters.get('sessionId');

const gameplayEndpoints = new Set([
    '/api/case',
    '/api/progress',
    '/api/verdict',
]);

function showPreviewError(message: string): void {
    document.body.style.margin = '0';
    document.body.style.background = '#090d14';
    document.body.style.color = '#e8edf5';
    document.body.style.fontFamily = 'system-ui, sans-serif';

    const container = document.createElement('main');

    container.style.maxWidth = '600px';
    container.style.margin = '80px auto';
    container.style.padding = '24px';

    const heading = document.createElement('h1');

    heading.textContent = 'Playtest Preview Unavailable';

    const description = document.createElement('p');

    description.textContent = message;

    container.append(heading, description);

    document.body.replaceChildren(container);
}

async function initializePreview(): Promise<void> {
    if (!import.meta.env.DEV) {
        showPreviewError(
            'The game preview is available only in local development.'
        );

        return;
    }

    if (!sessionId) {
        showPreviewError(
            'No playtest session was provided. Start an investigation from the Command Center.'
        );

        return;
    }

    const originalFetch = window.fetch.bind(window);

    window.fetch = (
        input: RequestInfo | URL,
        init?: RequestInit
    ): Promise<Response> => {
        const requestUrl = new URL(
            input instanceof Request
                ? input.url
                : input.toString(),
            window.location.href
        );

        const isGameplayRequest =
            requestUrl.origin === window.location.origin &&
            gameplayEndpoints.has(requestUrl.pathname);

        if (!isGameplayRequest) {
            return originalFetch(input, init);
        }

        const headers = new Headers(
            init?.headers ??
            (input instanceof Request
                ? input.headers
                : undefined)
        );

        headers.set(
            'X-Playtest-Session',
            sessionId
        );

        return originalFetch(input, {
            ...init,
            headers,
        });
    };

    try {
        await import('../../src/client/game');
    } catch (error) {
        console.error(
            'Failed to initialize game preview:',
            error
        );

        showPreviewError(
            'The game could not be loaded. Check the browser console for details.'
        );
    }
}

void initializePreview();