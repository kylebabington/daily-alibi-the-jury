import { createHash } from 'node:crypto';

import type { AdvancedPrivateCase } from '../../../src/server/game/case';

import type {
    NormalizedAuthoringMetadata,
} from '../../src/types/caseFactoryDraft';
import type {
    AdversarialReviewPayload,
    BlindDetectiveReviewPayload,
} from '../../src/types/caseFactoryReview';

function sha256Json(value: unknown): string {
    return createHash('sha256')
        .update(JSON.stringify(value), 'utf8')
        .digest('hex');
}

/**
 * Deterministic fingerprint of canonical case content.
 * Serialization: stable JSON of { authoring content fields, case }.
 * Workflow fields are excluded.
 */
export function fingerprintCanonicalCase(input: {
    authoring: NormalizedAuthoringMetadata;
    case: AdvancedPrivateCase;
}): string {
    return sha256Json({
        authoring: {
            contractVersion: input.authoring.contractVersion,
            theme: input.authoring.theme,
            category: input.authoring.category,
            intendedDifficulty: input.authoring.intendedDifficulty,
            targetCompletionMinutes:
                input.authoring.targetCompletionMinutes,
            contentWarnings: input.authoring.contentWarnings,
        },
        case: input.case,
    });
}

/**
 * Fingerprint of canonical Stage A review payload only.
 * Timestamps and draft association are excluded.
 * Identical payload re-import preserves this identity.
 */
export function fingerprintBlindReview(
    payload: BlindDetectiveReviewPayload
): string {
    return sha256Json(payload);
}

/**
 * Fingerprint of canonical Stage B review payload only.
 */
export function fingerprintAdversarialReview(
    payload: AdversarialReviewPayload
): string {
    return sha256Json(payload);
}

/**
 * Production export fingerprint: public + solution only.
 */
export function fingerprintProductionCase(
    gameCase: AdvancedPrivateCase
): string {
    return sha256Json({
        public: gameCase.public,
        solution: gameCase.solution,
    });
}
