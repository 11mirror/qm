import type { OrchestratorExtension } from "../core/orchestrator/extension.ts";
import type { FinnyToolServiceFactory } from "./integration.ts";
import type { FinnyApprovalBridge } from "../slack/finny-approvals.ts";
import { finnySlackAuthority } from "./integration.ts";
import { createFinanceResolverIndex, isFinancialQuery } from "./resolver/resolver-index.ts";
import { decideFinnyWebApproval } from "./web-approval.ts";

export function createFinnyOrchestratorExtension(opts: {
  finnyTools?: FinnyToolServiceFactory;
  finnyApprovals?: FinnyApprovalBridge;
}): OrchestratorExtension {
  const { finnyTools, finnyApprovals } = opts;
  return {
    name: "finny",
    async turnPromptHook({ input, threadRef, oneShot }) {
      if (!finnyTools || threadRef.includes("subagent")) return undefined;
      const resolver = createFinanceResolverIndex();
      let resolvedIntent = resolver.resolve(input.text);
      if (!resolvedIntent.matched && oneShot) {
        resolvedIntent =
          (await resolver.resolveAsync?.(input.text, (sys, prompt) => oneShot(sys, prompt))) ?? resolvedIntent;
      }
      const isFinanceTurn =
        resolvedIntent.matched ||
        isFinancialQuery(input.text) ||
        input.text.includes('name="Finny Auditor"') ||
        input.text.includes('name="Finny Producer"') ||
        input.text.includes("Finny");

      if (!isFinanceTurn) return undefined;

      const prompt = `\n\n## Mandatory FinnyLoop Governance Harness\nThis turn matches a financial workbook/reconciliation intent (${resolvedIntent.intentName ?? "financial"}). All financial calculations, ledger queries, and Excel workbook production MUST flow through the FinnyLoop governance lifecycle. Do NOT execute domain skills directly or attach unverified workbooks. You must first call finny(action="create_plan", ...) to present the plan for human approval via interactive approval cards (in this chat or via Slack).\n\n### Plan Presentation & SOP Requirements\nThe plan MUST represent an explicit, step-by-step Standard Operating Procedure (SOP) with accounting logic and data source fields:\n1. Specify the exact systems, tables, and fields used (e.g. NetSuite transaction lines, SuiteQL joins, bank statements).\n2. Detail the exact mathematical formulas, variance tolerances (e.g., $0.00 / 0.005 threshold), and control checks (summary.crossfoot, balance validations).\n3. State the required output format, sheet tabs, and certified summary metrics.\n4. If information is missing or ambiguous, you MUST include a material clarification with specific options and mark a recommended option rather than assuming financial numbers.\n\nOnce approved, execution will run deterministically through the spreadsheet calculation engine and two-stage audit (deterministic Core audit + Auditor judgment) before certified delivery.`;

      return { prompt, delegateWork: true };
    },

    async turnToolsHook({ input, session, actor, conversation, scopeId, external, guestAudience }) {
      if (!finnyTools || !input.runId) return undefined;
      const finnyAuth = finnySlackAuthority(
        input.surface,
        input.deliveryTarget,
        external || guestAudience,
        input.origin.kind === "human" ? input.origin.messageTs : undefined,
        session.id,
      );
      if (!finnyAuth) return undefined;
      const finny = await finnyTools.forTurn({
        actor,
        scopeId,
        sessionId: session.id,
        runId: input.runId,
        originThreadRef: finnyAuth.originThreadRef,
        destination: finnyAuth.destination,
        parent: !session.parentSessionId,
        parentBinding: {
          schema: "finny-parent-binding.v1",
          sessionId: session.id,
          runId: input.runId,
          scopeId,
          context: { actor, conversation, surface: input.surface ?? "slack" },
        },
      });
      return { finny };
    },

    async approvalResolutionHook({ record, approval, actor, session, surface }) {
      if (!finnyApprovals) return undefined;
      const resolution = await decideFinnyWebApproval({
        bridge: finnyApprovals,
        reason: record.reason,
        approvalKey: record.approvalKey,
        approved: approval.approved,
        ...(approval.optionId ? { optionId: approval.optionId } : {}),
        actor: { externalId: actor.id, ...(actor.displayName ? { displayName: actor.displayName } : {}) },
        surface,
      });
      if (!resolution) return undefined;
      if (resolution.kind === "clarification" && !resolution.next) {
        return {
          kind: "handled",
          status: "ok",
          sessionId: session.id,
          reply: resolution.reply,
        };
      }
      return undefined;
    },
  };
}
