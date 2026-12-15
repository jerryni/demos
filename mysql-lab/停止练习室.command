#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
docker compose stop
echo '练习室已停止，自由练习数据和学习进度均已保留。'
