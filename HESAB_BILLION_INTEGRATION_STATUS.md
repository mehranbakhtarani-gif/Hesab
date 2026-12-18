# Hesab × Billion integration status

**Updated:** 2026-12-17  
**Target branch:** `integration/billion-capabilities`  
**Direction:** Billion capabilities are being adapted into Hesab. Hesab remains the destination product and keeps its accounting workflows and identity.

## Roadmap snapshot

| Workstream | Estimated completion | Evidence / remaining gate |
|---|---:|---|
| Source audit and architecture | 100% | Audit and local-first architecture documents committed |
| IndexedDB and offline repository | 94% | Dexie workspace, atomic writes, audit/outbox, hydration gate; browser reload/quota drills remain |
| Backup and recovery | 98% | SHA-256 verified backup, pre-restore snapshot, AES-256-GCM/PBKDF2 encrypted export/import; full recovery drill remains |
| Security, roles and audit | 84% | Repository capability checks, financial conflict authorization and audit trail; no authenticated server-side identity yet |
| P2P sync and conflict handling | 95% | Encrypted PeerJS/WebRTC transport, durable inbox/outbox, ACK validation, protocol v5, purchase-order/supplier-invoice/payment events, FIFO receipt dependencies and conflict controls; physical device mesh tests remain |
| Dashboards and reports | 90% | Fixed-asset lifecycle and reconciliation; additional Billion operational dashboards and ledger-derived KPIs remain |
| PWA | 94% | Stable Pages URL verified in mobile Chromium; manifest is standalone, service worker is activated and controlling the page, `hesab-shell-v2` cache is present, and no console/page errors occurred; offline reload and physical install remain |
| Final integration | 93% | Core repository, P2P purchasing lifecycle, Hesab product identity and Pages preview connected; full regression across all modules remains |
| QA and release | 84% | CI covers TypeScript, repository tests, production build and PWA artifacts; headless mobile Chromium verified app boot, manifest and active service worker; physical device, offline and recovery drills remain |

The engineering implementation roadmap is now **approximately 92% complete**. Automated QA covers TypeScript, repository/domain tests, production build and PWA artifacts. Production validation is lower because real-device PWA installation, two-/three-device P2P and recovery drills have not yet been performed. It is an engineering estimate, not a measured coverage metric. It does not count physical-device or production deployment work as complete.

## Recent completed work

- User confirmed that the deployed HTTPS PWA page now opens successfully (2026-12-17); the production-origin open smoke check is recorded as passed. This does not yet verify installability, standalone launch, offline reload or service-worker update behavior.

- Added bounded sync packet sizes before encryption/decryption.
- Upgraded sync protocol to v3 with per-origin operation sequence metadata and predecessor links.
- Version-vector components now represent contiguous applied operation frontiers, not raw inbox counts. Unsupported settings packets are excluded from that accounting frontier.
- Added validation for predecessor links, duplicate sequence assignments, and out-of-order arrival; independent records can still be applied while the advertised causal frontier remains behind until gaps are filled.
- Fixed a fast-ACK race in P2P delivery: the peer handoff is persisted before the packet is sent, so a receiver cannot acknowledge an operation before the sender has durably recorded the send attempt. Failed transport sends remain retryable; dedicated ordering tests cover persistence failure and network failure.
- Added PWA manifest, versioned app-shell cache, offline navigation fallback, install prompt and online/offline banner.
- Extended service-worker caching to copied `/src/assets/` files so those images remain available after they have been fetched once.
- Added executable service-worker tests for offline navigation fallback and local-asset cache-first behavior; CI validates the cache version, local asset route and built PWA artifacts.
- Added encrypted backup export/import using AES-256-GCM, PBKDF2-SHA256 (210,000 iterations), authenticated metadata and SHA-256 verification. Passphrases are not persisted; an end-to-end backup/reset/restore test covers real workspace records.
- Added storage quota, usage and browser persistence monitoring in Settings, including a user-triggered persistent-storage request.
- Replaced hardcoded overview totals, journal trends, account activity matrix, cost-center profitability, report KPIs, trial-balance rows, monthly financial trends and receivables aging with calculations from persisted journals/invoices/inventory.
- Expanded repository role checks for invoices, checks, fixed assets, fiscal settings, backup restore and destructive workspace reset.

## Current release blockers

1. **Physical P2P validation:** no verified two- or three-device run yet. Test Android/desktop browsers with synthetic data, reconnects, duplicates, out-of-order packets and conflicts.
2. **TURN and signaling:** PeerJS default signaling is used; no dedicated TURN service or locally trusted signaling deployment is provisioned.
3. **Server-side authorization:** role metadata is local/client-side. Repository checks protect normal application workflows but are not a substitute for authenticated identities and server-enforced permissions.
4. **PWA hosting origin:** the service worker currently assumes root scope `/`. Confirm the final deployment origin/base path before publishing. The user confirmed the deployed HTTPS page opens; installation, standalone launch and offline reload are still pending.
5. **Dashboard parity:** core executive, ledger, monthly, cost-center and receivables metrics are now data-derived; remaining Billion operational widgets still need parity review.
6. **Recovery drill:** verify encrypted backup restore on a disposable workspace and compare record counts/checksums after reload.

## CI evidence

The branch workflow runs:
- TypeScript validation
- Repository/domain tests, including durable P2P handoff ordering
- Vite production build
- Service-worker behavior tests, syntax, PWA manifest, cache version, copied local asset route and output-artifact checks

A green CI run proves these automated checks only. It does not prove browser installation, offline operation on a physical phone, P2P connectivity or production recovery.

## Release acceptance
The complete automated/manual acceptance list is tracked in `HESAB_RELEASE_ACCEPTANCE.md`. The implementation milestone is 92%; production release is still blocked by the unchecked manual device/browser tests listed there.

## Next implementation order

1. Finish Billion operational dashboard parity and reconcile remaining metrics against persisted journals, invoices, FIFO batches and fixed assets.
2. Run browser-level PWA installation, update and offline tests on Android and desktop, including quota/persistence behavior.
3. Run two-device P2P tests, then three-device mesh, disconnect/retry and encrypted recovery drills.
4. Validate the final deployment origin, complete end-to-end regression and close the release checklist.


## 2026-12-17 — replenishment and purchase-order draft workflow
- Replenishment baseline is now configurable per planning session; default remains 100 units and coverage multipliers remain 1.5x, 2x and 3x.
- Added purchase-order draft model derived from reorder suggestions, including SKU, quantity, weighted estimated unit cost, line estimate and order total.
- Drafts are stored durably in IndexedDB workspace metadata and included in workspace backup snapshots; creation writes an inventory audit event.
- Inventory workspace can create and list saved drafts. Creation does not approve, send to a supplier, post an invoice or change stock.
- Limitation: purchase-order drafts are currently local to this device/workspace and are not yet part of P2P sync. Approval, supplier dispatch and goods-receipt transitions remain future work.
- CI for commit `badf165c9f0107140b55bb9d83087475840e8d7a`: TypeScript validation, repository domain tests, production build and PWA artifact validation all succeeded (run 50096065700).


## 2026-12-17 — manager approval for purchase orders
- Added a strict draft → approved transition. Only the manager role can approve; accountant and warehouse roles are rejected.
- Approval timestamp and manager identity are stored with the purchase order.
- Approval writes an inventory audit event in the same IndexedDB transaction as the state update.
- UI exposes approval only to the manager role and displays approval state/time. Repeated approval is rejected.
- Approval is internal only: no supplier email/API dispatch, accounting posting, inventory receipt or stock change occurs.
- CI for commit `ca6f28d5e5f1142ad320d87674b2254f9d91e38f`: TypeScript, repository domain tests, production build and PWA artifact validation succeeded (run 50096870735).
- Security limitation remains: role enforcement is client-side in this local-first app; production-grade authorization requires trusted server-side identity and policy enforcement.


## 2026-12-17 — supplier confirmation and ordered state
- Added a controlled approved → ordered transition. Only manager role can record the supplier confirmation.
- Captures supplier name, supplier order reference, optional expected delivery date and order timestamp.
- The transition is atomic with the inventory audit event in IndexedDB.
- UI captures the supplier details for approved orders and displays them after registration.
- This is an internal record of a user-confirmed supplier order; it does not send an email/API request or create a goods receipt.
- CI for commit `38e780c1ec4d99805ceb7b946523829ebb22bb29`: TypeScript, repository domain tests, production build and PWA artifact validation succeeded (run 50097295060).
- Next lifecycle work: partial/full goods receipt with FIFO layer creation and order balance reconciliation.


## 2026-12-17 — partial and complete purchase-order receipts
- Purchase-order lines now retain inventory category, storage zone and cumulative received quantity.
- Added atomic goods receipt: a partial/full receipt creates a FIFO inventory batch, updates the order line balance and order status, and writes inventory audit/outbox records in one IndexedDB transaction.
- Actual received unit cost is entered at receipt time; it is used for the new FIFO layer instead of assuming the estimate.
- Over-receipt, zero/fractional quantities, missing SKUs and receipts against non-ordered orders are rejected.
- Order status progresses from ordered → partially_received → received only when all lines are fully received.
- CI for commit `883476bbc622f7e980be242701c8ca5e67138649`: TypeScript, repository domain tests, production build and PWA artifact validation succeeded (run 50097869919).
- Limitation: this receipt path records inventory value and syncs the created FIFO layer; purchase order workflow metadata is now also replicated as a first-class P2P entity. Supplier invoice/AP journal creation is handled by the later purchasing workflow.
### Supplier invoice reconciliation groundwork (2026-12-17)
- Purchase-order lines now accumulate actual received value (`receivedValue`) alongside received quantity. Atomic FIFO receipt passes the actual unit cost into the PO transition.
- New pure domain module `src/data/supplierInvoices.ts` validates supplier invoice identity/date, supplier and PO match, duplicate supplier invoice references, SKU membership, and cumulative billed quantity against received-but-not-yet-invoiced quantity.
- Invoice lines compare billed amount with the actual received-cost basis derived from the PO line's cumulative received value; the model labels exact matches versus price variances and exposes line-level and total variance.
- Tests cover exact match, price variance, duplicate invoice references, supplier mismatch, invalid date/SKU, duplicate SKU lines, and overbilling.
- CI run `50099136498` completed successfully for commit `50b8657f5bb31ae1ddd4eb6afc1f212590c8f1da`; TypeScript validation, domain tests, production build and PWA artifact validation passed.
- This is reconciliation groundwork only: supplier invoice persistence/UI, AP liability posting, journal account mapping, tax/freight/discount treatment and supplier-invoice sync are not implemented yet. No AP journal is generated by this change.
## 2026-12-17 — supplier invoice, AP subledger and journal draft
- Added a supplier-invoice form to the inventory purchase-order workflow for partially or fully received orders. It accepts invoice number/date/due date, SKU, billed quantity and unit price; quantity is constrained by received-but-not-yet-invoiced stock.
- Supplier invoice records are persisted in workspace metadata and included in workspace backup snapshots. The same atomic transaction creates an AP invoice item in the invoices table and a balanced journal draft in the journals table.
- Journal draft uses user-supplied inventory, accounts-payable and purchase-price-variance accounts. The selected mapping is persisted locally and reused on later supplier invoices. If billed value exceeds actual receipt cost, variance is debited; if it is lower, variance is credited. The inventory debit is based on actual receipt cost and AP credit on billed amount.
- The journal remains `draft`; no automatic ledger posting or supplier payment occurs. Taxes, freight, discounts, multiple currencies and invoice-level allocations are not yet modeled.
- AP invoice and journal have outbox records. The richer supplier-invoice reconciliation record is persisted in workspace metadata and is now replicated as a first-class `supplier_invoice` entity after the matching AP item and liability journal are present on the receiving device.
- CI run `50100435523` passed for commit `ac57162f9618dc9afac474c776b0a05491c6d98f`: TypeScript validation, repository domain tests, production build and PWA artifact validation all succeeded. Persistent account-mapping reuse was added afterward; its CI is pending.
- Remaining: real browser acceptance, configure account mapping persistently rather than re-entering it per invoice, handle tax/freight/discount/FX, and validate supplier-invoice/AP settlement replication end-to-end on physical devices.
## 2026-12-17 — supplier AP payment lifecycle
- Added payment records for supplier invoices with positive integer amount, ISO payment date and unique bank reference. Supports partial payments and final settlement; cumulative payments cannot exceed invoice total.
- Payment journal is balanced: debit supplier accounts payable, credit the configured bank account. It remains a draft and is not posted automatically.
- A payment is blocked until the original supplier-liability recognition journal (`AP-INV-*`) has been approved and posted. This prevents payment subledger updates from preceding liability recognition in the general ledger.
- The workflow atomically stores payment metadata, updates AP outstanding/settled status, creates the payment journal draft, and writes audit/outbox entries. Exact operation retries are idempotent; reused operation IDs with different data and duplicate bank references are rejected.
- UI now displays paid and outstanding amounts for linked supplier invoices and captures payment amount/date/bank reference. Other AP items without supplier-invoice linkage are not offered a shortcut settlement action.
- Bank account code/title is now part of the persisted supplier-invoice account mapping and reused for payments. Legacy saved mappings are normalized with an empty bank account default, requiring user configuration before payment.
- Repository integration tests cover partial payment, final settlement, overpayment rejection, balanced journal creation, and retry idempotency. CI run `50102989597` passed on commit `174482f255033541957766f849efbfcc028be3d8`: TypeScript, repository domain tests, production build and PWA artifact validation.
- Payment detail records are included in workspace metadata/backup but are not yet a first-class P2P sync entity. AP invoice state and payment journal are queued through existing invoice/journal outbox types.
- Still pending: manual browser acceptance, explicit bank-account verification against chart of accounts, payment reversal/refund workflow, fees/FX/tax/freight, supplier payment sync metadata, and production deployment of latest branch commit.
- Final UI capability gate and App wiring were included in commit `90752c4647b24c392288c4d4a02df107170a3244`; CI run `50103194885` completed successfully, including TypeScript validation, repository domain tests, production build and PWA artifact validation.
## 2026-12-17 — supplier payment reversal control
- Added payment reversal history to the supplier invoice detail panel. Reversal is a two-stage controlled process: create a balanced reversal journal draft, then apply the reversal to the AP subledger only after that journal is posted.
- Reversal journal reverses the original payment entry (debit bank, credit accounts payable). It is permitted only when the original payment journal is posted. The payable outstanding balance is not restored while the reversal journal is still a draft.
- Once the reversal journal is posted, explicit confirmation marks the payment reversed and restores the AP outstanding amount. The action is audited; original payment and journal remain intact.
- Repository tests cover posting the original payment, creating a reversal draft, preserving the AP balance while pending, posting the reversal, and restoring the outstanding balance. CI run `50103646707` passed on commit `83d4597bc3457f4f246ac0fc9b040104e6c45626`, including TypeScript, repository tests, production build and PWA artifact validation.
- Manual browser validation remains outstanding. The new code has not yet been deployed to the Cloudflare Pages preview. Payment metadata is backed up locally but not yet synchronized as a first-class P2P entity.


## 2026-12-17 — supplier payment and reversal P2P replication
- Added `supplier_payment` as a first-class protocol-v3 outbox/inbox entity. Payment create events and confirmed reversal events carry the payment record plus the related supplier-invoice snapshot; payment deletion is intentionally unsupported.
- The receiver stages payment events for explicit review and validates positive integer amounts, ISO calendar dates, unique bank references, invoice/payment identity and reversal linkage.
- The receiver will not change AP subledger metadata until the matching AP invoice exists, its amount matches the supplier-invoice snapshot, the liability-recognition journal is posted, and the payment journal is posted with matching debit/credit totals. A reversed payment additionally requires its matching posted reversal journal with equal totals.
- Applying a payment recomputes the supplier invoice's paid and outstanding amounts and updates the AP payable in the same IndexedDB transaction. Duplicate bank references and overpayment are rejected. The supplier-payment event is the authoritative replicated subledger event; redundant AP invoice update packets are not emitted for payment/reversal changes.
- Added safe journal posting replication: a remote `post` event can promote an identical local draft to posted only when date, description, amounts and lines match exactly and the receiving role can approve journals. Changed posted content remains blocked; the receiver can explicitly keep its local draft.
- Automated tests cover payment validation, financial conflict classification, waiting for posted journals, duplicate packet idempotency, duplicate bank-reference rejection, payment reversal gating, AP balance restoration, and safe draft-to-posted journal promotion.
- CI run [50105658586](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50105658586) passed on commit `02d26005b29ec3b71a65aa2cb1eed2cbe6104d9d`: TypeScript validation, repository/domain tests, production build and PWA artifact validation.
- Remaining: real two-device acceptance of payment/reversal replication; the current branch has not yet been deployed to the Cloudflare Pages preview. Client-side roles are still not server-enforced.


## 2026-12-17 — supplier invoice metadata P2P replication and protocol v4
- Added `supplier_invoice` as a first-class sync entity. Creating a supplier invoice now writes a durable outbox event carrying its line-level reconciliation, received-cost basis and purchase-price variance data.
- The receiver validates invoice identity, ISO dates, unique SKU lines, line arithmetic, aggregate totals and variance before staging. It applies the metadata only after the matching AP payable and liability journal are present and agree on supplier, reference and total amount.
- Duplicate supplier invoice references are rejected. Financial conflicts require manager authorization; delete packets for supplier invoice metadata are intentionally unsupported.
- Supplier payment application now requires the matching supplier invoice metadata to have been applied first, and verifies the invoice identity and payable amount before checking posted liability/payment/reversal journals.
- Bumped the sync protocol to v4 for supplier invoices/payments and later to v5 for purchase orders; mandatory `supplier-invoice-v1`, `supplier-payment-v1` and `purchase-order-v1` handshake capabilities so older protocol-v3 peers cannot silently accept an incompatible packet set.
- Automated tests cover supplier invoice payload validation, out-of-order AP prerequisites, duplicate supplier reference rejection, payment metadata prerequisites, journal posting and reversal guards.
- CI run [50107032114](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50107032114) passed on commit `a797620ae6b8ceb5677fa9c214a61b43a1d84baa`: TypeScript, repository/domain tests, production build and PWA artifact validation.
- Physical two-device validation remains pending. The current branch has not yet been confirmed live on the Cloudflare Pages deployment.


## 2026-12-17 — purchase order lifecycle P2P replication (protocol v5)
- Purchase orders now emit durable outbox events for draft creation, manager approval, supplier-order confirmation and partial/full receipt updates.
- Receipt transitions now record the exact FIFO batch IDs on the affected purchase-order line. The receiver applies receipt metadata only after every referenced FIFO batch exists locally and matches the SKU, category and storage zone; it does not create duplicate inventory layers.
- Inbound order validation checks lifecycle metadata, quantities, estimated totals, approval/supplier fields, receipt values and unique FIFO provenance. Received quantities and lifecycle state cannot regress; existing order lines and quantities are not silently replaced.
- Supplier-invoice replication now depends on the corresponding received purchase order and its FIFO cost basis. The receiver validates billed quantity and received-cost basis against the synchronized order before accepting the invoice metadata.
- Warehouse role may apply inventory and purchase-order metadata; manager authorization remains required to accept conflicting purchase-order financial changes. Supplier invoice/payment metadata remains separately controlled.
- Protocol version is now v5 with mandatory `purchase-order-v1` handshake capability, preventing older peers from silently accepting the new entity type.
- Tests cover purchase-order packet validation, FIFO prerequisite staging, lifecycle regression rejection, durable create/approval/order/receipt outbox events and supplier-invoice reconciliation against received PO data.
- CI run [50108405656](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50108405656) passed on commit `b53cad1aa3bc5bea56c17965bfd6adec57f995c3`: TypeScript, repository/domain tests, production build and PWA artifact validation.
- Remaining: real two-device validation of order approval, receipt, supplier invoice and payment replication; PWA install/offline tests; server-enforced authorization.


## 2026-12-17 — headless mobile browser QA and product identity correction
- A Cloudflare Browser Run headless Chromium session loaded the deployed PWA at a 390×844 mobile viewport with JavaScript enabled. The accessibility tree contained the app root, header controls, all primary navigation tabs and the overview workspace; the earlier blank-screen failure was not reproduced.
- That browser inspection exposed a product-identity defect: the rendered document title and header still said `بیلیون حساب`. Corrected `index.html`, `HeaderBar` and the background image's accessible description to identify the destination product as `حساب`; the manifest already used Hesab.
- CI run [50109667777](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50109667777) passed on commit `88478e4dd7778c7091f3878fa9dd0212ab4a44e0`.
- The corrected UI is deployed as [deployment 7af09b95](https://7af09b95.hesab-billion-integration-preview.pages.dev). The stable project URL `https://hesab-billion-integration-preview.pages.dev` was also opened successfully in headless Chromium; the document title, image accessible name and header all identify Hesab, and the accessibility tree exposes the seven primary module tabs. Physical Android install/standalone/offline checks remain pending.


## 2026-12-17 — post-branding browser acceptance
- Cloudflare Browser Rendering returned HTTP 200 for the stable Pages URL at a 390×844 mobile viewport.
- Verified document title: `حساب — سامانه جامع مالی و زنجیره تأمین`.
- Verified header brand and background accessible image description use `حساب`, not Billion.
- Verified primary navigation tabs: نمای کلی، اسناد، فاکتورها، انبار FIFO، خزانه‌داری، گزارش‌ها، همگام‌سازی.
- Exact deployed build tested: [7af09b95](https://7af09b95.hesab-billion-integration-preview.pages.dev), commit `88478e4dd7778c7091f3878fa9dd0212ab4a44e0`. The stable URL also resolved to the corrected branding.
- This is headless mobile-browser acceptance only; it does not prove PWA installation, standalone launch, offline reload, service-worker update or physical-device P2P behavior.


## 2026-12-17 — PWA runtime inspection in headless Chromium
- On the stable Pages URL, the browser reported `document.readyState=complete`, service-worker support, an activated registration at `/sw.js`, and an active controller.
- The active cache was `hesab-shell-v2` during the initial runtime inspection; the corrected build now uses `hesab-shell-v3`.
- The fetched web manifest reports `display=standalone`, `start_url=/`, `scope=/`, and the Hesab app name.
- No browser console errors or page errors were captured during initial load.
- Offline reload has not yet been verified; the first attempt was rate-limited by the browser service and was not retried. Physical Android installation remains pending.


## 2026-12-17 — offline shell hardening (service worker v3)
- Bumped the app-shell cache to `hesab-shell-v3`; install precaches absolute same-origin URLs for `/`, `/index.html`, the manifest and icon.
- Navigation fallback now looks up absolute cache keys for the root/index shell and returns a small Persian offline diagnostic page (HTTP 503) only when no cached shell exists.
- Updated the service-worker test harness to normalize Cache API absolute URLs and added regression tests for absolute precache keys and the empty-cache offline diagnostic.
- CI run [50111515944](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50111515944) passed all steps: TypeScript validation, repository/domain tests, production build and PWA artifact validation.
- Cloudflare Pages deployment [d76aa995](https://d76aa995.hesab-billion-integration-preview.pages.dev) completed successfully from commit `43163a1044bc8fff728d55978f304e7fb35bb506`.
- Headless browser confirmed the stable preview loads with the Hesab title, active service-worker controller, `hesab-shell-v3` cache and cached `/index.html`. An attempted offline reload ended with Chromium `ERR_FAILED` and did not yield a verifiable post-navigation DOM; therefore true offline navigation remains **unverified**, not passed.

## 2026-12-17 — overview ledger balances made data-derived
- Replaced the overview's static sample account balances and percentages with the five largest account balances calculated from posted journal lines.
- Account summaries normalize Persian/Arabic numerals, aggregate debit/credit per account code, exclude draft journals and sort by absolute balance.
- Removed the fabricated 72% bank-reconciliation indicator; the overview now links to the reconciliation workflow without implying an unmeasured completion rate.
- Added domain tests for Persian-number parsing, posted-only aggregation, debit/credit net balance, empty data and invalid limits.
- CI for UI integration commit `b5428b3b2d831f5f57293cfd3f33df8b29e1de4c` passed (run 50129616497).
- Final copy-only cleanup commit `a15d112d70e1e39a305ec4e20e8a25d8b360de5b` is undergoing CI; do not treat it as validated until the run completes.


## 2026-12-18 — PWA base-path correction
- Vite, the web manifest and service-worker registration now use paths relative to the deployment base. This supports root hosting and project-subpath hosting without requesting the main bundle from the wrong origin path.
- The service worker now scopes navigation, precache and asset caching to its actual registration scope. Cache v5 forces clients to discard the older root-only shell cache.
- Automated tests cover the root path and `/Hesab/`; CI run [50187683581](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50187683581) passed.
- Cloudflare Pages deployment [0e3c351c](https://0e3c351c.hesab-billion-integration-preview.pages.dev/) is live from commit `2a4adcc8a810a8b5503d7aa0c8c22833a1602303`. Browser-level confirmation of this exact deployment is still pending.


## 2026-12-18 — resumable pairing token handoff
- Peer registry records the invitation ID together with each accepted peer's token and Ed25519 public key in one atomic registry write.
- Repeating the same signed acceptance is idempotent and returns the already-installed token, covering interruption after the registry commit.
- A 24-hour recovery receipt plus authenticated `POST /pairing/recover` returns the current token only when invitation ID, device ID, fingerprint and active registry entry all match. Revoked peers cannot recover credentials.
- SyncWorkspace now exposes an explicit recovery action when the original signed response packet is still present.
- CI run [50188293307](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50188293307) passed.
- Still pending: physical-device recovery drill, automatic reciprocal-completion tracking, coordinated remote revocation and native/background relay support.


## 2026-12-18 — coordinated peer revocation
- Added `MESH_REMOTE_ADMIN_ENDPOINTS`, a separate per-peer HTTPS operator credential map. The server never treats a peer sender token as an operator credential.
- Local revocation is propagated to every remaining peer in the registry. Remote nodes perform local-only revocation under a coordinator header to prevent recursive fan-out.
- The API reports per-peer outcomes; missing configuration, HTTP errors and timeouts remain `pending`, never global success.
- CI run [50188704201](https://github.com/mehranbakhtarani-gif/Hesab/actions/runs/50188704201) passed.
- Real three-node propagation remains unverified until distinct operator credentials and three reachable devices are configured.

## 2026-12-18 — deployed PWA smoke check
- Cloudflare Chromium loaded [deployment 379c9618](https://379c9618.hesab-billion-integration-preview.pages.dev/) at a 390×844 mobile viewport; HTTP status was 200, page title was Hesab and the dashboard rendered inside `#root`.
- The served manifest returned `short_name=Hesab`, `display=standalone` and `start_url=./`.
- Service-worker registration was present. The first-navigation check observed the worker in `activating` state with no controller; verify after a second navigation in a persistent browser and on a physical Android device.


## 2026-12-18 — autonomous relay worker
- Added a Node-service relay worker on the intermediary. It scans the durable mailbox for one-hop relay envelopes, retains original signed request metadata, and forwards through a distinct target-side relay-operator credential.
- The destination validates the relay operator, origin, intermediary, target and bounded hop metadata before storing the envelope in its own inbox.
- The intermediary deletes its local copy only after the destination confirms durable enqueue. Failures persist retry state with exponential backoff (5 seconds to 15 minutes) and resume after process restart.
- CI tests cover success, duplicate confirmation, missing target, invalid origin binding and restart-safe retry.
- The Node host must remain running; this is not a native phone companion and does not remove carrier/CGNAT reachability constraints.
- Real two-host TLS/restart and three-device carrier acceptance remain open.


## 2026-12-18 — background reciprocal pairing monitor
- The Node service now polls each configured remote operator endpoint every 60 seconds by default, independently of whether the PWA is open.
- It checks whether every remote peer registry contains this device, persists the complete/partial result atomically, and serves the latest cached status through the authenticated reciprocal-status endpoint.
- Poll interval is configurable through `MESH_RECIPROCAL_POLL_INTERVAL_MS`; monitor starts only when a durable peer registry and remote operator endpoints are configured.
- Automated tests cover complete status, partial status and state reload. Real three-node continuous-polling acceptance remains open.


## 2026-12-18 — Linux service packaging
- Added a hardened systemd service unit and install guide for an always-on Linux relay host.
- The service runs unprivileged, restarts on failure, starts after network-online, and keeps spool, peer registry, relay retry and pairing monitor state in a protected persistent directory.
- Real-host boot/network recovery validation remains open; this is not a native Android/iOS companion.
