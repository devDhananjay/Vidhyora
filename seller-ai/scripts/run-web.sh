#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
# shellcheck disable=SC1091
. ./.env
set +a
exec .venv/bin/gunicorn --bind 127.0.0.1:5071 --threads 4 --timeout 90 --no-control-socket 'seller_ai.app:create_app()'
