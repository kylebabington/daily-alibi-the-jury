import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = join(
    dirname(fileURLToPath(import.meta.url)),
    '../..'
);
const BASE = 'http://127.0.0.1:5174';
const OUT = join(ROOT, 'artifacts/command-center');
const results = [];

function record(name, ok, detail = '') {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function shot(page, name) {
    await page.screenshot({
        path: join(OUT, `${name}.png`),
        fullPage: true,
    });
}

async function openStudio(page) {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    const screenshotsNav = page.getByRole('button', {
        name: /Screenshots/,
    });

    if (!(await screenshotsNav.isVisible())) {
        await page
            .getByRole('button', { name: 'Toggle navigation' })
            .click();
        await screenshotsNav.waitFor({ state: 'visible' });
    }

    await screenshotsNav.click();
    await page.getByRole('heading', { name: 'Screenshot Studio' }).waitFor();
}

async function selectCase(page, caseId) {
    await page.locator('#screenshot-case').selectOption(caseId);
    await page.waitForTimeout(400);
}

async function waitForJobTerminal(page, timeoutMs = 120_000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        const status = page.locator('section', {
            has: page.getByRole('heading', {
                name: 'Capture job status',
            }),
        });
        const text = await status.innerText();
        if (/\bsuccess\b/i.test(text)) {
            return { status: 'success', text };
        }
        if (/\bpartial\b/i.test(text)) {
            return { status: 'partial', text };
        }
        if (/\bfailed\b/i.test(text)) {
            return { status: 'failed', text };
        }
        await page.waitForTimeout(1000);
    }
    throw new Error('Timed out waiting for capture job.');
}

async function main() {
    await mkdir(OUT, { recursive: true });
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    try {
        await openStudio(page);
        record('Command Center loads and opens Screenshot Studio', true);

        const caseSelect = page.locator('#screenshot-case');
        const selected = await caseSelect.inputValue();
        const selectedLabel = await caseSelect
            .locator('option:checked')
            .innerText();
        record(
            'Active case selected by default',
            selectedLabel.includes('(Active)') || selected.length > 0,
            `selected=${selected}`
        );

        await selectCase(page, 'case-001');
        await page.waitForTimeout(500);
        const case001Cards = page.locator(
            'section:has-text("Screenshot inventory") button'
        );
        const count001 = await case001Cards.count();
        record(
            'Case 001 displays existing screenshots',
            count001 === 9,
            `cards=${count001}`
        );

        await selectCase(page, 'case-004');
        await page.waitForTimeout(500);
        const count004 = await case001Cards.count();
        record(
            'Case 004 displays existing screenshots',
            count004 === 24,
            `cards=${count004}`
        );

        // Empty case if available (case-002/003 may lack screenshots)
        for (const emptyCandidate of ['case-002', 'case-003']) {
            await selectCase(page, emptyCandidate);
            await page.waitForTimeout(500);
            const emptyText = await page
                .locator('section:has-text("Screenshot inventory")')
                .innerText();
            if (/No screenshots match|0 discovered/i.test(emptyText)) {
                record(
                    'Registered case without screenshots shows empty state',
                    true,
                    emptyCandidate
                );
                break;
            }
            if (emptyCandidate === 'case-003') {
                record(
                    'Registered case without screenshots shows empty state',
                    /0 discovered|No screenshots/i.test(emptyText),
                    emptyText.slice(0, 120)
                );
            }
        }

        await selectCase(page, 'case-004');
        await page.waitForTimeout(400);
        await selectCase(page, 'case-001');
        await page.waitForTimeout(700);
        const afterSwitch = await case001Cards.count();
        record(
            'Case switching updates inventory (no stale 004 count)',
            afterSwitch === 9,
            `cards=${afterSwitch}`
        );

        // Filters on case-004
        await selectCase(page, 'case-004');
        await page.waitForTimeout(500);
        await page.locator('#filter-viewport').selectOption('mobile');
        await page.waitForTimeout(200);
        const mobileCount = await case001Cards.count();
        await page.locator('#filter-screen').selectOption('introduction');
        await page.waitForTimeout(200);
        const introMobile = await case001Cards.count();
        await page.locator('#filter-mode').selectOption('full-page');
        await page.waitForTimeout(200);
        const introMobileFull = await case001Cards.count();
        record(
            'Viewport filter reduces inventory',
            mobileCount > 0 && mobileCount < 24,
            `mobile=${mobileCount}`
        );
        record(
            'Combined filters work',
            introMobileFull >= 1 && introMobileFull <= introMobile,
            `combined=${introMobileFull}`
        );
        await page.locator('#filter-viewport').selectOption('desktop');
        await page.locator('#filter-screen').selectOption('results-incorrect');
        await page.locator('#filter-mode').selectOption('viewport');
        await page.waitForTimeout(300);
        const emptyFilter = await page
            .locator('section:has-text("Screenshot inventory")')
            .innerText();
        record(
            'Empty filtered results shown',
            /No screenshots match/i.test(emptyFilter) ||
                (await case001Cards.count()) === 0,
            `cards=${await case001Cards.count()}`
        );
        await page.locator('#filter-viewport').selectOption('all');
        await page.locator('#filter-screen').selectOption('all');
        await page.locator('#filter-mode').selectOption('all');
        await page.waitForTimeout(400);
        const restored = await case001Cards.count();
        record(
            'Resetting filters restores inventory',
            restored === 24,
            `cards=${restored}`
        );

        // Image viewer
        await page.locator('#filter-screen').selectOption('introduction');
        await page.locator('#filter-viewport').selectOption('mobile');
        await page.locator('#filter-mode').selectOption('full-page');
        await page.waitForTimeout(300);
        const card = case001Cards.first();
        await card.click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        const dialogName = await dialog.getAttribute('aria-labelledby');
        const focused = await page.evaluate(
            () => document.activeElement?.textContent?.trim() ?? ''
        );
        record('Viewer opens with accessible name', Boolean(dialogName));
        record(
            'Focus moves into viewer',
            /Close/i.test(focused),
            `focused=${focused}`
        );
        const img = dialog.locator('img');
        const box = await img.boundingBox();
        record(
            'Viewer image rendered',
            Boolean(box && box.width > 0),
            box ? `${Math.round(box.width)}x${Math.round(box.height)}` : 'none'
        );
        const openOriginal = dialog.getByRole('link', {
            name: 'Open original',
        });
        const href = await openOriginal.getAttribute('href');
        record(
            'Open Original points to PNG route',
            Boolean(
                href &&
                    href.includes(
                        '/playtest/screenshots/cases/case-004/mobile/01-introduction.png'
                    )
            ),
            href ?? ''
        );
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
        const dialogGone = (await dialog.count()) === 0;
        const focusBack = await page.evaluate(
            () => document.activeElement?.tagName ?? ''
        );
        record('Escape dismisses viewer', dialogGone);
        record(
            'Focus returns to originating control',
            focusBack === 'BUTTON',
            `tag=${focusBack}`
        );

        await page.locator('#filter-viewport').selectOption('all');
        await page.locator('#filter-screen').selectOption('all');
        await page.locator('#filter-mode').selectOption('all');

        // Capture: introduction
        await page.locator('#screenshot-case').selectOption('case-004');
        await page.locator('#screenshot-viewport').selectOption('mobile');
        await page.locator('#screenshot-screen').selectOption('introduction');
        await page.locator('#screenshot-mode').selectOption('full-page');
        const planned = await page
            .locator('text=Expected maximum:')
            .innerText();
        record(
            'Planned capture count is one',
            /Expected maximum:\s*1 image/.test(planned),
            planned
        );
        const generate = page.getByRole('button', {
            name: /Generate Screenshots|Capture in progress/,
        });
        await generate.click();
        await page.waitForTimeout(500);
        const disabledDuring = await generate.isDisabled();
        record('Generate disabled while running', disabledDuring);
        const introJob = await waitForJobTerminal(page);
        record(
            'Introduction capture succeeds',
            introJob.status === 'success',
            introJob.status
        );
        const latestIntro = await page
            .locator('section:has-text("Latest Capture")')
            .innerText();
        record(
            'Latest Capture reports one artifact',
            /Artifacts:\s*1\b/.test(latestIntro),
            latestIntro.match(/Artifacts:\s*\d+/)?.[0] ?? ''
        );
        await shot(page, 'desktop-after-intro');

        // Verdict group
        await page.locator('#screenshot-screen').selectOption('verdict');
        await generate.click();
        await page.waitForTimeout(300);
        const verdictJob = await waitForJobTerminal(page);
        record(
            'Verdict capture succeeds',
            verdictJob.status === 'success',
            verdictJob.status
        );
        const latestVerdict = await page
            .locator('section:has-text("Latest Capture")')
            .innerText();
        record(
            'Latest Capture reports two artifacts',
            /Artifacts:\s*2\b/.test(latestVerdict),
            latestVerdict.match(/Artifacts:\s*\d+/)?.[0] ?? ''
        );
        const still24 = await case001Cards.count();
        record(
            'Unrelated inventory remains discoverable',
            still24 === 24,
            `cards=${still24}`
        );

        // Navigation recovery with longer job (investigation)
        await page.locator('#screenshot-screen').selectOption('investigation');
        await generate.click();
        await page.waitForTimeout(800);
        const runningText = await page
            .locator('section:has-text("Capture job status")')
            .innerText();
        const startedRunning = /running|queued/i.test(runningText);
        await page.getByRole('button', { name: 'Playtest Lab' }).click();
        await page
            .getByRole('heading', { name: 'Investigation Simulator' })
            .waitFor();
        await page.getByRole('button', { name: 'Screenshots' }).click();
        await page
            .getByRole('heading', { name: 'Screenshot Studio' })
            .waitFor();
        await page.waitForTimeout(500);
        const recovered = await page
            .locator('section:has-text("Capture job status")')
            .innerText();
        record(
            'Active-job recovery after navigation',
            startedRunning &&
                (/running|queued|success|partial|failed/i.test(recovered) &&
                    /case-004/i.test(recovered)),
            recovered.slice(0, 160).replace(/\s+/g, ' ')
        );
        await waitForJobTerminal(page, 180_000);
        record('Investigation job reached terminal state', true);

        // Case switch during capture
        await page.locator('#screenshot-screen').selectOption('results');
        await generate.click();
        await page.waitForTimeout(700);
        await selectCase(page, 'case-001');
        await page.waitForTimeout(600);
        const jobStill004 = await page
            .locator('section:has-text("Capture job status")')
            .innerText();
        const cards001 = await case001Cards.count();
        record(
            'Job status still identifies Case 004 while viewing 001',
            /case-004/i.test(jobStill004),
            jobStill004.match(/Case case-\d{3}/)?.[0] ?? ''
        );
        record(
            'Case 001 inventory remains correct during Case 004 job',
            cards001 === 9,
            `cards=${cards001}`
        );
        await waitForJobTerminal(page, 180_000);
        await page.waitForTimeout(800);
        const cards001After = await case001Cards.count();
        record(
            'Completion does not overwrite Case 001 inventory',
            cards001After === 9,
            `cards=${cards001After}`
        );

        // Responsive sweeps
        for (const vp of [
            { name: 'desktop', width: 1440, height: 900 },
            { name: 'tablet', width: 768, height: 1024 },
            { name: 'mobile', width: 390, height: 844 },
            { name: 'small-mobile', width: 320, height: 568 },
        ]) {
            await page.setViewportSize({
                width: vp.width,
                height: vp.height,
            });
            await openStudio(page);
            await selectCase(page, 'case-004');
            await page.waitForTimeout(400);
            const overflow = await page.evaluate(() => {
                const doc = document.documentElement;
                return {
                    scrollWidth: doc.scrollWidth,
                    clientWidth: doc.clientWidth,
                };
            });
            const noOverflow =
                overflow.scrollWidth <= overflow.clientWidth + 2;
            record(
                `Responsive layout ${vp.name}`,
                noOverflow,
                `${overflow.scrollWidth}<=${overflow.clientWidth + 2}`
            );
            await shot(page, `studio-${vp.name}`);

            if (vp.name === 'mobile' || vp.name === 'desktop') {
                await page.locator('#filter-screen').selectOption('introduction');
                await page.locator('#filter-viewport').selectOption('mobile');
                await page.waitForTimeout(200);
                await case001Cards.first().click();
                await page.getByRole('dialog').waitFor();
                await shot(page, `viewer-${vp.name}`);
                await page.keyboard.press('Escape');
            }
        }
    } catch (error) {
        record(
            'Browser acceptance harness',
            false,
            error instanceof Error ? error.message : String(error)
        );
    } finally {
        await browser.close();
        const summary = {
            passed: results.filter((r) => r.ok).length,
            failed: results.filter((r) => !r.ok).length,
            results,
        };
        await writeFile(
            join(OUT, 'browser-acceptance.json'),
            `${JSON.stringify(summary, null, 2)}\n`
        );
        console.log(
            `\nBrowser acceptance: ${summary.passed} passed, ${summary.failed} failed`
        );
        if (summary.failed > 0) {
            process.exitCode = 1;
        }
    }
}

await main();
