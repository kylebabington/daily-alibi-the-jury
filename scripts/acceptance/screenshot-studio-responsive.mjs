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

async function main() {
    await mkdir(OUT, { recursive: true });
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();

    try {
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
            await page.locator('#screenshot-case').selectOption('case-004');
            await page.waitForTimeout(500);

            const overflow = await page.evaluate(() => {
                const doc = document.documentElement;
                return {
                    scrollWidth: doc.scrollWidth,
                    clientWidth: doc.clientWidth,
                };
            });
            const generateVisible = await page
                .getByRole('button', {
                    name: /Generate Screenshots|Capture in progress/,
                })
                .isVisible();
            const noOverflow =
                overflow.scrollWidth <= overflow.clientWidth + 2;
            record(
                `Responsive layout ${vp.name}`,
                noOverflow && generateVisible,
                `overflow ${overflow.scrollWidth}/${overflow.clientWidth}; generate=${generateVisible}`
            );
            await page.screenshot({
                path: join(OUT, `studio-${vp.name}.png`),
                fullPage: true,
            });

            await page.locator('#filter-screen').selectOption('introduction');
            await page.locator('#filter-viewport').selectOption('mobile');
            await page.waitForTimeout(300);
            const card = page
                .locator(
                    'section:has-text("Screenshot inventory") button'
                )
                .first();
            await card.click();
            const dialog = page.getByRole('dialog');
            await dialog.waitFor();
            const dialogBox = await dialog.boundingBox();
            record(
                `Viewer usable at ${vp.name}`,
                Boolean(
                    dialogBox &&
                        dialogBox.width > 200 &&
                        dialogBox.height > 200
                ),
                dialogBox
                    ? `${Math.round(dialogBox.width)}x${Math.round(dialogBox.height)}`
                    : 'none'
            );
            await page.screenshot({
                path: join(OUT, `viewer-${vp.name}.png`),
                fullPage: true,
            });
            await page.keyboard.press('Escape');
        }
    } catch (error) {
        record(
            'Responsive harness',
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
            join(OUT, 'responsive-acceptance.json'),
            `${JSON.stringify(summary, null, 2)}\n`
        );
        console.log(
            `\nResponsive acceptance: ${summary.passed} passed, ${summary.failed} failed`
        );
        if (summary.failed > 0) {
            process.exitCode = 1;
        }
    }
}

await main();
