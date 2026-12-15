#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
sh start.sh
open 'http://127.0.0.1:4317'
