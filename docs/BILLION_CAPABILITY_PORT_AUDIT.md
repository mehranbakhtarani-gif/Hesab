# Billion Capability Port Audit — Hesab

Date: 2026-12-19
Target branch: `integration/final-main-merge-v2`
Source branch: `billion-stable-2`
Status: implementation audit updated after aging and complete Smart Reorder workspace parity ports.

## Decision and integration method

Do not merge the Billion repository wholesale. Billion and Hesab use different accounting types, status conventions, account structures, inventory models, and persistence boundaries. The integration therefore ports workflows into Hesab-native records and calculations rather than copying Billion data modules or replacing Hesab's domain model.

Existing Hesab demo data is not an acceptance requirement. No production/demo data has been modified to make tests pass.

## Capability matrix

| Billion capability | Current Hesab implementation | Status / remaining work |
|---|---|---|
| Financial statements and ledger reporting | Native trial balance, monthly P&L, cash-flow, ledger and reports workspaces use Hesab's numeric journal lines and account tree. | Implemented baseline. Continue formula parity review for any Billion report not explicitly covered by current tests. |
| Overview / operational KPIs | Overview selectors derive metrics from live Hesab accounts, invoices, cheques, bank, inventory and fixed assets. Purchasing operations are represented through purchase orders. | Implemented; prior audit statement that the dashboard was static is stale and must not be used. |
| Purchase-order lifecycle | Hesab-native purchase orders support draft, approval, ordered, partial/full receipt and cancellation workflows; receipt creates FIFO inventory layers. | Implemented and covered by Playwright receiving tests. |
| Supplier invoices and payables | Purchase invoices remain the canonical payable record. PO-linked supplier invoice reconciliation validates supplier/product/warehouse/received quantities and invoice value; it creates payable once and does not receive stock a second time. | Implemented baseline. Do not introduce a parallel supplier-payables ledger. Detailed allocation/aging parity remains part of the final accounting audit. |
| Purchase returns | Return requires a posted source purchase invoice and consumes only its remaining source FIFO layer/receipt allocations. Journal and inventory effects are atomic; partial payment/refund treatment is tested. | Implemented and covered by unit and browser tests. |
| Sales returns | Return requires source invoice/line and same customer; it restores exact source FIFO costs and tracks cumulative returned quantity. | Implemented; over-return and source-layer lineage are covered by unit and Playwright tests. |
| FIFO inventory costing | Purchase receipts create FIFO layers; sales consume FIFO; returns reverse exact source layers; linked supplier invoice does not double receive. | Implemented baseline; broader warehouse transfer/production parity remains subject to workflow-by-workflow audit. |
| Invoice settlement | Sale, purchase, sales return and purchase return use direction-specific journal builders, cash/bank/cheque treatment, safe amount validation and balance limits. Single, bulk and mixed settlement persist atomically. | Implemented and tested for all four invoice types, including locked-period guards and cheque direction. |
| Invoice void / period controls | Single and bulk void guards prevent reversal after stock/FIFO posting; locked fiscal periods block edits, deletes, date moves, receipts and settlements. | Implemented and covered by unit and Playwright tests. |
| Fixed-asset depreciation reconciliation | Reconciliation compares active asset subledger against all posted control-account GL movements, including opening balances and disposals; it tracks depreciation journal count separately from all posted control lines. | Implemented. Remaining policy decisions: salvage value and partial-month convention. Do not infer either policy or post invented opening-balance adjustments. |
| Aging and maturity | Aging buckets, invoice filters, dashboard risk and enterprise risk derive days overdue from Jalali due dates through the shared `getInvoiceDaysOverdue` helper; outstanding balance still uses `creditAmount`. | Due-date recalculation and Jalali boundary parity implemented in PRs #23 and #24; unit tests, TypeScript, build and Playwright passed. |
| Inventory reorder | Hesab calculates net posted sale/return quantity by SKU and warehouse, 60-day daily velocity, stockout horizon, Billion's 2.2x reorder-point / 45-day target buffer, and critical/reorder/watchlist states. The interactive Smart Reorder panel adds 1.5x/2x/3x/45-day coverage policies, urgency/warehouse/category/product filters, editable per-item proposed quantities, estimated purchase budget, CSV requisition export, tab-separated clipboard copy and an isolated print sheet. Slow-moving status follows Billion's exact rule: zero net sales and stock strictly greater than 3x the reorder point. | Core forecast and interactive workspace implemented in PRs #25, #27 and #29. PR #29 unit tests cover the strict slow-moving threshold; Playwright verifies policy selection, filters, quantity overrides, clipboard content, print rendering and unchanged inventory/FIFO/journals/invoices. Smart Reorder UI parity is complete. Billion does not model supplier lead-time in this engine; do not invent a lead-time input. |
| Offline-first operation | PWA precache/offline shell, local IndexedDB atomic batches, outbox recovery, and conflict resolution preserve pending local work across offline reload/reconnect. | Implemented and tested. Three-device live acceptance is deferred and is not claimed. |
| Cash shift close and operational modules | Cash-shift close is integrated; operational workspaces and dashboard consume Hesab-native records. | Implemented baseline; remaining low-frequency workflows need individual acceptance checks. |

## Important model incompatibilities

- Billion journal records use English posted/draft states, line arrays and amount strings. Hesab uses Persian status labels, numeric debit/credit totals and optional `lineItems`.
- Billion account models and account-prefix assumptions differ from Hesab's `AccountNode` chart of accounts.
- Billion inventory uses `FifoBatch`; Hesab uses inventory items and `FifoCostLayer` records.
- Billion's separate supplier invoice/payable entities cannot be copied as a second payable source because Hesab purchase invoices already own payable balances.
- Any additional port must adapt to Hesab types and pass through the existing atomic storage/sync boundary.

## Verification evidence

Candidate branch includes PR #23 (Jalali aging recalculation), PR #24 (shared due-date helper alignment), PR #25 (Billion reorder intelligence), PR #27 (interactive Smart Reorder workspace), PR #29 (slow-moving parity and requisition copy/print), and this audit update.

- PR #25 integration validation (TypeScript, unit tests and production build) passed: [run 50502336243](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50502336243).
- PR #25 Chromium Playwright browser suite passed: [run 50502336153](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50502336153).
- PR #27 integration validation passed: [run 50503094310](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50503094310).
- PR #27 Chromium Playwright browser suite passed: [run 50503094247](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50503094247).
- PR #29 integration validation passed: [run 50504393833](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50504393833).
- PR #29 Chromium Playwright browser suite passed: [run 50504393825](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50504393825).
- PR #23 and #24 candidate CI/Playwright checks passed before their merges.
- Latest dependency audit passed: [run 50499348475](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50499348475). The prior exact post-lockfile candidate validation also passed in runs 50497641377, 50497641373 and 50497641387.
- Latest known PWA Preview build and GitHub Pages deployment succeeded: [run 50499647414](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50499647414).
- Public deployed-PWA acceptance after the 2026-12-19 preview deployment passed 11/11 tests, including true offline reload and core FIFO/purchasing/sales workflows: [run 50500895352](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50500895352). This was a manual workflow dispatch; the `main` workflow also has a `workflow_run` trigger for successful PWA Preview deployments, but the automatic trigger itself still needs an observed post-deployment run.

## Remaining acceptance gates

1. Observe the automatic deployed-PWA acceptance trigger after a future successful PWA Preview deployment; the latest public deployment has already passed the manual 11/11 Playwright suite.
2. Resolve demo fixed-asset opening-balance fixtures only from source documents or reset disposable demo data; never create a balancing adjustment from assumption.
3. Obtain owner-approved salvage-value and partial-month depreciation conventions before changing those accounting policies.
4. Perform real three-device acceptance only after explicit authorization.
5. Continue performance optimization. The last measured main application chunk was 691.50 kB (199.99 kB gzip), above Vite's 500 kB advisory threshold; this is a performance warning, not a build failure.

## Release safety

- Candidate integration branch: `integration/final-main-merge-v2`.
- PR #15 remains Draft and unmerged.
- `main` remains unchanged by the integration work.
- No merge to `main` is authorized by this audit.
