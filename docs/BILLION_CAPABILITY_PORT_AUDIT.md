# Billion Capability Port Audit — Hesab

Date: 2026-12-19
Target branch: `integration/final-main-merge-v2`
Source branch: `billion-stable-2`
Status: implementation audit updated after the post-lockfile candidate validation.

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
| Aging and maturity | Existing Hesab aging calculations and report visualizations are retained. | Baseline exists. Final parity pass still needs explicit tests for due-date boundaries, partial settlements, canceled invoices and Jalali month transitions. |
| Inventory reorder | Hesab inventory includes reorder points and inventory workspace indicators. | Baseline exists. Lead-time/demand-coverage recommendation parity has not been established; treat as a focused follow-up, not as complete Billion parity. |
| Offline-first operation | PWA precache/offline shell, local IndexedDB atomic batches, outbox recovery, and conflict resolution preserve pending local work across offline reload/reconnect. | Implemented and tested. Three-device live acceptance is deferred and is not claimed. |
| Cash shift close and operational modules | Cash-shift close is integrated; operational workspaces and dashboard consume Hesab-native records. | Implemented baseline; remaining low-frequency workflows need individual acceptance checks. |

## Important model incompatibilities

- Billion journal records use English posted/draft states, line arrays and amount strings. Hesab uses Persian status labels, numeric debit/credit totals and optional `lineItems`.
- Billion account models and account-prefix assumptions differ from Hesab's `AccountNode` chart of accounts.
- Billion inventory uses `FifoBatch`; Hesab uses inventory items and `FifoCostLayer` records.
- Billion's separate supplier invoice/payable entities cannot be copied as a second payable source because Hesab purchase invoices already own payable balances.
- Any additional port must adapt to Hesab types and pass through the existing atomic storage/sync boundary.

## Verification evidence

Latest candidate branch head after lockfile PR #21 merge: `875e3a3ca8a383a01f455d21b98e9d53c81a3d6f`.

- TypeScript, unit tests and production build passed on the exact candidate merge commit: [run 50497641377](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50497641377).
- Chromium Playwright candidate suite: 31/31 passed: [run 50497641373](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50497641373).
- Dependency audit: zero reported vulnerabilities: [run 50497641387](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50497641387).
- Post-lockfile PWA build and GitHub Pages deployment succeeded: [run 50497805481](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50497805481).
- Earlier public deployed-PWA acceptance: 11/11 passed, including true offline reload and core FIFO/purchasing/sales workflows. A fresh manual Playwright run against the latest post-lockfile public deployment is still outstanding.

## Remaining acceptance gates

1. Run the manual deployed-PWA Playwright workflow against the newest public deployment and record its result.
2. Finish the explicit aging/maturity and reorder/lead-time parity tests.
3. Resolve demo fixed-asset opening-balance fixtures only from source documents or reset disposable demo data; never create a balancing adjustment from assumption.
4. Obtain owner-approved salvage-value and partial-month depreciation conventions before changing those accounting policies.
5. Perform real three-device acceptance only after explicit authorization.
6. Continue performance optimization. The latest build's main application chunk is 691.50 kB (199.99 kB gzip), above Vite's 500 kB advisory threshold; this is a performance warning, not a build failure.

## Release safety

- Candidate integration branch: `integration/final-main-merge-v2`.
- PR #15 remains Draft and unmerged.
- `main` remains unchanged by the integration work.
- No merge to `main` is authorized by this audit.
