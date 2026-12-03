import { chromium } from '@playwright/test';

const BASE = 'http://127.0.0.1:5174';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
});

await page.goto(BASE, { waitUntil: 'networkidle' });

const nav = page.getByRole('button', { name: /Screenshots/ });
if (!(await nav.isVisible())) {
    await page
        .getByRole('button', { name: 'Toggle navigation' })
        .click();
    await nav.waitFor({ state: 'visible' });
}

await nav.click();
await page.getByRole('heading', { name: 'Screenshot Studio' }).waitFor();
await page.locator('#screenshot-case').selectOption('case-006');
await page.waitForTimeout(800);

const cards = page.locator(
    'section:has-text("Screenshot inventory") button'
);
const count = await cards.count();

await page.locator('#filter-screen').selectOption('results-perfect');
await page.locator('#filter-viewport').selectOption('mobile');
await page.waitForTimeout(400);
const filtered = await cards.count();

await cards.first().click();
const dialog = page.getByRole('dialog');
await dialog.waitFor();
const previewOk = await dialog.locator('img').count();
await page.keyboard.press('Escape');

console.log(
    JSON.stringify(
        {
            cards: count,
            filtered,
            previewOk,
            ok: count >= 60 && filtered > 0 && previewOk > 0,
        },
        null,
        2
    )
);

await browser.close();
process.exitCode = count >= 60 && filtered > 0 && previewOk > 0 ? 0 : 1;
