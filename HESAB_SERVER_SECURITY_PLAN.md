# Hesab server-side security implementation plan

## Current verified boundary

The current application is a browser-first PWA. Accounting records, the active role preference, audit events and the sync outbox are stored in the browser's IndexedDB database named `hesab_local_first`. Repository functions enforce role capabilities before local mutations, but the role is selected/stored by the client.

The deployed Cloudflare Pages project currently serves a static build (`uses_functions: false`). Repository inventory does not contain a server API, authentication middleware, tenant membership service, database migration set or row-level security policy.

Therefore, the current role checks are useful application controls, not a security boundary. A user who can alter browser state or call client code can impersonate a local role. Do not describe the current build as secure multi-user accounting software.

## Required trust model

1. Authentication: the server validates an identity/session. The client never self-asserts a trusted user ID.
2. Workspace membership: the server resolves the authenticated user's membership and role for each workspace. The browser cannot choose or elevate its own role.
3. Tenant isolation: every persisted server-side business row is scoped to a server-issued workspace/tenant ID. Cross-tenant reads and writes are denied by database policy and API validation.
4. Authorization: all financial mutations are authorized server-side against the membership role and the operation capability. Hiding a UI button is not authorization.
5. Audit integrity: audit actor, workspace, timestamp and operation identity are assigned/validated by the server. Ordinary clients cannot update or delete committed audit rows.
6. Idempotency: mutation endpoints accept an idempotency key scoped to workspace and actor; the server stores the request hash and result atomically. Reuse with a different payload is rejected.
7. Validation: the server validates accounting invariants, references, amounts, dates, state transitions and journal balancing independently of browser validation.
8. Sync security: peer-to-peer payload encryption remains end-to-end. Any relay/server authenticates device membership, limits workspace/device access and stores opaque encrypted envelopes only; it must not claim to validate plaintext accounting data it cannot decrypt.
9. Recovery: backup export/import is authenticated and workspace-scoped. Restore requires elevated authorization, integrity verification and a server-recorded audit event where server persistence is used.

## Minimum role capability matrix

| Capability | Accountant | Manager | Warehouse |
|---|---:|---:|---:|
| Read permitted workspace accounting data | Yes | Yes | Restricted |
| Create/manage invoices and supplier AP | Yes | Yes | No |
| Post/approve journals | Per current domain policy | Yes | No |
| Manage inventory and goods receipt | Restricted | Yes | Yes |
| Manage fixed assets | Per current domain policy | Yes | No |
| Change fiscal settings / close year | No | Yes | No |
| Restore workspace backup / destructive reset | No | Yes | No |
| Resolve financial sync conflicts | No | Yes | No |

The final matrix must be reconciled with `src/types.ts` and `USER_ROLES` before server implementation. The matrix above is a security design checklist, not a new source of truth.

## API and persistence contract to implement after backend selection

- Resolve a workspace membership from the authenticated session on every request.
- Expose commands for domain operations rather than unrestricted table writes (for example: create invoice, post journal, receive purchase-order line, record supplier payment, close fiscal year).
- Execute each financial command in a database transaction that writes business state, journal effects, idempotency result and audit event atomically.
- Apply tenant predicates and role policies at the database layer as defense in depth.
- Deny by default; unknown roles, missing memberships, stale sessions and unrecognized operation types fail closed.
- Add request-size limits, schema validation, rate limiting, structured security logs and key rotation.
- Keep offline-first local writes as a local draft/outbox until the authenticated server accepts the command. Do not mark a financial mutation server-committed based only on local IndexedDB success.
- Define conflict behavior explicitly: server revisions and idempotency determine acceptance; never use last-write-wins for financial records.

## Backend selection gate

No backend provider is currently configured in this repository. Before adding production auth, database policies or secrets, confirm the intended provider and existing account/project. Candidate architectures may include Cloudflare Pages Functions/Workers with a managed database, or an existing Supabase deployment, but neither should be provisioned or assumed without an explicit decision.

Required inputs for implementation:
- authoritative backend/provider and existing project (if any);
- identity provider and sign-in method;
- tenant/workspace model and invitation/role administration rules;
- whether the server stores financial records or only authenticates and relays encrypted P2P envelopes;
- backup retention, data residency and recovery requirements.

## Acceptance tests

- Anonymous request cannot read or mutate workspace data.
- User from workspace A cannot read, mutate or infer identifiers/data from workspace B.
- Accountant cannot invoke manager-only commands by editing localStorage/IndexedDB, changing UI state or calling endpoints directly.
- Warehouse cannot post journals or access restricted financial records.
- Expired/revoked sessions and removed memberships fail closed.
- Duplicate idempotency key with identical payload returns the original result; changed payload is rejected.
- Concurrent requests cannot overpay a supplier invoice, over-receive a purchase order, double-post a journal or close a fiscal year twice.
- Audit events cannot be altered/deleted by normal application users.
- Tampered, replayed or cross-workspace sync envelopes are rejected.
- Automated tests cover database policy and API authorization, not only React visibility or client repository checks.

## Release decision

Until backend selection, server-side authentication, tenant isolation and authorization are implemented and independently tested, multi-user production release remains blocked. The local-first PWA may continue as a controlled preview with synthetic/test data and explicit disclosure that role enforcement is client-side.
