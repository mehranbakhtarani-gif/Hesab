# Local Shared Sync Backend — Implementation Specification

Status: PostgreSQL/PostgREST container foundation and checksum-verified migration runner implemented on `feat/self-hosted-postgres-lan-foundation`; Express API adapter and end-to-end acceptance remain incomplete.

Target branch: `integration/final-main-merge-v2` (candidate only). This document is not a deployment approval.

## Verified repository facts

- The shared-sync contract is implemented in the Supabase Edge Function at `supabase/functions/hesab-shared-api/index.ts`.
- The current LAN `server.ts` serves the PWA, health/AI/FX endpoints and the `/api/mesh/*` relay. It does not implement the canonical ERP shared-sync API.
- The current LAN Compose file starts only the Node application and Caddy. It has no PostgreSQL service and no canonical record database.
- The SQL migrations use PostgreSQL features plus Supabase conventions: roles `anon`, `authenticated`, `service_role`; the `extensions.digest` function from pgcrypto; and PostgREST-style RPC/table access.
- The Edge Function uses Supabase JS and Deno APIs, so it cannot be mounted directly as a Node/Express route without a runtime or adapter change.
- The root package does not currently declare a PostgreSQL driver. Avoid adding one until the lockfile is deliberately regenerated and validated.

## Chosen self-hosted topology

1. PostgreSQL 16 is the canonical local database and owns records, versions, idempotency receipts, change events, audit events, sessions and cursors.
2. PostgREST is private to the Docker network. It exposes the existing SQL tables/RPCs to the Node API adapter; it is never published to the LAN.
3. The existing Express server becomes the only public API boundary. It implements the same `POST /functions/v1/hesab-shared-api` request/response contract expected by the current client.
4. Caddy remains the TLS entry point. The PWA and shared API use the same origin, avoiding browser CORS dependence on public internet.
5. The PostgreSQL volume is persistent. Backups use `pg_dump` and restore drills are part of acceptance; the mesh spool is not a substitute for this database.

PostgREST is selected to avoid introducing a Node SQL driver and lockfile churn. The Node adapter must keep the service-role JWT and PostgREST URL server-side; neither may be sent to the browser. The PostgREST service must not publish a host port.

## PostgreSQL bootstrap requirements

Before applying application migrations, the database image/init process must:
- create the `extensions` schema and install `pgcrypto` into it;
- create the `anon`, `authenticated`, and `service_role` roles expected by the migrations;
- give `service_role` the required database/schema/table/sequence/function privileges and a controlled bypass-RLS capability;
- configure PostgREST to use an authenticator role that can switch only to the intended API roles;
- configure a strong random JWT secret and issue the service-role JWT only to the server container;
- apply migrations in timestamp order, failing startup on any migration error.

Do not expose PostgREST or the PostgreSQL port to the LAN by default. A future explicit database-admin profile may publish PostgreSQL only on a trusted management interface.

## API adapter requirements

The Express adapter must preserve the client contract exactly:
- `setup` and `login`: device allowlist, shared-password scrypt verification, bootstrap-token verification, IP-based rate limit, one active session per device slot, and session/audit persistence;
- `snapshot`: complete current record state and latest event cursor;
- `pull`: bounded event pages, cursor progression and full-snapshot recovery when the retained event window has a gap;
- `apply`: one atomic RPC call, optimistic versions, stable operation UUID, payload-hash idempotency, and structured terminal errors/conflicts;
- `logout`: revoke the persisted session and write an audit event.

The adapter must validate request size, JSON shape, action, device ID, bearer session and origin policy. It must not trust a device ID supplied in the body as proof of session identity. All data operations must use the authenticated session's device ID.

## Migration findings and required safeguards

- `hesab_apply_record_batch` uses `extensions.digest`; pgcrypto must exist in the `extensions` schema before this migration is applied.
- The first auth migration seeds a bootstrap-token hash. A self-hosted deployment must generate a fresh random bootstrap secret at first installation and ensure its hash matches the database value. Never reuse a checked-in/default secret as a production credential.
- The three-device allowlist is intentionally fixed to `mehran_mobile`, `ehsan_mobile`, and `shop_laptop`; changing it requires coordinated application, SQL, and test changes.
- Operation receipts are intentionally retained indefinitely for safe idempotent retries. Their growth requires monitoring and an explicit archival/retirement policy; do not prune them using the event-retention function.
- Legacy receipts with a null payload hash cannot be transparently replayed. Keep the existing terminal error and immutable local batch; provide an explicit, audited manual recovery procedure rather than silently changing the payload or deleting the batch.
- Existing Supabase RLS/revoke/grant statements must be tested against the self-hosted role model. Do not weaken them to make a local smoke test pass.

## Acceptance gates before calling LAN sync ready

1. Clean-volume install applies every migration on PostgreSQL 16.
2. A second boot preserves records, sessions and receipts.
3. Setup can occur only once with the generated bootstrap secret; wrong secrets and rate-limit overflow are rejected.
4. Login/logout/session revocation work, including expired and revoked sessions.
5. A batch with multiple records commits all or none.
6. Replaying the same operation ID and payload returns the original receipt; changed payload or another device is rejected.
7. Stale versions return a conflict without partial writes.
8. Pull paging, cursor restart and snapshot recovery work after event retention.
9. A verified custom-format `pg_dump` backup can be restored with a pre-restore safety snapshot and migration reconciliation.
10. Backup and restore reproduce records, event cursor and operation receipts.
11. Three actual devices on the same LAN can create, edit, delete, disconnect, reconnect and converge without public internet access.
12. Playwright verifies the deployed LAN PWA and the API flows; unit and PostgreSQL integration tests run in CI.

Until all gates pass, the LAN package is a deployment scaffold, not a production-ready shared accounting server.
