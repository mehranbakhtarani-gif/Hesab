# Local PostgreSQL shared workspace

The LAN deployment uses PostgreSQL as the canonical shared record store and PostgREST as an internal-only database HTTP gateway. The browser talks to the existing Hesab shared-sync contract at `/api/shared-sync`; the Express server authenticates requests and accesses PostgREST using a short-lived service-role JWT. PostgreSQL is not published to the LAN.

## First installation

1. Copy `deploy/lan/.env.example` to `deploy/lan/.env`.
2. Generate independent hexadecimal secrets for all five values (for example, `openssl rand -hex 32`). Hex values also avoid URL-encoding problems in the Postgres connection string. Keep `HESAB_BOOTSTRAP_TOKEN` available only to the operator performing the first setup. Do not commit `.env`.
3. Set `HESAB_HOSTNAME` to a LAN DNS name resolving to the server. Keep `HESAB_HTTPS_PORT=443` for normal installations; choose another free host port only when 443 is already occupied.
4. Start with `docker compose --env-file deploy/lan/.env -f docker-compose.lan.yml up -d --build`.
5. Export Caddy's local root certificate with `docker compose --env-file deploy/lan/.env -f docker-compose.lan.yml cp caddy:/data/caddy/pki/authorities/local/root.crt deploy/lan/caddy-root.crt`, then install that public certificate as a trusted CA on each device. Never export or distribute Caddy's private key.
6. Open `https://<HESAB_HOSTNAME>`. Complete the one-time shared-workspace setup using the bootstrap token and shared password. Then sign in on the other approved device slots.

The PostgreSQL volume is durable. The initialization scripts create a private migration ledger and apply the ordered Supabase-compatible migrations atomically. Do not delete the volume to apply updates.

## Updating an existing installation

Back up first. The initial bootstrap scripts are not rerun for an existing PostgreSQL volume. To apply newly added migrations, run the idempotent migration runner, which skips filenames already recorded in the private ledger and applies each new migration plus its ledger entry in one transaction: `docker compose --env-file deploy/lan/.env -f docker-compose.lan.yml exec -T db sh /docker-entrypoint-initdb.d/10-run-migrations.sh`.

## Security and operations

- PostgreSQL and PostgREST are on the private Compose network; only Caddy's HTTPS listener is published.
- The PostgREST service-role credential is generated per request by the Express adapter and is never sent to the browser.
- Use distinct values for PostgreSQL, authenticator, PostgREST JWT, session signing, and one-time bootstrap secrets.
- Keep the bootstrap token out of screenshots, logs, source control, and shared device notes. It is consumed by the first successful setup.
- Back up the PostgreSQL volume and test restore procedures before production use.
- Local accounting data and shared sync use the LAN PostgreSQL service; Gemini and live FX lookups still require external internet and are unavailable during a WAN outage.
- This package does not yet constitute multi-device acceptance. Test concurrent edits, conflict handling, offline retry, restart recovery, backup restore, and all three approved devices on the actual LAN before relying on it for accounting data.
## Automated recovery rehearsal

The LAN container acceptance workflow now creates a custom-format backup, deletes the test records, restores the database through the same operator script, and verifies that records, device sessions, and idempotency receipts survive. This validates the scripted recovery path in CI; it does not replace a scheduled restore rehearsal on the physical server.
