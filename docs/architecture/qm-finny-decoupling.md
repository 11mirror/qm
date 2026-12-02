# QM Architecture & Custom Code Decoupling Guide

## Overview

This repository is a downstream source fork of [`yc-software/qm`](https://github.com/yc-software/qm) maintained by `11mirror/qm`. It incorporates financial workbook automation, Standard Operating Procedure (SOP) governance, and NetSuite accounting reconciliations under the **Finny Golden Loop**.

To allow seamless upgrades from upstream QM without recurring merge conflicts, all custom business logic is decoupled from core QM using the **Plugin and Extension Architecture**.

---

## 1. Upstream Sync Strategy

- **Remote Setup:**
  - `origin`: `https://github.com/11mirror/qm.git` (Downstream production fork)
  - `upstream`: `https://github.com/yc-software/qm.git` (Upstream open-source core)
- **Merge Invariant:**
  - Always sync via `git merge upstream/main` using merge commits (`--merge`).
  - **NEVER** rebase or squash downstream history. Squashing destroys upstream ancestry and forces subsequent syncs to revisit resolved conflicts.
- **Database Migrations:**
  - Upstream QM stores database schema in `db/schema.sql` and `db/migrations/` (managed via `applyPgMigrations`).
  - Custom plugin migrations register dynamically via `createPgPool(connectionString, [ ...definitions ])` without altering `db/schema.sql`.

---

## 2. Finny Golden Loop: Lifecycle & Flow

Financial calculations, ledger queries, and Excel generation cannot be run arbitrarily by an LLM in a single unconstrained turn. The Finny Golden Loop enforces deterministic governance across five stages:

```mermaid
flowchart TD
    UserQuery[User Financial Query in Slack or Web] --> ExtensionHook[OrchestratorExtension Hook\nturnPromptHook in plugins/finny]
    ExtensionHook --> SystemPrompt[Inject Finny Governance System Prompt\nSuppress raw tool execution]
    SystemPrompt --> PlanCreation[Agent Calls finny_create_plan\nSOP & Bound Values]
    PlanCreation --> InteractiveCard[Project Interactive Approval Card\nSlack Block Kit / Web UI Generative Card]
    InteractiveCard --> UserDecision{User Action\nApprove / Clarify / Reject}
    UserDecision -- Clarify / Amend --> ClarificationLoop[Admission of durable slots / contradiction check]
    ClarificationLoop --> InteractiveCard
    UserDecision -- Approve --> WorkerExec[Deterministic Spreadsheet Worker\nPython / HTTP Calculation Engine]
    WorkerExec --> CoreAudit[Stage 1: Deterministic Core Audit\nHard checks on variance & crossfoot]
    CoreAudit --> AuditorLLM[Stage 2: Auditor LLM Judgment\nQualitative compliance evaluation]
    AuditorLLM --> CertifiedDelivery[Certified Delivery & Receipt\nSigned /v1/finny/results/:id]
    CertifiedDelivery --> UserReceipt[Downloadable Excel + Immutable Audit JSON]
```

### Core Stages

1. **Intent Gating:**
   - Evaluated dynamically via `createFinanceResolverIndex` and `isFinancialQuery`.
   - Injects mandatory system prompt forcing the agent into SOP creation.
2. **SOP Planning & Job Book:**
   - Validates accounting schema (`src/finny/sop-schema.ts`).
   - Persists durable request decomposition, questions, and readiness in `finny_planning_jobs` table.
3. **Interactive Approval:**
   - Renders interactive Block Kit cards in Slack and Lit components in Web UI.
   - Handles material clarifications, slot admissions, and contradiction reopening without clearing session state.
4. **Deterministic Spreadsheet Worker:**
   - Evaluates Excel formulas and cell formatting deterministically through HTTP/Python spreadsheet engine (`deterministic-spreadsheet-worker.ts`).
5. **Two-Stage Audit & Certified Delivery:**
   - Deterministic Core Audit checks mathematical crossfoot, zero variance, and control totals.
   - Auditor LLM validates business objectives.
   - Produces immutable signed receipts at `/v1/finny/results/:id`.

---

## 3. Decoupling Pattern: `OrchestratorExtension`

Core QM (`src/core/orchestrator.ts`) contains **zero** hardcoded references to Finny. All lifecycle behavior attaches via `OrchestratorExtension` (`src/core/orchestrator/extension.ts`):

```typescript
export interface OrchestratorExtension {
  name: string;
  turnPromptHook?: (ctx: {
    input: OrchestratorInput;
    threadRef: string;
    oneShot?: (system: string, prompt: string) => Promise<string | undefined>;
  }) => Promise<{ prompt?: string; delegateWork?: boolean } | undefined>;

  turnToolsHook?: (ctx: {
    input: OrchestratorInput;
    session: Session;
    actor: Principal;
    conversation: Conversation;
    scopeId: string;
    external: boolean;
    guestAudience: boolean;
  }) => Promise<Partial<ToolContextDeps> | undefined>;

  approvalResolutionHook?: (ctx: {
    record: PendingApprovalRecord;
    approval: { requestId: string; approved: boolean; scope?: string; optionId?: string };
    actor: Principal;
    session: { id: string };
    surface?: string;
  }) => Promise<{ kind: "handled"; status: "ok"; sessionId: string; reply?: string } | undefined>;
}
```

### Wiring Seam (`src/wiring.ts`)

The orchestrator receives registered extensions during application boot:

```typescript
const orchestratorExtensions = [
  ...(config.finny ? [createFinnyOrchestratorExtension({ finnyTools, finnyApprovals })] : []),
];

const orchestratorDeps: OrchestratorDeps = {
  ...
  extensions: orchestratorExtensions,
};
```

---

## 4. Custom Code Inventory & Package Map

| Subsystem / Path                      | Module Responsibility                                              | Decoupled Location       |
| ------------------------------------- | ------------------------------------------------------------------ | ------------------------ |
| `plugins/finny/`                      | Standalone plugin package exposing Finny governance and tools      | `@qm/plugin-finny`       |
| `src/finny/`                          | Core Finny domain engine, stores, workers, audits, and deliveries  | Standalone domain module |
| `src/core/orchestrator/extension.ts`  | Clean extension seam for dynamic turn prompt & tool injection      | Core orchestration hook  |
| `plugins/chassis/src/netsuite-tba.ts` | NetSuite Token-Based Authentication credential signing & injection | Shared plugin chassis    |
| `deploy/stacks/sharechat/`            | Private deployment configuration and contract v1 conformance tests | Private deployment layer |
| `packages/finnyloop-pi/`              | Extension integration for Pi coding agent runtime                  | Standalone Pi extension  |

---

## 5. Verification Commands

To validate the codebase after pulling updates or making changes:

```bash
# 1. Typecheck all workspaces and packages
npm run typecheck

# 2. Run linter on changed files
npx eslint <paths>

# 3. Run complete Finny governance and card verification tests
node --test test/finny-*.test.ts test/slack-finny-*.test.ts plugins/finny/test/*.test.ts

# 4. Verify deployment stack conformance
node --test deploy/stacks/sharechat/test/conformance.test.ts
```
