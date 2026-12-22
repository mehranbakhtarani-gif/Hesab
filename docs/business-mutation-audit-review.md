# Business mutation and audit-persistence review

Date: 2026-12-22
Scope: current `feat/atomic-p2p-commit` source, centered on `src/App.tsx`, its state-owning callbacks, the shared business workspace components, and the local-first storage commit boundary.

## Authoritative commit invariant

`commitAuditedStorageBatch` is the authoritative UI mutation boundary. It serializes audited actions through `auditCommitQueueRef`, creates one immutable audit entry, adds `STORAGE_KEYS.auditLogs` to the same value batch, and then awaits either `commitDurableStorageBatch` or `commitBackupRestoreBatch`. Only after the durable operation resolves does it advance `auditLogsRef` and React audit state. A failed durable transaction therefore cannot publish the new audit event or the associated canonical business values.

The `persistDomainKey` fallback is also audited for keys present in `SHARED_STORAGE_KEY_MAP`: it compares the IndexedDB canonical value with the requested state, skips an already-committed value, and otherwise delegates to `commitAuditedStorageBatch`. This catches state-only callbacks without creating a second event for explicit handlers that already committed. The audit-log React effect updates only `auditLogsRef`; it intentionally does not persist the audit log through its own fallback effect, preventing self-referential audit recursion.

## Mutation paths traced

- User-facing shared business handlers in `App.tsx`: invoice issuance and linked FIFO/journal updates; journal create/edit/reversal; cheque create/update/settlement/void; inventory and FIFO movements; procurement and receiving; fixed-asset operations; bank transaction and reconciliation changes; party/account/operator and employee changes; currency and company/fiscal settings; cost centers, import dossiers, subcontract jobs, voucher templates, petty cash, recurring vouchers, loans, dye lots, warehouse slips, BOM formulas and installment plans.
- Multi-record operations reviewed as atomic batches include invoice issuance, import-dossier clearance, warehouse-slip issue with optional FIFO deduction, inventory variance, backup restore, selective reset, and bank reconciliation.
- Undo delegates to the same audited commit boundary. Backup import supplies the restored audit baseline while appending the restore event in the same durable transaction.
- Inbound P2P STATE_DELTA and STATE_BATCH, and conflict resolution, use the audited commit boundary with outbound P2P disabled where appropriate; the received inbox marker, lifecycle/tombstone changes, canonical records and local receive audit event share the durable transaction.
- Initial pairing/bootstrap snapshot creation and transport/outbox maintenance are replication infrastructure, not independent user business mutations. Their durable markers are committed by the storage layer.
- A source scan of App-owned React setters was cross-checked against the commit helpers. The few apparent setter-only clusters in inventory, customs clearance, and warehouse-slip workflows were verified to have their complete multi-key `commitAuditedStorageBatch` immediately before the setters; the scan's small context window had simply not included the commit.
- Shared workspace components inspected for direct persistence do not write canonical business records directly. Their direct `saveStored` / `localStorage.setItem` calls are presentation preferences or filters (table column preferences, saved filters, overview cards/mode, sidebar expansion, and cheque print calibration). The period-close manual checklist is a device-local optional sign-off checklist, not a canonical ledger mutation.

## Explicitly separate destructive and local-only paths

- `handleResetDemo` is an explicit destructive demo-data reset. It drains pending commit queues, closes peer connections, and clears the local-first database, vault, and peer journal before resetting React demo state. It intentionally removes the prior audit history along with demo data; it is not an ordinary business mutation and must remain clearly destructive in the UI.
- `beforeunload` writes a local snapshot mirror only. Authoritative snapshot creation/deletion uses the audited durable path.
- Role/session state, device credentials, display preferences, saved filters, and optional period-close checklist ticks are device-local settings, not shared accounting records. They are outside the business audit ledger by design.

## Regression coverage added

`tests/e2e/storage-atomicity.spec.ts` now asserts both sides of the audit invariant:
1. A successful new journal operation leaves the corresponding `ثبت سند جدید` / `اسناد` audit entry in the durable IndexedDB auditLogs row.
2. An injected IndexedDB transaction abort leaves the auditLogs row byte-for-byte equal to its pre-operation value, alongside the unchanged journal and outbox rows.
3. The actual App STATE_DELTA receive E2E asserts that an invalid packet creates no audit entry and that an accepted packet persists the receive audit entry with its inbox/lifecycle/canonical commit.

The existing undo E2E already asserts that the durable audit log contains the `بازگردانی عملیات` event after restoration.

## Findings and residual limits

No uncovered user-facing canonical business setter was identified in the inspected App handlers. The remaining risks are not evidence of an un-audited normal mutation: (a) the explicit demo reset intentionally clears audit history; (b) device-local checklist and preference writes are not part of the shared audit ledger; and (c) a full browser acceptance run is still required for the new regression assertions. This is a source trace plus targeted E2E coverage, not a cryptographic/tamper-evident audit ledger or a guarantee against a privileged local user modifying browser storage.
