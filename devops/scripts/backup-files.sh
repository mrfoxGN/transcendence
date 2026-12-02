#!/bin/sh
set -eu

BACKUP="/backups/$NOW"
mkdir "$BACKUP"
cp -a /uploads "$BACKUP/files"
find /backups -mindepth 1 -maxdepth 1 -type d \
    -name '20??-??-??T??-??-??Z' -mmin +10080 -exec rm -rf {} +
