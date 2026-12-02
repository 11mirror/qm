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

      const prompt = `\n\n## Financial Analysis & Reporting Instructions\nThis turn matches a financial workbook or ledger query intent (${resolvedIntent.intentName ?? "financial"}). You have direct access to NetSuite and ERP data via the Credential Broker ($AGENT_API_URL/v1/credentials/broker) using your vended AGENT_CREDENTIAL_TOKEN.\n\nFormulate the required SuiteQL queries, retrieve the live records via the broker, compute aging, clearing rates, or reconciliations using Python, and generate a clean Excel workbook (.xlsx) for the user. Do not invent blockers or demand pre-extracted source files from Core. If key parameters (e.g. date windows, subsidiary, entity) are missing or ambiguous, clarify them with the user before finalizing the report.`;

      return { prompt };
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
