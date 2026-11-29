import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

import {
    playtestPlugin,
} from './server/playtest/plugin';

export default defineConfig({
    root: fileURLToPath(
        new URL('.', import.meta.url)
    ),

    plugins: [
        react(),
        tailwind(),
        playtestPlugin(),
    ],

    server: {
        host: '127.0.0.1',
        port: 5174,
        strictPort: true,
    },

    preview: {
        host: '127.0.0.1',
        port: 4174,
        strictPort: true,
    },

    build: {
        outDir: 'dist',
        emptyOutDir: true,
    },
});