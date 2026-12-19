# Backup and restore for LAN deployments

## Create a database backup

Run from the repository root while the Compose stack is running:

```sh
sh deploy/lan/backup.sh
```

The script creates a PostgreSQL custom-format dump under `backups/` and a matching SHA-256 file. A custom-format dump is transactionally consistent while PostgreSQL remains online. The script refuses to overwrite an existing backup and restricts local file permissions.

You can supply an explicit destination:

```sh
sh deploy/lan/backup.sh /secure/off-host/hesab-before-upgrade.dump
```

Copy both the dump and its `.sha256` file to encrypted off-host storage. Protect the Compose `.env` file separately: it contains the secrets needed to operate the installation. Do not store backups only on the same disk as the database.

## Restore a backup

**Restore replaces the entire `hesab` database and is destructive.** First verify that the target is the intended LAN server and that the backup is the required recovery point. The matching checksum file must be present.

```sh
HESAB_CONFIRM_RESTORE=YES sh deploy/lan/restore.sh /secure/off-host/hesab-before-upgrade.dump
```

The script verifies the checksum, stops Hesab and PostgREST, recreates the database, restores the dump, and starts the services again. It does not delete the PostgreSQL volume or recreate cluster roles. Restore is intended for the same initialized PostgreSQL cluster; for disaster recovery onto a new host, first deploy the Compose stack with the same protected secrets so the database roles and extensions are initialized, then restore the dump.

If restore or the final health check fails, keep the application stopped and inspect:

```sh
docker compose --env-file deploy/lan/.env -f docker-compose.lan.yml ps
docker compose --env-file deploy/lan/.env -f docker-compose.lan.yml logs db postgrest hesab
```

Do not resume accounting work until the restored workspace, device logins, and representative records have been checked. Keep a second verified backup before any destructive recovery operation.

## Recovery limitations

This database dump covers PostgreSQL records, schema, migration ledger, sessions, and sync receipts. It does not include the Compose environment file, Caddy's certificate authority data, or the Hesab container's separate `/data` volume. Back up those assets separately using encrypted storage and an appropriate host-level procedure. Never distribute Caddy private keys or application secrets.

A successful CI restore rehearsal is not a substitute for periodically restoring a real backup on the target host and verifying actual accounting records.
