import type { OrchestratorInput } from "./types.ts";
import type { ToolContextDeps } from "../../tools/primitives.ts";
import type { PendingApprovalRecord, Principal, Conversation, Session } from "../../types.ts";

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
  }) => Promise<
    | {
        kind: "handled";
        status: "ok";
        sessionId: string;
        reply?: string;
        next?: {
          approvalId: string;
          command: string;
          reason?: string;
          summary?: string;
          summaryDetail?: string;
          grantModes?: { once?: boolean; session?: boolean; always?: boolean };
        };
      }
    | undefined
  >;
}
