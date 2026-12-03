import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import {
    cp,
    mkdir,
    mkdtemp,
    readFile,
    rename,
    rm,
    writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';

const BASE = 'http://127.0.0.1:5174';
const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../..'
);
const outDir = path.resolve(
    root,
    'artifacts/command-center/quality-control-approval-acceptance'
);
const draftsRoot = path.resolve(
    root,
    'artifacts/case-factory/drafts'
);
const localHeaders = {
    'Content-Type': 'application/json',
    Origin: 'http://127.0.0.1:5174',
};

function loadRepresentative() {
    const exampleUrl = pathToFileURL(
        path.join(root, 'admin/src/services/caseFactoryExample.ts')
    ).href;
    const json = execFileSync(
        process.execPath,
        [
            '--experimental-strip-types',
            '--no-warnings=ExperimentalWarning',
            '-e',
            `import { REPRESENTATIVE_AUTHORING_EXAMPLE } from ${JSON.stringify(exampleUrl)};` +
                ' process.stdout.write(JSON.stringify(REPRESENTATIVE_AUTHORING_EXAMPLE));',
        ],
        { encoding: 'utf8', cwd: root }
    );
    return JSON.parse(json);
}

function blindFixture(overrides = {}) {
    return {
        reviewContractVersion: '1.0.0',
        stage: 'blind-detective',
        mostLikelySuspectId: 'lena',
        mostLikelyMotiveId: 'delay-audit',
        supportingEvidenceIds: [
            'vault-camera',
            'cardigan-photo',
            'client-messages',
        ],
        alternativeVerdicts: [],
        confidence: 0.7,
        ambiguities: [],
        missingInformation: [],
        notes: ['Controlled fixture'],
        ...overrides,
    };
}

function adversarialFixture(options = {}) {
    return {
        reviewContractVersion: '1.0.0',
        stage: 'adversarial',
        blockingDefects: options.blocking
            ? [
                  {
                      category: 'alternative-valid-verdict',
                      detail: 'Controlled blocking finding for approval.',
                      relatedIds: ['owen'],
                  },
              ]
            : [],
        advisorySuggestions: [
            {
                category: 'red-herring-clarity',
                detail: 'Controlled advisory finding for approval.',
                relatedIds: ['key-log'],
            },
        ],
        multipleSuspectsPlausible: Boolean(options.blocking),
        multipleMotivesEquallyDefensible: false,
        alternativeEvidenceCombinations: [],
        scoringEvidenceDistinguishable: true,
        explanationIntroducesUnavailableFacts: false,
        chronologyConsistent: true,
        physicalConstraintsConsistent: true,
        contradictions: [],
        chronologyProblems: [],
        unsupportedDeductions: [],
        implausibleBehavior: [],
        answerLeakage: [],
        unresolvedRedHerrings: [],
        unfairGaps: [],
        difficultyInconsistencies: [],
        severity: options.blocking ? 'high' : 'low',
        summary: options.summary ?? 'Controlled adversarial fixture.',
    };
}

async function stashOperatorDrafts() {
    const stash = await mkdtemp(
        path.join(tmpdir(), 'case-factory-stash-')
    );
    await mkdir(draftsRoot, { recursive: true });
    if (existsSync(draftsRoot)) {
        await cp(draftsRoot, stash, { recursive: true });
        await rm(draftsRoot, { recursive: true, force: true });
        await mkdir(draftsRoot, { recursive: true });
    }
    return stash;
}

async function restoreOperatorDrafts(stash) {
    await rm(draftsRoot, { recursive: true, force: true });
    await mkdir(path.dirname(draftsRoot), { recursive: true });
    await rename(stash, draftsRoot);
}

async function createAcceptanceDraft(example) {
    const response = await fetch(`${BASE}/playtest/case-factory/drafts`, {
        method: 'POST',
        headers: localHeaders,
        body: JSON.stringify({ rawText: JSON.stringify(example) }),
    });
    if (!response.ok) {
        throw new Error(`Failed to create acceptance draft (${response.status})`);
    }
    return (await response.json()).draft;
}

async function openQualityControl(page) {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    const toggle = page.getByRole('button', {
        name: 'Toggle navigation',
    });
    if (await toggle.isVisible()) {
        await toggle.click();
    }
    await page
        .getByRole('button', { name: /Quality Control/i })
        .first()
        .click();
    await page
        .getByRole('main')
        .getByRole('heading', { name: 'Quality Control' })
        .waitFor();
}

async function selectDraft(page) {
    await page.getByRole('button', { name: 'Refresh Drafts' }).click();
    await page.getByText('The Missing Ledger').first().waitFor();
    await page.getByRole('button', { name: /Select|Reload/ }).first().click();
    await page.getByText('Draft overview').waitFor();
}

async function importBlind(page, fixture) {
    await page.getByRole('button', { name: 'Generate Blind Prompt' }).click();
    await page.locator('#qc-blind-import').fill(JSON.stringify(fixture, null, 2));
    await page
        .getByRole('button', { name: 'Validate and Save Blind Review' })
        .click();
    await page.getByText(/Blind review saved/i).waitFor();
}

async function importAdversarial(page, fixture) {
    await page
        .getByRole('button', { name: 'Generate Adversarial Prompt' })
        .click();
    await page
        .locator('#qc-adversarial-import')
        .fill(JSON.stringify(fixture, null, 2));
    await page
        .getByRole('button', {
            name: 'Validate and Save Adversarial Review',
        })
        .click();
    await page.getByText(/Adversarial review saved/i).waitFor();
}

async function runDesktop(browser, draft, example) {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
    });
    const report = { name: 'desktop-1440x900', checks: [], draftId: draft.draftId };

    await openQualityControl(page);
    await selectDraft(page);

    report.checks.push({
        check: 'approve-disabled-without-reviews',
        ok: await page
            .getByRole('button', { name: 'Approve Draft' })
            .isDisabled(),
    });

    await importBlind(page, blindFixture());
    await importAdversarial(page, adversarialFixture({ blocking: true }));
    report.checks.push({
        check: 'approve-disabled-with-blocking',
        ok: await page
            .getByRole('button', { name: 'Approve Draft' })
            .isDisabled(),
    });

    await importAdversarial(
        page,
        adversarialFixture({
            blocking: false,
            summary: 'Advisory-only acceptance fixture.',
        })
    );
    await page.getByText(/Eligible|Not eligible/).first().waitFor();
    report.checks.push({
        check: 'readiness-after-advisory-only',
        ok: await page.getByText('Eligible').first().isVisible(),
    });

    await page.getByLabel(/reviewed the mystery/i).check();
    await page.getByLabel(/considered advisory findings/i).check();

    page.once('dialog', async (dialog) => {
        await dialog.accept();
    });
    await page.getByRole('button', { name: 'Approve Draft' }).click();
    await page.getByText(/Decision recorded: approve/i).waitFor();
    report.checks.push({
        check: 'approved',
        ok: await page.getByText('approved').first().isVisible(),
    });

    await page.reload({ waitUntil: 'networkidle' });
    await openQualityControl(page);
    await selectDraft(page);
    report.checks.push({
        check: 'approval-persists-reload',
        ok: await page.getByText('approved').first().isVisible(),
    });

    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download Production JSON' }).click(),
    ]);
    const downloadPath = path.join(outDir, download.suggestedFilename());
    await mkdir(outDir, { recursive: true });
    await download.saveAs(downloadPath);
    const exported = JSON.parse(await readFile(downloadPath, 'utf8'));
    report.checks.push({
        check: 'export-keys-only-public-solution',
        ok:
            Object.keys(exported).sort().join(',') === 'public,solution' &&
            exported.public.id === 'case-005' &&
            !('authoring' in exported),
    });

    // Integrity via API-created draft case shape already validated; spot-check solution.
    report.checks.push({
        check: 'export-matches-approved-identity',
        ok:
            exported.public.id === draft.case.public.id &&
            exported.solution.suspectId === example.case.solution.suspectId,
    });

    await page
        .getByRole('button', {
            name: 'Generate Cursor Registration Prompt',
        })
        .click();
    await page.getByLabel('Registration prompt preview').waitFor();
    const prompt = await page
        .getByLabel('Registration prompt preview')
        .inputValue();
    report.checks.push({
        check: 'registration-prompt',
        ok:
            prompt.includes('PRIVATE SOLUTION') &&
            prompt.includes('case-005') &&
            prompt.includes('Do not run Devvit publish') &&
            prompt.includes('"suspectId": "lena"'),
    });

    await importAdversarial(
        page,
        adversarialFixture({
            blocking: false,
            summary: 'Substantively different review after approval.',
        })
    );
    report.checks.push({
        check: 'approval-outdated-after-review-change',
        ok: await page.getByText('outdated').first().isVisible(),
    });
    report.checks.push({
        check: 'export-disabled-when-outdated',
        ok: await page
            .getByRole('button', { name: 'Download Production JSON' })
            .isDisabled(),
    });

    const direct = await fetch(
        `${BASE}/playtest/case-factory/drafts/${draft.draftId}/export`
    );
    report.checks.push({
        check: 'direct-export-rejected',
        ok: direct.status === 403,
    });

    await page.getByLabel(/reviewed the mystery/i).check();
    await page.getByLabel(/considered advisory findings/i).check();
    page.once('dialog', async (dialog) => {
        await dialog.accept();
    });
    await page.getByRole('button', { name: 'Approve Draft' }).click();
    await page.getByText(/Decision recorded: approve/i).waitFor();

    const revised = structuredClone(example);
    revised.case.public.introduction = [
        ...revised.case.public.introduction,
        'Approval acceptance revision paragraph.',
    ];
    await page
        .locator('#qc-revision-json')
        .fill(JSON.stringify(revised, null, 2));
    await page.getByRole('button', { name: 'Validate Replacement' }).click();
    await page.getByText(/Replacement validation passed/i).waitFor();
    page.once('dialog', async (dialog) => {
        await dialog.accept();
    });
    await page.getByRole('button', { name: 'Save New Revision' }).click();
    await page.getByText(/Saved revision/i).waitFor();

    const afterRevision = await (
        await fetch(`${BASE}/playtest/case-factory/drafts/${draft.draftId}`)
    ).json();
    report.checks.push({
        check: 'revision-invalidates-approval',
        ok:
            afterRevision.approval.effective.status === 'outdated' &&
            afterRevision.reviews.blindStatus.currency === 'outdated',
    });

    const toggle = page.getByRole('button', { name: 'Toggle navigation' });
    if (await toggle.isVisible()) {
        await toggle.click();
    }
    await page.getByRole('button', { name: /Case Library/i }).first().click();
    await page
        .getByRole('main')
        .getByRole('heading', { name: 'Case Library' })
        .waitFor();
    report.checks.push({
        check: 'case-library-unchanged',
        ok: !(await page
            .getByText('The Missing Ledger')
            .isVisible()
            .catch(() => false)),
    });

    await openQualityControl(page);
    const overflow = await page.evaluate(
        () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 1
    );
    report.checks.push({
        check: 'no-horizontal-overflow',
        ok: !overflow,
    });

    report.screenshot = path.join(outDir, `${report.name}.png`);
    await page.screenshot({ path: report.screenshot, fullPage: true });
    await page.close();
    return report;
}

async function runMobile(browser) {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
    });
    const report = { name: 'mobile-390x844', checks: [] };
    await openQualityControl(page);
    await selectDraft(page);
    report.checks.push({
        check: 'mobile-controls-usable',
        ok:
            (await page.getByRole('button', { name: 'Approve Draft' }).isVisible()) &&
            (await page
                .getByRole('button', { name: 'Download Production JSON' })
                .isVisible()),
    });
    const overflow = await page.evaluate(
        () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 1
    );
    report.checks.push({
        check: 'no-horizontal-overflow',
        ok: !overflow,
    });
    report.screenshot = path.join(outDir, `${report.name}.png`);
    await page.screenshot({ path: report.screenshot, fullPage: true });
    await page.close();
    return report;
}

const example = loadRepresentative();
const browser = await chromium.launch({ headless: true });
let stash = null;

try {
    const probe = await fetch(`${BASE}/playtest/case-factory/drafts`);
    if (!probe.ok) {
        throw new Error('Case Factory API unavailable. Restart admin:dev.');
    }

    stash = await stashOperatorDrafts();
    const draft = await createAcceptanceDraft(example);
    const desktop = await runDesktop(browser, draft, example);
    const mobile = await runMobile(browser);
    const payload = { desktop, mobile };

    await mkdir(outDir, { recursive: true });
    await writeFile(
        path.join(outDir, 'report.json'),
        JSON.stringify(payload, null, 2)
    );

    const failed = [...desktop.checks, ...mobile.checks].filter(
        (item) => item.ok === false
    );
    console.log(JSON.stringify(payload, null, 2));
    if (failed.length > 0) {
        console.error('FAILED_CHECKS', failed);
        process.exitCode = 1;
    } else {
        console.log('QUALITY_CONTROL_APPROVAL_BROWSER_ACCEPTANCE_PASSED');
    }
} finally {
    await browser.close();
    if (stash) {
        await restoreOperatorDrafts(stash);
    }
}
