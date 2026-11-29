# Disaster recovery: local MySQL

Run commands from the repository root. Current backups cover **MySQL only**.
The native backup image creates `.tgz` archives at startup and every 24 hours,
with seven-day retention. See [Backup and restore](BACKUP_AND_RESTORE.md).
Dated drill reports describe previous implementations, not current commands.

## First response

1. Inspect `make status` and service logs. Preserve existing volumes and logs;
   do not use `make fclean` or delete volumes while investigating.
2. If only a container failed and volumes are intact, restart the service and
   verify the application before deciding that a restore is needed.
3. Select a known-good archive from `backups/`. Keep a copy of surviving data.
   Check the timestamp: a fresh startup backup may contain an empty database.
4. Confirm the application image and database schema are compatible with the
   chosen snapshot. Rehearse recovery in an isolated stack when data matters.

## Recover MySQL

If necessary, run `make up` to recreate the stack. This runs migrations and takes
an automatic startup backup; keep using your selected earlier archive.

```sh
make restore BACKUP=backups/db_backup_YYYY-MM-DDTHH-MM-SSZ.tgz
curl --cacert devops/nginx/certs/fullchain.pem https://localhost/health
```

Replace the placeholder with the actual filename. Restore starts immediately without confirmation or an archive precheck; it
stops Backend and scheduled backups before importing.
It imports MySQL in place and starts those services only after success. On
failure, inspect the error before restarting them. An import may partially
modify data; stopping on error does not undo changes already applied.

Verify an expected account can log in and expected records exist. `/health`
alone does not check database queries. This command does not clear unrelated
tables or create a separate recovery environment.

## Recovery limits

Uploaded files are not backed up or restored, so recovered database records may
reference missing files. MySQL system users, `.env`, TLS keys, images, Grafana
state and Prometheus history need separate recovery material. Old SQL-only
snapshot directories remain on disk but are not accepted by the new `.tgz`
restore target.

All configured backups are on the local disk. Losing that disk also loses those
backups; whole-machine recovery needs a separate copy of both the archives and
private configuration. No off-machine copy or failure notification is configured.
