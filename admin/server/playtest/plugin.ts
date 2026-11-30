import type { Plugin } from 'vite';

import { getRequestListener } from '@hono/node-server';

import { playtestApi } from './api';

export function playtestPlugin(): Plugin {
    return {
        name: 'daily-alibi-playtest-api',

        apply: 'serve',

        configureServer(server) {
            const listener = getRequestListener(
                playtestApi.fetch
            );

            server.middlewares.use(
                (request, response, next) => {
                    const pathname = new URL(
                        request.url ?? '/',
                        'http://127.0.0.1'
                    ).pathname;

                    const isGameplayRequest =
                        pathname.startsWith('/api/');

                    const isPlaytestSessionRequest =
                        pathname === '/playtest/sessions' ||
                        pathname.startsWith('/playtest/sessions/');

                    const isScreenshotRequest =
                        pathname === '/playtest/screenshots' ||
                        pathname.startsWith('/playtest/screenshots/');

                    if (
                        !isGameplayRequest &&
                        !isPlaytestSessionRequest &&
                        !isScreenshotRequest
                    ) {
                        next();
                        return;
                    }

                    listener(request, response);
                }
            );

            console.log(
                '[Playtest Lab] Local gameplay API registered.'
            );
        },
    };
}