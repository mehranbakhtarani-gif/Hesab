# Hesab release acceptance checklist

This checklist separates automated checks from tests that require a real browser, device or deployment origin. Do not mark the latter complete based only on CI.

## Automated checks

- [x] TypeScript validation
- [x] Repository/domain test suite
- [x] Vite production build
- [x] PWA manifest JSON validation
- [x] Service-worker syntax validation
- [x] Service-worker runtime tests for offline navigation and copied local asset caching
- [x] PWA files present in production output
- [x] IndexedDB persistence across repository close/reopen
- [x] Failed outbox send remains retryable and completes only after a valid peer ACK
- [x] Durable peer handoff is persisted before send, preventing a fast-ACK race
- [x] Encrypted backup round-trip, tamper detection and weak-password rejection
- [x] Full backup → workspace reset → encrypted restore test
- [x] Inbound invoice/check/inventory payload validation
- [x] Out-of-order sync sequence/frontier test
- [x] Ledger-derived report, monthly trend, cost-center and aging tests

## Manual browser/PWA validation

- [x] Open the production build on the final HTTPS origin (user confirmed the deployed page opens on 2026-12-17).
- [ ] Confirm manifest is loaded and the install prompt appears where supported.
- [ ] Install on Android Chrome and desktop Chrome.
- [ ] Launch from the installed app icon and verify standalone display.
- [ ] Load once online, switch offline, reload a nested route and verify the app shell opens.
- [ ] Create a journal/invoice while offline, close/reopen the app and verify IndexedDB records remain.
- [ ] Inspect storage quota and request persistent storage; verify the browser's grant/denial state is shown.
- [ ] Verify a new service-worker release updates the app shell without leaving stale JS/CSS references.

## P2P device validation

Use synthetic workspace data only. Do not use production financial records.

- [ ] Connect two physical devices with the same workspace ID and shared passphrase.
- [ ] Verify wrong passphrase and tampered ciphertext are rejected.
- [ ] Send journal, invoice, check and inventory receipt events; confirm receiver stages before ACK.
- [ ] Confirm FIFO dispatch replay reproduces the same consumed layers and journal cost.
- [ ] Deliver batches out of order; verify per-entity prerequisites and version-vector frontier behavior.
- [ ] Replay duplicate packets and ACKs; confirm no duplicate records, audit events or journals.
- [ ] Create a financial conflict; verify accountant cannot replace it and manager can resolve it.
- [ ] Disconnect during send, reconnect, retry and confirm outbox recovery.
- [ ] Add a third peer; verify each operation remains pending until every required peer ACKs.
- [ ] Verify the UI reports failed peers and unresolved conflicts without discarding the durable outbox.

## Security and recovery validation

- [ ] Verify all destructive operations reject non-manager roles in the repository layer.
- [ ] Confirm the limitation that role identity is client-side is documented; do not treat it as server-enforced authorization.
- [ ] Export an encrypted backup, restore it into a disposable workspace and compare record counts and checksums.
- [ ] Verify a wrong password, altered metadata and truncated file cannot restore.
- [ ] Verify restore creates a pre-restore safety snapshot before replacing current data.

## Release gate

Release is blocked until the manual PWA, two-device/three-device P2P and encrypted recovery checks above are completed on the final deployment origin. A green CI run is necessary but not sufficient.


## 2026-12-17 — replenishment and purchase-order draft acceptance
- [x] Configurable reorder point and coverage multipliers pass CI.
- [x] Purchase-order draft generation and validation tests pass.
- [x] TypeScript validation passes for the application integration.
- [x] Repository domain tests pass.
- [x] Production build and PWA artifact validation pass.
- [ ] Manual browser acceptance of creating and reopening a saved purchase-order draft.
- [ ] P2P replication of purchase-order drafts.
- [ ] Approval, supplier dispatch and goods-receipt lifecycle.


## 2026-12-17 — purchase order manager approval
- [x] Manager-only draft → approved domain transition.
- [x] Non-manager and repeated approvals rejected by domain tests.
- [x] Approval metadata persisted with audit event in one transaction.
- [x] UI approval control shown only for manager role.
- [x] TypeScript, domain tests, production build and PWA validation pass (run 50096870735).
- [ ] Manual browser test of manager approval and audit trail.
- [ ] Server-enforced authorization before production use.
- [ ] Supplier dispatch and goods receipt lifecycle.


## 2026-12-17 — supplier confirmation acceptance
- [x] Supplier confirmation requires prior manager approval.
- [x] Only manager can mark the approved order as ordered.
- [x] Supplier name and supplier order reference are mandatory.
- [x] Optional expected delivery date is format-validated.
- [x] Supplier confirmation and audit event persist atomically.
- [x] TypeScript, domain tests, production build and PWA validation pass (run 50097295060).
- [ ] Manual browser test of approval and supplier confirmation.
- [ ] Partial/full goods receipt and FIFO layer reconciliation.
- [ ] Server-enforced authorization before production use.


## 2026-12-17 — purchase-order goods receipt
- [x] Partial receipt updates cumulative received quantity.
- [x] Full receipt marks the order received only when every line is complete.
- [x] FIFO layer uses actual received unit cost and the item's category/storage zone.
- [x] Over-receipt and invalid state transitions are rejected by domain tests.
- [x] Receipt, FIFO batch, audit and inventory outbox record persist atomically.
- [x] TypeScript, domain tests, production build and PWA artifact validation pass (run 50097869919).
- [ ] Manual browser test for partial then final receipt.
- [ ] Supplier invoice/AP journal integration and price variance posting.
- [ ] P2P replication of purchase-order state.
- [ ] Server-enforced authorization before production use.


## 2026-12-17 — supplier payment P2P acceptance
- [x] Supplier payment events are a first-class outbox/inbox entity.
- [x] Invalid amount/date/invoice linkage and malformed reversal metadata are rejected before staging.
- [x] Receiver waits for posted AP liability and payment journals before applying payment metadata.
- [x] Receiver verifies journal totals against the payment and supplier-invoice amounts.
- [x] Duplicate bank references and overpayment are rejected.
- [x] Reversal is applied only after the matching posted reversal journal is present.
- [x] AP outstanding balance is recalculated atomically from synchronized payment records.
- [x] Safe draft-to-posted journal replication requires identical journal business content.
- [x] CI run 50105658586 passed (TypeScript, repository/domain tests, production build and PWA artifacts).
- [ ] Verify payment, partial payment, final settlement and reversal across two physical devices.
- [ ] Verify out-of-order delivery where payment arrives before its posted journals, then apply after prerequisites arrive.
- [ ] Verify manager-only resolution of conflicting payment records on two devices.


## 2026-12-17 — supplier invoice metadata sync acceptance
- [x] Supplier invoice reconciliation records are emitted as first-class outbox events.
- [x] Protocol-v4 handshake requires supplier-invoice and supplier-payment capabilities.
- [x] Supplier invoice line quantities, billed amounts, received-cost basis and variance totals are validated.
- [x] Receiver waits for matching AP payable and liability journal before applying supplier invoice metadata.
- [x] Duplicate supplier invoice references are rejected on the receiving device.
- [x] Supplier payment sync requires the corresponding supplier invoice metadata to be applied first.
- [x] CI run 50107032114 passed (TypeScript, repository/domain tests, production build and PWA artifacts).
- [ ] Verify supplier invoice and payment metadata replication on two physical devices with out-of-order delivery.
- [ ] Verify protocol-v3 peers are rejected at handshake and protocol-v4 peers connect successfully.


## 2026-12-17 — purchase order P2P sync acceptance (protocol v5)
- [x] Purchase-order draft, approval, ordered and receipt transitions emit durable outbox events.
- [x] Receipt lines carry exact FIFO batch IDs; receiver waits for matching FIFO layers before applying receipt metadata.
- [x] Inbound order validator checks status, approval/supplier metadata, quantities, costs and receipt provenance.
- [x] Received quantities and order lifecycle state cannot regress through sync.
- [x] Supplier invoice sync validates purchase-order identity, received quantity and FIFO cost basis.
- [x] Warehouse role can apply purchase-order metadata; manager is required for conflicting financial replacement.
- [x] Protocol-v5 handshake advertises and requires `purchase-order-v1`.
- [x] CI run 50108405656 passed (TypeScript, repository/domain tests, production build and PWA artifacts).
- [ ] Verify purchase-order approval and partial/final receipt on two physical devices.
- [ ] Verify out-of-order delivery where purchase-order receipt metadata arrives before FIFO batches.
- [ ] Verify supplier invoice and payment metadata apply only after their purchase-order/FIFO/AP prerequisites.


## 2026-12-17 — headless mobile browser QA
- [x] Headless Chromium loaded the deployed app at a mobile viewport and exposed the app root, header, navigation and overview workspace in the accessibility tree.
- [x] Corrected the app title, header brand and background accessible description from Billion to Hesab.
- [x] CI run 50109667777 passed.
- [x] Re-run the headless browser accessibility check against deployment 7af09b95 and the stable Pages URL; title, header, accessible image description and seven primary tabs identify/load correctly.
- [ ] Perform install/standalone/offline-reload checks on a physical Android browser.


## 2026-12-17 — corrected Hesab browser deployment
- [x] Cloudflare Pages deployment 7af09b95 completed successfully from the integration branch.
- [x] Stable preview URL returned HTTP 200 in a mobile Chromium session.
- [x] Browser title, header brand and image accessible description show Hesab identity.
- [x] Seven primary navigation tabs are present in the accessibility tree.
- [ ] Physical Android install and standalone launch.
- [ ] Offline reload and service-worker update on a physical browser.
- [ ] Real two-device P2P sync acceptance.


## 2026-12-17 — PWA runtime checks
- [x] Manifest fetched in Chromium and reports `display=standalone`, root start URL/scope and Hesab app name.
- [x] Service worker `/sw.js` is activated and controls the page.
- [x] Cache `hesab-shell-v3` exists after the corrected build loads.
- [x] No browser console errors or uncaught page errors during initial load.
- [ ] Offline reload after switching the browser context offline.
- [ ] Physical Android install and standalone launch.


## 2026-12-17 — service worker v3 hardening
- [x] Cache version bumped to `hesab-shell-v3`.
- [x] App-shell precache uses absolute same-origin URLs and is covered by a regression test.
- [x] Offline navigation fallback checks cached absolute `/index.html` and root keys.
- [x] Empty-cache fallback returns a readable Persian offline diagnostic page.
- [x] CI run 50111515944 passed all checks.
- [x] Cloudflare Pages deployment d76aa995 completed from commit 43163a1044bc8fff728d55978f304e7fb35bb506.
- [x] Headless browser confirmed active controller and cached index shell under v3.
- [ ] Verify a full offline navigation reload in a real browser; headless Chromium's offline reload attempt returned ERR_FAILED without a verifiable DOM.
- [ ] Physical Android install and standalone launch.

## 2026-12-17 — overview account balance acceptance
- [x] Overview account balances are calculated from posted journal lines, not hardcoded sample values.
- [x] Draft journals are excluded from account balance totals.
- [x] Persian/Arabic numeral amounts are normalized in the account summary calculation.
- [x] Fabricated bank reconciliation percentage removed.
- [x] UI integration commit 50129616497 passed TypeScript, repository/domain tests, production build and PWA artifact validation.
- [ ] Verify the displayed account balances against a manual ledger report using a non-empty synthetic workspace.


## 2026-12-17 — sync ordering, conflict revalidation and deployment gate
- [x] Duplicate peer receipts are idempotent; repeated ACK does not increment acknowledged/completed counters or regress a synced operation.
- [x] Durable outbox survives closing and reopening the local database; an unacknowledged operation is offered again with the same operation ID and payload.
- [x] A simulated pair of independent PeerJS transports exchanges an encrypted batch and durable receipt.
- [x] Failed network send preserves the durable handoff for retry.
- [x] Reconnect requires a fresh handshake before sending resumes.
- [x] Bounded outbox batches preserve per-origin sequence and predecessor metadata.
- [x] Inbox conflict is revalidated at apply time; a local edit made after staging cannot be overwritten without explicit resolution.
- [x] CI run 50148299483 passed TypeScript, repository/domain tests, production build and PWA artifact validation.
- [x] Cloudflare Pages deployment 2aa17178 completed successfully from commit a476bfbaee1508a05a61db3adb62c5bb6380d4de.
- [ ] Validate encrypted sync between two physical devices; simulated transport is not equivalent to real WebRTC acceptance.
- [ ] Validate conflict resolution, reconnect and duplicate delivery on two physical devices using synthetic data.

## 2026-12-17 — server authorization readiness assessment
- [x] Repository inspection confirms the current role (accountant, manager, warehouse) is stored as a local workspace preference in IndexedDB.
- [x] Repository capability checks protect application workflows from accidental unauthorized actions in the client.
- [x] Repository inventory contains no server API, authentication middleware, tenant identity service, database migrations, or row-level security policy.
- [ ] Select and provision the authoritative backend/authentication provider before implementing server authorization.
- [ ] Bind each authenticated user to a server-issued workspace/tenant membership and role; never trust a role supplied by the browser.
- [ ] Enforce tenant isolation and role capabilities in server endpoints/database policies for every financial mutation.
- [ ] Make audit records append-only and server-attributed; validate idempotency keys and operation payloads on the server.
- [ ] Add integration tests for unauthenticated, cross-tenant, downgraded-role, replayed and tampered requests.
- [ ] Do not approve production use of multi-user financial data until server authorization and tenant isolation are independently tested.


## 2026-12-18 — PWA base-path and cache recovery hardening
- [x] Vite emits relative production asset URLs so the app can be served at a domain root or a project subpath.
- [x] Manifest start URL, scope and icon paths are relative to the deployed app.
- [x] Service-worker registration and cache paths are constrained to the registration scope; cache version advanced to v5 to invalidate older shell caches.
- [x] Automated service-worker tests cover both root hosting and a GitHub Pages-style `/Hesab/` project path.
- [x] CI run [50187683581](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50187683581) passed TypeScript, repository/domain tests, mesh security tests, production build and PWA artifact validation.
- [x] Cloudflare Pages deployment [0e3c351c](https://0e3c351c.hesab-billion-integration-preview.pages.dev/) completed from commit `2a4adcc8a810a8b5503d7aa0c8c22833a1602303`.
- [ ] Re-run mobile browser smoke test on the exact deployment and inspect console, loaded chunks and service-worker controller.
- [ ] Verify physical Android installation, standalone launch and offline reload after the v5 cache update.


## 2026-12-18 — pairing handoff recovery
- [x] Peer registry binds the installed peer credentials to the invitation ID.
- [x] Repeating an accepted challenge after a lost response returns the existing token rather than rotating it.
- [x] A 24-hour durable recovery receipt stores only invitation/device/fingerprint metadata; the bearer token is read from the active registry.
- [x] Authenticated `POST /pairing/recover` requires the exact invitation ID, device ID and approved fingerprint; revoked peers and mismatched identities are rejected.
- [x] CI run [50188293307](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50188293307) passed TypeScript, repository/domain tests, mesh security tests, production build and PWA artifact validation.
- [ ] Validate lost-response recovery end-to-end between two physical devices and confirm no token is exposed in logs or browser storage.
- [ ] Automatic reciprocal-completion tracking and coordinated remote revocation.


## 2026-12-18 — deployed PWA mobile smoke check
- [x] Exact Cloudflare deployment [379c9618](https://379c9618.hesab-billion-integration-preview.pages.dev/) returned HTTP 200 in a mobile Chromium session at 390×844.
- [x] The rendered page title is Hesab and the React app root contains the populated dashboard rather than a blank screen.
- [x] The served manifest reports `short_name=Hesab`, `display=standalone` and relative `start_url=./`.
- [x] A service-worker registration is present on the first navigation.
- [ ] Verify the worker reaches active/controller state after a second navigation in a persistent real browser; the headless first-navigation check observed `activating` and no controller.
- [ ] Physical Android install, standalone launch and offline reload remain release gates.

## 2026-12-18 — coordinated peer revocation
- [x] Remote admin endpoints require HTTPS and a distinct operator token; peer sender tokens are not accepted as remote operator credentials.
- [x] Revocation fans out only to remaining peer IDs, uses coordinator-only requests to prevent recursive propagation, and reports missing/unreachable peers as pending.
- [x] CI run [50188704201](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50188704201) passed mesh security tests and the full integration build.
- [ ] Exercise revocation on three physical nodes with real separate operator credentials and confirm all nodes reject the revoked peer.


## 2026-12-18 — autonomous intermediary relay
- [x] Intermediary service scans its durable local mailbox for bounded relay envelopes.
- [x] Origin-authenticated request body and signature metadata are retained for restart-safe forwarding.
- [x] Destination accepts forwarded envelopes only with a distinct configured relay-operator token and validates intermediary/origin/target binding.
- [x] Source mailbox entry is deleted only after destination confirms durable enqueue.
- [x] Retry attempt/deadline state persists across service restarts with capped exponential backoff.
- [x] Unit tests cover successful forwarding, duplicate confirmation, missing destination configuration, invalid origin binding and retry recovery.
- [ ] Run a two-host relay restart drill with real TLS certificates and separately provisioned relay-operator credentials.
- [ ] Verify bidirectional A↔B↔C delivery on the intended mobile carriers and with the intermediary PWA closed.
- [ ] Native Android/iOS companion lifecycle and OS restart behavior remain unverified.


## 2026-12-18 — background reciprocal pairing monitor
- [x] Node service polls configured remote peer registries independently of the PWA.
- [x] Monitor persists complete/partial reciprocal status atomically and serves the latest result through the authenticated status endpoint.
- [x] Monitor interval is configurable and timer is stopped cleanly when the HTTPS server closes.
- [x] Unit tests cover complete reciprocal state, partial/missing endpoints and reload of persisted state.
- [ ] Verify continuous polling across a real Node host restart with three reachable devices and distinct operator credentials.


## 2026-12-18 — always-on Linux host packaging
- [x] Add a systemd unit with a dedicated unprivileged service account, restart-on-failure, network-online ordering and persistent protected state directory.
- [x] Document secret-file permissions, TLS key access, relay operator configuration, service install/start/status and journal inspection.
- [ ] Verify the unit on a real Linux host, including boot restart, network loss/recovery and spool persistence.
- [ ] Native Android/iOS foreground companion and OS lifecycle tests remain open.
