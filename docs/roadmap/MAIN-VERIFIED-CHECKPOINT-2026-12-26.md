# Main verified checkpoint — 2026-12-26

This checkpoint supersedes stale HEAD and CI references in older roadmap notes. It records only evidence verified against GitHub on 2026-12-26.

## Main and pull requests

- `main` HEAD: `a80b155f468dcc008d98ba608533b9718954e696`.
- Parent: `c909089e020b364635a0cc04b86653e99928ca2a`.
- Latest change: test fixture now locks Persian fiscal year `1405` for the 2026-12-19 Gregorian scenario. It changes only `tests/e2e/pwa-smoke.spec.ts`.
- Open pull requests: zero at checkpoint time.
- Main branch protection: disabled. This is a release-governance risk; do not treat green CI as enforced protection.

## Exact-head CI

All five workflows below completed successfully for `a80b155f468dcc008d98ba608533b9718954e696`:

- Playwright browser checks (both shards): https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51867216781
- Integration checks: https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51867216899
- PostgreSQL migration tests: https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51867216869
- Dependency security audit: https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51867216785
- PWA Main: https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/51867216842

These results prove the automated checks on this commit only. They do not prove physical-device acceptance or functional parity with Holo Corporate 9.6.

## Product architecture decision

Target product: an accounting application with workflows and feature coverage benchmarked against Holo Corporate 9.6.

- Each device retains independent durable local storage and offline read/write.
- P2P is the only live workspace synchronization path between the three enrolled devices.
- Supabase is reserved for encrypted cloud backup/restore and must not be required for daily workspace operation.
- Keep the newest three backups in local storage and in Supabase.

## Verified implementation gaps — do not mark complete

1. Supabase live workspace synchronization is still present in `src/data/sharedSync.ts` and `src/data/sharedSyncEngine.ts`; `src/App.tsx` invokes `runSharedSyncCycle()`. This conflicts with the product decision above. It must be removed from the live sync execution path only after P2P coverage and recovery are confirmed; preserve Supabase authentication/session functionality required for encrypted backup.
2. Encrypted cloud backup implementation exists in `src/data/cloudBackup.ts`, but a real authenticated upload/list/download/read-back/restore acceptance against the live project is not proven by this checkpoint. Do not run destructive restore tests against real workspace data without an isolated synthetic workspace and explicit safeguards.
3. Local-first IndexedDB recovery has substantial automated coverage, but browser-managed quota/eviction, private browsing and Android process-restart behavior are not proven by desktop CI.
4. P2P three-device physical acceptance is not proven. The configured third device is `shop_laptop`; user has two physical Android devices, so do not claim a three-physical-device test has passed.
5. The full accounting workflow parity audit against Holo Corporate 9.6 has not been completed. Do not claim product parity based on module names or green CI.

## Execution rule

Continue fixes directly on `main`; do not create routine PRs or branches. Do not bulk-merge or delete historical branches. Keep automated tests limited to regression/release gates tied to the above requirements. Do not change real user accounting data during tests.
