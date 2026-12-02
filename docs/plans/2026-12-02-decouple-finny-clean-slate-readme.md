# Clean Slate Decoupling: QM + Pi + Direct Skills

This branch decouples the multi-agent FinnyLoop governance bureaucracy, artificial S1–S8 / C1–C8 compiler constraints, and mandatory turn delegation. It restores QM's native architecture:

$$\text{User Query} \longrightarrow \text{QM Native Pi Agent} + \text{Skills} + \text{Credential Broker} \longrightarrow \text{Direct Output (.xlsx)}$$

---

## What Was Done

1. **Unbound Turn Delegation & Governance Prompting (`src/finny/orchestrator-extension.ts`):**
   - Removed `delegateWork: true` from `turnPromptHook`. The turn no longer forces subagent delegation (`Finny Producer` / `Finny Auditor`) or strips inline command tools (`execute`, Python, bash).
   - Replaced bureaucratic prompt injection with clear financial analysis instructions pointing directly to the Credential Broker.

2. **Transformed Domain Skill into an Executable Playbook (`skills-seed/sharechat-ar-collection/SKILL.md`):**
   - Stripped ~260 lines of preflight governance bureaucracy (`S1-S8`, `C1-C8`, cryptographic extraction receipts, and source admission gates).
   - Added canonical SuiteQL query templates for open invoices (`CustInvc`), customer receipts (`CustPymt`), and GL control balances (`AcctRec`).
   - Defined clear 5-tab Excel output structure (`Summary`, `Receipts`, `Open Invoices`, `SAP Legacy Invoices`, `Reconciliation`).

3. **Retained Credential Broker Access:**
   - Kept `/v1/credentials/broker` with OAuth 1.0 TBA signer so sandbox scripts query NetSuite SuiteQL securely via `$AGENT_API_URL/v1/credentials/broker` without exposing raw secrets.

---

## Verification

- `npm run typecheck` passed cleanly.
- `node --test test/skill-conformance.test.ts` passed cleanly.
- `node --test plugins/finny/test/*.test.ts` passed cleanly.
- `npx oxlint --deny-warnings src/finny/orchestrator-extension.ts plugins/finny` passed cleanly.
