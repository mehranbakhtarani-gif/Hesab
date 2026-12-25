# Bank reconciliation session P2P synchronization

## Current implementation

- Reconciliation sessions are stored in the device's IndexedDB `meta` store under the `bankReconciliation:` namespace.
- `saveBankReconciliationSession(..., publishToPeers = true)` persists the session, last-session pointer and any append-only review event together with a durable `BANK_RECONCILIATION_SESSION` P2P publication intent through `persistLocalMetaEntriesAtomically`.
- The receiver validates the authenticated peer identity before calling `mergeIncomingBankReconciliationSession`; the receive path persists the merged session before acknowledging the packet.
- Review events are deduplicated by immutable event ID. Reuse of an event ID with different content is rejected.
- Different statement baselines are not automatically merged. Conflicting active review decisions remain pending, and a voucher cannot be confirmed in more than one session.
- Encrypted backup export includes bank reconciliation sessions and audit events.

## Important boundary

Bank reconciliation sessions use a dedicated P2P/meta-store protocol. They are not one of the 30 `SHARED_STORAGE_KEY_MAP` records and are not currently replicated by the Supabase live shared-record `snapshot/pull/apply` API. Encrypted backup inclusion is not equivalent to live cloud synchronization.

If the product requirement is that reconciliation sessions must also converge through Supabase live sync, add a dedicated cloud representation, authorization/retention rules, conflict semantics and authenticated round-trip tests. Do not silently treat backup as live sync.

## Acceptance still required

1. Add an end-to-end test that creates a reconciliation session on one device, publishes it to a paired peer, and verifies the receiver's durable IndexedDB meta record before ACK.
2. Test review-event convergence, duplicate event retry, conflicting decisions, baseline mismatch and duplicate voucher assignment across devices.
3. Test sender restart after local commit but before P2P delivery; the durable publication intent must replay.
4. Test receiver restart after durable persistence but before ACK; retry must be idempotent.
5. Include the session in encrypted cloud backup upload/read-back/restore acceptance. If live Supabase sync becomes a requirement, add that as a separate gate.
6. Verify on three physical devices and real networks; browser simulation is not proof of carrier NAT behavior.
