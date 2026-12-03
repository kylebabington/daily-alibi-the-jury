import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CASE_006 } from './case-006.ts';
import { validateAdvancedCase } from '../integrity.ts';
import {
    calculateMaximumScore,
    scoreAdvancedVerdict,
} from '../scoring.ts';

import {
    createSavedVerdict,
    readSavedVerdict,
} from '../submission.ts';

import { serializeVerdict } from '../verdict.ts';

import type {
    AdvancedVerdictRequest,
} from '../../../shared/investigation';

/** Canonical approved export for deep-equality registration checks. */
const APPROVED_CASE_006_EXPORT = {
    public: {
        version: 2,
        id: 'case-006',
        number: 6,
        title: 'Beneath the Frost',
        location: 'Black Spruce Environmental Research Station',
        time: 'November 18, 7:20 AM',
        introduction: [
            'Forty kilometers from the nearest paved road, Black Spruce Environmental Research Station sits beside a remote mountain lake. Overnight, freezing rain has coated the surrounding forest in ice, and the temperature continues to fall.',
            'At noon, the station must transmit its final water-quality readings to an independent research auditor. The results will help determine whether a controversial upstream development project receives environmental clearance.',
            'At 7:20 AM, the station director discovers that the lakeside monitoring unit has stopped recording. An inspection confirms deliberate physical interference rather than accidental equipment failure.',
            'The missing readings cannot be reconstructed before the deadline. Under the audit agreement, an incomplete dataset postpones the independent review for at least fourteen days while replacement measurements are collected.',
            'The monitoring unit stands inside a fenced enclosure connected to the main station by a sixty-meter boardwalk. Even in icy conditions, the journey takes approximately two minutes each way. The enclosure has one entrance, and its perimeter is continuously monitored.',
            "Four staff members have authorized access. No visitors have arrived since the previous afternoon. Each staff member has a reason to be concerned about the outcome of today's audit.",
            'Identify the saboteur, determine their motive, and select the three evidence items that together establish the circumstances of the sabotage, the identity of the responsible individual, and their specific reason for committing it. Other evidence may provide useful context without being essential to the complete verdict.',
        ],
        maxScore: 300,
        investigation: {
            difficulty: 'detective' as const,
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
                id: 's01',
                name: 'Mara Voss',
                role: 'Station director',
                statement:
                    "I was negotiating our winter funding extension. The sponsor keeps telling me to make do with what we have. Perhaps an actual operational emergency would finally convince them otherwise. I used a portable headset during the call, so I wasn't sitting at my desk the entire time. But I didn't visit the lake.",
            },
            {
                id: 's02',
                name: 'Eli Mercer',
                role: 'Maintenance technician',
                statement:
                    "I inspected the monitoring unit at 6:40 this morning. Everything was working normally when I left. Afterward, I went to the generator shed to deal with a heating problem. I've been warning management about our aging equipment for months. Someone finally needs to take those warnings seriously.",
            },
            {
                id: 's03',
                name: 'Nora Bell',
                role: 'Field ecologist',
                statement:
                    "I spent most of the morning cataloguing shoreline samples in the wet laboratory. I oppose the upstream development, and everyone here knows it. Another delay wouldn't necessarily be a bad thing, but I want the eventual decision based on genuine environmental evidence.",
            },
            {
                id: 's04',
                name: 'Adrian Cole',
                role: 'Research data analyst',
                statement:
                    "I was preparing archived research files before breakfast. Most of my work here is finished, and I'm trying to get everything organized before my contract ends. My research summary has already been submitted. I didn't visit the monitoring enclosure this morning.",
            },
        ],
        motives: [
            {
                id: 'm01',
                title: 'Pressure management into replacing equipment',
                description:
                    'Create an operational failure that forces management to reconsider previously rejected maintenance expenditures.',
            },
            {
                id: 'm02',
                title: 'Obstruct the upstream development project',
                description:
                    'Postpone environmental clearance to gain additional time to organize opposition to the proposed development.',
            },
            {
                id: 'm03',
                title: 'Conceal manipulated research findings',
                description:
                    'Delay the independent comparison of original measurements and submitted research findings long enough to obtain a personal benefit before the discrepancies are formally established.',
            },
            {
                id: 'm04',
                title: 'Secure additional station funding',
                description:
                    'Manufacture an operational emergency to persuade a reluctant sponsor to provide additional financial support.',
            },
        ],
        evidence: [
            {
                id: 'e01',
                title: 'Morning Weather Record',
                category: 'DOCUMENT' as const,
                description:
                    'The station weather log records freezing rain ending at 6:44 AM, followed by a brief snowfall that ended at 6:52 AM. Temperatures remained below freezing throughout the morning. The weather station reported no further precipitation before breakfast.',
            },
            {
                id: 'e02',
                title: 'Winter Funding Correspondence',
                category: 'DIGITAL' as const,
                description:
                    "Mara's sponsor rejected an increase in routine operating funds but confirmed that documented equipment emergencies could qualify for a separate contingency fund. A previous monitoring failure at another research station received assistance through that fund. Mara requested details of the application process yesterday. However, the contingency fund requires an independent assessment, and deliberately caused damage is ineligible. The station's ordinary funding extension remains dependent on successful completion of the audit.",
            },
            {
                id: 'e03',
                title: 'Routine Equipment Inspection',
                category: 'DOCUMENT' as const,
                description:
                    "Eli's scheduled inspection at 6:40 AM recorded normal monitoring performance. He noted corrosion on an exterior mounting bracket and recommended replacing it during the next scheduled maintenance period. The inspection identified no existing fault that would prevent the station from completing its morning measurements.",
            },
            {
                id: 'e04',
                title: 'Maintenance Budget Request',
                category: 'DOCUMENT' as const,
                description:
                    "Eli submitted three requests for replacement heating equipment during the previous month. His most recent request contains the frustrated remark, 'Apparently nothing gets replaced until it breaks.' Management rejected the request because the heating system remained repairable. The requested expenditure concerned the generator shed, not the lakeside monitoring unit.",
            },
            {
                id: 'e05',
                title: 'Enclosure Incident Reconstruction',
                category: 'PHYSICAL' as const,
                description:
                    "Investigators synchronized the enclosure's perimeter recordings with the monitoring unit's independent diagnostic log. At 6:53 AM, the interior was visibly empty. Continuous recordings show one hooded individual entering at 7:02 AM and leaving at 7:06 AM, with no other entry, exit, or perimeter breach before discovery. At 7:04 AM, deliberate physical interference stopped the measurements. The camera angle establishes occupancy but cannot distinguish faces or individual clothing beneath standard station winter gear. Fresh snow photographs show one uninterrupted round trip along the boardwalk, without overlapping tracks. The right overshoe impressions contain an 18-millimeter crescent-shaped void along the outer heel and a 26-millimeter diagonal raised line across the forefoot, running from the inner rear toward the outer front. Both features recur throughout the outgoing and returning impressions.",
            },
            {
                id: 'e06',
                title: 'Environmental Campaign Letter',
                category: 'DOCUMENT' as const,
                description:
                    "Nora drafted a letter requesting that environmental clearance be postponed until the project's potential impact could be examined more thoroughly. She also wrote that the station's original measurements appeared to support her objections. Her proposed campaign depended on those measurements being independently authenticated, although a delay would give her more time to organize public opposition.",
            },
            {
                id: 'e07',
                title: 'Winter Equipment Control Record',
                category: 'DOCUMENT' as const,
                description:
                    "Following a recent equipment mix-up, staff must collect individually fitted winter overshoes from a staffed equipment room. Because the overshoes are safety equipment used on icy walkways, the station uses numbered, single-use inspection seals across their fastening straps. Removing or transferring an overshoe requires breaking its seal. The attendant personally fitted and sealed all four suspects' pairs before 6:50 AM and verified the original, intact seals on each wearer at 7:13 AM. Unused seals remained in the attendant's locked cabinet. No replacement seals were issued. The equipment register includes scaled photographs and test impressions of each right overshoe. Mara's produces an 18-millimeter crescent-shaped void along the outer heel but no forefoot line. Eli's produces a 26-millimeter diagonal raised forefoot line running from the inner rear toward the outer front but no heel void. Nora's produces neither feature. Adrian's produces both. The test impressions reproduce the dimensions, shapes, positions, and orientations of these features under comparable snow conditions.",
            },
            {
                id: 'e08',
                title: 'Breakfast Attendance Sheet',
                category: 'DOCUMENT' as const,
                description:
                    'The communal breakfast began at 7:12 AM. All four suspects were present. The cook recalls that several staff members arrived only shortly before breakfast began, but cannot reliably remember their order of arrival. A person leaving the enclosure at 7:06 AM would have sufficient time to return to the main station before breakfast.',
            },
            {
                id: 'e09',
                title: 'Audit and Completion Payment Correspondence',
                category: 'DIGITAL' as const,
                description:
                    "An archived correspondence file contains three related documents. First, a 6:15 AM audit update identifies unexplained discrepancies between preliminary source readings and Adrian's submitted research summary. The attached revision history records his personally signed instructions to substitute the disputed values without documented scientific justification. The auditor states that preliminary analysis is substantially complete and that the outstanding original dataset is the final requirement for a formal determination. If the complete dataset arrives by noon on November 18, the auditor expects to issue the determination, including any adverse finding, by 6:00 PM that evening. Second, Adrian's contract specifies that his substantial completion payment becomes payable at noon on November 19 unless a formal adverse audit finding has already been issued. A postponed audit does not suspend payment, and a subsequent adverse finding concerning previously completed work does not, by itself, permit recovery of that payment. Third, the audit contingency schedule specifies a minimum fourteen-day postponement if the final dataset is incomplete. Adrian acknowledged receipt of the audit update and contingency schedule at 6:19 AM. The correspondence contains no formal misconduct determination.",
            },
            {
                id: 'e10',
                title: 'Generator Shed Service Log',
                category: 'DOCUMENT' as const,
                description:
                    'A genuine heating fault was reported at 6:43 AM. Eli collected replacement materials at 6:48 AM and recorded the repair as complete at 7:10 AM. The repair required intermittent checks rather than continuous attendance. The log does not establish his precise location between those entries.',
            },
            {
                id: 'e11',
                title: 'Wet Laboratory Sample Register',
                category: 'DOCUMENT' as const,
                description:
                    'Nora entered shoreline sample measurements into the laboratory register at 6:56 AM and 7:09 AM. Her samples were collected the previous afternoon. The entries establish that she performed laboratory work during the morning, but they leave enough time for a brief trip to the monitoring enclosure.',
            },
            {
                id: 'e12',
                title: 'Communications Room Call Record',
                category: 'DIGITAL' as const,
                description:
                    "Mara's funding call began at 6:50 AM and ended at 7:15 AM. The station uses portable headsets that remain connected throughout the main building and nearby outdoor facilities, including the boardwalk. The call establishes that the negotiation occurred, but does not establish Mara's location throughout the conversation.",
            },
        ],
    },
    solution: {
        suspectId: 's04',
        motiveId: 'm03',
        evidenceIds: ['e05', 'e07', 'e09'],
        explanation: [
            'Adrian Cole sabotaged the lakeside monitoring unit to postpone the independent audit until after his contract completion payment became payable.',
            'The Enclosure Incident Reconstruction establishes the circumstances of the sabotage. The enclosure was empty at 6:53 AM. Continuous perimeter recordings establish that exactly one person entered at 7:02 AM, remained inside when deliberate physical interference stopped the monitoring unit at 7:04 AM, and departed at 7:06 AM. The recordings exclude an earlier occupant, a second visitor, and an alternative entrance.',
            'The boardwalk impressions establish two measurable footwear characteristics: an 18-millimeter crescent-shaped void along the outer heel and a 26-millimeter diagonal raised line across the forefoot. Both appear repeatedly in the outgoing and returning impressions, connecting them to the same visitor.',
            "The Winter Equipment Control Record provides the necessary comparison. Mara's right overshoe produces the matching heel void, but not the diagonal line. Eli's produces the matching diagonal line, but not the heel void. Nora's produces neither. Only Adrian's right overshoe produces both features with the recorded dimensions, positions, shapes, and orientations.",
            'The comparison is based on actual test impressions rather than superficial similarities between photographed footwear defects. The numbered inspection seals establish continuity of use. Each suspect was personally fitted before 6:50 AM and still wore their original sealed pair at 7:13 AM. Transferring the footwear would have required breaking a seal, and no replacement seals were issued.',
            'Together, the incident reconstruction and equipment-control record identify Adrian as the sole occupant of the enclosure when the deliberate interference occurred. His denial of visiting the monitoring enclosure is contradicted by this evidence.',
            'The Audit and Completion Payment Correspondence establishes why the timing mattered. Adrian had personally authorized unexplained substitutions in his research summary. Although the auditor had not yet established misconduct, preliminary analysis was substantially complete, and the final original dataset was the remaining requirement for a formal determination.',
            "If the complete dataset had arrived by noon on November 18, the auditor expected to issue a determination by 6:00 PM that evening. Adrian's completion payment was due at noon on November 19. A formal adverse finding could therefore have prevented the payment from becoming payable.",
            "Sabotaging the monitoring unit changed that sequence. An incomplete dataset required a postponement of at least fourteen days. Under Adrian's contract, the postponement would not suspend payment, and a later adverse finding concerning previously completed work would not independently permit recovery of the payment. Adrian had acknowledged the relevant audit correspondence before the sabotage occurred.",
            "An adverse finding was not guaranteed. However, the documented discrepancies created a credible risk to Adrian's payment, and postponement removed the immediate audit-related obstacle to receiving it. The financial incentive, combined with the physical identification, supports the intended motive.",
            'Mara had a plausible reason to manufacture an emergency. The sponsor maintained a contingency fund, and she knew another station had received assistance following an equipment failure. However, deliberately caused damage was ineligible, and an incomplete audit would delay ordinary funding. Her portable headset did not provide a complete alibi. She is excluded by the decisive footwear comparison, not merely by the weaknesses in her apparent motive.',
            'Eli had expressed frustration about rejected maintenance expenditures. His repair assignment left intervals in which he could have visited the lake. His budget request concerned a different piece of equipment, and his right overshoe does not produce the crescent-shaped heel void recorded at the enclosure.',
            'Nora could have benefited from additional time to organize opposition to the upstream development. Her campaign also depended on independent authentication of the original measurements. Her laboratory entries do not provide a complete alibi, but her footwear produces neither identifying feature left by the visitor.',
            'The geography and chronology are consistent. The sixty-meter boardwalk takes approximately two minutes to traverse. Adrian could leave the enclosure at 7:06 AM, return to the main station around 7:08 AM, attend breakfast at 7:12 AM, and participate in the equipment seal inspection at 7:13 AM.',
            'The three decisive evidence items form a complementary chain. The Enclosure Incident Reconstruction establishes the sabotage, exclusive occupancy, and measurable footwear impressions. The Winter Equipment Control Record establishes the identity of the wearer and continuity of footwear use. The Audit and Completion Payment Correspondence establishes the specific financial incentive and the causal relationship between sabotage, audit postponement, and payment eligibility.',
            'The remaining evidence provides background, competing motives, incomplete alibis, and corroborating chronology. None substitutes for the exclusive occupancy record, the forensic footwear comparison, or the documented financial incentive. All three decisive items are necessary to establish the complete verdict requested in the case instructions.',
            'The audit records explain why the deadline mattered. The frozen boardwalk establishes who was there. Together, they reveal the truth beneath the frost.',
        ],
    },
} as const;

function perfectRequest(): AdvancedVerdictRequest {
    return {
        caseId: 'case-006',
        suspectId: 's04',
        motiveId: 'm03',
        evidenceIds: ['e05', 'e07', 'e09'],
    };
}

void test('Case 006 matches the approved canonical export', () => {
    assert.deepEqual(
        JSON.parse(JSON.stringify(CASE_006)),
        JSON.parse(JSON.stringify(APPROVED_CASE_006_EXPORT))
    );
});

void test('Case 006 passes integrity validation', () => {
    assert.doesNotThrow(() => {
        validateAdvancedCase(CASE_006);
    });
});

void test('Case 006 has the expected case identity', () => {
    assert.equal(CASE_006.public.id, 'case-006');
    assert.equal(CASE_006.public.number, 6);
    assert.equal(CASE_006.public.title, 'Beneath the Frost');
    assert.equal(CASE_006.public.version, 2);
});

void test('Case 006 contains four suspects', () => {
    assert.equal(CASE_006.public.suspects.length, 4);
});

void test('Case 006 contains twelve evidence items', () => {
    assert.equal(CASE_006.public.evidence.length, 12);
});

void test('Case 006 contains four possible motives', () => {
    assert.equal(CASE_006.public.motives.length, 4);
});

void test('Case 006 requires three evidence selections', () => {
    assert.equal(
        CASE_006.public.investigation.requiredEvidenceCount,
        3
    );
});

void test('Case 006 requires a motive', () => {
    assert.equal(
        CASE_006.public.investigation.requiresMotive,
        true
    );
});

void test('Case 006 has a maximum score of 300', () => {
    assert.equal(calculateMaximumScore(CASE_006), 300);
    assert.equal(CASE_006.public.maxScore, 300);
});

void test('Case 006 perfect verdict earns 300 points', () => {
    const result = scoreAdvancedVerdict(CASE_006, perfectRequest());

    assert.deepEqual(result, {
        suspect: 100,
        motive: 50,
        evidence: 150,
        total: 300,
        maximum: 300,
    });
});

void test('Case 006 incorrect suspect loses 100 points', () => {
    const result = scoreAdvancedVerdict(CASE_006, {
        ...perfectRequest(),
        suspectId: 's01',
    });

    assert.equal(result.suspect, 0);
    assert.equal(result.total, 200);
});

void test('Case 006 incorrect motive loses 50 points', () => {
    const result = scoreAdvancedVerdict(CASE_006, {
        ...perfectRequest(),
        motiveId: 'm01',
    });

    assert.equal(result.motive, 0);
    assert.equal(result.total, 250);
});

void test('Case 006 partial evidence scores remaining correct items', () => {
    const result = scoreAdvancedVerdict(CASE_006, {
        ...perfectRequest(),
        evidenceIds: ['e05', 'e07', 'e01'],
    });

    assert.equal(result.evidence, 100);
    assert.equal(result.total, 250);
});

void test('Case 006 completely incorrect verdict earns zero', () => {
    const result = scoreAdvancedVerdict(CASE_006, {
        caseId: 'case-006',
        suspectId: 's01',
        motiveId: 'm01',
        evidenceIds: ['e01', 'e02', 'e03'],
    });

    assert.equal(result.total, 0);
});

void test('Case 006 evidence order does not affect score', () => {
    const request = perfectRequest();

    const result = scoreAdvancedVerdict(CASE_006, {
        ...request,
        evidenceIds: [...request.evidenceIds].reverse(),
    });

    assert.equal(result.total, 300);
});

void test('Case 006 rejects duplicate evidence', () => {
    assert.throws(() => {
        scoreAdvancedVerdict(CASE_006, {
            ...perfectRequest(),
            evidenceIds: ['e05', 'e05', 'e09'],
        });
    });
});

void test('Case 006 rejects insufficient evidence', () => {
    assert.throws(() => {
        scoreAdvancedVerdict(CASE_006, {
            ...perfectRequest(),
            evidenceIds: ['e05'],
        });
    });
});

void test('Case 006 rejects a missing motive', () => {
    assert.throws(() => {
        scoreAdvancedVerdict(CASE_006, {
            ...perfectRequest(),
            motiveId: null,
        });
    });
});

void test('Case 006 saves a version two verdict', () => {
    const verdict = createSavedVerdict(CASE_006, perfectRequest());

    assert.equal(verdict.version, 2);
    assert.equal(verdict.score, 300);
});

void test('Case 006 saved verdict survives serialization', () => {
    const verdict = createSavedVerdict(
        CASE_006,
        perfectRequest(),
        new Date('2026-12-01T00:00:00.000Z')
    );

    const serialized = serializeVerdict(verdict);
    const restored = readSavedVerdict(CASE_006, serialized);

    assert.deepEqual(restored, verdict);
});
