#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if ! docker compose ps --status running --services db 2>/dev/null | grep -qx db; then
  sh start.sh
fi
echo '已选择自由练习库 shop。输入 SHOW TABLES; 查看表，输入 exit 退出。'
exec docker compose exec -e LANG=C.utf8 -e LC_ALL=C.utf8 db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysql --default-character-set=utf8mb4 -ustudent shop'
