---
name: sharechat-ar-collection
description: "Build and diagnose evidence-controlled ShareChat accounts-receivable reports, weekly collections, receipt windows, debtor aging, overdue follow-up, and native NetSuite versus migrated SAP reconciliation."
requiredCapabilities: []
---

# ShareChat AR Collection Skill

Build receipt-window and outstanding-receivables reports from current-run evidence.
This skill owns the accounting population and reconciliation rules. A separate MIS
or spreadsheet skill may improve presentation, but it must not redefine the population.

## When to Use

Use this skill for:

- receipts for an explicit date window;
- open receivables as of an explicit cutoff;
- AR aging, customer or vertical summaries;
- native NetSuite and migrated SAP trade-debtor reconciliation;
- weekly collection workbooks and their independent audit handoff;
- investigation of empty receipt windows, subledger-to-GL gaps, SAP orphan populations, unapplied cash, credit offsets, and stale report artifacts;
- leadership views of overdue exposure by customer segment, business vertical, government status, and collection owner when those dimensions have authoritative mappings.

Do not use it for AP, unbilled revenue, or GL-only balances without invoice-level
support. Route those intents to the applicable finance skill selected by the skill
resolver.

## Source-of-Truth Hierarchy

The report population is defined only by current-run evidence. Never make a row count,
invoice count, or monetary amount pass by comparing it with a fixed expected baseline.
Historical examples, earlier reports, chat messages, memories, and prior workbooks are
context—not accounting evidence for the current run.

Authority is population-specific rather than a universal ranking:

1. Use the current query-bound NetSuite extract for populations represented in NetSuite, with source timestamp, query digest, result digest, and row-count attestation.
2. Use a current QM-accepted and digest-bound SAP artifact for migrated populations not fully represented in NetSuite. Its schema, signature or approval receipt, entity, and cutoff must be verified before use.
3. Use a current finance-approved GL or trial-balance artifact as the control for the requested entity, accounts, currency, book, and cutoff. A control does not replace subledger detail, and subledger detail does not replace the control.
4. Use prior files only for non-financial manual annotations such as owner, follow-up status, and remarks. Never carry forward amounts, dates, clearing status, or population membership from them.

If a required current-run source or signature is absent, publish no combined total and
no workbook. State the missing control precisely. Do not substitute a cached export,
mutable tracker, remembered number, or manually pasted add-back.

## Performance, Time Cutoff & Saved-Search Guardrails

Speed and accuracy are primary optimization targets. Deep pagination loops burn turn budgets and cause unacceptable latency.

1. **Forbid Saved Search Pagination for Transaction / GL Populations:**
   Do NOT call `/services/rest/query/v1/savedsearch/...` for deep transaction, journal, or GL populations. Use saved searches ONLY when the user explicitly asks for a named saved search by ID or title.
2. **Fast Failure & Gap Reporting:**
   If required fields, tables, or control figures cannot be found using standard discovery or SuiteQL, do NOT guess offsets, perform binary search pagination, or loop through hundreds of search IDs. Stop immediately, report the exact missing relation or field back to the parent coordinator, and disclose the gap so operators can resolve it.
3. **Strict Time Cutoff:**
   Data gathering and extraction MUST conclude within 2 minutes. If evidence extraction exceeds this window or hits recurring 404/403/timeout responses from NetSuite, halt exploration, report the exact blocking query/error, and request operator assistance.

## Prerequisites

Before writing a query or reporting a number:

1. Use the accepted QM request, routing, and source-plan evidence. Do not rerun routing
   or replace an approved population or scope.
2. Author the SOP with the exact governed input IDs `receipt_start`, `receipt_end`, `cutoff`, `entity`, and `currency`. Use ISO `YYYY-MM-DD` dates. These inputs bind the immutable compiler before approval; aliases and prose-only dates do not satisfy source admission.
3. Let QM compile the registered, pinned generator from the durable human-approved source plan.
4. Source Admission: If QM Core attaches pre-compiled raw population file IDs and digests in `task.sources`, the Producer consumes those files directly. If pre-compiled files are omitted, the Producer is explicitly authorized and required to query NetSuite SuiteQL directly via `POST $AGENT_API_URL/v1/credentials/broker` using the vended `AGENT_CREDENTIAL_TOKEN` (header `Authorization: Bearer $AGENT_CREDENTIAL_TOKEN`). Save raw query responses to immutable local run files, calculate their SHA-256 digests, and attach them as source evidence upon completion. Never block a run merely because Core did not pre-extract files.
5. Derive calculations only from the source evidence (whether pre-compiled files or broker-queried raw files) and the accepted source plan. Preserve the query bundle, raw artifacts, and digests as input evidence. Do not copy source rows into a new model-authored source artifact or substitute a prior export.
6. Stop after the governed calculation and review stages complete. If a stage returns a block, report its missing control, verified populations, and unblock instruction without estimating, substituting a prior workbook, or repeatedly rerunning the same evidence.
7. Record the requested entity, receipt start, receipt end, outstanding cutoff,
   timezone, currency, and controlling GL accounts. Ask only for values that cannot be
   resolved from the request, resolver, or authoritative memory.

## Population Contract

### Trade-debtor scope

- Invoice-backed trade AR is restricted to posted accounting lines on the receivable accounts in the accepted, versioned source-plan/config artifact for the requested entity, book, and cutoff.
- Treat every excluded account, invoice family, entity, and transaction type as governed configuration. Record each exclusion and reason in the row manifest. Block when the applicable configuration artifact is missing, stale, or does not cover the requested scope.
- A current source row, not an invoice-number prefix or date heuristic, determines
  whether the row is native NetSuite or migrated SAP.
- Deduplicate by normalized finance reference plus source transaction identity. Never
  add the SAP classification list to the invoice population when those invoices already
  exist in the open-invoice detail.

### Native NetSuite invoices

- Start from `CustInvc` transactions with posted accounting lines on the scoped GLs.
- Include only invoices whose document date is on or before the requested cutoff.
- For a current-date cutoff, use the live open balance only when its transaction and
  application population is complete and attested.
- For a historical as-of cutoff, reconstruct the invoice balance from dated source
  movements. Include invoices later closed if they were open at the cutoff. Exclude
  invoices created after the cutoff.
- Payment, credit, reversal, and write-off movements affect the balance only when their
  effective transaction date is on or before the cutoff. Do not infer historical
  outstanding from today's status alone.

### Migrated SAP invoices

The approved source-plan/config artifact defines every migrated-population leg, discriminator, cutover boundary, and canonical field for the requested entity and cutoff. Treat date boundaries, record types, and field IDs as versioned configuration rather than timeless rules. Block when current evidence cannot validate that configuration against the source metadata and population.

Use the posted transaction-accounting line as the INR monetary evidence. Clearing flags
are diagnostic only because the migrated population does not populate them reliably.
Determine outstanding at the cutoff from dated, validated settlement transactions.
A source application link is a candidate relationship, not proof by itself: validate settlement type, effective date, entity, invoice identity, currency, sign, and amount before relief. Prefer source-provided base-accounting amounts. Reconstruct a base amount from a booked rate only when the approved accounting policy and source evidence establish that rate for the movement; isolate FX differences rather than folding them into settlement. Never subtract a foreign amount directly from a base-currency accounting line or treat an FX reclassification as invoice settlement.

For the Journal leg, the canonical SAP reference and document date remain mandatory for
published rows. For the unmarked `CustInvc` leg, preserve its invoice number and document
date with an explicit cutover-classification disclosure. When current source data cannot
prove settlement state or booked-rate conversion, block the combined report and record
the field gap.

## Exact Date and Sign Rules

### Inclusive receipt window

The inclusive receipt window is:

```text
receipt_start_date <= source transaction date <= receipt_end_date
```

- Apply the bounds in the source query and validate every returned row again before
  publication.
- A row outside either boundary is excluded and logged; an upstream result that ignores
  the predicates fails the run.
- NetSuite-posted receipts are `CustPymt` transactions. Link allocations to invoices
  through `NextTransactionLineLink` with `linktype = 'Payment'`; never attach the same
  UTR to all invoices of a customer.
- Report cash receipts as positive values. Preserve the signed debtor-ledger amount in a
  separate source-sign field when useful for audit.
- If a current authoritative bank or treasury source is available, include unposted
  direct-bank and international receipts only as separately labelled populations. They
  must have immutable source identities and dates inside the same window. Never relabel
  them as NetSuite-posted receipts.
- Deduplicate payment accounting lines by source transaction ID and distinguish gross
  bank cash, allocated invoice amount, and unallocated amount.

### Outstanding cutoff

The historical as-of stock is the balance at the close of the requested cutoff date in
the stated timezone. It includes eligible invoices issued by then, less only eligible
movements effective by then. Later settlements are excluded from the cutoff balance and
retained in the replay manifest as post-cutoff movements.

Flow and stock must remain separate:

- receipts and newly issued invoices use the requested movement window;
- outstanding receivables use the cumulative cutoff;
- earlier invoices are valid in stock and must not be described as newly issued.

## Query and Retrieval Procedure

1. Reuse the accepted routing and source-plan artifacts; their resolved fields and
   populations are the retrieval contract. Do not rerun preflight after approval.
2. QM Core executes the pinned compiler and complete query batch before Producer dispatch.
3. The compiler covers receipts, native invoices, applications and credits, and both SAP
   populations. No model-authored SQL or alternate source can replace this batch.
4. Verify that every expected population and page is present in the broker-attested
   evidence. Stop on a missing population or incomplete source response.
5. Validate every source envelope, completeness marker, returned date, unique identity,
   and query/result digest before calculations.
6. Normalize dates, currency, reference keys, and signs without overwriting raw source
   values.
7. Build an inclusion/exclusion manifest for every candidate invoice and receipt.
8. Reconcile and audit before formatting the workbook.

## Reconciliation Controls

The run must calculate its expected controls from the signed current-run sources, never
from values written in this skill.

Require all applicable controls to be zero-difference within a control- and currency-specific tolerance approved before the result is known. INR 0.02 is acceptable only when the approved rounding policy explicitly assigns it to that control:

- detailed receipt rows to each source subtotal;
- allocated plus unallocated cash to gross source cash;
- native invoice detail to native AR subtotal;
- SAP invoice detail to SAP AR subtotal;
- native AR plus SAP AR to combined trade AR;
- combined trade AR by GL to the current signed GL or trial-balance control;
- workbook tables to the audited calculation dataset;
- unique published IDs to manifest inclusions, with duplicates disclosed separately.

If a control is non-zero, do not publish. Return the control name, difference, affected
row identities, and source attestations needed to resolve it.

## Workbook Contract

Create a workbook only after the population contract passes. Use typed numeric cells and
typed dates so filters, pivots, and sorting behave correctly.

Required sheets:

1. `Summary` — reporting window, cutoff, source identities, receipt categories, native
   AR, SAP AR, combined AR, and reconciliation status.
2. `Receipts` — one row per source receipt with posted/direct/international category,
   gross cash, allocated amount, unallocated amount, UTR, source ID, and linked invoices.
3. `Open Invoices` — native `CustInvc` rows only, with customer, document/due dates,
   original amount, outstanding at cutoff, DPD, aging bucket, GL, and source identity.
4. `SAP Legacy Invoices` — migrated SAP rows only, with canonical reference, original SAP
   document date, customer, open amount, clearing evidence, DPD, and aging bucket.
5. `Reconciliation` — every control, left value, right value, difference, and source
   digest.
6. `Field Gaps` — missing fields, blocked calculations, and explicitly unavailable manual
   dimensions.

Manual collection annotations may be joined by invoice reference into dedicated columns,
but must be visually distinguished and must not change source-backed accounting values.
Preserve an annotation only when it has a stable invoice or customer key, author, and
update timestamp. A refreshed source row may not erase a non-empty verified annotation
with a blank value. Customer-level defaults may fill a missing invoice-level owner, but
the workbook must label the value as inherited rather than source-reported.

## Management Analysis

Add management cuts only after the accounting population and controls pass:

- Show current, 1–15 DPD, and over-15 DPD exposure; over 15 DPD is the operational
  follow-up threshold, not a change to the accounting aging buckets.
- Break down exposure by customer segment, business vertical, government status, and
  collection owner only when the mappings are current and source-backed. Put unmapped
  amounts in an explicit `Unassigned` bucket rather than dropping them.
- Calculate clearing rate as receipts during the period divided by opening overdue
  exposure for the same population. Do not divide by closing exposure or mix population
  definitions between numerator and denominator.
- Keep government receivables distinct from commercial debtors. Recommend administrative
  escalation for government balances; do not automatically apply commercial credit-hold
  language.
- Treat credit-hold, legal-recovery, provision, or write-off labels as recommendations
  requiring the applicable human policy owner. Age alone is not approval.
- Compare week-over-week movements only when both snapshots use the same cutoff, currency,
  population, and classification rules. Otherwise state that the comparison is unavailable.

## Golden Loop Publication Gate

QM Core admits the source extraction (pre-compiled or broker-queried) and binds the source-plan and evidence-receipt digests into one atomic audit attempt. That attempt evaluates the approved source, calculation, reconciliation, workbook, and delivery controls as one coherent result.

When every deterministic control passes, certify and deliver without an Auditor model call. When a deterministic control blocks, return only the failed control evidence to the same Producer for targeted rework, then create one new atomic attempt for the revised artifact. Use an Auditor model only for a judgment question explicitly allowed by the approved control policy; never dispatch one to repeat deterministic checks.

Publish only one certified result and one durable delivery for the accepted artifact. The certified result must bind the immutable workbook, source-plan digest, source-evidence receipt, atomic audit attempt, and delivery destination.

## Pitfalls

- Do not force the output to a remembered total or invoice count.
- Do not add a support/classification list on top of the same invoice population.
- Do not use current `amountremaining` as a historical balance without dated replay.
- Do not use line SAP reference or posting date when canonical header fields are present.
- Do not treat the absence of a native invoice as proof that a legacy item was settled.
- Do not merge bank credits, posted receipts, and allocations into one unexplained total.
- Do not publish text-formatted money or dates in Excel.
- Do not let a presentation skill override this accounting contract.
- Do not run a single-day window for a weekly receipt request unless the user explicitly
  asks for that day. Resolve the intended reporting cadence before execution.
- Do not repair a subledger-to-GL difference with a remembered or hard-coded reconciling
  amount. Classify the current residual from current evidence and obtain a new finance ruling.
- Do not treat a zero-row active-period result as evidence that the population is empty;
  verify query completeness and the requested dates, then block if completeness is unproven.
- Do not treat an old download, cached workbook, or similarly named attachment as the
  current report. Confirm the artifact ID and audited digest before diagnosing its contents.
- Do not collapse settled invoices, credit offsets, unapplied cash, source-sync lag,
  unprovable SAP legacy items, and unknown differences into one residual. Report each
  supported category separately and escalate unprovable legacy or unknown items.

## Verification

Before handoff, confirm:

- all current-run evidence and signatures are attached to the run trace;
- every receipt date passes the inclusive bounds;
- every invoice balance is evaluated at the exact cutoff;
- every SAP row uses the canonical reference and original document date;
- all row manifests and zero-difference controls pass;
- the workbook digest matches the audited artifact;
- one atomic Core audit attempt passed every required deterministic control;
- zero Auditor model calls occurred when all deterministic controls passed;
- one certified result and one durable delivery bind the accepted artifact and source evidence.

After successful delivery, retain only reusable schema or rule corrections through QM's approved durable-memory path; never retain current report figures as future expected baselines.
