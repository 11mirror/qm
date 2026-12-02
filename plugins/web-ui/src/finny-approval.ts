import type { ApprovalDecision, PendingApproval } from "./core-bridge.ts";

export interface FinnyPlanDetail {
  plan?: {
    title: string;
    summary?: string;
    phases: Array<{ name: string; owner: string; dependencies: string[] }>;
    certification: string;
    deliverable: string;
    destination: string;
    clarifications?: Array<{ question: string; answer: string }>;
  };
  materialClarification?: {
    question: string;
    options: Array<{ id: string; label: string; description?: string }>;
    recommendedOptionId: string;
  };
}

export interface FinnyClarificationChoice {
  label: string;
  recommended: boolean;
  decision: ApprovalDecision;
}

export function parseFinnyPlanDetail(detail?: string): FinnyPlanDetail | null {
  if (!detail) return null;
  try {
    const parsed = JSON.parse(detail) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    const plan = parsed.plan as Record<string, unknown> | undefined;
    const clarification = parsed.materialClarification as Record<string, unknown> | undefined;
    const validPlan = plan && Array.isArray(plan.phases);
    const validClarification =
      clarification &&
      typeof clarification.question === "string" &&
      typeof clarification.recommendedOptionId === "string" &&
      Array.isArray(clarification.options) &&
      clarification.options.every(
        (option) =>
          option &&
          typeof option === "object" &&
          typeof (option as Record<string, unknown>).id === "string" &&
          typeof (option as Record<string, unknown>).label === "string",
      );
    if (validPlan || validClarification) return parsed as FinnyPlanDetail;
  } catch {
    return null;
  }
  return null;
}

export function finnyClarificationChoices(approval: PendingApproval): FinnyClarificationChoice[] {
  if (approval.reason !== "Finny Governance Clarification") return [];
  const clarification = parseFinnyPlanDetail(approval.summaryDetail)?.materialClarification;
  if (!clarification) return [];
  return [
    ...clarification.options.map((option) => ({
      label: option.label,
      recommended: option.id === clarification.recommendedOptionId,
      decision: { requestId: approval.requestId, approved: true, optionId: option.id },
    })),
    { label: "Other", recommended: false, decision: { requestId: approval.requestId, approved: false } },
  ];
}
function finnyPlanCardView(a: PendingApproval, finnyData: FinnyPlanDetail): TemplateResult {
  const { plan, materialClarification } = finnyData;
  return html`
    <div class="finny-plan-card">
      <div class="approval-head">
        <span class="approval-title">${materialClarification?.question ?? plan?.title ?? a.command}</span>
        <span class="approval-reason-badge finny-badge"
          >${materialClarification ? "Finny Clarification" : "Finny Plan Approval"}</span
        >
      </div>
      ${plan?.summary ? html`<div class="finny-plan-summary">${plan.summary}</div>` : nothing}
      ${
          plan?.phases?.length
            ? html`
                <div class="finny-plan-section-title">Phases</div>
                <div class="finny-plan-phases">
                  ${plan.phases.map(
                    (p, idx) => html`
                      <div class="finny-plan-phase">
                        <span class="phase-idx">${idx + 1}</span>
                        <span class="phase-name">${p.name}</span>
                        <span class="phase-owner">${p.owner}</span>
                      </div>
                    `,
                  )}
                </div>
              `
            : nothing
        }
      <div class="finny-plan-details-grid">
        ${plan?.certification ? html`<div class="finny-plan-detail"><strong>Certification:</strong> ${plan.certification}</div>` : nothing}
        ${plan?.deliverable ? html`<div class="finny-plan-detail"><strong>Deliverable:</strong> ${plan.deliverable}</div>` : nothing}
        ${plan?.destination ? html`<div class="finny-plan-detail"><strong>Destination:</strong> ${plan.destination}</div>` : nothing}
      </div>
      ${
          materialClarification
            ? html`
                <div class="finny-clarification-box">
                  <div class="clarification-question">${materialClarification.question}</div>
                  <div class="clarification-options">
                    ${materialClarification.options.map(
                      (opt) => html`
                        <div
                          class="clarification-option ${opt.id === materialClarification.recommendedOptionId ? "recommended" : ""}"
                        >
                          <strong>${opt.label}</strong>
                          ${opt.id === materialClarification.recommendedOptionId ? html`<span class="recommended-tag">Recommended</span>` : nothing}
                          ${opt.description ? html`<p>${opt.description}</p>` : nothing}
                        </div>
                      `,
                    )}
                  </div>
                </div>
              `
            : nothing
        }
    </div>
  `;
}

export function approvalSummaryView(a: PendingApproval, expanded = false): TemplateResult {
  const finnyData = parseFinnyPlanDetail(a.summaryDetail);
  if (finnyData?.plan) return finnyPlanCardView(a, finnyData);
  const summary = firstLine(a.command, 80);
  const truncated = a.command.includes("\n") || a.command.length > 80;
  return html`
    <div class="approval-head">
      <span class="approval-title">Approval needed</span>
      ${a.reason ? html`<span class="approval-reason-badge">${a.reason}</span>` : nothing}
    </div>
    ${a.summary ? html`<div class="approval-summary-line">${a.summary}</div>` : nothing}
    ${a.purpose ? html`<div class="approval-why"><span class="approval-why-label">Why</span>${a.purpose}</div>` : nothing}
    ${
        expanded
          ? html`<code class="approval-cmd approval-cmd-full">${a.command}</code>`
          : html`<code class="approval-summary" ${tip(a.command)}>${summary}</code>`
      }
    ${
        a.matched
          ? html`<div class="approval-match">
              <span class="approval-match-label">Triggered by</span
              ><code class="approval-match-snippet">${a.matched}</code>
            </div>`
          : nothing
      }
    ${
        !expanded && truncated
          ? html`<details class="approval-full">
              <summary>Show full command</summary>
              <code class="approval-cmd">${a.command}</code>
            </details>`
          : nothing
      }
  `;
}
