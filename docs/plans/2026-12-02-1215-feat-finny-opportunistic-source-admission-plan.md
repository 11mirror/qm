---
title: "feat: Finny Opportunistic Source Admission & Credential Broker Direct Execution"
date: "2026-12-02"
type: "feat"
artifact_contract: "ce-unified-plan/v1"
product_contract_source: "ce-brainstorm"
execution: "code"
---

## Goal Capsule

- **Objective:** Eliminate the Producer subagent data processing blocker in financial skills by allowing workers to fetch source populations directly via the QM Credential Broker (`/v1/credentials/broker`) when Core has not pre-compiled extract files, while preserving cryptographic audit integrity and allowing QM, Pi, and simple skills to run freely.
- **Means:** Update skill contracts in `skills-seed/` to opportunistic dual-mode source admission; align worker tasks with short-lived capability tokens; and hash dumped raw files at artifact submission rather than requiring server-side Core ETL compilers (KTD1).
- **Product Authority:** Settles architecture between Phase 3 preflight compiler expectations and Phase 1/2 credential broker reality, adhering to `docs/SPEC.md` ("Free the brain", "Solve at the layer all paths flow through", and zero unnecessary complexity).
- **Stop Conditions:**
  - Producer fails to extract required SuiteQL rows when granted valid `AGENT_CREDENTIAL_TOKEN`.
  - Artifact submission lacks SHA-256 evidence digests or deterministic audit formulas fail.
  - Core code expands with bespoke NetSuite or ERP data connectors.
- **Execution Profile:** Single PR, test-driven implementation.
- **Product Contract Preservation:** Product Contract unchanged.
- **Open Blockers:** None.

---

## Product Contract

### Summary

Finny Producer and general skills will support **Opportunistic Dual-Mode Source Admission**. If QM Core attaches pre-compiled raw file IDs in the task dispatch payload, the worker uses them. If Core omits pre-compiled files, the worker is explicitly authorized and instructed to query NetSuite (or other configured ERPs) directly through QM's authenticated Credential Broker endpoint (`$AGENT_API_URL/v1/credentials/broker`) using its short-lived `AGENT_CREDENTIAL_TOKEN`. Raw query outputs are saved as local immutable files and content-addressed at artifact submission time (`finny artifactReady`), where deterministic audit controls verify mathematical tie-outs.

### Problem Frame

In session `37004c6e-55b7-4fd8-8280-9ff7cfd1d1b9`, Finny Producer aborted immediately after plan approval:

> `AR report blocked before data processing. The approved run is missing the current, broker-signed source extracts for: NetSuite receipts, Native NetSuite AR, SAP legacy AR, MTPL GL control... Core must attach the current-run extraction receipt and immutable source files—or record the precise extraction failure—then restart production.`

This occurred because `skills-seed/sharechat-ar-collection/SKILL.md:66` stated:

> `After approval, QM Core executes the read-only source compiler before Producer dispatch, exhausts every page, writes the query bundle and raw populations to immutable Files, signs the broker extraction... Never give a local script NetSuite credentials or let it perform direct source reads.`

Meanwhile:

1. QM Core does not have an automated SuiteQL or ERP pre-compiler pipeline.
2. QM Core already vends short-lived credential capability tokens to the sandbox (`src/api/routes/credentials.ts:55` and `src/finny/worker-grants.ts`).
3. Pi (`packages/finnyloop-pi/`) and simple skills are designed to operate as lightweight execution runners, but are deadlocked by rigid Core preflight compiler expectations that force Core to become an ERP ingestion system.

### Key Decisions

- **KD1. Opportunistic Dual-Mode Source Contract:** (session-settled: user-directed — chosen over broker-exclusive to preserve compatibility with existing pre-extracted fixtures). If pre-extracted file IDs exist in `task.sources`, the worker reads them directly; otherwise, the worker queries SuiteQL/APIs directly via `/v1/credentials/broker`. `Governs R1, R2`.
- **KD2. Post-Hoc Extraction Hashing at Artifact Ready:** Rather than requiring server-side Core ETL to pre-sign extractions, the worker saves raw query payloads to immutable disk files and submits their digests in `finny(action="artifactReady")`. Immutability and auditability are verified against the concrete files. `Governs R3`.
- **KD3. Thin Core Governance (Zero ERP Couplings in Core):** Core manages plan cards, human approval, scoped credential tokens, and deterministic formula audit checks. Core does NOT implement SuiteQL pagination or ERP drivers. `Governs R4`.
- **KD4. Universal Skill & Pi Execution Contract:** Any simple skill or Pi worker receives inputs and capability tokens, writes output files, and reports completion without requiring custom financial compiler states. `Governs R5`.

### Requirements

#### Skill Specifications (`skills-seed/`)

- **R1. Opportunistic Source Reading:** Update `skills-seed/sharechat-ar-collection/SKILL.md` (and any related seed skills) to relax the preflight compiler gate. The prompt must instruct the model:
  - If source files are pre-attached in the task payload, consume them.
  - If source files are not pre-attached, execute SuiteQL queries via `POST $AGENT_API_URL/v1/credentials/broker` using `AGENT_CREDENTIAL_TOKEN` with authorization header `Bearer $AGENT_CREDENTIAL_TOKEN`.
- **R2. Saved-Search and 2-Minute Guardrails Preserved:** Direct worker queries must strictly honor the 2-minute cutoff, avoid recursive saved search pagination loops, and fail fast if required schemas or fields are missing.

#### Audit & Provenance (`src/finny/` & `packages/finnyloop-pi/`)

- **R3. Immutable Evidence Artifact Binding:** When the worker finishes extraction and calculations, it writes raw populations to disk and passes their SHA-256 digests in `finny(action="artifactReady", artifactDigest=..., sourceEvidence=[...])`. The deterministic auditor validates formulas and tie-outs against these bound digests.
- **R4. Core Simplicity & Zero-Comment Standard:** Core runtime coordinator (`src/finny/runtime-coordinator.ts`) and task compiler (`src/finny/plan.ts`) continue compiling `FinnyProducerTask` with bound inputs and sources without requiring server-side NetSuite connectors.
- **R5. Pi and Simple Skill Portability:** The Pi harness extension (`packages/finnyloop-pi/extensions/finnyloop.ts`) operates without requiring ERP pre-compiler artifacts, enabling arbitrary tool and agent skills to run freely.

### Key Flows

1. **Job Approval & Dispatch:**
   - Operator approves financial plan card in Slack or Web UI.
   - QM Core mints `AGENT_CREDENTIAL_TOKEN` via `createFinnyWorkerGrants` scoped to the job.
   - QM Core compiles `FinnyProducerTask` and dispatches Producer subagent (or Pi runner).
2. **Extraction & Execution:**
   - Producer inspects `task.sources`. If raw file IDs are present, it reads them.
   - If absent, Producer issues SuiteQL POST queries to `$AGENT_API_URL/v1/credentials/broker` to fetch open invoices, receipts, and GL control balances.
   - Producer writes raw JSON/CSV responses to immutable run files.
3. **Calculation & Artifact Submission:**
   - Producer derives aging buckets, clearing rates, and tie-outs.
   - Producer generates Excel workbook and calls `finny(action="artifactReady", artifactDigest=...)`.
   - QM Auditor executes deterministic tie-out checks and certifies output.

### Scope Boundaries

- **In Scope:**
  - Amending `skills-seed/sharechat-ar-collection/SKILL.md` to establish opportunistic dual-mode source admission and remove the prohibition against broker queries.
  - Verifying `FinnyProducerTask` schema in `src/finny/plan.ts` and token vending in `src/finny/worker-grants.ts`.
  - Ensuring `/v1/credentials/broker` correctly accepts and routes worker requests.
- **Out of Scope (Deferred):**
  - Building a server-side SuiteQL compiler or connector inside QM Core (explicitly rejected as overengineering).
  - Mutating ERP records (broker continues enforcing read-only queries).
  - Altering upstream core orchestrator interfaces.

### Acceptance Examples

1. **Producer Direct Query:** When a job is dispatched with source descriptors but no pre-attached file IDs, Producer subagent executes SuiteQL queries through `/v1/credentials/broker` and proceeds with AR calculations rather than aborting with `missing broker-signed source extracts`.
2. **Pre-compiled File Fallback:** If a future run or fixture provides pre-attached file IDs, Producer consumes the local files directly without making network broker calls.
3. **Deterministic Tie-Out:** An artifact generated via broker extraction passes deterministic auditor crossfooting and aging tie-out checks.

---

## Planning Contract

### Key Technical Decisions

- **KTD1. Prompt-Level Contract Alignment:** (session-settled: user-directed — chosen over core ETL compiler). Update `skills-seed/sharechat-ar-collection/SKILL.md` sections "Prerequisites" and "Publication Gate" to state:
  1. Core passes sources and bound parameters.
  2. If file IDs are included in `task.sources`, the worker reads them directly.
  3. If file IDs are absent, the worker must use its vended `AGENT_CREDENTIAL_TOKEN` to query SuiteQL via `$AGENT_API_URL/v1/credentials/broker`.
  4. Never block merely because Core did not pre-extract the files. `Governs R1, R2`.
- **KTD2. Standardized Extraction Receipt Manifest:** Producer writes raw query dumps to run files (`files/netsuite-invoices.json`, etc.) and attaches their SHA-256 digests in the `artifactReady` payload. Auditor validates tie-outs against these local files. `Governs R3`.
- **KTD3. Zero-Comment Repository Invariant:** Enforce strict zero-comment standard across all edited files in `skills-seed/` and `src/`. `Governs R4`.

### High-Level Technical Design

```mermaid
sequenceDiagram
  autonumber
  actor User as Operator
  participant Core as QM Core
  participant Broker as /v1/credentials/broker
  participant Worker as Finny Producer (Pi/Sandbox)
  participant ERP as NetSuite SuiteQL

  User->>Core: Approve Plan Card
  Core->>Worker: Dispatch FinnyProducerTask + AGENT_CREDENTIAL_TOKEN
  alt Sources pre-compiled (files attached)
    Worker->>Worker: Read local immutable files
  else Sources not pre-compiled (opportunistic)
    Worker->>Broker: POST /v1/credentials/broker (SuiteQL query)
    Broker->>ERP: Execute read-only query
    ERP-->>Broker: Results JSON
    Broker-->>Worker: Results JSON + Audit Log
    Worker->>Worker: Write raw results to run files & compute SHA-256
  end
  Worker->>Worker: Calculate AR aging, clearing rate & generate workbook
  Worker->>Core: finny(action="artifactReady", artifactDigest, sourceEvidence)
  Core->>Core: Deterministic formula tie-outs & certification
  Core-->>User: Certified delivery to Slack / Web UI
```

---

## Implementation Units

### U1. Amend `skills-seed/sharechat-ar-collection/SKILL.md` Source Admission Contract

- **Goal:** Update the skill prompt instructions to authorize opportunistic direct broker queries when pre-compiled files are absent, removing the rule that caused Producer to abort.
- **Requirements:** R1, R2
- **Files:** `skills-seed/sharechat-ar-collection/SKILL.md`
- **Approach:**
  1. In `skills-seed/sharechat-ar-collection/SKILL.md`, locate lines 60-70 ("Prerequisites", item 4) and line 236 ("Golden Loop Publication Gate").
  2. Replace the prohibition against direct source reads with the opportunistic rule:
     - "After approval, if QM Core provides pre-extracted file IDs and digests in `task.sources`, consume those files directly."
     - "If pre-extracted files are omitted, the Producer is explicitly authorized and required to query NetSuite SuiteQL directly via `POST $AGENT_API_URL/v1/credentials/broker` using the vended `AGENT_CREDENTIAL_TOKEN`."
     - "Save raw query outputs to immutable local files, compute their SHA-256 digests, and attach them as source evidence upon completion."
     - Retain the 2-minute time cutoff and prohibition on recursive saved searches.
- **Patterns to follow:** Existing `skills-seed/sharechat-ar-collection/SKILL.md` layout and guardrails.
- **Test scenarios:**
  - Verify skill text contains the opportunistic extraction wording and permits broker calls.
  - Verify zero comments in `SKILL.md`.
- **Verification:** `node --test test/skill-conformance.test.ts` passes.

### U2. Conformance & Regression Verification

- **Goal:** Verify that seed skill changes adhere to skill conformance checks and do not break existing Finny plan admission or integration tests.
- **Requirements:** R3, R4, R5
- **Files:** `test/skill-conformance.test.ts`, `test/finny-integration.test.ts`
- **Approach:**
  1. Run `node --test test/skill-conformance.test.ts` to ensure skill formatting, headings, and metadata meet repo standards.
  2. Run `npm test -- test/finny-integration.test.ts` or relevant unit tests to ensure `FinnyProducerTask` compilation and worker grant generation remain unbroken.
- **Test scenarios:**
  - Skill conformance test passes with zero warnings.
  - Task compiler tests verify that `FinnyProducerTask` with sources descriptor emits valid JSON.
- **Verification:** All targeted tests pass cleanly.

---

## Verification Contract

- **Test Commands:**
  - `node --test test/skill-conformance.test.ts`
  - `npm test -- test/finny-job-admission.test.ts test/finny-integration.test.ts`
  - `npx oxlint --deny-warnings skills-seed/`
- **Quality Gates:**
  - Zero comments in any edited file.
  - Skill conformance passes.

---

## Definition of Done

- `skills-seed/sharechat-ar-collection/SKILL.md` updated with opportunistic dual-mode source admission.
- No blocker on "missing broker-signed source extracts" when Core vends broker tokens without pre-extracted files.
- All affected unit and conformance tests pass.
- No dead-end or temporary files left in the git tree.
