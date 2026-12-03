import type { AdvancedPrivateCase } from '../../../src/server/game/case';

/**
 * Machine-readable copy of the validated representative
 * authoring example from
 * docs/case-factory/AI_CASE_AUTHORING_CONTRACT.md §15.
 *
 * Used only inside Case Factory prompt generation.
 * Not registered as a production mystery.
 * Keep synchronized with the authoritative contract example.
 */

export type RepresentativeAuthoringExample = {
    authoring: {
        contractVersion: string;
        draftId: string;
        theme: string;
        category: string;
        intendedDifficulty: string;
        targetCompletionMinutes: number;
        contentWarnings: string[];
        revision: number;
        qualityReviewStatus: string;
    };
    case: AdvancedPrivateCase;
};

export const REPRESENTATIVE_AUTHORING_EXAMPLE: RepresentativeAuthoringExample = {
    authoring: {
        contractVersion: '1.0.0',
        draftId: 'draft-harborline-ledger',
        theme: 'Branch closing theft that delays a commercial audit',
        category: 'theft',
        intendedDifficulty: 'detective',
        targetCompletionMinutes: 7,
            contentWarnings: [],
            revision: 1,
        qualityReviewStatus: 'pending',
    },
    case: {
        public: {
            version: 2,
            id: 'case-007',
            number: 7,
            title: 'The Missing Ledger',
            location: 'Harborline Credit Union',
            time: '6:18 PM',
            introduction: [
                'Just before closing, Harborline Credit Union discovered that the night-deposit ledger was missing from the teller vault anteroom.',
                'The ledger records sealed bag numbers for every after-hours business deposit. Without it, the weekend audit cannot reconcile three commercial accounts.',
                'Four employees were still inside the branch after the lobby closed. Security confirmed that no visitor entered after 5:45 PM.',
                'Determine who removed the ledger and why before the Monday audit begins.',
            ],
            maxScore: 300,
            investigation: {
                difficulty: 'detective',
                estimatedMinutes: 7,
                requiredEvidenceCount: 3,
                requiresMotive: true,
            },
            scoring: {
                suspectPoints: 100,
                motivePoints: 50,
                evidencePointsPerItem: 50,
            },
            suspects: [
                {
                    id: 'priya',
                    name: 'Priya Nadel',
                    role: 'Head teller',
                    statement:
                        'I balanced my drawer at 5:50 PM and stayed at the front counter finishing customer callbacks. I never went near the vault anteroom after closing.',
                },
                {
                    id: 'owen',
                    name: 'Owen Briggs',
                    role: 'Assistant branch manager',
                    statement:
                        'I was in my office preparing the weekend staffing schedule from 5:55 PM until security called about the missing ledger. The vault key ring never left my desk drawer.',
                },
                {
                    id: 'lena',
                    name: 'Lena Ortiz',
                    role: 'Operations clerk',
                    statement:
                        'I sorted courier envelopes in the mail alcove after 5:50 PM. I walked past the vault hallway once, but only to drop a sealed pouch at the courier shelf.',
                },
                {
                    id: 'marco',
                    name: 'Marco Ellison',
                    role: 'IT support contractor',
                    statement:
                        'I was replacing a failing receipt printer in the break room. I had no reason to enter the vault area and finished the repair just after 6:00 PM.',
                },
            ],
            motives: [
                {
                    id: 'conceal-shortage',
                    title: 'Conceal a cash shortage',
                    description:
                        'Hide an unresolved teller shortage before the Monday audit reviewed deposit totals.',
                },
                {
                    id: 'delay-audit',
                    title: 'Delay a commercial audit',
                    description:
                        'Force a delay that would give a favored business client more time before account discrepancies were examined.',
                },
                {
                    id: 'frame-coworker',
                    title: 'Frame a coworker',
                    description:
                        'Create the appearance that another employee mishandled vault materials during a performance dispute.',
                },
                {
                    id: 'sell-data',
                    title: 'Sell deposit data',
                    description:
                        'Copy commercial deposit bag numbers for sale to an outside party before returning or destroying the ledger.',
                },
            ],
            evidence: [
                {
                    id: 'vault-camera',
                    title: 'Vault Anteroom Camera',
                    category: 'SURVEILLANCE',
                    description:
                        'Network-synchronized footage shows the anteroom empty from 5:52 PM to 6:01 PM. At 6:01 PM a person in a navy Harborline cardigan enters, opens the side cabinet, removes a bound ledger, and exits toward the mail alcove. The face is turned away from the lens.',
                },
                {
                    id: 'key-log',
                    title: 'Vault Key Checkout Log',
                    category: 'DOCUMENT',
                    description:
                        'The anteroom cabinet key was checked out to Owen at 4:10 PM and marked returned at 5:40 PM. No later checkout is recorded, but the key board shows the cabinet key missing at 6:15 PM.',
                },
                {
                    id: 'cardigan-photo',
                    title: 'Break Room Staff Photo',
                    category: 'PHOTOGRAPH',
                    description:
                        'A photo taken at 5:48 PM for a retirement card shows Lena wearing a navy Harborline cardigan. Priya wears a gray sweater. Owen wears a white dress shirt. Marco wears a black contractor polo.',
                },
                {
                    id: 'printer-ticket',
                    title: 'Printer Service Ticket',
                    category: 'DIGITAL',
                    description:
                        'Marco closed a service ticket at 6:03 PM stating the break-room printer replacement was complete. The ticket system timestamps are synchronized to the branch network clock.',
                },
                {
                    id: 'callback-log',
                    title: 'Customer Callback Log',
                    category: 'DOCUMENT',
                    description:
                        'Priya logged completed callback notes continuously from 5:51 PM to 6:12 PM at the front-counter terminal. The terminal remains at the lobby desk and cannot access the vault anteroom.',
                },
                {
                    id: 'schedule-draft',
                    title: 'Staffing Schedule Draft',
                    category: 'DIGITAL',
                    description:
                        'Owen autosaved a staffing spreadsheet from his office workstation at 5:59 PM, 6:04 PM, and 6:11 PM. The office door camera shows him seated at the desk during each save.',
                },
                {
                    id: 'client-messages',
                    title: 'Deleted Client Messages',
                    category: 'DIGITAL',
                    description:
                        'Recovered messages on Lena office tablet show a commercial client asking whether the Monday audit could be delayed. Lena replied that she might need the night-deposit ledger out of circulation for one evening and asked the client not to mention the request.',
                },
            ],
        },
        solution: {
            suspectId: 'lena',
            motiveId: 'delay-audit',
            evidenceIds: [
                'vault-camera',
                'cardigan-photo',
                'client-messages',
            ],
            explanation: [
                'Lena Ortiz removed the night-deposit ledger to delay a commercial audit for a favored client.',
                'The vault anteroom camera shows a person in a navy Harborline cardigan taking the ledger at 6:01 PM and moving toward the mail alcove. The break-room staff photo places Lena in that exact cardigan minutes earlier, while the other three employees wear different clothing.',
                'Priya remained at the front-counter terminal throughout the disappearance window. Owen remained in his office during repeated spreadsheet autosaves. Marco finished the printer repair in the break room and never entered the vault hallway.',
                'Deleted client messages establish Lena motive: she planned to keep the ledger out of circulation for one evening so the Monday audit would be delayed.',
                'The decisive evidence chain is the vault anteroom camera, the break-room staff photo, and the recovered client messages. Together they identify Lena, connect her clothing to the theft, and establish the delay-audit motive.',
            ],
        },
    },
};

export function getRepresentativeAuthoringExampleJson(): string {
    return JSON.stringify(
        REPRESENTATIVE_AUTHORING_EXAMPLE,
        null,
        2
    );
}
