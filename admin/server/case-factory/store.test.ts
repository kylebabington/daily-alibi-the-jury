import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { REPRESENTATIVE_AUTHORING_EXAMPLE } from '../../src/services/caseFactoryExample';

import { fingerprintCanonicalCase } from './fingerprint';
import {
    CaseFactoryStoreError,
    createDraftStore,
    resolveDraftFilePath,
} from './store';
import { validateCaseFactoryImport } from './validate';

const registry = [
    { id: 'case-001', number: 1 },
    { id: 'case-002', number: 2 },
    { id: 'case-003', number: 3 },
    { id: 'case-004', number: 4 },
];

const temps: string[] = [];

afterEach(async () => {
    await Promise.all(
        temps.splice(0).map((directory) =>
            rm(directory, { recursive: true, force: true })
        )
    );
});

async function tempRoot(): Promise<string> {
    const directory = await mkdtemp(
        join(tmpdir(), 'case-factory-drafts-')
    );
    temps.push(directory);
    return directory;
}

function validValidation() {
    const result = validateCaseFactoryImport({
        rawText: JSON.stringify(REPRESENTATIVE_AUTHORING_EXAMPLE),
        assignedIdentity: { id: 'case-007', number: 7 },
        registryCases: registry,
    });

    if (!result.valid) {
        throw new Error('Expected valid fixture.');
    }

    return result;
}

describe('caseFactory draft store', () => {
    it('saves, lists, and reloads a validated draft', async () => {
        const root = await tempRoot();
        const store = createDraftStore(root);
        const validation = validValidation();

        const saved = await store.saveFromValidation(validation);
        expect(saved.revision).toBe(1);
        expect(saved.approvalStatus).toBe('unapproved');
        expect(saved.qualityReviewStatus).toBe('pending');
        expect(saved.contentFingerprint).toBe(
            fingerprintCanonicalCase(validation.canonicalDraft)
        );

        const listed = await store.list();
        expect(listed).toHaveLength(1);
        expect(listed[0]?.caseId).toBe('case-007');

        const loaded = await store.get(saved.draftId);
        expect(loaded.case.public.title).toBe(
            'The Missing Ledger'
        );
        expect(loaded.contentFingerprint).toBe(
            saved.contentFingerprint
        );
    });

    it('rejects invalid draft saves and path traversal', async () => {
        const root = await tempRoot();
        const store = createDraftStore(root);

        await expect(
            store.saveFromValidation({
                valid: false,
                errorCount: 1,
                warningCount: 0,
                issues: [],
                stages: [],
                summary: null,
                canonicalDraft: null,
            })
        ).rejects.toBeInstanceOf(CaseFactoryStoreError);

        expect(() =>
            resolveDraftFilePath(root, '../escape')
        ).toThrow(CaseFactoryStoreError);
    });

    it('rejects duplicate local identities and corrupt files', async () => {
        const root = await tempRoot();
        const store = createDraftStore(root);
        const first = await store.saveFromValidation(
            validValidation()
        );

        await expect(
            store.saveFromValidation(validValidation())
        ).rejects.toMatchObject({ status: 409 });

        const index = await store.listIdentityIndex();
        expect(index.caseIds).toContain('case-007');
        expect(index.caseNumbers).toContain(7);

        const filePath = resolveDraftFilePath(root, first.draftId);
        await writeFile(filePath, '{not-json', 'utf8');

        await expect(store.get(first.draftId)).rejects.toBeInstanceOf(
            CaseFactoryStoreError
        );

        const afterCorrupt = await store.listIdentityIndex();
        expect(afterCorrupt.caseIds).not.toContain('case-007');
    });

    it('produces deterministic fingerprints', () => {
        const validation = validValidation();
        const first = fingerprintCanonicalCase(
            validation.canonicalDraft
        );
        const second = fingerprintCanonicalCase(
            validation.canonicalDraft
        );
        expect(first).toBe(second);
        expect(first).toMatch(/^[a-f0-9]{64}$/);
    });
});
