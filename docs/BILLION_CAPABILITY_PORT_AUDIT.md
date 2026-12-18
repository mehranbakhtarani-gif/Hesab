# Billion Capability Port Audit — Hesab

Date: 2026-12-18
Target branch: `integration/main-compatible`
Source branch: `integration/billion-capabilities`

## Decision

Do not merge the Billion branch wholesale and do not copy its data modules verbatim. The two branches have materially different domain models and accounting status conventions. Port behavior into Hesab-native types, tests, and persistence boundaries.

Current comparison: branches are diverged; `integration/main-compatible` is 904 commits ahead and 471 behind `integration/billion-capabilities`. This is not a safe basis for a blanket merge.

## Source-to-target capability matrix

| Billion source | Hesab target state | Port decision |
|---|---|---|
| `src/data/financialReports.ts` | Hesab already has `buildTrialBalanceRows`, `computeMonthlyProfitLoss`, `computeCashFlowStatement`, account review and related reporting in `accountingData.ts` / `enterpriseEngines.ts`. Billion helper consumes `JournalEntry.lines` and string amounts; Hesab uses numeric debit/credit and `lineItems`. | Do not copy. Compare formulas and add only missing report semantics with Hesab-native numeric calculations and tests. |
| `src/data/overviewMetrics.ts` | Hesab Overview currently includes several static/demo KPIs and static liquidity series in `OverviewWorkspace.tsx`; it receives live journals and invoices but not inventory. | High-value port: replace static financial KPIs with selectors computed from actual Hesab journals/invoices/inventory. Define which figures are unavailable rather than showing invented values. |
| `src/data/operationalOverview.ts` | No equivalent target module found. Depends on Billion-only purchase orders and supplier invoice records. | Port after native purchasing/payables entities exist; do not infer purchase commitments from sales invoices or stock movements. |
| `src/data/purchaseOrders.ts` | No matching Hesab purchase-order lifecycle module found in target. | Port as a new Hesab-native purchasing domain: draft → approved → ordered → partially received → received/cancelled, with idempotent receiving and stock ledger integration. |
| `src/data/supplierInvoices.ts` | Hesab has purchase invoices in `InvoiceRecord`, but no verified supplier-invoice payment allocation model equivalent to Billion's supplier invoice/payment records. | Reconcile semantics before implementing. Avoid duplicate payable balances between purchase invoices and supplier invoices. Prefer one canonical payable subledger. |
| `src/data/fixedAssetDepreciationReconciliation.ts` | Hesab has `FixedAsset` and asset workspace data, but no matching reconciliation engine identified. | Port the reconciliation algorithm only after defining depreciation policy, period boundaries, disposal/fully-depreciated behavior, and journal posting rules. |
| `src/data/agingBreakdown.ts` | Hesab already exports `computeAgingBreakdown(invoices)` from `accountingData.ts`. | Already covered; compare boundary semantics and tests, do not duplicate. |
| `src/data/inventoryReorder.ts` | Hesab has `InventoryItem.reorderPoint`, FIFO layers, inventory workspace and availability helper. | Inspect behavior for demand coverage/lead-time calculations; add only missing reorder recommendation logic using Hesab FIFO inventory model. |
| `src/data/invoiceMaturity.ts`, `invoiceDueHeatmap.ts` | Reports workspace has aging and a financial heatmap component; exact maturity semantics not yet audited. | Next focused audit: due-date vs overdue treatment, partial payments, cancelled invoices, Persian date boundaries. |
| Billion UI workspaces | Hesab already has distinct, larger native workspaces and its own prop/state contracts. | Port user workflows and calculations, not JSX or visual shell wholesale. |

## Model incompatibilities that block direct copying

- Billion journal records use `status: 'posted' | 'draft'`, line arrays and amount strings. Hesab uses Persian status labels, numeric debit/credit totals, and optional `lineItems`.
- Billion account types use `ChartAccount` / account-prefix conventions. Hesab uses `AccountNode` with Persian account groups and normal-side metadata.
- Billion inventory uses `FifoBatch`; Hesab uses `InventoryItem` plus `InventoryCostLayer[]`.
- Billion invoice and supplier payable records are separate domain types; Hesab has `InvoiceRecord` with `paidAmount`, `creditAmount`, and purchase/sale invoice types.
- Billion helper functions must not be trusted to parse Hesab's numeric fields or Persian status labels without explicit adapters.

## Implementation order

1. Make Overview KPIs data-derived from Hesab's canonical records; remove misleading hard-coded financial amounts and sample liquidity chart values.
2. Audit and improve maturity/aging and inventory reorder calculations with unit tests.
3. Design a single purchasing + supplier-payables lifecycle that does not double-count purchase invoices.
4. Add fixed-asset depreciation reconciliation and journal-posting tests.
5. Wire operational overview cards only after the underlying entities and calculations are canonical.
6. Re-run unit, typecheck, build, PWA and offline acceptance gates. Cross-device behavior remains separately blocked on real-device validation.

## Acceptance constraints

- No changes to `main`.
- No bulk merge from Billion.
- No production/demo data mutation as part of feature development.
- Every financial KPI must be derived from supplied Hesab records or explicitly marked unavailable; no fabricated sample values.
- Calculations must be deterministic and tested for draft/posted status, partial payments, reversals, returns, Jalali date boundaries, and zero/negative edge cases as applicable.
- Keep offline-first storage and synchronization semantics intact; domain changes must use the existing storage/sync boundary rather than bypassing it.

## Audit limitation

This is a source/target code audit, not a claim that the features have been implemented or that financial behavior has been validated against production accounting data. The next implementation slice is Overview KPI derivation because it has a clear target surface and avoids introducing a second payable ledger prematurely.
