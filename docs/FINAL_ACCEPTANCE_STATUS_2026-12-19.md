# Final acceptance status — 2026-12-19

## Candidate and branch safety

- Candidate: `integration/final-main-merge-v2`.
- Candidate head after PR #30: `a67b357c29476f14c75cf447d28a3950749e30bb`.
- Current `main`: `47128717e87ddff136f72661333750c337c6bca2`.
- GitHub compare reports candidate is 310 commits ahead and 6 commits behind main. The remaining main-side history is workflow/lockfile-support work; candidate has not been merged to main.
- PR #15 remains Draft and unmerged. Do not merge it.
- Application integration remains candidate-only. Previously authorized CI/workflow PRs on main are separate from the application integration.

## Latest candidate verification

- PR #27 (Smart Reorder workspace): integration run 50503094310 and Chromium Playwright run 50503094247 passed.
- PR #29 (slow-moving rule, clipboard requisition and print sheet): integration run 50504393833 and Chromium Playwright run 50504393825 passed.
- PR #30 (audit refresh and deployed-PWA workflow parity): integration run 50504688395 and Chromium Playwright run 50504688394 passed.
- PR #23 and #24 aging recalculation and helper alignment were previously merged into the candidate with green CI/Playwright.
- PR #25 Billion inventory reorder forecast and PR #26 capability audit were previously merged into the candidate with green CI/Playwright.
- Candidate bundle measured on PR #30: main application JS 691.54 kB (199.99 kB gzip); PDF vendor chunk 821.51 kB (244.10 kB gzip), dynamically loaded; XLSX 485.87 kB (159.35 kB gzip). Vite's 500 kB advisory remains. No arbitrary manual chunk split was added merely to suppress the warning.

## Public PWA acceptance

- Preview build/deployment run 50499647414 succeeded.
- Deployed public PWA acceptance run 50500895352 passed 11/11 Playwright tests, including offline reload and core FIFO/purchasing/sales workflows.
- This 11/11 run was manually dispatched. The `main` deployed-PWA workflow now also listens for successful PWA Preview workflow completions; PR #30 aligned the candidate workflow to Node.js 24 and that trigger. The automatic trigger itself still needs an observed post-deployment run.
- Public URL: https://mehranbakhtarani-gif.github.io/Hesab/
- Do not overwrite or transplant the highly divergent `pwa/preview` branch with the candidate without a separate reviewed promotion.

## Capability status

- Billion Smart Reorder: forecast, coverage policies (1.5x/2x/3x/45-day), urgency/warehouse/category/search filters, editable proposed quantities, budget estimate, CSV, clipboard copy, print sheet and slow-moving classification are implemented.
- Slow-moving rule matches Billion: zero net sales and stock strictly greater than 3x reorder point.
- Aging buckets and dashboard/filter/risk calculations use Jalali due-date-derived days overdue.
- Purchase-order receiving, supplier invoice reconciliation, FIFO layers, sales/purchase returns, settlement directions, atomic persistence, void controls and fiscal-period mutation guards have automated coverage.
- Offline local operation and outbox recovery have automated coverage. Supabase is optional for local operation.
- Fixed-asset reconciliation is implemented, but salvage-value and partial-month depreciation conventions remain owner/accountant policy decisions.

## Remaining acceptance gates

1. Final main integration: review the complete candidate-to-main diff and resolve the remaining six main-side commits carefully. No merge to main is authorized by this status note.
2. LAN/domestic hosting: API/PWA endpoint for a shop LAN or domestic host is not configured; operation in a national-network-only environment is not certified.
3. Three-device acceptance: explicitly deferred. No real three-device exchange/conflict acceptance has been run or claimed.
4. Fixed assets: reconcile demo opening-balance fixtures only from source documents or reset disposable demo data; never invent balancing entries. Obtain approved salvage value and partial-month convention before changing depreciation policy.
5. Performance: reduce initial main JS only where a measured loading benefit exists; current 691.54 kB raw main chunk remains above Vite's advisory threshold.
6. Observe one automatic deployed-PWA acceptance run after a future successful preview deployment.

## Scope and safety

- Existing Hesab business data is not the migration target.
- No production business data was changed for acceptance.
- No live three-device acceptance was run.
- No LAN deployment was performed.
- No change was made to the Billion Supabase project.
- PR #15 remains Draft; `main` has not received the application integration.
