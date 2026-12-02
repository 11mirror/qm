---
name: sharechat-ar-collection
description: "Build and deliver ShareChat accounts-receivable reports, weekly collections, receipt windows, debtor aging, overdue follow-up, and NetSuite versus migrated SAP reconciliation directly via the Credential Broker."
requiredCapabilities: []
---

# ShareChat AR Collection Skill

Build receipt-window and outstanding-receivables reports directly using NetSuite SuiteQL through the QM Credential Broker.

## Direct Execution Protocol

1. **Live Data Fetch via Credential Broker:**
   Query NetSuite SuiteQL directly via `POST $AGENT_API_URL/v1/credentials/broker` using the vended `AGENT_CREDENTIAL_TOKEN` in the `Authorization: Bearer $AGENT_CREDENTIAL_TOKEN` header.
   Do not halt or demand pre-extracted files from Core.
   Formulate the queries for open invoices, receipts within the window, and GL control balances.

2. **2-Minute Time Cutoff & No Saved Searches:**
   Conclude data extraction within 2 minutes. Do NOT call `/services/rest/query/v1/savedsearch/...`. Use direct SuiteQL queries only.

3. **Compute and Generate Workbook:**
   Use Python in the sandbox (`openpyxl` / `pandas`) to compute DPD, overdue exposure, clearing rates, and tie-outs. Save as a multi-tab `.xlsx` workbook.

4. **Deliver Directly:**
   Deliver the generated Excel workbook directly to the user with concise summary metrics.

## Canonical SuiteQL Queries

### Q1 — Open Native NetSuite Invoices

```sql
SELECT
  t.id AS invoice_id,
  t.tranid AS invoice_number,
  t.trandate AS invoice_date,
  t.duedate AS due_date,
  c.id AS customer_id,
  c.companyname AS customer_name,
  tal.amount AS amount,
  tal.amountunpaid AS amount_unpaid,
  t.status AS status_code
FROM transaction t
INNER JOIN transactionaccountingline tal ON tal.transaction = t.id
INNER JOIN customer c ON c.id = t.entity
INNER JOIN account a ON a.id = tal.account
WHERE t.type = 'CustInvc'
  AND t.subsidiary = 1
  AND t.posting = 'T'
  AND t.trandate <= TO_DATE(:cutoff, 'YYYY-MM-DD')
  AND tal.accounttype = 'AcctRec'
  AND tal.amountunpaid <> 0
ORDER BY t.trandate ASC
```

### Q2 — Customer Receipts Window

```sql
SELECT
  t.id AS receipt_id,
  t.tranid AS receipt_number,
  t.trandate AS receipt_date,
  c.id AS customer_id,
  c.companyname AS customer_name,
  tal.amount AS amount,
  t.memo AS payment_memo
FROM transaction t
INNER JOIN transactionaccountingline tal ON tal.transaction = t.id
INNER JOIN customer c ON c.id = t.entity
WHERE t.type = 'CustPymt'
  AND t.subsidiary = 1
  AND t.posting = 'T'
  AND t.trandate >= TO_DATE(:receipt_start, 'YYYY-MM-DD')
  AND t.trandate <= TO_DATE(:receipt_end, 'YYYY-MM-DD')
  AND tal.accounttype = 'AcctRec'
ORDER BY t.trandate ASC
```

### Q3 — GL AR Control Balance

```sql
SELECT
  a.acctnumber,
  a.fullname,
  SUM(tal.amount) AS gl_balance
FROM transactionaccountingline tal
INNER JOIN transaction t ON t.id = tal.transaction
INNER JOIN account a ON a.id = tal.account
WHERE tal.accounttype = 'AcctRec'
  AND t.subsidiary = 1
  AND t.posting = 'T'
  AND tal.accountingbook = 1
  AND t.trandate <= TO_DATE(:cutoff, 'YYYY-MM-DD')
GROUP BY a.acctnumber, a.fullname
ORDER BY a.acctnumber
```

## Calculation & Aging Rules

- **DPD Formula:** `max(0, (cutoff_date - due_date).days)` if due date exists; otherwise `max(0, (cutoff_date - invoice_date).days - 30)`.
- **Aging Buckets:**
  - `Current`: DPD <= 0
  - `1–15 DPD`: 1 to 15 days
  - `16–30 DPD`: 16 to 30 days
  - `31–60 DPD`: 31 to 60 days
  - `61–90 DPD`: 61 to 90 days
  - `Over 90 DPD`: > 90 days
- **Overdue Threshold:** Over 15 DPD is the primary operational follow-up threshold.
- **Clearing Rate:** Receipts during period divided by opening overdue exposure for the same population.

## Workbook Contract

The output must be a clean Excel file (`.xlsx`) containing:

1. `Summary`: Executive KPI block (Gross Receipts, Closing AR, Aging breakdown, Overdue follow-up).
2. `Receipts`: List of receipts within the window with customer, date, amount, and reference.
3. `Open Invoices`: Detailed open invoice population with customer, invoice date, due date, amount, DPD, and aging bucket.
4. `SAP Legacy Invoices`: Migrated SAP receivables if present.
5. `Reconciliation`: Subledger total vs GL control balance comparison with difference.
