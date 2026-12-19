# Final acceptance status — 2026-12-19

## Candidate and branch safety

- Candidate: `integration/final-main-merge-v2`.
- Candidate head before this status note: `78c3e8348b7616a4a4271d5e9821653c2730b1b2`.
- Base `main`: `3d0bc7c22c230fad3f9749fef6dae9d076e26b1b`.
- GitHub compare reports candidate is 243 commits ahead and 0 behind main; the merge base is the current main SHA.
- PR #15 is open, Draft, and unmerged. Do not merge as part of this acceptance pass.
- Main has not been changed by this work.

## Latest automated verification

On candidate head `78c3e8348b7616a4a4271d5e9821653c2730b1b2`:

- Integration CI run 50426440346: TypeScript validation, unit tests, and production build all succeeded.
- Playwright run 50426440371: Chromium setup, production PWA build, and browser checks all succeeded.
- Independent push-triggered CI run 50426433207: succeeded.
- Independent push-triggered Playwright run 50426433191: succeeded.

Preview deployment run 50426458461 succeeded. All steps completed, including PWA build, GitHub Pages base-path and asset verification, artifact upload, and deployment.

Preview URL: https://mehranbakhtarani-gif.github.io/Hesab/

These results prove CI/browser tests against the workflow's configured test environment and successful Pages deployment. They do **not** prove that the deployed URL itself has been opened and accepted in a live browser.

## Deployed-URL browser acceptance

A manual GitHub Actions workflow, `.github/workflows/deployed-pwa-playwright.yml`, is now included. It runs `tests/e2e/pwa-smoke.spec.ts` against a supplied `PLAYWRIGHT_BASE_URL`, defaulting to the preview URL.

This workflow has not yet been dispatched. It must be run manually from GitHub Actions on branch `pwa/preview` (or another branch containing the workflow), using the default preview URL. Until that run succeeds, deployed-URL browser acceptance remains open.

## Remaining acceptance gates

1. Run the deployed-URL Playwright workflow and inspect its result.
2. Complete a final accounting regression review covering staged purchase-order receiving, FIFO layer valuation, supplier invoice matching, settlement direction/idempotency, fiscal-close mutation guards, and atomic rollback. Existing unit and E2E checks are green, but this broader checklist is not yet certified as fully closed.
3. Review the outstanding npm audit findings (previously observed: 4 moderate and 1 high) and decide on targeted remediation; do not apply blind dependency upgrades.
4. Define and approve salvage-value and partial-month depreciation conventions before implementing those accounting policies.
5. Three-device shared-sync acceptance is explicitly deferred by user request. Do not run it or claim cross-device acceptance until authorized and completed.
6. Domestic/LAN deployment endpoint is not configured; operation in a national-network-only environment is therefore not yet certified.

## Scope and safety

- Billion capabilities are being adapted to Hesab's data model and persistence; existing Hesab business data is not the migration target.
- Offline local operation and recovery have automated coverage. Supabase availability is not required for local entry.
- No production business data was changed for these tests.
- No claim is made that cloud backup or multi-device acceptance is complete.
- The PR remains Draft and unmerged pending the gates above.
