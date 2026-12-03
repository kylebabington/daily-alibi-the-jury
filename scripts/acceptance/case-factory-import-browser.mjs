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
    'artifacts/command-center/case-factory-import-acceptance'
);

function loadRepresentativeJson() {
    const exampleUrl = pathToFileURL(
        path.join(root, 'admin/src/services/caseFactoryExample.ts')
    ).href;

    return execFileSync(
        process.execPath,
        [
            '--experimental-strip-types',
            '--no-warnings=ExperimentalWarning',
            '-e',
            `import { REPRESENTATIVE_AUTHORING_EXAMPLE } from ${JSON.stringify(exampleUrl)};` +
                ' process.stdout.write(JSON.stringify(REPRESENTATIVE_AUTHORING_EXAMPLE, null, 2));',
        ],
        { encoding: 'utf8', cwd: root }
    );
}

function withBrokenEvidenceRef(validJson) {
    const payload = JSON.parse(validJson);
    payload.case.solution.evidenceIds = [
        payload.case.solution.evidenceIds[0],
        payload.case.solution.evidenceIds[1],
        'missing-evidence-id',
    ];
    return JSON.stringify(payload, null, 2);
}

async function openFactory(page) {
    await page.goto(BASE, { waitUntil: 'networkidle' });

    const toggle = page.getByRole('button', {
        name: 'Toggle navigation',
    });
    if (await toggle.isVisible()) {
        await toggle.click();
    }

    await page
        .getByRole('button', { name: /AI Case Factory/i })
        .first()
        .click();
    await page
        .getByRole('main')
        .getByRole('heading', { name: 'AI Case Factory' })
        .waitFor();
}

async function checkCaseLibraryIsolation(page, report) {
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
        check: 'case-library-no-missing-ledger',
        ok: !(await page
            .getByText('The Missing Ledger')
            .isVisible()
            .catch(() => false)),
    });
}

async function runDesktop(browser, validJson) {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
    });
    const report = {
        name: 'desktop-1440x900',
        size: { width: 1440, height: 900 },
        checks: [],
    };
    const brokenJson = withBrokenEvidenceRef(validJson);

    await openFactory(page);

    await page
        .getByRole('button', { name: 'Generate Authoring Prompt' })
        .click();
    report.checks.push({
        check: 'prompt-generator-still-works',
        ok: await page
            .getByLabel('Generated authoring prompt')
            .isVisible(),
    });

    const fixturePath = path.join(outDir, 'fixture-valid.json');
    await mkdir(outDir, { recursive: true });
    await writeFile(fixturePath, validJson, 'utf8');
    await page
        .locator('label')
        .filter({ hasText: 'Select JSON file' })
        .locator('input[type="file"]')
        .setInputFiles(fixturePath);
    await page
        .getByRole('status')
        .filter({ hasText: /Loaded local file/i })
        .waitFor();
    await page.getByRole('button', { name: 'Validate Mystery' }).click();
    await page
        .getByText('Structural validation passed', { exact: false })
        .first()
        .waitFor();
    report.checks.push({ check: 'file-import-validate', ok: true });
    report.checks.push({
        check: 'valid-import',
        ok: await page.getByText('Case summary').isVisible(),
    });
    report.checks.push({
        check: 'narrative-review-still-required',
        ok: await page
            .getByText(
                /Narrative review and human approval are still required/i
            )
            .first()
            .isVisible(),
    });

    await page.locator('#factory-import-json').fill(brokenJson);
    await page.getByText(/changed after validation/i).waitFor();
    report.checks.push({ check: 'stale-after-edit', ok: true });
    report.checks.push({
        check: 'save-disabled-when-stale',
        ok: await page
            .getByRole('button', { name: 'Save Validated Draft' })
            .isDisabled(),
    });

    await page.getByRole('button', { name: 'Validate Mystery' }).click();
    await page.getByText(/Validation failed/i).first().waitFor();
    report.checks.push({
        check: 'invalid-evidence-error',
        ok: await page
            .getByText(/unknown evidence|INTEGRITY_FAILURE/i)
            .first()
            .isVisible(),
    });

    await page.context().grantPermissions([
        'clipboard-read',
        'clipboard-write',
    ]);
    await page
        .getByRole('button', { name: 'Copy AI Correction Prompt' })
        .click();
    await page
        .getByRole('status')
        .filter({ hasText: /correction prompt copied/i })
        .waitFor();
    report.checks.push({ check: 'correction-prompt-copy', ok: true });

    await page.locator('#factory-import-json').fill(validJson);
    await page.getByRole('button', { name: 'Validate Mystery' }).click();
    await page
        .getByText('Structural validation passed', { exact: false })
        .first()
        .waitFor();
    await page
        .getByRole('button', { name: 'Save Validated Draft' })
        .click();
    await page
        .getByRole('status')
        .filter({ hasText: /Saved draft /i })
        .waitFor();
    report.checks.push({ check: 'save-draft', ok: true });

    await page.getByRole('button', { name: 'Refresh Drafts' }).click();
    await page.getByText('The Missing Ledger').first().waitFor();
    report.checks.push({ check: 'draft-listed', ok: true });

    await page.reload({ waitUntil: 'networkidle' });
    await openFactory(page);
    await page.getByRole('button', { name: 'Refresh Drafts' }).click();
    await page.getByRole('button', { name: 'Open' }).first().click();
    await page
        .getByRole('status')
        .filter({ hasText: /Opened draft /i })
        .waitFor();
    report.checks.push({
        check: 'draft-reopened',
        ok: await page
            .getByText(/revision 1/i)
            .first()
            .isVisible(),
    });

    await checkCaseLibraryIsolation(page, report);
    await openFactory(page);
    const overflow = await page.evaluate(
        () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 1
    );
    report.checks.push({
        check: 'no-horizontal-overflow',
        ok: !overflow,
    });

    const shot = path.join(outDir, `${report.name}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    report.screenshot = shot;
    await page.close();
    return report;
}

async function runMobile(browser, validJson) {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
    });
    const report = {
        name: 'mobile-390x844',
        size: { width: 390, height: 844 },
        checks: [],
    };
    const brokenJson = withBrokenEvidenceRef(validJson);

    await openFactory(page);

    await page
        .getByRole('button', { name: 'Generate Authoring Prompt' })
        .click();
    report.checks.push({
        check: 'prompt-generator-still-works',
        ok: await page
            .getByLabel('Generated authoring prompt')
            .isVisible(),
    });

    // Desktop already saved case-005; successful revalidation collides.
    // Verify recovery + integrity-error UI on the mobile viewport instead.
    await page.getByRole('button', { name: 'Refresh Drafts' }).click();
    await page.getByText('The Missing Ledger').first().waitFor();
    await page.getByRole('button', { name: 'Open' }).first().click();
    await page
        .getByRole('status')
        .filter({ hasText: /Opened draft /i })
        .waitFor();
    report.checks.push({
        check: 'mobile-opens-existing-draft',
        ok: await page
            .getByText(/revision 1/i)
            .first()
            .isVisible(),
    });

    await page.locator('#factory-import-json').fill(brokenJson);
    await page.getByRole('button', { name: 'Validate Mystery' }).click();
    await page.getByText(/Validation failed/i).first().waitFor();
    report.checks.push({
        check: 'mobile-invalid-evidence-error',
        ok: await page
            .getByText(/unknown evidence|INTEGRITY_FAILURE/i)
            .first()
            .isVisible(),
    });

    await page.context().grantPermissions([
        'clipboard-read',
        'clipboard-write',
    ]);
    await page
        .getByRole('button', { name: 'Copy AI Correction Prompt' })
        .click();
    await page
        .getByRole('status')
        .filter({ hasText: /correction prompt copied/i })
        .waitFor();
    report.checks.push({
        check: 'mobile-correction-prompt-copy',
        ok: true,
    });

    report.checks.push({
        check: 'mobile-controls-usable',
        ok:
            (await page
                .getByRole('button', { name: 'Validate Mystery' })
                .isVisible()) &&
            (await page
                .getByRole('button', { name: 'Refresh Drafts' })
                .isVisible()),
    });

    await checkCaseLibraryIsolation(page, report);
    await openFactory(page);
    const overflow = await page.evaluate(
        () =>
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 1
    );
    report.checks.push({
        check: 'no-horizontal-overflow',
        ok: !overflow,
    });

    const shot = path.join(outDir, `${report.name}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    report.screenshot = shot;
    await page.close();
    return report;
}

const validJson = loadRepresentativeJson();
const browser = await chromium.launch({ headless: true });

try {
    const probe = await fetch(`${BASE}/playtest/case-factory/identity`);
    if (!probe.ok) {
        throw new Error(
            `Case Factory API unavailable (${probe.status}). Restart npm run admin:dev.`
        );
    }

    const identity = await probe.json();
    if (identity.assignedIdentity?.id !== 'case-005') {
        throw new Error(
            `Expected assigned identity case-005, got ${JSON.stringify(identity)}`
        );
    }

    const desktop = await runDesktop(browser, validJson);
    const mobile = await runMobile(browser, validJson);

    const payload = { desktop, mobile, assignedIdentity: identity };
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
    console.log('CASE_FACTORY_IMPORT_BROWSER_ACCEPTANCE_PASSED');
} finally {
    await browser.close();
}
