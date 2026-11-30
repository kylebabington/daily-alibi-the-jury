import {
    chromium,
    type Browser,
    type BrowserContext,
    type Page,
} from 'playwright';

import {
    ACTION_TIMEOUT,
    BASE_URL,
    NAVIGATION_TIMEOUT,
} from './config.ts';

import type { ViewportConfig } from './types.ts';

const LOCAL_ORIGIN = new URL(BASE_URL).origin;

export class BrowserLaunchError extends Error {
    constructor(message: string, options?: { cause?: unknown }) {
        super(message, options);
        this.name = 'BrowserLaunchError';
    }
}

export type CaptureBrowser = {
    browser: Browser;
    context: BrowserContext;
    page: Page;
    pageErrors: string[];
};

function formatError(error: unknown): string {
    if (error instanceof Error) {
        return error.message;
    }

    return String(error);
}

export async function launchBrowser(
    headed: boolean
): Promise<Browser> {
    try {
        return await chromium.launch({
            headless: !headed,
        });
    } catch (error) {
        throw new BrowserLaunchError(
            `Failed to launch Chromium: ${formatError(error)}`,
            { cause: error }
        );
    }
}

async function applyNetworkIsolation(
    context: BrowserContext
): Promise<void> {
    await context.route('**/*', async (route) => {
        const request = route.request();
        const url = new URL(request.url());

        if (
            url.protocol === 'data:' ||
            url.protocol === 'blob:' ||
            url.href === 'about:blank'
        ) {
            await route.continue();
            return;
        }

        if (url.origin !== LOCAL_ORIGIN) {
            await route.abort('blockedbyclient');
            return;
        }

        await route.continue();
    });
}

export async function createCaptureContext(
    browser: Browser,
    viewport: ViewportConfig
): Promise<BrowserContext> {
    try {
        const context = await browser.newContext({
            viewport: {
                width: viewport.width,
                height: viewport.height,
            },
            isMobile: viewport.isMobile,
            hasTouch: viewport.hasTouch,
            deviceScaleFactor: viewport.deviceScaleFactor,
            serviceWorkers: 'block',
            baseURL: BASE_URL,
        });

        context.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT);
        context.setDefaultTimeout(ACTION_TIMEOUT);

        await applyNetworkIsolation(context);

        return context;
    } catch (error) {
        throw new BrowserLaunchError(
            `Failed to create browser context for ${viewport.name}: ${formatError(error)}`,
            { cause: error }
        );
    }
}

export async function createCapturePage(
    context: BrowserContext
): Promise<{ page: Page; pageErrors: string[] }> {
    const page = await context.newPage();
    const pageErrors: string[] = [];

    page.on('pageerror', (error) => {
        pageErrors.push(error.message);
    });

    page.on('framenavigated', (frame) => {
        if (frame !== page.mainFrame()) {
            return;
        }

        const url = new URL(frame.url());

        if (
            url.href === 'about:blank' ||
            url.origin === LOCAL_ORIGIN
        ) {
            return;
        }

        pageErrors.push(
            `Unexpected top-level navigation blocked: ${url.href}`
        );

        void page.goto('about:blank').catch(() => {
            // Best-effort rollback; capture will fail on readiness.
        });
    });

    return { page, pageErrors };
}

export async function openCaptureBrowser(
    headed: boolean,
    viewport: ViewportConfig
): Promise<CaptureBrowser> {
    const browser = await launchBrowser(headed);

    try {
        const context = await createCaptureContext(
            browser,
            viewport
        );

        try {
            const { page, pageErrors } =
                await createCapturePage(context);

            return {
                browser,
                context,
                page,
                pageErrors,
            };
        } catch (error) {
            await context.close().catch(() => undefined);
            throw error;
        }
    } catch (error) {
        await browser.close().catch(() => undefined);
        throw error;
    }
}

export async function closeCaptureBrowser(
    capture: CaptureBrowser | null
): Promise<void> {
    if (!capture) {
        return;
    }

    const failures: string[] = [];

    try {
        await capture.page.close();
    } catch (error) {
        failures.push(`page: ${formatError(error)}`);
    }

    try {
        await capture.context.close();
    } catch (error) {
        failures.push(`context: ${formatError(error)}`);
    }

    try {
        await capture.browser.close();
    } catch (error) {
        failures.push(`browser: ${formatError(error)}`);
    }

    if (failures.length > 0) {
        throw new Error(
            `Browser cleanup failed (${failures.join('; ')}).`
        );
    }
}
