import { randomUUID } from 'node:crypto';
import {
    existsSync,
    lstatSync,
    realpathSync,
} from 'node:fs';
import {
    mkdir,
    readdir,
    readFile,
    rename,
    rm,
    writeFile,
} from 'node:fs/promises';
import {
    dirname,
    join,
    resolve,
    sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';

import { isRecord } from '../../../src/server/game/validation';

import type {
    CaseFactoryDraftListItem,
    CaseFactoryValidationResult,
    PersistedCaseFactoryDraft,
} from '../../src/types/caseFactoryDraft';
import type {
    DraftReviewBundle,
    PersistedAdversarialReview,
    PersistedBlindReview,
} from '../../src/types/caseFactoryReview';
import type {
    ApprovalBundle,
    EffectiveApprovalStatus,
    PersistedHumanDecision,
} from '../../src/types/caseFactoryApproval';

import {
    fingerprintAdversarialReview,
    fingerprintBlindReview,
    fingerprintCanonicalCase,
} from './fingerprint';
import { buildReviewBundle } from './reviews';
import {
    deriveEffectiveApproval,
    evaluateApprovalReadiness,
    isPersistedHumanDecision,
    revalidatePersistedDraft,
} from './approval';
import type { RegistryCaseRef } from '../../src/services/caseFactoryIdentity';

export const DRAFT_ROOT_SEGMENTS = [
    'artifacts',
    'case-factory',
    'drafts',
] as const;

export const DRAFT_FILENAME = 'draft.json';
export const REVIEWS_DIRECTORY = 'reviews';
export const BLIND_REVIEW_FILENAME = 'blind.json';
export const ADVERSARIAL_REVIEW_FILENAME = 'adversarial.json';
export const APPROVAL_FILENAME = 'approval.json';

export type ApprovalEvaluationContext = {
    registryCases: readonly RegistryCaseRef[];
    draftCaseIds: readonly string[];
    draftCaseNumbers: readonly number[];
    existingTitles?: readonly string[];
    existingLocations?: readonly string[];
};

const DRAFT_ID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class CaseFactoryStoreError extends Error {
    readonly status: 400 | 403 | 404 | 409 | 500;

    constructor(
        message: string,
        status: 400 | 403 | 404 | 409 | 500 = 400
    ) {
        super(message);
        this.name = 'CaseFactoryStoreError';
        this.status = status;
    }
}

export function resolvePackageRoot(
    fromUrl: string = import.meta.url
): string {
    return resolve(
        dirname(fileURLToPath(fromUrl)),
        '../../..'
    );
}

export function resolveDraftRoot(
    packageRoot: string = resolvePackageRoot()
): string {
    return resolve(packageRoot, ...DRAFT_ROOT_SEGMENTS);
}

function assertPathInsideDirectory(
    candidate: string,
    directory: string
): void {
    const resolvedCandidate = resolve(candidate);
    const resolvedDirectory = resolve(directory);
    const prefix = resolvedDirectory.endsWith(sep)
        ? resolvedDirectory
        : `${resolvedDirectory}${sep}`;

    if (
        resolvedCandidate !== resolvedDirectory &&
        !resolvedCandidate.startsWith(prefix)
    ) {
        throw new CaseFactoryStoreError(
            'Draft path escapes the drafts root.',
            400
        );
    }
}

export function parseDraftId(raw: string): string {
    const draftId = decodeURIComponent(raw);

    if (!DRAFT_ID_PATTERN.test(draftId)) {
        throw new CaseFactoryStoreError(
            'Invalid draft identifier.',
            400
        );
    }

    return draftId;
}

export function resolveDraftDirectory(
    draftRoot: string,
    draftId: string
): string {
    const safeId = parseDraftId(draftId);
    const directory = resolve(draftRoot, safeId);
    assertPathInsideDirectory(directory, draftRoot);
    return directory;
}

export function resolveDraftFilePath(
    draftRoot: string,
    draftId: string
): string {
    const directory = resolveDraftDirectory(draftRoot, draftId);
    const filePath = join(directory, DRAFT_FILENAME);
    assertPathInsideDirectory(filePath, draftRoot);
    return filePath;
}

function resolveReviewFilePath(
    draftRoot: string,
    draftId: string,
    filename: string
): string {
    const directory = resolveDraftDirectory(draftRoot, draftId);
    const reviewsDirectory = join(directory, REVIEWS_DIRECTORY);
    const filePath = join(reviewsDirectory, filename);
    assertPathInsideDirectory(filePath, draftRoot);
    return filePath;
}

function resolveApprovalFilePath(
    draftRoot: string,
    draftId: string
): string {
    const directory = resolveDraftDirectory(draftRoot, draftId);
    const filePath = join(directory, APPROVAL_FILENAME);
    assertPathInsideDirectory(filePath, draftRoot);
    return filePath;
}

function toListApprovalStatus(
    status: EffectiveApprovalStatus
): CaseFactoryDraftListItem['approvalStatus'] {
    if (status === 'approved') {
        return 'approved';
    }

    if (status === 'rejected') {
        return 'rejected';
    }

    if (status === 'revision-requested') {
        return 'revision-requested';
    }

    return 'unapproved';
}

async function writeJsonAtomic(
    destination: string,
    value: unknown
): Promise<void> {
    const directory = dirname(destination);
    await mkdir(directory, { recursive: true });

    const temporaryPath = join(
        directory,
        `.${randomUUID()}.draft.json.tmp`
    );

    assertPathInsideDirectory(temporaryPath, directory);

    try {
        await writeFile(
            temporaryPath,
            `${JSON.stringify(value, null, 2)}\n`,
            'utf8'
        );
        await rename(temporaryPath, destination);
    } catch (error) {
        await rm(temporaryPath, { force: true }).catch(
            () => undefined
        );
        throw error;
    }
}

function isPersistedDraft(
    value: unknown
): value is PersistedCaseFactoryDraft {
    if (!isRecord(value)) {
        return false;
    }

    return (
        typeof value.draftId === 'string' &&
        typeof value.revision === 'number' &&
        typeof value.contentFingerprint === 'string' &&
        isRecord(value.authoring) &&
        isRecord(value.case) &&
        isRecord(value.validationReport)
    );
}

function isPersistedBlindReview(
    value: unknown
): value is PersistedBlindReview {
    return (
        isRecord(value) &&
        value.stage === 'blind-detective' &&
        typeof value.draftId === 'string' &&
        typeof value.revision === 'number' &&
        typeof value.contentFingerprint === 'string' &&
        typeof value.importedAt === 'string' &&
        isRecord(value.payload) &&
        isRecord(value.comparison)
    );
}

function isPersistedAdversarialReview(
    value: unknown
): value is PersistedAdversarialReview {
    return (
        isRecord(value) &&
        value.stage === 'adversarial' &&
        typeof value.draftId === 'string' &&
        typeof value.revision === 'number' &&
        typeof value.contentFingerprint === 'string' &&
        typeof value.importedAt === 'string' &&
        isRecord(value.payload) &&
        typeof value.hasBlockingDefects === 'boolean'
    );
}

export type ReplaceRevisionResult =
    | {
          unchanged: true;
          draft: PersistedCaseFactoryDraft;
          reviews: DraftReviewBundle;
      }
    | {
          unchanged: false;
          draft: PersistedCaseFactoryDraft;
          reviews: DraftReviewBundle;
      };

export type DraftStore = {
    root: string;
    list(): Promise<CaseFactoryDraftListItem[]>;
    get(draftId: string): Promise<PersistedCaseFactoryDraft>;
    saveFromValidation(
        validation: CaseFactoryValidationResult
    ): Promise<PersistedCaseFactoryDraft>;
    listIdentityIndex(options?: {
        excludeDraftId?: string;
    }): Promise<{
        caseIds: string[];
        caseNumbers: number[];
    }>;
    getReviews(draftId: string): Promise<DraftReviewBundle>;
    saveBlindReview(input: {
        draftId: string;
        expectedRevision: number;
        expectedFingerprint: string;
        review: PersistedBlindReview;
    }): Promise<DraftReviewBundle>;
    saveAdversarialReview(input: {
        draftId: string;
        expectedRevision: number;
        expectedFingerprint: string;
        review: PersistedAdversarialReview;
    }): Promise<DraftReviewBundle>;
    replaceRevision(input: {
        draftId: string;
        expectedRevision: number;
        expectedFingerprint: string;
        validation: CaseFactoryValidationResult;
    }): Promise<ReplaceRevisionResult>;
    getDecision(
        draftId: string
    ): Promise<PersistedHumanDecision | null>;
    getApprovalBundle(
        draftId: string,
        context: ApprovalEvaluationContext
    ): Promise<ApprovalBundle>;
    saveDecision(input: {
        draftId: string;
        expectedRevision: number;
        expectedFingerprint: string;
        decision: PersistedHumanDecision;
        context: ApprovalEvaluationContext;
    }): Promise<ApprovalBundle>;
    withDraftLock<T>(
        draftId: string,
        operation: () => Promise<T>
    ): Promise<T>;
};

export function createDraftStore(
    draftRoot: string = resolveDraftRoot()
): DraftStore {
    const locks = new Map<string, Promise<unknown>>();

    async function ensureRoot(): Promise<void> {
        await mkdir(draftRoot, { recursive: true });
    }

    async function withDraftLock<T>(
        draftId: string,
        operation: () => Promise<T>
    ): Promise<T> {
        const safeId = parseDraftId(draftId);
        const previous = locks.get(safeId) ?? Promise.resolve();
        let release!: () => void;
        const gate = new Promise<void>((resolveGate) => {
            release = resolveGate;
        });
        const current = previous.then(() => gate);
        locks.set(safeId, current);

        await previous.catch(() => undefined);

        try {
            return await operation();
        } finally {
            release();
            if (locks.get(safeId) === current) {
                locks.delete(safeId);
            }
        }
    }

    async function list(): Promise<CaseFactoryDraftListItem[]> {
        await ensureRoot();

        const entries = await readdir(draftRoot, {
            withFileTypes: true,
        });

        const items: CaseFactoryDraftListItem[] = [];

        for (const entry of entries) {
            if (!entry.isDirectory()) {
                continue;
            }

            if (!DRAFT_ID_PATTERN.test(entry.name)) {
                continue;
            }

            try {
                const draft = await get(entry.name);
                const reviews = await getReviews(entry.name);
                const decision = await getDecision(entry.name);
                items.push({
                    draftId: draft.draftId,
                    revision: draft.revision,
                    caseId: draft.case.public.id,
                    caseNumber: draft.case.public.number,
                    title: draft.case.public.title,
                    category: draft.authoring.category,
                    difficulty:
                        draft.case.public.investigation.difficulty,
                    updatedAt: draft.updatedAt,
                    qualityReviewStatus: 'pending',
                    approvalStatus: toListApprovalStatus(
                        decision?.decision === 'approve'
                            ? decision.revision === draft.revision &&
                              decision.contentFingerprint ===
                                  draft.contentFingerprint
                                ? 'approved'
                                : 'unapproved'
                            : decision?.decision === 'reject'
                              ? 'rejected'
                              : decision?.decision ===
                                  'request-revision'
                                ? 'revision-requested'
                                : 'unapproved'
                    ),
                    blindReviewCurrency: reviews.blindStatus.currency,
                    adversarialReviewCurrency:
                        reviews.adversarialStatus.currency,
                });
            } catch {
                // Skip corrupt or unsupported draft directories.
            }
        }

        return items.sort((a, b) =>
            b.updatedAt.localeCompare(a.updatedAt)
        );
    }

    async function get(
        draftId: string
    ): Promise<PersistedCaseFactoryDraft> {
        const filePath = resolveDraftFilePath(draftRoot, draftId);

        if (!existsSync(filePath)) {
            throw new CaseFactoryStoreError(
                'Draft not found.',
                404
            );
        }

        const realRoot = realpathSync(draftRoot);
        const realFile = realpathSync(filePath);
        assertPathInsideDirectory(realFile, realRoot);

        if (!lstatSync(filePath).isFile()) {
            throw new CaseFactoryStoreError(
                'Draft path is not a file.',
                400
            );
        }

        let parsed: unknown;

        try {
            parsed = JSON.parse(
                await readFile(filePath, 'utf8')
            ) as unknown;
        } catch {
            throw new CaseFactoryStoreError(
                'Draft file is corrupt or unreadable.',
                500
            );
        }

        if (!isPersistedDraft(parsed)) {
            throw new CaseFactoryStoreError(
                'Draft file has an unsupported shape.',
                500
            );
        }

        if (parsed.draftId !== draftId) {
            throw new CaseFactoryStoreError(
                'Draft file identity does not match directory.',
                500
            );
        }

        return parsed;
    }

    async function readOptionalReview<T>(
        draftId: string,
        filename: string,
        guard: (value: unknown) => value is T
    ): Promise<T | null> {
        const filePath = resolveReviewFilePath(
            draftRoot,
            draftId,
            filename
        );

        if (!existsSync(filePath)) {
            return null;
        }

        try {
            const realRoot = realpathSync(draftRoot);
            const realFile = realpathSync(filePath);
            assertPathInsideDirectory(realFile, realRoot);

            if (!lstatSync(filePath).isFile()) {
                return null;
            }

            const parsed = JSON.parse(
                await readFile(filePath, 'utf8')
            ) as unknown;

            if (!guard(parsed)) {
                return null;
            }

            return parsed;
        } catch {
            return null;
        }
    }

    async function getReviews(
        draftId: string
    ): Promise<DraftReviewBundle> {
        const draft = await get(draftId);
        const blind = await readOptionalReview(
            draftId,
            BLIND_REVIEW_FILENAME,
            isPersistedBlindReview
        );
        const adversarial = await readOptionalReview(
            draftId,
            ADVERSARIAL_REVIEW_FILENAME,
            isPersistedAdversarialReview
        );

        return buildReviewBundle({
            draftId: draft.draftId,
            revision: draft.revision,
            contentFingerprint: draft.contentFingerprint,
            blind,
            adversarial,
        });
    }

    async function listIdentityIndex(options?: {
        excludeDraftId?: string;
    }): Promise<{
        caseIds: string[];
        caseNumbers: number[];
    }> {
        const drafts = await list();
        const filtered = options?.excludeDraftId
            ? drafts.filter(
                  (item) => item.draftId !== options.excludeDraftId
              )
            : drafts;

        return {
            caseIds: filtered.map((item) => item.caseId),
            caseNumbers: filtered.map((item) => item.caseNumber),
        };
    }

    async function saveFromValidation(
        validation: CaseFactoryValidationResult
    ): Promise<PersistedCaseFactoryDraft> {
        if (!validation.valid) {
            throw new CaseFactoryStoreError(
                'Only successfully validated drafts can be saved.',
                400
            );
        }

        await ensureRoot();

        const index = await listIdentityIndex();
        const caseId = validation.canonicalDraft.case.public.id;
        const caseNumber =
            validation.canonicalDraft.case.public.number;

        if (index.caseIds.includes(caseId)) {
            throw new CaseFactoryStoreError(
                `A local draft already uses case ID ${caseId}.`,
                409
            );
        }

        if (index.caseNumbers.includes(caseNumber)) {
            throw new CaseFactoryStoreError(
                `A local draft already uses case number ${caseNumber}.`,
                409
            );
        }

        const draftId = randomUUID();
        const now = new Date().toISOString();
        const contentFingerprint = fingerprintCanonicalCase(
            validation.canonicalDraft
        );

        const persisted: PersistedCaseFactoryDraft = {
            draftId,
            revision: 1,
            createdAt: now,
            updatedAt: now,
            contentFingerprint,
            qualityReviewStatus: 'pending',
            approvalStatus: 'unapproved',
            exportEligible: false,
            authoring: validation.canonicalDraft.authoring,
            case: validation.canonicalDraft.case,
            validationReport: {
                warningCount: validation.warningCount,
                issues: validation.issues,
                stages: validation.stages,
                summary: validation.summary,
                validatedAt: now,
            },
        };

        const filePath = resolveDraftFilePath(draftRoot, draftId);

        if (existsSync(filePath)) {
            throw new CaseFactoryStoreError(
                'Draft already exists.',
                409
            );
        }

        try {
            await writeJsonAtomic(filePath, persisted);
        } catch {
            throw new CaseFactoryStoreError(
                'Failed to persist draft.',
                500
            );
        }

        return persisted;
    }

    function assertExpectedDraftState(
        draft: PersistedCaseFactoryDraft,
        expectedRevision: number,
        expectedFingerprint: string
    ): void {
        if (
            draft.revision !== expectedRevision ||
            draft.contentFingerprint !== expectedFingerprint
        ) {
            throw new CaseFactoryStoreError(
                'Draft changed since this operation started. Reload and retry.',
                409
            );
        }
    }

    async function invalidateDecision(draftId: string): Promise<void> {
        const filePath = resolveApprovalFilePath(draftRoot, draftId);

        if (!existsSync(filePath)) {
            return;
        }

        try {
            const realRoot = realpathSync(draftRoot);
            const realFile = realpathSync(filePath);
            assertPathInsideDirectory(realFile, realRoot);

            if (!lstatSync(filePath).isFile()) {
                throw new CaseFactoryStoreError(
                    'Failed to invalidate approval record.',
                    500
                );
            }

            await rm(filePath, { force: false });
        } catch (error) {
            if (error instanceof CaseFactoryStoreError) {
                throw error;
            }

            throw new CaseFactoryStoreError(
                'Failed to invalidate approval record.',
                500
            );
        }

        if (existsSync(filePath)) {
            throw new CaseFactoryStoreError(
                'Failed to invalidate approval record.',
                500
            );
        }
    }

    async function invalidateApprovalIfReviewChanged(input: {
        draftId: string;
        existingFingerprint: string | null;
        incomingFingerprint: string;
    }): Promise<void> {
        if (
            input.existingFingerprint !== null &&
            input.existingFingerprint === input.incomingFingerprint
        ) {
            return;
        }

        await invalidateDecision(input.draftId);
    }

    async function saveBlindReview(input: {
        draftId: string;
        expectedRevision: number;
        expectedFingerprint: string;
        review: PersistedBlindReview;
    }): Promise<DraftReviewBundle> {
        return withDraftLock(input.draftId, async () => {
            const draft = await get(input.draftId);
            assertExpectedDraftState(
                draft,
                input.expectedRevision,
                input.expectedFingerprint
            );

            if (
                input.review.draftId !== draft.draftId ||
                input.review.revision !== draft.revision ||
                input.review.contentFingerprint !==
                    draft.contentFingerprint
            ) {
                throw new CaseFactoryStoreError(
                    'Review association does not match the current draft.',
                    400
                );
            }

            const existing = await readOptionalReview(
                input.draftId,
                BLIND_REVIEW_FILENAME,
                isPersistedBlindReview
            );
            const existingFingerprint = existing
                ? fingerprintBlindReview(existing.payload)
                : null;
            const incomingFingerprint = fingerprintBlindReview(
                input.review.payload
            );

            await invalidateApprovalIfReviewChanged({
                draftId: input.draftId,
                existingFingerprint,
                incomingFingerprint,
            });

            const filePath = resolveReviewFilePath(
                draftRoot,
                input.draftId,
                BLIND_REVIEW_FILENAME
            );

            try {
                await writeJsonAtomic(filePath, input.review);
            } catch {
                throw new CaseFactoryStoreError(
                    'Failed to persist blind review.',
                    500
                );
            }

            return getReviews(input.draftId);
        });
    }

    async function saveAdversarialReview(input: {
        draftId: string;
        expectedRevision: number;
        expectedFingerprint: string;
        review: PersistedAdversarialReview;
    }): Promise<DraftReviewBundle> {
        return withDraftLock(input.draftId, async () => {
            const draft = await get(input.draftId);
            assertExpectedDraftState(
                draft,
                input.expectedRevision,
                input.expectedFingerprint
            );

            if (
                input.review.draftId !== draft.draftId ||
                input.review.revision !== draft.revision ||
                input.review.contentFingerprint !==
                    draft.contentFingerprint
            ) {
                throw new CaseFactoryStoreError(
                    'Review association does not match the current draft.',
                    400
                );
            }

            const existing = await readOptionalReview(
                input.draftId,
                ADVERSARIAL_REVIEW_FILENAME,
                isPersistedAdversarialReview
            );
            const existingFingerprint = existing
                ? fingerprintAdversarialReview(existing.payload)
                : null;
            const incomingFingerprint = fingerprintAdversarialReview(
                input.review.payload
            );

            await invalidateApprovalIfReviewChanged({
                draftId: input.draftId,
                existingFingerprint,
                incomingFingerprint,
            });

            const filePath = resolveReviewFilePath(
                draftRoot,
                input.draftId,
                ADVERSARIAL_REVIEW_FILENAME
            );

            try {
                await writeJsonAtomic(filePath, input.review);
            } catch {
                throw new CaseFactoryStoreError(
                    'Failed to persist adversarial review.',
                    500
                );
            }

            return getReviews(input.draftId);
        });
    }

    async function replaceRevision(input: {
        draftId: string;
        expectedRevision: number;
        expectedFingerprint: string;
        validation: CaseFactoryValidationResult;
    }): Promise<ReplaceRevisionResult> {
        return withDraftLock(input.draftId, async () => {
            if (!input.validation.valid) {
                throw new CaseFactoryStoreError(
                    'Replacement content failed validation.',
                    400
                );
            }

            const existing = await get(input.draftId);
            assertExpectedDraftState(
                existing,
                input.expectedRevision,
                input.expectedFingerprint
            );

            const nextCase = input.validation.canonicalDraft.case;

            if (
                nextCase.public.id !== existing.case.public.id ||
                nextCase.public.number !== existing.case.public.number
            ) {
                throw new CaseFactoryStoreError(
                    'Replacement must preserve the assigned case identity.',
                    400
                );
            }

            const nextFingerprint = fingerprintCanonicalCase(
                input.validation.canonicalDraft
            );

            if (nextFingerprint === existing.contentFingerprint) {
                const reviews = await getReviews(input.draftId);
                return {
                    unchanged: true,
                    draft: existing,
                    reviews,
                };
            }

            const now = new Date().toISOString();
            const persisted: PersistedCaseFactoryDraft = {
                draftId: existing.draftId,
                revision: existing.revision + 1,
                createdAt: existing.createdAt,
                updatedAt: now,
                contentFingerprint: nextFingerprint,
                qualityReviewStatus: 'pending',
                approvalStatus: 'unapproved',
                exportEligible: false,
                authoring: input.validation.canonicalDraft.authoring,
                case: nextCase,
                validationReport: {
                    warningCount: input.validation.warningCount,
                    issues: input.validation.issues,
                    stages: input.validation.stages,
                    summary: input.validation.summary,
                    validatedAt: now,
                },
            };

            const filePath = resolveDraftFilePath(
                draftRoot,
                input.draftId
            );

            try {
                await writeJsonAtomic(filePath, persisted);
            } catch {
                throw new CaseFactoryStoreError(
                    'Failed to persist revised draft.',
                    500
                );
            }

            const reviews = await getReviews(input.draftId);
            return {
                unchanged: false,
                draft: persisted,
                reviews,
            };
        });
    }

    async function getDecision(
        draftId: string
    ): Promise<PersistedHumanDecision | null> {
        const filePath = resolveApprovalFilePath(draftRoot, draftId);

        if (!existsSync(filePath)) {
            return null;
        }

        try {
            const realRoot = realpathSync(draftRoot);
            const realFile = realpathSync(filePath);
            assertPathInsideDirectory(realFile, realRoot);

            if (!lstatSync(filePath).isFile()) {
                return null;
            }

            const parsed = JSON.parse(
                await readFile(filePath, 'utf8')
            ) as unknown;

            if (!isPersistedHumanDecision(parsed)) {
                return null;
            }

            if (parsed.draftId !== draftId) {
                return null;
            }

            return parsed;
        } catch {
            return null;
        }
    }

    async function getApprovalBundle(
        draftId: string,
        context: ApprovalEvaluationContext
    ): Promise<ApprovalBundle> {
        const draft = await get(draftId);
        const reviews = await getReviews(draftId);
        const decision = await getDecision(draftId);
        const validation = revalidatePersistedDraft({
            draft,
            registryCases: context.registryCases,
            draftCaseIds: context.draftCaseIds,
            draftCaseNumbers: context.draftCaseNumbers,
            existingTitles: context.existingTitles,
            existingLocations: context.existingLocations,
        });
        const readiness = evaluateApprovalReadiness({
            draft,
            reviews,
            validation,
        });
        const effective = deriveEffectiveApproval({
            decision,
            readiness,
        });

        return {
            draftId: draft.draftId,
            revision: draft.revision,
            contentFingerprint: draft.contentFingerprint,
            readiness,
            effective,
            decision,
        };
    }

    async function saveDecision(input: {
        draftId: string;
        expectedRevision: number;
        expectedFingerprint: string;
        decision: PersistedHumanDecision;
        context: ApprovalEvaluationContext;
    }): Promise<ApprovalBundle> {
        return withDraftLock(input.draftId, async () => {
            const draft = await get(input.draftId);
            assertExpectedDraftState(
                draft,
                input.expectedRevision,
                input.expectedFingerprint
            );

            if (
                input.decision.draftId !== draft.draftId ||
                input.decision.revision !== draft.revision ||
                input.decision.contentFingerprint !==
                    draft.contentFingerprint
            ) {
                throw new CaseFactoryStoreError(
                    'Decision association does not match the current draft.',
                    400
                );
            }

            const filePath = resolveApprovalFilePath(
                draftRoot,
                input.draftId
            );

            try {
                await writeJsonAtomic(filePath, input.decision);
            } catch {
                throw new CaseFactoryStoreError(
                    'Failed to persist human decision.',
                    500
                );
            }

            return getApprovalBundle(input.draftId, input.context);
        });
    }

    return {
        root: draftRoot,
        list,
        get,
        saveFromValidation,
        listIdentityIndex,
        getReviews,
        saveBlindReview,
        saveAdversarialReview,
        replaceRevision,
        getDecision,
        getApprovalBundle,
        saveDecision,
        withDraftLock,
    };
}

export const caseFactoryDraftStore = createDraftStore();
