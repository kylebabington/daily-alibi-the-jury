import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'http://127.0.0.1:5174';
const OUT = join(ROOT, 'artifacts/command-center/case-006-gameplay-acceptance');
const CASE_ID = 'case-006';
const TITLE = 'Beneath the Frost';

const CORRECT = {
    suspectName: 'Adrian Cole',
    motiveTitle: 'Conceal manipulated research findings',
    evidenceTitles: [
        'Enclosure Incident Reconstruction',
        'Winter Equipment Control Record',
        'Audit and Completion Payment Correspondence',
    ],
};

const PARTIAL = {
    suspectName: 'Adrian Cole',
    motiveTitle: 'Conceal manipulated research findings',
    evidenceTitles: [
        'Enclosure Incident Reconstruction',
        'Winter Equipment Control Record',
        'Morning Weather Record',
    ],
};

const INCORRECT = {
    suspectName: 'Mara Voss',
    motiveTitle: 'Secure additional station funding',
    evidenceTitles: [
        'Morning Weather Record',
        'Routine Equipment Inspection',
        'Breakfast Attendance Sheet',
    ],
};

const EVIDENCE_TITLES = [
    'Morning Weather Record',
    'Winter Funding Correspondence',
    'Routine Equipment Inspection',
    'Maintenance Budget Request',
    'Enclosure Incident Reconstruction',
    'Environmental Campaign Letter',
    'Winter Equipment Control Record',
    'Breakfast Attendance Sheet',
    'Audit and Completion Payment Correspondence',
    'Generator Shed Service Log',
    'Wet Laboratory Sample Register',
    'Communications Room Call Record',
];

const SUSPECTS = [
    { name: 'Mara Voss', role: 'Station director' },
    { name: 'Eli Mercer', role: 'Maintenance technician' },
    { name: 'Nora Bell', role: 'Field ecologist' },
    { name: 'Adrian Cole', role: 'Research data analyst' },
];

const MOTIVES = [
    'Pressure management into replacing equipment',
    'Obstruct the upstream development project',
    'Conceal manipulated research findings',
    'Secure additional station funding',
];

const VIEWPORTS = [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'mobile', width: 390, height: 844 },
    { name: 'small-mobile', width: 320, height: 568 },
];

const results = [];
const createdSessions = [];

function record(name, ok, detail = '') {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function api(path, options = {}) {
    const response = await fetch(`${BASE}${path}`, {
        ...options,
        cache: 'no-store',
        headers: {
            'Content-Type': 'application/json',
            ...(options.headers ?? {}),
        },
    });

    const text = await response.text();
    let body = null;

    if (text.length > 0) {
        body = JSON.parse(text);
    }

    return { response, body };
}

async function deleteSession(sessionId) {
    return api(`/playtest/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
    });
}

async function getProgress(sessionId) {
    return api(`/api/progress?caseId=${encodeURIComponent(CASE_ID)}`, {
        method: 'GET',
        headers: {
            'X-Playtest-Session': sessionId,
        },
    });
}

async function openPlaytestLab(page) {
    await page.goto(BASE, { waitUntil: 'networkidle' });

    const nav = page.getByRole('navigation').getByRole('button', {
        name: 'Playtest Lab',
        exact: true,
    }).or(
        page.locator('aside').getByRole('button', {
            name: 'Playtest Lab',
            exact: true,
        })
    );

    const toggle = page.getByRole('button', { name: 'Toggle navigation' });
    if (await toggle.isVisible()) {
        const navVisible = await nav.first().isVisible().catch(() => false);
        if (!navVisible) {
            await toggle.click();
        }
    }

    await nav.first().click();
    await page
        .getByRole('heading', { name: 'Investigation Simulator' })
        .waitFor({ state: 'visible' });
}

async function startCaseViaUi(page, caseId) {
    await page.locator('#playtest-case').selectOption(caseId);
    await page.getByRole('button', { name: 'Start Investigation' }).click();
    await page.getByText('Session created').waitFor({ state: 'visible' });

    const sessionText = await page
        .locator('div.font-mono.text-xs')
        .filter({ hasText: /Session:/ })
        .innerText();

    const sessionId = sessionText.replace(/^Session:\s*/i, '').trim();

    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
        throw new Error(
            `Unable to read created session id from Playtest Lab UI: ${sessionText}`
        );
    }

    createdSessions.push(sessionId);

    const iframe = page.frameLocator('iframe[title="Daily Alibi game preview"]');
    await iframe.getByRole('button', { name: 'OPEN CASE FILE' }).waitFor({
        state: 'visible',
        timeout: 30_000,
    });

    return { sessionId, game: iframe };
}

async function openCase(game) {
    await game.getByRole('button', { name: 'OPEN CASE FILE' }).click();
    await game
        .getByRole('button', { name: 'evidence', exact: true, pressed: true })
        .waitFor({ state: 'visible' });
}

async function selectTab(game, tab) {
    await game.getByRole('button', { name: tab, exact: true }).click();
    await game
        .getByRole('button', { name: tab, exact: true, pressed: true })
        .waitFor({ state: 'visible' });
}

function evidenceCard(game, title) {
    return game.locator('div.overflow-hidden.rounded-xl').filter({
        has: game.getByRole('heading', { level: 3, name: title, exact: true }),
    });
}

function suspectCard(game, name, role) {
    return game
        .locator('div.rounded-xl.border')
        .filter({
            has: game.getByRole('heading', {
                level: 3,
                name,
                exact: true,
            }),
        })
        .filter({
            has: game.getByText(role, { exact: true }),
        });
}

async function expandEvidence(game, title) {
    const card = evidenceCard(game, title);
    const toggle = card.locator('button[aria-expanded]').filter({
        has: game.getByRole('heading', {
            level: 3,
            name: title,
            exact: true,
        }),
    });

    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();

    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
        throw new Error(`Evidence did not expand: ${title}`);
    }
}

async function expandSuspect(game, name, role) {
    const card = suspectCard(game, name, role);
    const toggle = card.locator('button[aria-expanded]').filter({
        has: game.getByRole('heading', {
            level: 3,
            name,
            exact: true,
        }),
    });

    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();

    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
        throw new Error(`Suspect did not expand: ${name}`);
    }
}

async function openVerdict(game) {
    await openCase(game);
    await game.getByRole('button', { name: 'DELIVER VERDICT' }).click();
    await game
        .getByRole('heading', { level: 2, name: 'Your Verdict', exact: true })
        .waitFor({ state: 'visible' });
}

async function selectVerdict(game, selection) {
    await game
        .getByRole('radio', { name: new RegExp(selection.suspectName) })
        .check();
    await game
        .getByRole('radio', { name: new RegExp(selection.motiveTitle) })
        .check();

    for (const title of selection.evidenceTitles) {
        const control = game
            .getByRole('checkbox', { name: new RegExp(title) })
            .or(game.getByRole('radio', { name: new RegExp(title) }));
        await control.check();
    }
}

async function waitForScore(game, heading, score, maxScore = 300) {
    await game
        .getByRole('heading', { level: 2, name: heading, exact: true })
        .waitFor({ state: 'visible' });
    await game
        .getByText(new RegExp(`${score}\\s*/\\s*${maxScore}`))
        .waitFor({ state: 'visible' });
}

async function measureOverflow(page) {
    return page.evaluate(() => {
        const doc = document.documentElement;
        return {
            scrollWidth: doc.scrollWidth,
            clientWidth: doc.clientWidth,
            scrollHeight: doc.scrollHeight,
            clientHeight: doc.clientHeight,
        };
    });
}

async function runInvestigationAcceptance(browser) {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
    });

    try {
        await openPlaytestLab(page);

        const options = await page.locator('#playtest-case option').allTextContents();
        record(
            'Case-006 appears in Playtest Lab selector',
            options.some((text) => text.includes('Beneath the Frost')),
            options.join(' | ')
        );
        record(
            'Case-005 remains absent from Playtest Lab selector',
            !options.some((text) => /case-005|Missing Ledger/i.test(text)),
            options.join(' | ')
        );
        const activeOption =
            options.find((text) => text.includes('(Active)')) ?? 'none';
        record(
            'Active daily case remains case-004',
            /Case 004/i.test(activeOption) && activeOption.includes('(Active)'),
            activeOption
        );

        const { sessionId, game } = await startCaseViaUi(page, CASE_ID);
        record('Fresh Playtest Lab session created for case-006', true, sessionId);

        await game.getByRole('heading', { name: TITLE }).waitFor({
            state: 'visible',
        });
        await game
            .getByText(
                'Black Spruce Environmental Research Station · November 18, 7:20 AM',
                { exact: true }
            )
            .waitFor({ state: 'visible' });
        record('Intro shows Beneath the Frost title and setting', true);

        await openCase(game);
        record('Opening the case enters investigation', true);

        for (const title of EVIDENCE_TITLES) {
            await evidenceCard(game, title)
                .getByRole('heading', { level: 3, name: title, exact: true })
                .waitFor({ state: 'visible' });
        }
        record('All twelve evidence items are accessible', true);

        await expandEvidence(game, 'Enclosure Incident Reconstruction');
        await expandEvidence(game, 'Audit and Completion Payment Correspondence');
        record('Evidence details expand correctly', true);

        const longCard = evidenceCard(
            game,
            'Audit and Completion Payment Correspondence'
        );
        await longCard
            .getByRole('button', { name: 'Bookmark clue', pressed: false })
            .click();
        await longCard
            .getByRole('button', { name: 'Remove bookmark', pressed: true })
            .waitFor({ state: 'visible' });
        record('Evidence bookmarking works', true);

        await selectTab(game, 'suspects');
        for (const suspect of SUSPECTS) {
            await expandSuspect(game, suspect.name, suspect.role);
            await suspectCard(game, suspect.name, suspect.role)
                .locator('p')
                .filter({ hasText: /./ })
                .first()
                .waitFor({ state: 'visible' });
        }
        record('All four suspects and statements are accessible', true);

        await selectTab(game, 'notebook');
        await game
            .getByRole('heading', {
                level: 2,
                name: 'Detective Notebook',
                exact: true,
            })
            .waitFor({ state: 'visible' });
        await game.locator('#detective-notes').fill(
            'Case-006 acceptance note: footwear seals + audit payment timing.'
        );
        await game
            .getByRole('article')
            .filter({ has: game.getByText('Adrian Cole', { exact: true }) })
            .getByRole('button', { name: 'Suspicious', exact: true })
            .click();

        // Wait for autosave.
        const deadline = Date.now() + 15_000;
        let saved = null;
        while (Date.now() < deadline) {
            const { body } = await getProgress(sessionId);
            const progress = body?.progress ?? body;
            if (
                progress?.notebook?.notes?.includes('footwear seals') &&
                progress?.notebook?.pinnedEvidenceIds?.includes('e09')
            ) {
                saved = progress;
                break;
            }
            await page.waitForTimeout(250);
        }

        record(
            'Notebook entries and bookmarks persist to session',
            Boolean(saved),
            saved
                ? `pins=${saved.notebook.pinnedEvidenceIds.join(',')}`
                : 'autosave timeout'
        );

        await page.getByRole('button', { name: 'Reload Preview' }).click();
        const reloaded = page.frameLocator(
            'iframe[title="Daily Alibi game preview"]'
        );
        await reloaded
            .getByRole('button', {
                name: 'notebook',
                exact: true,
                pressed: true,
            })
            .waitFor({ state: 'visible', timeout: 30_000 });
        const notes = await reloaded.locator('#detective-notes').inputValue();
        record(
            'Investigation progress survives reload',
            notes.includes('footwear seals'),
            notes.slice(0, 80)
        );

        await reloaded.getByRole('button', { name: 'DELIVER VERDICT' }).click();
        await reloaded
            .getByRole('heading', {
                level: 2,
                name: 'Your Verdict',
                exact: true,
            })
            .waitFor({ state: 'visible' });

        for (const motive of MOTIVES) {
            await reloaded
                .getByRole('radio', { name: new RegExp(motive) })
                .waitFor({ state: 'visible' });
        }
        record('All four motives are available', true);

        const lockIn = reloaded.getByRole('button', {
            name: 'LOCK IN ACCUSATION',
        });
        record(
            'Incomplete verdict cannot be submitted',
            await lockIn.isDisabled(),
            'lock-in disabled before selections'
        );

        await selectVerdict(reloaded, {
            suspectName: CORRECT.suspectName,
            motiveTitle: CORRECT.motiveTitle,
            evidenceTitles: CORRECT.evidenceTitles.slice(0, 2),
        });
        record(
            'Incomplete evidence selection still blocks submission',
            await lockIn.isDisabled(),
            '2 of 3 evidence selected'
        );

        await selectVerdict(reloaded, {
            suspectName: CORRECT.suspectName,
            motiveTitle: CORRECT.motiveTitle,
            evidenceTitles: [CORRECT.evidenceTitles[2]],
        });

        const fourth = reloaded.locator(
            'input[name="evidence"][value="e01"]'
        );
        const before = await reloaded
            .locator('input[name="evidence"]:checked')
            .count();
        const fourthDisabled = await fourth.isDisabled();
        if (!fourthDisabled) {
            await fourth.click({ force: true }).catch(() => undefined);
        }
        const after = await reloaded
            .locator('input[name="evidence"]:checked')
            .count();
        record(
            'Evidence selection limit enforced at three',
            before === 3 && after === 3 && fourthDisabled,
            `checked before=${before} after=${after} fourthDisabled=${fourthDisabled}`
        );

        // Persist draft verdict selections via autosave path, then reload.
        const draftDeadline = Date.now() + 15_000;
        let draftSaved = false;
        while (Date.now() < draftDeadline) {
            const { body } = await getProgress(sessionId);
            const progress = body?.progress ?? body;
            if (
                progress?.selections?.suspectId === 's04' &&
                progress?.selections?.motiveId === 'm03' &&
                progress?.selections?.evidenceIds?.length === 3
            ) {
                draftSaved = true;
                break;
            }
            await page.waitForTimeout(250);
        }
        record(
            'Draft verdict selections autosaved',
            draftSaved,
            draftSaved ? 'progress selections present' : 'autosave timeout'
        );
        await page.getByRole('button', { name: 'Reload Preview' }).click();
        const draftGame = page.frameLocator(
            'iframe[title="Daily Alibi game preview"]'
        );
        await draftGame
            .getByRole('heading', {
                level: 2,
                name: 'Your Verdict',
                exact: true,
            })
            .waitFor({ state: 'visible', timeout: 30_000 });

        const suspectChecked = await draftGame
            .getByRole('radio', { name: /Adrian Cole/ })
            .isChecked();
        const motiveChecked = await draftGame
            .getByRole('radio', {
                name: /Conceal manipulated research findings/,
            })
            .isChecked();
        const evidenceChecked = await draftGame
            .locator('input[name="evidence"]:checked')
            .count();
        record(
            'Draft verdict selections survive reload',
            suspectChecked && motiveChecked && evidenceChecked === 3,
            `suspect=${suspectChecked} motive=${motiveChecked} evidence=${evidenceChecked}`
        );

        await page.screenshot({
            path: join(OUT, 'playtest-lab-investigation.png'),
            fullPage: true,
        });
    } finally {
        await page.close();
    }
}

async function runVerdictScenario(browser, label, selection, heading, score) {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
    });

    try {
        await openPlaytestLab(page);
        const { sessionId, game } = await startCaseViaUi(page, CASE_ID);
        await openVerdict(game);
        await selectVerdict(game, selection);

        const lockIn = game.getByRole('button', {
            name: 'LOCK IN ACCUSATION',
        });
        if (await lockIn.isDisabled()) {
            throw new Error(`${label}: lock-in remained disabled`);
        }

        const [submitResponse] = await Promise.all([
            page.waitForResponse(
                (response) =>
                    response.url().includes('/api/verdict') &&
                    response.request().method() === 'POST'
            ),
            lockIn.click(),
        ]);

        const payload = await submitResponse.json();
        await waitForScore(game, heading, score);

        const serverScore = payload?.verdict?.score;
        const serverBreakdown = payload?.verdict?.breakdown ?? null;

        record(
            `${label} verdict score`,
            serverScore === score && submitResponse.ok(),
            `ui=${score}/300 server=${serverScore} breakdown=${JSON.stringify(serverBreakdown)} status=${submitResponse.status()}`
        );

        await game
            .getByRole('heading', { level: 3, name: 'The Truth', exact: true })
            .waitFor({ state: 'visible' });
        await game
            .getByText(/Adrian Cole sabotaged the lakeside monitoring unit/)
            .waitFor({ state: 'visible' });
        record(`${label} solution explanation accessible`, true);

        const { body: beforeReload } = await api(
            `/playtest/sessions/${encodeURIComponent(sessionId)}`
        );

        await page.getByRole('button', { name: 'Reload Preview' }).click();
        const reloaded = page.frameLocator(
            'iframe[title="Daily Alibi game preview"]'
        );
        await waitForScore(reloaded, heading, score);
        await reloaded
            .getByRole('heading', { level: 3, name: 'The Truth', exact: true })
            .waitFor({ state: 'visible' });

        const { body: afterReload } = await api(
            `/playtest/sessions/${encodeURIComponent(sessionId)}`
        );

        record(
            `${label} completed results survive reload`,
            afterReload?.verdict?.score === beforeReload?.verdict?.score &&
                afterReload?.verdict?.score === score,
            `score=${afterReload?.verdict?.score}`
        );

        await page.screenshot({
            path: join(OUT, `verdict-${label.toLowerCase()}.png`),
            fullPage: true,
        });

        return {
            label,
            sessionId,
            uiScore: score,
            serverScore: afterReload?.verdict?.score,
            breakdown: afterReload?.verdict?.breakdown ?? null,
        };
    } finally {
        await page.close();
    }
}

async function runResponsiveAcceptance(browser) {
    const responsive = [];

    for (const viewport of VIEWPORTS) {
        const page = await browser.newPage({
            viewport: {
                width: viewport.width,
                height: viewport.height,
                isMobile: viewport.name !== 'desktop',
                hasTouch: viewport.name !== 'desktop',
            },
        });

        try {
            const { response, body: session } = await api('/playtest/sessions', {
                method: 'POST',
                body: JSON.stringify({ caseId: CASE_ID }),
            });

            if (response.status !== 201) {
                throw new Error(`Unable to create responsive session (${response.status})`);
            }

            createdSessions.push(session.id);
            const previewUrl = `${BASE}/playtest/game.html?sessionId=${encodeURIComponent(session.id)}`;
            await page.goto(previewUrl, { waitUntil: 'networkidle' });

            await page.getByRole('heading', { name: TITLE }).waitFor({
                state: 'visible',
            });
            const introOverflow = await measureOverflow(page);
            const openVisible = await page
                .getByRole('button', { name: 'OPEN CASE FILE' })
                .isVisible();

            await page.getByRole('button', { name: 'OPEN CASE FILE' }).click();
            await page
                .getByRole('button', {
                    name: 'evidence',
                    exact: true,
                    pressed: true,
                })
                .waitFor({ state: 'visible' });

            await expandEvidence(
                page,
                'Audit and Completion Payment Correspondence'
            );
            const evidenceOverflow = await measureOverflow(page);

            await selectTab(page, 'suspects');
            await expandSuspect(page, 'Adrian Cole', 'Research data analyst');
            await selectTab(page, 'notebook');
            const notebookUsable = await page.locator('#detective-notes').isVisible();

            await page.getByRole('button', { name: 'DELIVER VERDICT' }).click();
            await page
                .getByRole('heading', {
                    level: 2,
                    name: 'Your Verdict',
                    exact: true,
                })
                .waitFor({ state: 'visible' });
            const lockVisible = await page
                .getByRole('button', { name: 'LOCK IN ACCUSATION' })
                .isVisible();
            const verdictOverflow = await measureOverflow(page);

            await selectVerdict(page, CORRECT);
            await page.getByRole('button', { name: 'LOCK IN ACCUSATION' }).click();
            await waitForScore(page, 'Perfect Verdict', 300);
            await page
                .getByRole('heading', { level: 3, name: 'The Truth', exact: true })
                .scrollIntoViewIfNeeded();
            const resultsOverflow = await measureOverflow(page);

            const noHorizontal =
                introOverflow.scrollWidth <= introOverflow.clientWidth + 2 &&
                evidenceOverflow.scrollWidth <= evidenceOverflow.clientWidth + 2 &&
                verdictOverflow.scrollWidth <= verdictOverflow.clientWidth + 2 &&
                resultsOverflow.scrollWidth <= resultsOverflow.clientWidth + 2;

            const entry = {
                viewport: viewport.name,
                size: `${viewport.width}x${viewport.height}`,
                openVisible,
                notebookUsable,
                lockVisible,
                noHorizontalOverflow: noHorizontal,
                verticalScrollRequired: {
                    intro: introOverflow.scrollHeight > introOverflow.clientHeight + 2,
                    evidence:
                        evidenceOverflow.scrollHeight >
                        evidenceOverflow.clientHeight + 2,
                    verdict:
                        verdictOverflow.scrollHeight >
                        verdictOverflow.clientHeight + 2,
                    results:
                        resultsOverflow.scrollHeight >
                        resultsOverflow.clientHeight + 2,
                },
                metrics: {
                    intro: introOverflow,
                    evidence: evidenceOverflow,
                    verdict: verdictOverflow,
                    results: resultsOverflow,
                },
            };

            responsive.push(entry);
            record(
                `Responsive ${viewport.name}`,
                openVisible && notebookUsable && lockVisible && noHorizontal,
                `overflowOk=${noHorizontal}; vertical=${JSON.stringify(entry.verticalScrollRequired)}`
            );

            await page.screenshot({
                path: join(OUT, `responsive-${viewport.name}.png`),
                fullPage: true,
            });
        } finally {
            await page.close();
        }
    }

    return responsive;
}

async function runScreenshotStudioGalleryCheck(browser) {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
    });

    try {
        await page.goto(BASE, { waitUntil: 'networkidle' });
        const nav = page.getByRole('button', { name: /Screenshots/ });
        if (!(await nav.isVisible())) {
            await page.getByRole('button', { name: 'Toggle navigation' }).click();
            await nav.waitFor({ state: 'visible' });
        }
        await nav.click();
        await page.getByRole('heading', { name: 'Screenshot Studio' }).waitFor();
        await page.locator('#screenshot-case').selectOption(CASE_ID);
        await page.waitForTimeout(500);

        const cards = page.locator(
            'section:has-text("Screenshot inventory") button'
        );
        const count = await cards.count();
        record(
            'Screenshot Studio gallery lists case-006 artifacts',
            count > 0,
            `cards=${count}`
        );

        if (count > 0) {
            await page.locator('#filter-screen').selectOption('introduction');
            await page.locator('#filter-viewport').selectOption('mobile');
            await page.waitForTimeout(300);
            await cards.first().click();
            const dialog = page.getByRole('dialog');
            await dialog.waitFor();
            record(
                'Screenshot Studio filters and image preview work',
                await dialog.isVisible(),
                'introduction/mobile preview opened'
            );
            await page.keyboard.press('Escape');
        }
    } finally {
        await page.close();
    }
}

async function main() {
    await mkdir(OUT, { recursive: true });
    const browser = await chromium.launch({ headless: true });
    const report = {
        milestone: '10A.6F.10',
        caseId: CASE_ID,
        startedAt: new Date().toISOString(),
        verdicts: [],
        responsive: [],
    };

    try {
        await runInvestigationAcceptance(browser);

        report.verdicts.push(
            await runVerdictScenario(
                browser,
                'Perfect',
                CORRECT,
                'Perfect Verdict',
                300
            )
        );
        report.verdicts.push(
            await runVerdictScenario(
                browser,
                'Partial',
                PARTIAL,
                'Correct Suspect',
                250
            )
        );
        report.verdicts.push(
            await runVerdictScenario(
                browser,
                'Incorrect',
                INCORRECT,
                'Incorrect Verdict',
                0
            )
        );

        report.responsive = await runResponsiveAcceptance(browser);
        await runScreenshotStudioGalleryCheck(browser);
    } catch (error) {
        record(
            'Gameplay acceptance harness',
            false,
            error instanceof Error ? error.message : String(error)
        );
    } finally {
        const cleanup = [];
        for (const sessionId of [...new Set(createdSessions)]) {
            try {
                const { response } = await deleteSession(sessionId);
                const verify = await api(
                    `/playtest/sessions/${encodeURIComponent(sessionId)}`
                );
                cleanup.push({
                    sessionId,
                    deleted: response.status === 204 || response.status === 404,
                    verifiedAbsent: verify.response.status === 404,
                });
            } catch (error) {
                cleanup.push({
                    sessionId,
                    deleted: false,
                    verifiedAbsent: false,
                    error:
                        error instanceof Error ? error.message : String(error),
                });
            }
        }

        report.cleanup = cleanup;
        report.finishedAt = new Date().toISOString();
        report.passed = results.filter((item) => item.ok).length;
        report.failed = results.filter((item) => !item.ok).length;
        report.results = results;

        await writeFile(
            join(OUT, 'gameplay-acceptance.json'),
            `${JSON.stringify(report, null, 2)}\n`
        );

        await browser.close();

        console.log(
            `\nGameplay acceptance: ${report.passed} passed, ${report.failed} failed`
        );
        console.log(`Sessions cleaned: ${cleanup.length}`);

        if (report.failed > 0) {
            process.exitCode = 1;
        }
    }
}

await main();
