#!/bin/sh
set -eu
: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_DIR:=/var/backups/hotel-os}"
: "${BACKUP_RETENTION_DAYS:=30}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$BACKUP_DIR/hotel-os-$STAMP.sql.gz"
pg_dump "$DATABASE_URL" --no-owner --no-privileges | gzip -9 > "$OUT"
if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ]; then
  openssl enc -aes-256-cbc -pbkdf2 -salt -in "$OUT" -out "$OUT.enc" -pass env:BACKUP_ENCRYPTION_KEY
  rm -f "$OUT"
  OUT="$OUT.enc"
fi
sha256sum "$OUT" > "$OUT.sha256"
if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  command -v aws >/dev/null 2>&1 || { echo "AWS CLI is required when BACKUP_S3_BUCKET is set" >&2; exit 1; }
  aws s3 cp "$OUT" "s3://$BACKUP_S3_BUCKET/${BACKUP_S3_PREFIX:-hotel-os}/$(basename "$OUT")" --sse AES256
  aws s3 cp "$OUT.sha256" "s3://$BACKUP_S3_BUCKET/${BACKUP_S3_PREFIX:-hotel-os}/$(basename "$OUT").sha256" --sse AES256
fi
find "$BACKUP_DIR" -type f -mtime +"$BACKUP_RETENTION_DAYS" -delete
echo "Backup completed: $(basename "$OUT")"