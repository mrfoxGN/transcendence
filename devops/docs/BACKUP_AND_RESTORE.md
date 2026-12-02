# MySQL and uploaded-file backup and restore

Run commands from the repository root. The pinned `databack/mysql-backup` image
handles MySQL dump/import and the automatic schedule. One short script,
`devops/scripts/backup-files.sh`, copies uploaded files with `cp -a` after the
database dump. The image then writes `mysql.tgz` beside that copy:

```text
backups/2026-11-30T12-00-00Z/
├── mysql.tgz
└── files/
```

There is no combined archive and no custom restore script. `files/` is a plain
copy of the complete `backend_storage` volume, preserving ownership and permissions.
Do not copy the live MySQL data directory: the database still needs dump/import.

## Automatic backups and retention

The service starts after migrations, backs up immediately, then repeats every
1440 minutes (24 hours). Docker and the host must remain running. Restarting
Backup takes another immediate snapshot and resets the interval. No host cron
is required. Inspect results with:

```sh
docker compose --env-file .env -f devops/docker-compose.yml logs --tail=50 backup
```

The image supplies `NOW` to the file-copy script. Compose uses the same value in
`DB_DUMP_FILENAME_PATTERN` to save the database at `<timestamp>/mysql.tgz`.
The script removes timestamp-named folders older than seven days based on folder
modification time. Native seven-day retention still applies to older root-level
`db_backup_*.tgz` database archives. Other directories are left alone.

A failed copy or upload can leave an incomplete folder. Use only a completed
backup containing both a valid `mysql.tgz` and `files/`; inspect worker errors.
Backups remain on the local disk and are not an off-machine recovery copy.
The service runs as UID 0, has no published ports, and uses the internal database
network. Protect `backups/` because it contains private database and file data.

## Manual backup

```sh
make backup
```

This uses the same native dump command and file-copy script once. Avoid overlapping
manual and automatic backups, deployments or migrations. Live database/file
backups are not atomic: pause Backend and the scheduled Backup worker for a
coordinated manual snapshot, then start them again after `make backup` succeeds.
The database includes routines; trigger backup is not enabled (the current
database has no triggers).

## Restore a folder

Start the stack with healthy MySQL, then select the folder name, without `backups/`:

```sh
make restore BACKUP=2026-11-30T12-00-00Z
```

Replace this example with an existing completed backup folder. There is no
confirmation prompt. Make stops Backend and scheduled Backup, imports
`<folder>/mysql.tgz`, then copies `<folder>/files/.` back to the uploads volume
with `cp -a`. It restarts both services only if both operations succeed.
The Backup restart immediately creates another snapshot.

Matching files are overwritten; files absent from the backup are not deleted.
Database import is also in place: unrelated tables can remain. Recovery is not
transactional; failure can leave partially recovered data and services stopped.
Use a compatible application version/schema, inspect errors, and verify an
expected login, database records and an uploaded file after recovery. `/health`
alone does not prove database or file recovery.

MySQL system users, `.env`, certificates, images and monitoring history are not
covered. Existing archive backups are preserved but `make restore` now selects
folders, not archives. To import an older native MySQL-only archive, use the
image's `restore --target=/backups <file>.tgz` command during maintenance;
it does not restore uploaded files. Earlier experimental combined archives must
first be unpacked into a folder containing `mysql.tgz` and `files/`.
