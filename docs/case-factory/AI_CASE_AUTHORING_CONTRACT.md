# AI Case Authoring Contract

**Contract version:** `1.0.0`  
**Milestone:** 10A.6A — architecture and documentation only  
**Repository checkpoint:** `73a2b4f` on `feat/detective-notebook-integration`

This document is the authoritative contract for the Daily Alibi AI Case Factory.

It distinguishes four kinds of statements:

| Label | Meaning |
|-------|---------|
| **Current production** | Behavior implemented in the repository today |
| **Approved authoring policy** | Required factory rules for new AI-authored mysteries |
| **Future implementation** | Required behavior for later Case Factory milestones |
| **Deferred** | Intentionally postponed past the hackathon or later design |

This milestone does **not** implement Case Factory UI, draft storage, import validation, AI APIs, review persistence, export tooling, draft playtesting, automatic registration, or automatic publishing.

---

## 1. Purpose

Every production mystery will eventually be written by AI.

The Case Factory must support repeatable generation, structured import, validation, narrative quality review, approval, playtesting, and eventual production registration.

New AI-authored mysteries use a versioned JSON authoring envelope whose core gameplay payload is the existing advanced production case shape. Operators generate mysteries externally (for example ChatGPT or Cursor). No integrated AI API is required before the hackathon.

---

## 2. Current production case contract

Source of truth:

- [`src/shared/case.ts`](../../src/shared/case.ts)
- [`src/shared/investigation.ts`](../../src/shared/investigation.ts)
- [`src/shared/api.ts`](../../src/shared/api.ts)
- [`src/server/game/case.ts`](../../src/server/game/case.ts)
- [`src/server/game/registry.ts`](../../src/server/game/registry.ts)
- [`src/server/game/integrity.ts`](../../src/server/game/integrity.ts)
- [`src/server/game/scoring.ts`](../../src/server/game/scoring.ts)
- [`src/server/game/validation.ts`](../../src/server/game/validation.ts)
- [`src/server/game/daily.ts`](../../src/server/game/daily.ts)

### 2.1 Parallel formats

| Format | Wrapper | Public discriminator | Solution shape |
|--------|---------|----------------------|----------------|
| Legacy | `PrivateCase` | `version` omitted or `1` | `{ suspectId, evidenceId, explanation[] }` |
| Advanced | `AdvancedPrivateCase` | `version: 2` | `{ suspectId, motiveId, evidenceIds[], explanation[] }` |

There is **no** conversion between legacy and advanced formats. They are parallel schemas.

**Approved authoring policy:** new AI-authored mysteries are **advanced-only** (`public.version === 2`). Existing legacy cases remain supported in production and tooling.

### 2.2 Public fields

Shared base (`BasePublicCase`):

- `id: string`
- `number: number`
- `title: string`
- `location: string`
- `time: string`
- `introduction: string[]`
- `suspects: Suspect[]`
- `evidence: Evidence[]`
- `maxScore: number`

Advanced public additions:

- `version: 2`
- `investigation: InvestigationRules`
- `scoring: ScoringRules`
- `motives: Motive[]`

Nested public shapes:

```text
Suspect  = { id, name, role, statement }
Evidence = { id, title, category, description }
Motive   = { id, title, description }

InvestigationRules = {
  difficulty: 'rookie' | 'detective' | 'inspector' | 'mastermind',
  estimatedMinutes: number,
  requiredEvidenceCount: number,
  requiresMotive: boolean
}

ScoringRules = {
  suspectPoints: number,
  motivePoints: number,
  evidencePointsPerItem: number
}
```

### 2.3 Private solution fields

Advanced solution (`AdvancedCaseSolution`):

- `suspectId: string`
- `motiveId: string | null`
- `evidenceIds: string[]`
- `explanation: string[]`

Private solutions are server-side only. The production client and Playtest Lab receive `solution` only after a verdict exists.

### 2.4 Engine-enforced advanced integrity

`validateAdvancedCase` currently enforces:

- `public.version === 2`
- Case `id` matches identifier rules (`/^[a-zA-Z0-9_-]+$/`, length 1–100)
- Case `number` is a safe integer ≥ 1
- Non-empty trimmed `title`, `location`, `time`
- Non-empty `introduction` with no blank paragraphs
- At least 2 suspects
- Unique valid identifiers for suspects, evidence, and motives
- Difficulty is one of the four identifiers
- `estimatedMinutes` is finite and > 0
- `requiredEvidenceCount` is a safe integer in `1..24` and strictly less than `evidence.length`
- Solution suspect exists
- If `requiresMotive`: at least 2 motives and solution motive exists
- If `!requiresMotive`: `motiveId === null` and `motives.length === 0`
- Solution evidence count equals `requiredEvidenceCount`, with no duplicates and all IDs present
- Scoring values are non-negative safe integers; required selections award points
- `maxScore` equals `calculateMaximumScore`
- Non-empty solution explanation paragraphs

Maximum score formula (**current production**):

```text
maxScore =
  suspectPoints
  + (requiresMotive ? motivePoints : 0)
  + requiredEvidenceCount * evidencePointsPerItem
```

### 2.5 Registry and identifiers

Registered production cases live under `src/server/game/cases/` and are listed in `CASES`.

Registry rules:

- Registry must be non-empty
- Unique `public.id`
- Unique `public.number`
- Advanced cases run `validateAdvancedCase` at import time
- Legacy cases are recognized but do not receive advanced integrity checks

Current registered cases: `case-001`…`case-004` (legacy 001–002, advanced 003–004).

### 2.6 Difficulty vs gameplay

**Current production:** `difficulty` is validated as an enum and displayed in the client. It does **not** change scoring or selection rules. Gameplay is driven by `requiredEvidenceCount` and `requiresMotive`.

### 2.7 Daily selection

**Current production** (`src/server/game/daily.ts`):

- `DEVELOPMENT_MODE = true` always returns `case-004`
- Production mode selects by UTC days since launch (`2026-12-08`), then remains on the final registered case

These development-mode and final-case repetition behaviors are unresolved production launch considerations. They must not be changed by the Case Factory contract.

### 2.8 Known production validation gaps

TypeScript types are not runtime validation.

Important gaps for untrusted AI JSON:

- No full runtime shape validation before integrity
- Nested prose fields (suspect name/role/statement, evidence title/category/description, motive title/description) are not checked for emptiness
- No hard resource limits on array or text size
- Unexpected fields are ignored rather than rejected
- Legacy cases lack advanced integrity at boot

---

## 3. Approved AI authoring contract

### 3.1 Envelope

**Approved authoring policy:** AI-authored drafts use a versioned JSON envelope:

```text
{
  "authoring": { ...factory and suggested content metadata... },
  "case": AdvancedPrivateCase
}
```

- Machine-readable JSON only
- Deterministic validation
- Preserves public/private separation inside `case`
- Convertible to production by stripping non-gameplay fields
- Explicit schema versioning via `authoring.contractVersion`
- AI must not generate executable TypeScript as the primary artifact
- AI must not modify repository files directly
- Future authoring/workflow metadata must not be exposed to players

### 3.2 Contract version

`authoring.contractVersion` for this document is `"1.0.0"`.

**Future implementation:** unsupported contract versions are hard failures.

### 3.3 Why AdvancedPrivateCase is the core payload

Preferring the existing advanced production structure avoids a second gameplay schema, reuses integrity and scoring, and keeps export trivial: strip envelope metadata and retain `{ public, solution }`.

---

## 4. Metadata ownership

Separate AI-authored content from trusted Case Factory workflow state.

### 4.1 AI may generate

- Mystery narrative (`introduction`, titles, statements, descriptions, explanation)
- Suspects, evidence, motives
- Solution
- Suggested theme
- Suggested category
- Suggested content warnings
- Suggested intended difficulty and target completion time (advisory only)

### 4.2 Case Factory / operator must control

- Draft identity (`draftId`)
- Assigned production case identity (`case.public.id`) and number (`case.public.number`)
- Revision number
- Validation results
- Review status and review records
- Approval status and approval timestamps
- Production export eligibility

### 4.3 Untrusted workflow claims

**Approved authoring policy / future implementation:**

- Do not trust imported AI-generated workflow status.
- An imported draft always begins unapproved, regardless of any approval claims in the JSON.
- Future importer behavior:
  - Accept suggested content fields from `authoring` when present (`theme`, `category`, `contentWarnings`, advisory difficulty/time).
  - Ignore or overwrite untrusted workflow fields: draft identity if unsafe, revision, validation results, review status, approval status, approval timestamps, export eligibility.
  - Assign application-controlled `draftId`, set `revision` to `1` on first accept (or increment on content replacement), set review/approval state to pending/unapproved, and clear export eligibility.
- Avoid duplicating the same workflow fact in multiple places. Prefer one trusted workflow record owned by the Case Factory.

Recommended envelope split for documentation clarity:

| Field group | Owner | Notes |
|-------------|-------|-------|
| `authoring.contractVersion` | Factory policy | Must equal supported version |
| `authoring.theme` | AI suggested / operator editable | Content metadata |
| `authoring.category` | AI suggested / operator editable | Content metadata |
| `authoring.intendedDifficulty` | AI suggested / operator editable | Advisory; should align with `case.public.investigation.difficulty` |
| `authoring.targetCompletionMinutes` | AI suggested / operator editable | Advisory |
| `authoring.contentWarnings` | AI suggested / operator editable | Content metadata |
| `authoring.draftId` | Factory | Assigned on import; AI value not trusted |
| `authoring.revision` | Factory | Assigned/incremented by factory |
| `authoring.qualityReviewStatus` | Factory | Always reset on import |

---

## 5. Standard scoring policy

### 5.1 Initial factory scoring policy

**Approved authoring policy** for initial AI-generated production mysteries:

| Field | Value |
|-------|-------|
| `suspectPoints` | `100` |
| `motivePoints` | `50` |
| `evidencePointsPerItem` | `50` |
| `requiredEvidenceCount` | `3` |
| `requiresMotive` | `true` |
| `maxScore` | `300` |

This matches the existing advanced production pattern (`100 + 50 + 3×50 = 300`).

Apply this recommended configuration across all four initial difficulty profiles.

### 5.2 Distinction from engine constraints

The production engine still allows other valid scoring configurations. Legacy cases remain at the fixed 150-point pattern.

Variable scoring configurations may be supported later after a separate design decision.

**Do not** modify the production scoring engine to enforce the factory 300-point policy.

### 5.3 How difficulty should increase

Difficulty should increase through:

- Logical complexity
- Subtle contradictions
- Interconnected clues
- Deduction depth

Difficulty must **not** increase merely by increasing reading length or by introducing arbitrary ambiguity.

---

## 6. Difficulty profiles

Retain the existing identifiers: `rookie`, `detective`, `inspector`, `mastermind`.

These profiles are **advisory authoring targets**, not guaranteed completion times and not mandatory production engine constraints (except that `difficulty` must be one of the four identifiers when present on an advanced case).

All profiles use the initial factory scoring policy in §5 unless a later design changes that policy.

| Profile | Target minutes | Suspects | Evidence | Motives | Required evidence | Deduction character |
|---------|----------------|----------|----------|---------|-------------------|---------------------|
| Rookie | 3–5 | 3–4 | 6–8 | 3–4 | 3 | Simple deduction chain |
| Detective | 5–8 | 4–5 | 8–12 | 4–5 | 3 | Moderate complexity |
| Inspector | 8–12 | 5–6 | 12–16 | 5–6 | 3 | Multi-source deductions and subtle contradictions |
| Mastermind | 12–18 | 6–8 | 16–20 | 6–8 | 3 | Interconnected deductions and layered but resolvable contradictions |

`investigation.estimatedMinutes` should be set near the profile target. Mismatch between `intendedDifficulty` and `investigation.difficulty` is an advisory warning, not an integrity failure.

Engine floor reminder: `requiredEvidenceCount < evidence.length`, suspects ≥ 2, motives ≥ 2 when motives are required.

---

## 7. Mystery variety strategy

Lightweight categories (non-exhaustive):

- murder
- theft
- fraud
- sabotage
- missing-person
- espionage
- historical
- wilderness
- locked-room
- identity-deception
- conspiracy

Variation dimensions:

- setting
- time period
- character relationships
- culprit role
- motive type
- evidence types
- deduction technique
- narrative structure
- difficulty

Goal: prevent repetitive daily mysteries without overengineering a taxonomy.

Prefer non-homicide categories regularly to maintain variety and content suitability.

---

## 8. Narrative quality requirements

These are **authoring quality guidelines** and review criteria. They are not silent promotions into production integrity failures unless a later milestone explicitly elevates a rule.

### 8.1 Narrative

- Compelling opening hook
- Clear setting
- Consistent chronology
- Distinct characters
- Believable stakes
- Original premise
- Appropriate mobile reading length

### 8.2 Suspects

- Distinct identities and roles
- Plausible involvement
- Meaningful statements
- Potential motives
- Consistent behavior
- No arbitrary culprit selection

### 8.3 Evidence

- Every evidence item has a clear narrative purpose
- Relevant evidence supports actual deductions
- Red herrings are plausible but distinguishable
- Evidence descriptions do not unintentionally reveal the answer
- Essential solution information is available before verdict submission
- Evidence references are internally consistent
- Evidence should reward reasoning rather than guessing

### 8.4 Motives

- Plausible motive options
- Distinguishable explanations
- Correct motive supported by available evidence
- Incorrect motives remain believable without being equally valid

### 8.5 Solution

- Correct suspect follows logically from public information
- Correct motive is supported by the evidence when required
- Required solution evidence is sufficient to justify the verdict
- Explanation connects clues into a coherent conclusion
- Explanation addresses meaningful alternative suspects
- Explanation does not introduce essential previously unavailable facts
- Explanation resolves major red herrings and contradictions

### 8.6 Fairness

- No reliance on hidden author knowledge
- No essential information revealed only after submission
- No equally valid alternative verdict left unexplained
- No dependence on obscure external knowledge
- No accidental answer leakage through identifiers, ordering, labels, or formatting

### 8.7 Evidence-selection fairness

The game awards points for specific evidence identifiers. Correctly identifying the culprit is not enough.

Authoring and review must also ensure:

- The required solution evidence set is justified by public information
- Selected scoring evidence is distinguishable from other relevant clues where fairness requires uniqueness
- Alternative evidence combinations that would also fully justify the correct verdict are identified and handled intentionally

### 8.8 Content suitability

- Fictional characters and events
- Avoid exploitative treatment of real victims
- Avoid graphic or gratuitous violence
- Avoid discriminatory stereotypes
- Support mysteries beyond homicide
- Maintain appropriate platform content boundaries

---

## 9. Structural validation strategy

### 9.1 Reuse

**Future implementation** should reuse:

- `isRecord`, `isValidIdentifier`
- `validateAdvancedCase`
- `calculateMaximumScore`
- `validateCaseRegistry` / uniqueness checks against `CASES`

Do **not** introduce a new validation library unless a compelling need is demonstrated.

### 9.2 Safe validation sequence

1. Reject oversized raw JSON **before** parsing
2. Parse JSON
3. Validate runtime structure (types, required nested objects/arrays, primitives)
4. Validate authoring contract (`contractVersion`, envelope shape)
5. Construct a **canonical allowlisted** `AdvancedPrivateCase` payload (do not pass arbitrary parsed objects through)
6. Validate production integrity via `validateAdvancedCase`
7. Validate registry compatibility (proposed id/number uniqueness)
8. Report structured errors and warnings

Hard structural failures are separate from subjective narrative quality warnings.

### 9.3 Future import requirements

Hard failures:

- Oversized raw JSON
- Invalid JSON
- Missing required nested objects/arrays
- Incorrect primitive types
- Unsupported contract or case versions
- Invalid identifiers
- Duplicate identifiers
- Invalid solution references
- Incorrect scoring totals / `maxScore` mismatch
- Missing or empty required prose
- Resource-limit violations on arrays and text fields
- Registry id/number collisions
- Unknown fields at relevant nested levels **or** construction of a canonical allowlisted payload that discards them

**Future implementation rule:** do not pass an arbitrary parsed JSON object directly to `validateAdvancedCase`. Do not preserve unknown fields inside the production public payload.

### 9.4 Resource limits vs narrative guidelines

| Kind | Treatment | Examples |
|------|-----------|----------|
| Technical resource limits | Hard fail | Max raw bytes; max array lengths; max string lengths sufficient to protect runtime/UI |
| Narrative quality guidelines | Warning | Preferred intro length; profile suspect/evidence targets; reading burden |

Exact numeric resource caps are defined during 10A.6C implementation. They must be high enough for legitimate Mastermind cases and low enough to reject abusive payloads.

### 9.5 Structured validation errors

**Future implementation** error objects:

```json
{
  "code": "CASE_MAX_SCORE_MISMATCH",
  "path": "case.public.maxScore",
  "message": "Maximum score does not match the scoring configuration."
}
```

Requirements:

- Stable machine-readable `code`
- JSON field `path`
- Human-readable `message`
- Separate `errors` (blocking) from `warnings` (advisory)

### 9.6 Validation gaps addressed later

10A.6C must specifically close the gaps in §2.8 for untrusted import without changing production gameplay behavior for already-registered typed modules beyond continued use of existing integrity.

---

## 10. Narrative quality review architecture

AI review is advisory. AI review must **never** automatically approve a case.

### 10.1 Revision awareness

**Approved authoring policy / future implementation:**

- Every review is associated with a specific draft revision and the case content evaluated
- When case content changes:
  - Structural validation must run again
  - Previous review results become outdated
  - Previous human approval becomes invalid
  - Export eligibility must be recalculated
- Human approval requires current-revision structural validation success and current-revision Stage A and Stage B review records
- A deterministic content fingerprint is recommended for later implementation to detect content changes; fingerprinting is **not** implemented in 10A.6A

### 10.2 Stage A — Blind detective review

Provide only:

- Canonical public case payload (`case.public`)
- Neutral review instructions

Exclude:

- Private solution
- Correct suspect identifier
- Correct motive identifier
- Correct evidence identifiers
- Answer-revealing authoring notes
- Previous adversarial review findings
- Previous solution-aware AI feedback

**Operator requirement:** use a fresh AI conversation or otherwise isolated model context.

Public-only prompt input does **not** guarantee a genuinely blind review if the reviewing conversation already contains the solution.

Required reviewer outputs:

- Most likely suspect
- Most likely motive
- Supporting evidence
- Alternative plausible verdicts
- Confidence as a number in `[0, 1]`
- Ambiguities
- Missing information

Proposed result shape:

```json
{
  "stage": "blind-detective",
  "draftId": "draft-...",
  "revision": 1,
  "mostLikelySuspectId": "lena",
  "mostLikelyMotiveId": "delay-audit",
  "supportingEvidenceIds": ["vault-camera", "cardigan-photo", "client-messages"],
  "alternativeVerdicts": [
    {
      "suspectId": "owen",
      "motiveId": "conceal-shortage",
      "evidenceIds": ["key-log"],
      "rationale": "Key custody looks suspicious but office camera alibi remains intact."
    }
  ],
  "confidence": 0.72,
  "ambiguities": ["Cardigan wearer turns away from the vault camera."],
  "missingInformation": [],
  "notes": []
}
```

Use JSON `null` for nullable fields when unknown (for example `"mostLikelyMotiveId": null`). Do not use the string `"null"`.

### 10.3 Stage B — Adversarial logic review

Provide the complete case, including the intended solution.

Retain and require evaluation of:

- Alternative valid verdicts
- Contradictory evidence
- Chronology problems
- Unsupported deductions
- Implausible behavior
- Accidental answer leakage
- Unresolved red herrings
- Unfair information gaps
- Difficulty inconsistencies

Additionally require evaluation of:

- Whether more than one suspect could reasonably satisfy the evidence
- Whether more than one motive is equally defensible
- Whether alternative evidence combinations could justify the correct verdict
- Whether the selected scoring evidence is uniquely distinguishable from other relevant clues
- Whether the explanation introduces essential information unavailable before submission
- Whether chronology and physical constraints are internally consistent

Findings must distinguish:

- **Blocking fairness defects** — must be fixed before approval
- **Advisory improvement suggestions** — optional polish

Proposed result shape:

```json
{
  "stage": "adversarial",
  "draftId": "draft-...",
  "revision": 1,
  "blockingDefects": [
    {
      "category": "alternative-valid-verdict",
      "detail": "Another suspect remains equally consistent with all public evidence."
    }
  ],
  "advisorySuggestions": [
    {
      "category": "red-herring-clarity",
      "detail": "Strengthen the distinction between the key-log red herring and the decisive clothing match."
    }
  ],
  "multipleSuspectsPlausible": false,
  "multipleMotivesEquallyDefensible": false,
  "alternativeEvidenceCombinations": [
    ["vault-camera", "key-log", "schedule-draft"]
  ],
  "scoringEvidenceDistinguishable": true,
  "explanationIntroducesUnavailableFacts": false,
  "chronologyConsistent": true,
  "physicalConstraintsConsistent": true,
  "contradictions": [],
  "chronologyProblems": [],
  "unsupportedDeductions": [],
  "implausibleBehavior": [],
  "answerLeakage": [],
  "unresolvedRedHerrings": [],
  "unfairGaps": [],
  "difficultyInconsistencies": [],
  "severity": "low",
  "summary": "No blocking fairness defects identified in this advisory pass."
}
```

`alternativeEvidenceCombinations` is an array of combinations. Each combination is an array of exactly `requiredEvidenceCount` unique public evidence ids. Use `[]` when no alternate combinations are identified. `severity` must be one of `low`, `moderate`, or `high`.

### 10.4 Stage C — Human approval

The human reviews:

- Current-revision structural validation
- Current-revision Stage A findings
- Current-revision Stage B findings

Possible decisions:

- Approve
- Request AI revision
- Reject

Approval does not prove objective correctness. It records an operator judgment that the draft may proceed to export eligibility checks.

---

## 11. Draft-to-production workflow

1. Generate a case brief (theme, category, difficulty profile, variety constraints)
2. Generate an AI authoring prompt embedding this contract
3. Receive AI-generated JSON from an external tool
4. Import JSON into local draft storage (**future**)
5. Normalize workflow metadata; begin unapproved
6. Validate structurally
7. Generate blind detective review prompt; record Stage A result for current revision
8. Generate adversarial review prompt; record Stage B result for current revision
9. Human Stage C decision
10. On content revision: increment revision, invalidate prior reviews/approval, revalidate
11. Export production-compatible `AdvancedPrivateCase` JSON
12. Developer-controlled registration into the production registry
13. Playtest via Playtest Lab
14. Capture screenshots via Screenshot Studio

No automatic registration or publishing.

### 11.1 Draft playtesting

**Current production:** Playtest Lab resolves cases only through `getCaseById` / the production registry.

**Deferred:** unregistered draft playtesting is deferred unless it becomes a genuine blocker. This milestone does not modify `PlaytestSessionStore`.

Hackathon path: register a development case intentionally, then playtest and screenshot through existing tools.

---

## 12. Draft storage strategy

**Future implementation** root:

```text
artifacts/case-factory/drafts/
```

Requirements:

- Gitignored, matching existing artifacts conventions
- Application-controlled draft identifiers
- Fixed storage path prefixes
- Safe identifier validation before path join
- Filesystem containment under the drafts root
- Atomic writes where appropriate
- Revision-aware review records beside the draft
- AI-generated text treated as data, never executed
- No arbitrary AI-supplied filesystem paths
- No AI API credentials required for storage itself

**Not implemented in 10A.6A.**

Suggested future layout:

```text
artifacts/case-factory/drafts/<draftId>/
  draft.json
  reviews/revision-<n>-blind.json
  reviews/revision-<n>-adversarial.json
  export.json
```

---

## 13. Production export and registration

### 13.1 Export contents

Production export contains **only** canonical `AdvancedPrivateCase` data:

```json
{
  "public": { "...AdvancedPublicCase..." },
  "solution": { "...AdvancedCaseSolution..." }
}
```

Strip:

- Authoring metadata
- Review results
- Workflow state
- Unknown fields

### 13.2 Hackathon registration path

**Approved authoring policy:**

1. Export approved production-compatible JSON
2. Follow developer-controlled registration instructions
3. Allow Cursor to generate the typed case module from the approved export
4. Require explicit operator authorization before modifying the production registry
5. Revalidate the case and registry before registration
6. Playtest the registered development case in Playtest Lab
7. Use Screenshot Studio for presentation verification

The operator should not have to hand-author TypeScript case objects, but registration remains a deliberate developer action.

**Do not** automatically publish cases.

### 13.3 Production isolation

| Boundary | Rule |
|----------|------|
| Drafts vs production cases | Drafts stay under `artifacts/case-factory/`; production modules stay under `src/server/game/cases/` |
| Client bundle | `devvit.json` ships only `dist/client` and `dist/server` |
| Daily scheduler | Selects only registered `CASES` |
| Private solutions | Server-side until verdict |
| Authoring metadata | Never included in `publicCase` responses |

---

## 14. Production readiness states

These states are not interchangeable:

| State | Meaning |
|-------|---------|
| Structurally valid draft | Current revision passes structural/integrity validation |
| Narratively reviewed draft | Current revision has Stage A and Stage B records |
| Human-approved draft | Operator approved the current revision |
| Exported case | Canonical `AdvancedPrivateCase` JSON produced |
| Registered development case | Present in production registry modules for development use |
| Playtested case | Exercised successfully in Playtest Lab |
| Production-ready case | Human-approved, exported, registered, playtested, and presentation-verified |
| Published case | Deployed through the existing Reddit/Devvit release process |

A human-approved draft is **not** automatically production-ready.

Production readiness requires successful gameplay and presentation verification.

Publishing remains an explicit release action outside the Case Factory importer.

---

## 15. Representative JSON example

The following example is an original fictional **theft** mystery used only to demonstrate the contract.

It uses the initial factory scoring policy and a short Detective-profile footprint.

**Validation:** the `case` object was checked with the existing production `validateAdvancedCase` helper via a temporary non-persistent Node invocation during documentation authoring. Result: **passed**. The example is **not** registered in the production registry.

```json
{
  "authoring": {
    "contractVersion": "1.0.0",
    "draftId": "draft-harborline-ledger",
    "theme": "Branch closing theft that delays a commercial audit",
    "category": "theft",
    "intendedDifficulty": "detective",
    "targetCompletionMinutes": 7,
    "contentWarnings": [],
    "revision": 1,
    "qualityReviewStatus": "pending"
  },
  "case": {
    "public": {
      "version": 2,
      "id": "case-007",
      "number": 7,
      "title": "The Missing Ledger",
      "location": "Harborline Credit Union",
      "time": "6:18 PM",
      "introduction": [
        "Just before closing, Harborline Credit Union discovered that the night-deposit ledger was missing from the teller vault anteroom.",
        "The ledger records sealed bag numbers for every after-hours business deposit. Without it, the weekend audit cannot reconcile three commercial accounts.",
        "Four employees were still inside the branch after the lobby closed. Security confirmed that no visitor entered after 5:45 PM.",
        "Determine who removed the ledger and why before the Monday audit begins."
      ],
      "maxScore": 300,
      "investigation": {
        "difficulty": "detective",
        "estimatedMinutes": 7,
        "requiredEvidenceCount": 3,
        "requiresMotive": true
      },
      "scoring": {
        "suspectPoints": 100,
        "motivePoints": 50,
        "evidencePointsPerItem": 50
      },
      "suspects": [
        {
          "id": "priya",
          "name": "Priya Nadel",
          "role": "Head teller",
          "statement": "I balanced my drawer at 5:50 PM and stayed at the front counter finishing customer callbacks. I never went near the vault anteroom after closing."
        },
        {
          "id": "owen",
          "name": "Owen Briggs",
          "role": "Assistant branch manager",
          "statement": "I was in my office preparing the weekend staffing schedule from 5:55 PM until security called about the missing ledger. The vault key ring never left my desk drawer."
        },
        {
          "id": "lena",
          "name": "Lena Ortiz",
          "role": "Operations clerk",
          "statement": "I sorted courier envelopes in the mail alcove after 5:50 PM. I walked past the vault hallway once, but only to drop a sealed pouch at the courier shelf."
        },
        {
          "id": "marco",
          "name": "Marco Ellison",
          "role": "IT support contractor",
          "statement": "I was replacing a failing receipt printer in the break room. I had no reason to enter the vault area and finished the repair just after 6:00 PM."
        }
      ],
      "motives": [
        {
          "id": "conceal-shortage",
          "title": "Conceal a cash shortage",
          "description": "Hide an unresolved teller shortage before the Monday audit reviewed deposit totals."
        },
        {
          "id": "delay-audit",
          "title": "Delay a commercial audit",
          "description": "Force a delay that would give a favored business client more time before account discrepancies were examined."
        },
        {
          "id": "frame-coworker",
          "title": "Frame a coworker",
          "description": "Create the appearance that another employee mishandled vault materials during a performance dispute."
        },
        {
          "id": "sell-data",
          "title": "Sell deposit data",
          "description": "Copy commercial deposit bag numbers for sale to an outside party before returning or destroying the ledger."
        }
      ],
      "evidence": [
        {
          "id": "vault-camera",
          "title": "Vault Anteroom Camera",
          "category": "SURVEILLANCE",
          "description": "Network-synchronized footage shows the anteroom empty from 5:52 PM to 6:01 PM. At 6:01 PM a person in a navy Harborline cardigan enters, opens the side cabinet, removes a bound ledger, and exits toward the mail alcove. The face is turned away from the lens."
        },
        {
          "id": "key-log",
          "title": "Vault Key Checkout Log",
          "category": "DOCUMENT",
          "description": "The anteroom cabinet key was checked out to Owen at 4:10 PM and marked returned at 5:40 PM. No later checkout is recorded, but the key board shows the cabinet key missing at 6:15 PM."
        },
        {
          "id": "cardigan-photo",
          "title": "Break Room Staff Photo",
          "category": "PHOTOGRAPH",
          "description": "A photo taken at 5:48 PM for a retirement card shows Lena wearing a navy Harborline cardigan. Priya wears a gray sweater. Owen wears a white dress shirt. Marco wears a black contractor polo."
        },
        {
          "id": "printer-ticket",
          "title": "Printer Service Ticket",
          "category": "DIGITAL",
          "description": "Marco closed a service ticket at 6:03 PM stating the break-room printer replacement was complete. The ticket system timestamps are synchronized to the branch network clock."
        },
        {
          "id": "callback-log",
          "title": "Customer Callback Log",
          "category": "DOCUMENT",
          "description": "Priya logged completed callback notes continuously from 5:51 PM to 6:12 PM at the front-counter terminal. The terminal remains at the lobby desk and cannot access the vault anteroom."
        },
        {
          "id": "schedule-draft",
          "title": "Staffing Schedule Draft",
          "category": "DIGITAL",
          "description": "Owen autosaved a staffing spreadsheet from his office workstation at 5:59 PM, 6:04 PM, and 6:11 PM. The office door camera shows him seated at the desk during each save."
        },
        {
          "id": "client-messages",
          "title": "Deleted Client Messages",
          "category": "DIGITAL",
          "description": "Recovered messages on Lena office tablet show a commercial client asking whether the Monday audit could be delayed. Lena replied that she might need the night-deposit ledger out of circulation for one evening and asked the client not to mention the request."
        }
      ]
    },
    "solution": {
      "suspectId": "lena",
      "motiveId": "delay-audit",
      "evidenceIds": [
        "vault-camera",
        "cardigan-photo",
        "client-messages"
      ],
      "explanation": [
        "Lena Ortiz removed the night-deposit ledger to delay a commercial audit for a favored client.",
        "The vault anteroom camera shows a person in a navy Harborline cardigan taking the ledger at 6:01 PM and moving toward the mail alcove. The break-room staff photo places Lena in that exact cardigan minutes earlier, while the other three employees wear different clothing.",
        "Priya remained at the front-counter terminal throughout the disappearance window. Owen remained in his office during repeated spreadsheet autosaves. Marco finished the printer repair in the break room and never entered the vault hallway.",
        "Deleted client messages establish Lena motive: she planned to keep the ledger out of circulation for one evening so the Monday audit would be delayed.",
        "The decisive evidence chain is the vault anteroom camera, the break-room staff photo, and the recovered client messages. Together they identify Lena, connect her clothing to the theft, and establish the delay-audit motive."
      ]
    }
  }
}
```

Notes for future import normalization:

- `draftId`, `revision`, and `qualityReviewStatus` in the example illustrate the envelope shape
- A real importer must assign trusted workflow values and force an unapproved starting state even if an AI file claims approval

---

## 16. Implementation roadmap

### 10A.6B — Case Brief and AI Prompt Generator

- Brief schema and prompt templates embedding this contract
- Command Center stub or local helper that copies prompts
- No integrated AI API
- Reuse difficulty profiles and variety categories
- Acceptance: operator can produce a complete authoring prompt from a brief

### 10A.6C — JSON Import and Structural Validation

- Oversized-payload rejection, runtime structure checks, canonical allowlisted payload
- Reuse `validateAdvancedCase`
- Structured errors/warnings
- Registry compatibility checks
- Acceptance: untrusted JSON cannot pass without structural + integrity success

### 10A.6D — Blind Detective and Adversarial Review

- Stage A/B prompt builders and result schemas
- Revision-associated review records
- Fresh-context guidance for blind review
- Acceptance: operator can run both reviews offline by pasting model output

**10A.6D implementation notes:**
- Review contract version: `1.0.0` (`reviewContractVersion` required on imports)
- Findings use `{ category, detail, relatedIds[] }`
- `alternativeEvidenceCombinations` items are evidence-id arrays of length `requiredEvidenceCount`
- Adversarial `severity` enum: `low | moderate | high`
- Review currency is derived: `pending | current | outdated | invalid`
- Storage: `artifacts/case-factory/drafts/<uuid>/reviews/blind.json` and `adversarial.json`
- Identical revision content is a no-op (no revision bump; reviews stay current)
- Authoring-metadata changes alter the case fingerprint and therefore outdated prior reviews
- Local draft collision checks exclude only the draft being revised
- Failed review imports return structured field-level issues and do not overwrite prior valid reviews

### 10A.6E — Draft Approval and Production Export

- Approve / request-revision / reject
- Invalidate reviews on content change
- Export canonical `AdvancedPrivateCase` JSON
- Developer-controlled registration instructions; Cursor may generate the typed module with explicit authorization
- Acceptance: approved draft exports production-compatible JSON without automatic registry mutation

**10A.6E implementation notes:**
- Server-side approval readiness revalidates the draft and requires current Stage A/B reviews with no blocking findings
- Blind disagreement and advisory findings require explicit acknowledgements but do not automatically block approval
- Blocking findings cannot be overridden
- Approval binds to draft revision, case fingerprint, and review fingerprints; identical review re-import preserves binding
- Effective approval is derived fail-closed from `approval.json` + current state
- Export returns only `{ public, solution }` and requires effective approved status
- Registration prompt requires explicit operator authorization and prohibits upload/publish/deploy

### 10A.6F — End-to-End Acceptance

- Walkthrough: brief → prompt → import → validate → reviews → approve → export → authorized register → playtest → screenshots
- Preserve the existing automated test baseline
- Acceptance: pipeline produces a playable advanced mystery without autonomous publishing

**Deferred after hackathon unless blocking:** integrated AI APIs, draft playtesting without registration, publishing calendar automation, databases, autonomous publishing, variable scoring redesign.

---

## 17. Command Center relationship

Current Command Center provides Case Library, Case Inspector, Playtest Lab, Screenshot Studio, and the AI Case Factory brief/prompt page against registered production cases.

**10A.6B status:** operators can configure a creative brief and generate a self-contained external authoring prompt. Surprise Me, copy, and download are available. Proposed case identity is derived from the registry and is not reserved.

**10A.6C status:** operators can paste or select AI JSON, run staged structural validation (resource limits, runtime structure, authoring contract, production integrity, registry compatibility, factory policy), copy AI correction prompts, and save validated drafts under `artifacts/case-factory/drafts/` with trusted workflow metadata and SHA-256 content fingerprints. Drafts always begin unapproved. Local APIs: `POST /playtest/case-factory/validate`, `POST|GET /playtest/case-factory/drafts`, `GET /playtest/case-factory/drafts/:draftId`.

Technical resource limits (initial): 256 KiB raw UTF-8 JSON; nesting depth 16; max 16 suspects / 48 evidence / 16 motives; introduction ≤ 16 paragraphs; explanation ≤ 32 paragraphs; per-field text caps in `caseFactoryLimits.ts`.

**10A.6D status:** Quality Control supports Stage A/B prompt generation, review import, independent verdict comparison, revision prompts, and safe in-place draft replacement with stale write protection. Reviews never establish human approval.

**10A.6E status:** Stage C human approval, production JSON export download, and Cursor registration prompt generation are available for eligible local drafts. Approval and export never register or publish.

Still deferred: automatic registration, draft playtesting, and automatic publishing. Publishing Calendar remains a placeholder.

Future Case Factory work must preserve existing Command Center functionality.

---

## 18. Non-goals for 10A.6A

Do not implement in this milestone:

- Case Factory UI
- Runtime import validation
- Draft persistence
- AI API integration
- Review storage
- Production export functionality
- Draft playtesting
- Automatic registration
- Automatic publishing

Do not modify:

- Production gameplay
- Production scoring
- Production registry
- Daily scheduler
- Existing case content
- Dependencies
