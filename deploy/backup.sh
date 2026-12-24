#!/bin/sh
# Kullanım: ./backup.sh          Geri yükleme: ./backup.sh restore backups/DOSYA.dump
set -eu
cd "$(dirname "$0")"
if [ "${1:-}" = restore ]; then
  docker compose stop app
  docker compose exec -T db pg_restore -U patronlar -d patronlar --clean --if-exists --single-transaction < "$2"
  docker compose start app
else
  mkdir -p backups
  f="backups/$(date -u +%Y%m%d-%H%M%S).dump"
  docker compose exec -T db pg_dump -U patronlar -Fc patronlar > "$f.part"
  mv "$f.part" "$f"
  find backups -name '*.dump' -mtime +14 -delete
  echo "$f"
fi
