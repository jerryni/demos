#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! docker info >/dev/null 2>&1; then
  docker desktop start
fi
if [ ! -e .env ]; then
  (
    umask 077
    set -C
    for user in ROOT STUDENT READER WRITER; do
      printf 'LAB_%s=%s\n' "$user" "$(openssl rand -hex 18)"
    done > .env
  )
fi
docker compose up -d --wait "$@"
echo '打开 http://127.0.0.1:4317'
