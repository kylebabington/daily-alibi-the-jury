import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = 'http://127.0.0.1:5174';
const outDir = path.resolve('artifacts/command-center/case-factory-acceptance');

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

async function runViewport(browser, name, size) {
    const page = await browser.newPage({ viewport: size });
    const report = { name, size, checks: [] };

    await openFactory(page);

    const caseId = await page.locator('dd.font-mono').first().innerText();
    report.checks.push({ check: 'proposed-identity', value: caseId });

    await page.locator('#factory-category').selectOption('fraud');
    await page.locator('#factory-difficulty').selectOption('inspector');
    await page.locator('#factory-setting').fill(
        'overnight freight sorting hub'
    );

    await page.getByRole('button', { name: 'Surprise Me' }).click();
    await page.getByRole('button', {
        name: 'Generate Authoring Prompt',
    }).click();

    const prompt = page.getByLabel('Generated authoring prompt');
    await prompt.waitFor();
    const text = await prompt.inputValue();

    const required = [
        caseId.trim(),
        'suspectPoints: 100',
        'motivePoints: 50',
        'evidencePointsPerItem: 50',
        'requiredEvidenceCount: 3',
        'maxScore: 300',
        'No Markdown fences',
        'qualityReviewStatus',
        'exactly three scored evidence',
        'The Missing Ledger',
    ];

    for (const item of required) {
        report.checks.push({
            check: `prompt-contains:${item}`,
            ok: text.includes(item),
        });
    }

    await page.locator('#factory-setting').fill(
        'changed setting after generation'
    );

    const stale = page.getByText(/brief changed after this prompt/i);
    report.checks.push({
        check: 'stale-warning',
        ok: await stale.isVisible(),
    });

    const copyDisabled = await page
        .getByRole('button', { name: 'Copy Prompt' })
        .isDisabled();
    report.checks.push({ check: 'copy-disabled-when-stale', ok: copyDisabled });

    await page.getByRole('button', {
        name: 'Generate Authoring Prompt',
    }).click();
    await prompt.waitFor();

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Copy Prompt' }).click();
    const status = page.getByRole('status').filter({
        hasText: /copied|Clipboard copy failed|Downloaded|generated/i,
    });
    report.checks.push({
        check: 'copy-status-visible',
        ok: await status.first().isVisible().catch(() => false),
    });

    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download Prompt' }).click(),
    ]);
    report.checks.push({
        check: 'download-filename',
        value: download.suggestedFilename(),
    });

    const toggle = page.getByRole('button', {
        name: 'Toggle navigation',
    });

    if (await toggle.isVisible()) {
        await toggle.click();
    }

    await page.getByRole('button', { name: /^Dashboard$/i }).first().click();
    report.checks.push({
        check: 'nav-dashboard',
        ok: await page
            .getByRole('heading', { name: /Mystery Operations/i })
            .isVisible(),
    });

    await openFactory(page);

    const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 1;
    });
    report.checks.push({ check: 'no-horizontal-overflow', ok: !overflow });

    await mkdir(outDir, { recursive: true });
    const shot = path.join(outDir, `${name}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    report.screenshot = shot;

    await page.close();
    return report;
}

const browser = await chromium.launch({ headless: true });

try {
    const desktop = await runViewport(
        browser,
        'desktop-1440x900',
        { width: 1440, height: 900 }
    );
    const mobile = await runViewport(
        browser,
        'mobile-390x844',
        { width: 390, height: 844 }
    );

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

    console.log('CASE_FACTORY_BROWSER_ACCEPTANCE_PASSED');
} finally {
    await browser.close();
}
