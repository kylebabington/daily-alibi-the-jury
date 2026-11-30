import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ARTIFACT_DIRECTORY } from './config.ts';

/**
 * Resolves the repository package root from this module's location,
 * independent of process.cwd().
 */
export function resolvePackageRoot(
    fromUrl: string = import.meta.url
): string {
    return resolve(dirname(fileURLToPath(fromUrl)), '../..');
}

export function resolveArtifactRoot(
    fromUrl: string = import.meta.url
): string {
    return resolve(resolvePackageRoot(fromUrl), ARTIFACT_DIRECTORY);
}

export function resolveCaseArtifactDirectory(
    caseId: string,
    fromUrl: string = import.meta.url
): string {
    return join(resolveArtifactRoot(fromUrl), caseId);
}

export function assertArtifactRootExists(
    root: string = resolveArtifactRoot()
): void {
    if (!existsSync(root)) {
        // Callers may create the root as needed; this helper is for reads.
        throw new Error(
            `Screenshot artifact root does not exist: ${ARTIFACT_DIRECTORY}`
        );
    }
}
