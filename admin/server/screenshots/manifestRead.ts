import { readFile } from 'node:fs/promises';

import {
    validateCaptureManifest,
} from '../../../scripts/screenshots/manifest.ts';

import type {
    CaptureManifest,
} from '../../../scripts/screenshots/types.ts';

import {
    resolveExistingContainedPath,
    resolveManifestPath,
} from './paths.ts';

export type ManifestReadResult =
    | {
        status: 'ok';
        manifest: CaptureManifest;
    }
    | {
        status: 'missing';
    }
    | {
        status: 'invalid';
        message: string;
    };

export async function readLatestCaptureManifest(
    caseId: string,
    artifactRoot: string
): Promise<ManifestReadResult> {
    const manifestPath = resolveManifestPath(
        caseId,
        artifactRoot
    );

    let containedPath: string;

    try {
        containedPath = resolveExistingContainedPath(
            manifestPath,
            artifactRoot
        );
    } catch {
        return { status: 'missing' };
    }

    let raw: string;

    try {
        raw = await readFile(containedPath, 'utf8');
    } catch (error) {
        const code =
            error &&
            typeof error === 'object' &&
            'code' in error
                ? String(error.code)
                : '';

        if (code === 'ENOENT') {
            return { status: 'missing' };
        }

        return {
            status: 'invalid',
            message: 'Unable to read capture manifest.',
        };
    }

    try {
        const parsed = JSON.parse(raw) as unknown;
        const manifest = validateCaptureManifest(parsed);

        if (manifest.caseId !== caseId) {
            return {
                status: 'invalid',
                message:
                    'Manifest caseId does not match the requested case.',
            };
        }

        return {
            status: 'ok',
            manifest,
        };
    } catch (error) {
        return {
            status: 'invalid',
            message:
                error instanceof Error
                    ? error.message
                    : 'Malformed capture manifest.',
        };
    }
}
