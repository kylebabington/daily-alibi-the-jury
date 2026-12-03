import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BASE = 'http://127.0.0.1:5174';
const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../..'
);
const outDir = path.resolve(
    root,
    'artifacts/command-center/quality-control-acceptance'
);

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

const localHeaders = {
    'Content-Type': 'application/json',
    Origin: 'http://127.0.0.1:5174',
};

async function ensureAcceptanceDraft(example) {
    const listed = await fetch(`${BASE}/playtest/case-factory/drafts`);
    if (!listed.ok) {
        throw new Error('Draft list unavailable. Restart admin:dev.');
    }

    const listedBody = await listed.json();
    const existing = (listedBody.drafts ?? []).find(
        (item) => item.caseId === 'case-005'
    );

    if (existing) {
        const detail = await fetch(
            `${BASE}/playtest/case-factory/drafts/${existing.draftId}`
        );
        const detailBody = await detail.json();
        return detailBody.draft;
    }

    const saved = await fetch(`${BASE}/playtest/case-factory/drafts`, {
        method: 'POST',
        headers: localHeaders,
        body: JSON.stringify({
            rawText: JSON.stringify(example),
        }),
    });

    if (!saved.ok) {
        throw new Error(
            `Unable to create acceptance draft (${saved.status}).`
        );
    }

    const savedBody = await saved.json();
    return savedBody.draft;
}

function blindFixture() {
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
        alternativeVerdicts: [
            {
                suspectId: 'owen',
                motiveId: 'conceal-shortage',
                evidenceIds: ['key-log'],
                rationale: 'Key custody looks suspicious.',
            },
        ],
        confidence: 0.71,
        ambiguities: ['Camera face is turned away.'],
        missingInformation: [],
        notes: ['Controlled fixture — not a genuine AI review.'],
    };
}

function adversarialFixture() {
    return {
        reviewContractVersion: '1.0.0',
        stage: 'adversarial',
        blockingDefects: [
            {
                category: 'alternative-valid-verdict',
                detail: 'Controlled blocking fixture finding.',
                relatedIds: ['owen'],
            },
        ],
        advisorySuggestions: [
            {
                category: 'red-herring-clarity',
                detail: 'Controlled advisory fixture finding.',
                relatedIds: ['key-log'],
            },
        ],
        multipleSuspectsPlausible: true,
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
        severity: 'moderate',
        summary: 'Controlled fixture with one blocking finding.',
    };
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

async function runDesktop(browser, draft, example) {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
    });
    const report = {
        name: 'desktop-1440x900',
        checks: [],
        draftId: draft.draftId,
    };

    await openQualityControl(page);
    await page.getByRole('button', { name: 'Refresh Drafts' }).click();
    await page.getByText('The Missing Ledger').first().waitFor();
    await page.getByRole('button', { name: /Select|Reload/ }).first().click();
    await page.getByText('Draft overview').waitFor();
    report.checks.push({ check: 'select-draft', ok: true });

    await page
        .getByRole('button', { name: 'Generate Blind Prompt' })
        .click();
    const blindPreview = page.getByLabel(
        'Blind detective prompt preview'
    );
    await blindPreview.waitFor();
    const blindText = await blindPreview.inputValue();
    report.checks.push({
        check: 'blind-prompt-public-only',
        ok:
            blindText.includes('PUBLIC_CASE_BEGIN') &&
            !blindText.includes('"solution"') &&
            !blindText.includes(
                example.case.solution.explanation[0]
            ),
    });

    await page.context().grantPermissions([
        'clipboard-read',
        'clipboard-write',
    ]);
    await page
        .getByRole('button', { name: 'Copy Blind Prompt' })
        .click();
    await page.getByText(/Blind prompt copied/i).waitFor();
    report.checks.push({ check: 'copy-blind-prompt', ok: true });

    await page
        .locator('#qc-blind-import')
        .fill(JSON.stringify(blindFixture(), null, 2));
    await page
        .getByRole('button', {
            name: 'Validate and Save Blind Review',
        })
        .click();
    await page.getByText(/Blind review saved/i).waitFor();
    await page.getByText(/Suspect match/i).waitFor();
    report.checks.push({ check: 'blind-review-imported', ok: true });

    await page
        .getByRole('button', { name: 'Generate Adversarial Prompt' })
        .click();
    const advPreview = page.getByLabel(
        'Adversarial review prompt preview'
    );
    await advPreview.waitFor();
    const advText = await advPreview.inputValue();
    report.checks.push({
        check: 'adversarial-prompt-includes-solution',
        ok:
            advText.includes('PRIVATE SOLUTION') &&
            advText.includes('"suspectId": "lena"'),
    });

    await page
        .locator('#qc-adversarial-import')
        .fill(JSON.stringify(adversarialFixture(), null, 2));
    await page
        .getByRole('button', {
            name: 'Validate and Save Adversarial Review',
        })
        .click();
    await page.getByText(/Adversarial review saved/i).waitFor();
    await page
        .getByText('[blocking] alternative-valid-verdict:')
        .waitFor();
    await page
        .getByText('[advisory] red-herring-clarity:')
        .waitFor();
    report.checks.push({
        check: 'adversarial-findings-displayed',
        ok: true,
    });

    await page.reload({ waitUntil: 'networkidle' });
    await openQualityControl(page);
    await page.getByRole('button', { name: 'Refresh Drafts' }).click();
    await page.getByRole('button', { name: /Select|Reload/ }).first().click();
    await page.getByText(/Suspect match/i).waitFor();
    await page
        .getByText('[blocking] alternative-valid-verdict:')
        .waitFor();
    report.checks.push({ check: 'reviews-persist-reload', ok: true });

    const beforeRevision = draft.revision;
    await page
        .getByRole('button', { name: 'Generate Revision Prompt' })
        .click();
    await page.getByLabel('Revision prompt preview').waitFor();
    report.checks.push({ check: 'revision-prompt', ok: true });

    const revised = structuredClone(example);
    revised.case.public.title = 'The Missing Ledger (QC Revised)';
    revised.case.public.introduction = [
        ...revised.case.public.introduction,
        'Acceptance revision paragraph.',
    ];

    await page
        .locator('#qc-revision-json')
        .fill(JSON.stringify(revised, null, 2));
    await page
        .getByRole('button', { name: 'Validate Replacement' })
        .click();
    await page
        .getByText(/Replacement validation passed/i)
        .waitFor();

    page.once('dialog', async (dialog) => {
        await dialog.accept();
    });
    await page
        .getByRole('button', { name: 'Save New Revision' })
        .click();
    await page.getByText(/Saved revision/i).waitFor();
    report.checks.push({ check: 'revision-saved', ok: true });

    const detail = await (
        await fetch(
            `${BASE}/playtest/case-factory/drafts/${draft.draftId}`
        )
    ).json();
    report.checks.push({
        check: 'uuid-preserved',
        ok: detail.draft.draftId === draft.draftId,
    });
    report.checks.push({
        check: 'identity-preserved',
        ok:
            detail.draft.case.public.id === 'case-005' &&
            detail.draft.case.public.number === 5,
    });
    report.checks.push({
        check: 'revision-incremented',
        ok: detail.draft.revision === beforeRevision + 1 ||
            detail.draft.revision > beforeRevision,
    });
    report.checks.push({
        check: 'reviews-outdated',
        ok:
            detail.reviews.blindStatus.currency === 'outdated' &&
            detail.reviews.adversarialStatus.currency === 'outdated',
    });
    report.checks.push({
        check: 'approval-unapproved',
        ok: detail.draft.approvalStatus === 'unapproved',
    });

    // Re-import current-revision reviews
    await page
        .getByRole('button', { name: 'Generate Blind Prompt' })
        .click();
    await page
        .locator('#qc-blind-import')
        .fill(JSON.stringify(blindFixture(), null, 2));
    await page
        .getByRole('button', {
            name: 'Validate and Save Blind Review',
        })
        .click();
    await page.getByText(/Blind review saved/i).waitFor();

    await page
        .getByRole('button', { name: 'Generate Adversarial Prompt' })
        .click();
    await page
        .locator('#qc-adversarial-import')
        .fill(
            JSON.stringify(
                {
                    ...adversarialFixture(),
                    blockingDefects: [],
                    summary: 'Current-revision fixture without blockers.',
                    severity: 'low',
                    multipleSuspectsPlausible: false,
                },
                null,
                2
            )
        );
    await page
        .getByRole('button', {
            name: 'Validate and Save Adversarial Review',
        })
        .click();
    await page.getByText(/Adversarial review saved/i).waitFor();

    const restored = await (
        await fetch(
            `${BASE}/playtest/case-factory/drafts/${draft.draftId}`
        )
    ).json();
    report.checks.push({
        check: 'current-reviews-restored',
        ok: restored.reviews.reviewsRecordedForCurrentRevision === true,
    });

    const toggle = page.getByRole('button', {
        name: 'Toggle navigation',
    });
    if (await toggle.isVisible()) {
        await toggle.click();
    }
    await page
        .getByRole('button', { name: /Case Library/i })
        .first()
        .click();
    await page
        .getByRole('main')
        .getByRole('heading', { name: 'Case Library' })
        .waitFor();
    report.checks.push({
        check: 'case-library-unchanged',
        ok: !(await page
            .getByText('The Missing Ledger (QC Revised)')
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

    await mkdir(outDir, { recursive: true });
    report.screenshot = path.join(outDir, `${report.name}.png`);
    await page.screenshot({
        path: report.screenshot,
        fullPage: true,
    });
    await page.close();
    return report;
}

async function runMobile(browser) {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
    });
    const report = { name: 'mobile-390x844', checks: [] };

    await openQualityControl(page);
    await page.getByRole('button', { name: 'Refresh Drafts' }).click();
    await page.getByText(/case-005|Missing Ledger/i).first().waitFor();
    await page.getByRole('button', { name: /Select|Reload/ }).first().click();
    await page.getByText('Draft overview').waitFor();
    report.checks.push({
        check: 'mobile-controls-usable',
        ok:
            (await page
                .getByRole('button', { name: 'Generate Blind Prompt' })
                .isVisible()) &&
            (await page
                .getByRole('button', {
                    name: 'Generate Revision Prompt',
                })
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

    await mkdir(outDir, { recursive: true });
    report.screenshot = path.join(outDir, `${report.name}.png`);
    await page.screenshot({
        path: report.screenshot,
        fullPage: true,
    });
    await page.close();
    return report;
}

const example = loadRepresentative();
const browser = await chromium.launch({ headless: true });

try {
    const probe = await fetch(`${BASE}/playtest/case-factory/drafts`);
    if (!probe.ok) {
        throw new Error('Case Factory API unavailable.');
    }

    const draft = await ensureAcceptanceDraft(example);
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
        process.exit(1);
    }
    console.log('QUALITY_CONTROL_BROWSER_ACCEPTANCE_PASSED');
} finally {
    await browser.close();
}
