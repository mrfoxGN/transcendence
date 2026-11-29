# MySQL backup and restore

Run commands from the repository root. The Compose service uses
`databack/mysql-backup`, pinned to the tested image digest. Its built-in commands
replace the old `backup.sh` and `restore.sh`; no host cron is required.

## Automatic backups

The service starts after migrations, takes a backup immediately, then repeats
every 1440 minutes (24 hours) while running. This replaces the old 03:00 schedule.
Docker and the host must remain running. Restarting the service takes another
immediate backup and resets the interval. Check execution and failures with:

```sh
docker compose --env-file .env -f devops/docker-compose.prod.yml logs --tail=50 backup
```

Only the application MySQL database is included, with routines and triggers.
Uploaded files are excluded. New snapshots are compressed `.tgz` archives under
`backups/`, mounted at `/backups` in the container. Retention is seven days,
using the tool's timestamped archive names. Old directory-format snapshots are
preserved; they are not converted or restored by the new command.

The container uses UID 0 to write to the existing restricted backup directory.
It has no published ports and connects through the internal database network.
Protect the host directory: database archives contain private application data.
The existing directory permissions are not relaxed by this change.

## Manual backup

```sh
make backup
```

This runs the same image once. Avoid overlapping manual and scheduled backups
or deployment/schema changes. A backup on the same disk does not protect against
loss of that disk. Check the archive name and successful completion in the output.

## Restore

Start the stack with healthy MySQL, then select an existing new-format archive:

```sh
make restore BACKUP=backups/db_backup_YYYY-MM-DDTHH-MM-SSZ.tgz
```

Use the actual filename from `backups/`. The target checks tar/gzip readability
and asks you to type `RESTORE`. It then stops Backend and scheduled backups,
imports the archive using the image's native restore command, and starts those
services again only after success. A failed import leaves them stopped for
investigation. If validation or confirmation fails, they are not stopped.
Readability alone does not prove a dump can be restored; test recovery too.

Restore replaces backed-up tables; this is an in-place import, not a clean-volume
rebuild. Tables created after the snapshot may remain. Changes to backed-up data
since the snapshot can be lost. Use a compatible application version/schema.
Uploaded files, MySQL system users, `.env`, certificates, images and monitoring
history are not restored. Verify login and a real database operation afterward:

```sh
make health
```

The old `backups/TIMESTAMP/mysql.sql.gz` snapshots remain available for a manual
SQL import, but `make restore` now accepts only the image's `.tgz` archive format.
