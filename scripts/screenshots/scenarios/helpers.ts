import type { Locator, Page } from 'playwright';

import {
    AUTOSAVE_TIMEOUT,
    PROGRESS_POLL_INTERVAL_MS,
} from '../config.ts';

import {
    getProgress,
    type SavedProgressSnapshot,
} from '../sessions.ts';

import type { PublicEvidence, PublicSuspect } from './caseData.ts';

export async function waitForFonts(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await document.fonts.ready;
    });
}

export async function resetScrollPosition(
    page: Page
): Promise<void> {
    await page.evaluate(() => {
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
    });
}

export async function openCaseFile(page: Page): Promise<void> {
    await page.getByRole('button', {
        name: 'OPEN CASE FILE',
    }).click();

    await page.getByRole('button', {
        name: 'evidence',
        pressed: true,
    }).waitFor({ state: 'visible' });
}

export async function selectInvestigationTab(
    page: Page,
    tab: 'evidence' | 'suspects' | 'notebook'
): Promise<void> {
    await page.getByRole('button', {
        name: tab,
        exact: true,
    }).click();

    await page.getByRole('button', {
        name: tab,
        exact: true,
        pressed: true,
    }).waitFor({ state: 'visible' });
}

export function evidenceCard(
    page: Page,
    evidence: PublicEvidence
): Locator {
    return page
        .locator('div.overflow-hidden.rounded-xl')
        .filter({
            has: page.getByRole('heading', {
                level: 3,
                name: evidence.title,
                exact: true,
            }),
        });
}

export function suspectCard(
    page: Page,
    suspect: PublicSuspect
): Locator {
    return page
        .locator('div.rounded-xl.border')
        .filter({
            has: page.getByRole('heading', {
                level: 3,
                name: suspect.name,
                exact: true,
            }),
        })
        .filter({
            has: page.getByText(suspect.role, { exact: true }),
        });
}

export function notebookSuspectArticle(
    page: Page,
    suspect: PublicSuspect
): Locator {
    return page.getByRole('article').filter({
        has: page.getByText(suspect.name, { exact: true }),
    }).filter({
        has: page.getByText(suspect.role, { exact: true }),
    });
}

export async function expandEvidenceCard(
    page: Page,
    evidence: PublicEvidence
): Promise<void> {
    const card = evidenceCard(page, evidence);
    const toggle = card.locator('button[aria-expanded]').filter({
        has: page.getByRole('heading', {
            level: 3,
            name: evidence.title,
            exact: true,
        }),
    });

    await toggle.click();
    await toggle.waitFor({ state: 'visible' });

    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
        throw new Error(
            `Evidence "${evidence.title}" did not expand.`
        );
    }

    await card.getByText(evidence.description, { exact: true })
        .waitFor({ state: 'visible' });

    await card.getByText(evidence.description, { exact: true })
        .scrollIntoViewIfNeeded();
}

export async function expandSuspectCard(
    page: Page,
    suspect: PublicSuspect
): Promise<void> {
    const card = suspectCard(page, suspect);
    const toggle = card.locator('button[aria-expanded]').filter({
        has: page.getByRole('heading', {
            level: 3,
            name: suspect.name,
            exact: true,
        }),
    });

    await toggle.click();

    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
        throw new Error(
            `Suspect "${suspect.name}" did not expand.`
        );
    }

    // Statement is rendered inside curly quotes in the UI.
    const statement = card.locator('p').filter({
        hasText: suspect.statement,
    });

    await statement.waitFor({ state: 'visible' });
    await statement.scrollIntoViewIfNeeded();
}

export async function pinEvidence(
    page: Page,
    evidence: PublicEvidence
): Promise<void> {
    const card = evidenceCard(page, evidence);
    const bookmark = card.getByRole('button', {
        name: 'Bookmark clue',
        pressed: false,
    });

    await bookmark.click();

    await card.getByRole('button', {
        name: 'Remove bookmark',
        pressed: true,
    }).waitFor({ state: 'visible' });
}

export async function setSuspectStatus(
    page: Page,
    suspect: PublicSuspect,
    label: 'Investigate' | 'Suspicious'
): Promise<void> {
    const article = notebookSuspectArticle(page, suspect);
    const statusButton = article.getByRole('button', {
        name: label,
        exact: true,
    });

    await statusButton.click();

    await article.getByRole('button', {
        name: label,
        exact: true,
        pressed: true,
    }).waitFor({ state: 'visible' });
}

export function normalizePersistedSuspectStatuses(
    statuses: Record<string, string>
): Record<string, string> {
    return Object.fromEntries(
        Object.entries(statuses).filter(
            ([, status]) => status !== 'unmarked'
        )
    );
}

export function progressMatchesExpectation(
    actual: SavedProgressSnapshot,
    expected: {
        caseId: string;
        notes: string;
        pinnedEvidenceIds: string[];
        suspectStatuses: Record<string, string>;
        activeTab: 'notebook';
        screen: 'investigate';
    }
): boolean {
    if (actual.caseId !== expected.caseId) {
        return false;
    }

    if (actual.screen !== expected.screen) {
        return false;
    }

    if (actual.activeTab !== expected.activeTab) {
        return false;
    }

    if (actual.notebook.notes !== expected.notes) {
        return false;
    }

    if (
        actual.notebook.pinnedEvidenceIds.length !==
        expected.pinnedEvidenceIds.length ||
        actual.notebook.pinnedEvidenceIds.some(
            (id, index) => id !== expected.pinnedEvidenceIds[index]
        )
    ) {
        return false;
    }

    const actualStatuses = normalizePersistedSuspectStatuses(
        actual.notebook.suspectStatuses
    );
    const expectedStatuses = normalizePersistedSuspectStatuses(
        expected.suspectStatuses
    );
    const actualKeys = Object.keys(actualStatuses).sort();
    const expectedKeys = Object.keys(expectedStatuses).sort();

    if (actualKeys.length !== expectedKeys.length) {
        return false;
    }

    return expectedKeys.every(
        (key) => actualStatuses[key] === expectedStatuses[key]
    );
}

export async function waitForPersistedProgress(
    sessionId: string,
    caseId: string,
    expected: {
        caseId: string;
        notes: string;
        pinnedEvidenceIds: string[];
        suspectStatuses: Record<string, string>;
        activeTab: 'notebook';
        screen: 'investigate';
    }
): Promise<SavedProgressSnapshot> {
    const deadline = Date.now() + AUTOSAVE_TIMEOUT;
    let lastProgress: SavedProgressSnapshot | null = null;

    while (Date.now() < deadline) {
        const progress = await getProgress(sessionId, caseId);
        lastProgress = progress;

        if (
            progress &&
            progressMatchesExpectation(progress, expected)
        ) {
            return progress;
        }

        await new Promise((resolve) => {
            setTimeout(resolve, PROGRESS_POLL_INTERVAL_MS);
        });
    }

    throw new Error(
        'Timed out waiting for persisted notebook progress.\n' +
        `Expected: ${JSON.stringify(expected, null, 2)}\n` +
        `Actual: ${JSON.stringify(lastProgress, null, 2)}`
    );
}

export async function openVerdictScreen(
    page: Page
): Promise<void> {
    await openCaseFile(page);

    await page.getByRole('button', {
        name: 'DELIVER VERDICT',
    }).click();

    await page.getByRole('heading', {
        level: 2,
        name: 'Your Verdict',
        exact: true,
    }).waitFor({ state: 'visible' });
}

export async function assertLockInDisabled(
    page: Page
): Promise<void> {
    const button = page.getByRole('button', {
        name: 'LOCK IN ACCUSATION',
    });

    await button.waitFor({ state: 'visible' });

    if (!(await button.isDisabled())) {
        throw new Error(
            'Expected LOCK IN ACCUSATION to be disabled.'
        );
    }
}

export async function assertLockInEnabled(
    page: Page
): Promise<void> {
    const button = page.getByRole('button', {
        name: 'LOCK IN ACCUSATION',
    });

    await button.waitFor({ state: 'visible' });

    if (await button.isDisabled()) {
        throw new Error(
            'Expected LOCK IN ACCUSATION to be enabled.'
        );
    }
}

export async function selectSuspectByName(
    page: Page,
    suspectName: string
): Promise<void> {
    const radio = page.getByRole('radio', {
        name: new RegExp(suspectName),
    });

    await radio.check();

    if (!(await radio.isChecked())) {
        throw new Error(
            `Suspect "${suspectName}" was not selected.`
        );
    }
}

export async function selectMotiveByTitle(
    page: Page,
    motiveTitle: string
): Promise<void> {
    const radio = page.getByRole('radio', {
        name: new RegExp(motiveTitle),
    });

    await radio.check();

    if (!(await radio.isChecked())) {
        throw new Error(
            `Motive "${motiveTitle}" was not selected.`
        );
    }
}

export async function selectEvidenceByTitles(
    page: Page,
    evidenceTitles: string[]
): Promise<void> {
    for (const title of evidenceTitles) {
        const control = page.getByRole('checkbox', {
            name: new RegExp(title),
        }).or(
            page.getByRole('radio', {
                name: new RegExp(title),
            })
        );

        await control.check();

        if (!(await control.isChecked())) {
            throw new Error(
                `Evidence "${title}" was not selected.`
            );
        }
    }
}

export async function submitAccusation(
    page: Page
): Promise<void> {
    await assertLockInEnabled(page);
    await page.getByRole('button', {
        name: 'LOCK IN ACCUSATION',
    }).click();
}

export async function waitForResultsScreen(
    page: Page,
    expectedHeading:
        | 'Perfect Verdict'
        | 'Correct Suspect'
        | 'Incorrect Verdict',
    expectedScore: number,
    maxScore: number
): Promise<void> {
    const heading = page.getByRole('heading', {
        level: 2,
        name: expectedHeading,
        exact: true,
    });

    await heading.waitFor({ state: 'visible' });

    await page.getByText(
        new RegExp(`${expectedScore}\\s*/\\s*${maxScore}`)
    ).waitFor({ state: 'visible' });

    await heading.scrollIntoViewIfNeeded();
}

export async function assertEmptyVerdictSelections(
    page: Page,
    requiresMotive: boolean
): Promise<void> {
    const checkedSuspects = page.locator(
        'input[name="suspect"]:checked'
    );
    const checkedEvidence = page.locator(
        'input[name="evidence"]:checked'
    );

    if ((await checkedSuspects.count()) !== 0) {
        throw new Error('Expected no suspect selection.');
    }

    if ((await checkedEvidence.count()) !== 0) {
        throw new Error('Expected no evidence selection.');
    }

    if (requiresMotive) {
        const checkedMotives = page.locator(
            'input[name="motive"]:checked'
        );

        if ((await checkedMotives.count()) !== 0) {
            throw new Error('Expected no motive selection.');
        }
    }
}
