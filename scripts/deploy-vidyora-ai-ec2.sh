#!/usr/bin/env bash
# Deploy isolated Vidyora AI (seller-ai/) to EC2 behind /vidyora-ai on vidyora.co.in.
set -euo pipefail

PEM="${PEM:-/Users/meondev/Downloads/content.pem}"
HOST="${HOST:-ec2-user@3.7.13.124}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/seller-ai"
REMOTE_DIR="/home/ec2-user/VIDYORA/seller-ai"
SSH=(ssh -F /dev/null -i "$PEM" -o StrictHostKeyChecking=no -o IdentitiesOnly=yes)
RSYNC_SSH="ssh -F /dev/null -i $PEM -o StrictHostKeyChecking=no -o IdentitiesOnly=yes"

test -f "$PEM"
test -d "$SRC/seller_ai"

echo "=== 1) rsync seller-ai ==="
"${SSH[@]}" "$HOST" "mkdir -p '$REMOTE_DIR' '$REMOTE_DIR/data'"
rsync -az --delete \
  --exclude '.venv/' \
  --exclude 'data/' \
  --exclude '.env' \
  --exclude '.env.staging' \
  --exclude '__pycache__/' \
  --exclude '.pytest_cache/' \
  --exclude '.build/photo-vision-macos' \
  --exclude '*.pyc' \
  --exclude '.DS_Store' \
  -e "$RSYNC_SSH" \
  "$SRC/" "$HOST:$REMOTE_DIR/"

echo "=== 2) install python, venv, nginx, pm2 apps ==="
OWNER_EMAIL="${VIDYORA_AI_OWNER_EMAIL:-ops@vidyora.co.in}"
OWNER_PASSWORD="${VIDYORA_AI_OWNER_PASSWORD-}"
"${SSH[@]}" "$HOST" \
  env OWNER_EMAIL="$OWNER_EMAIL" OWNER_PASSWORD="$OWNER_PASSWORD" \
  bash <<'REMOTE'
set -euo pipefail
EMAIL="${OWNER_EMAIL:-ops@vidyora.co.in}"
PASSWORD="${OWNER_PASSWORD-}"
DIR=/home/ec2-user/VIDYORA/seller-ai
cd "$DIR"

sudo dnf install -y python3.12 python3.12-pip python3.12-devel gcc \
  java-17-amazon-corretto-headless >/tmp/vidyora-ai-dnf.log 2>&1 || {
  echo "dnf install failed; see /tmp/vidyora-ai-dnf.log"; tail -40 /tmp/vidyora-ai-dnf.log; exit 1;
}

if [ ! -d .venv ]; then
  python3.12 -m venv .venv
fi
.venv/bin/pip install --upgrade pip wheel >/tmp/vidyora-ai-pip.log 2>&1
.venv/bin/pip install -r requirements.txt >>/tmp/vidyora-ai-pip.log 2>&1

mkdir -p data
chmod 700 data

if [ ! -f .env ]; then
  umask 077
  cat > .env <<EOF
SELLER_AI_PREFIX=/vidyora-ai
SELLER_AI_DB=data/vidyora-ai.sqlite3
SELLER_AI_SECURE_COOKIE=1
SELLER_AI_REQUEST_MB=32
SELLER_AI_FILE_MB=8
SELLER_AI_DAILY_JOB_LIMIT=200
SELLER_AI_CONFIDENCE=0.75
SELLER_AI_PROVIDERS=development
SELLER_AI_PUBLIC_URL=https://vidyora.co.in/vidyora-ai
SELLER_AI_RAZORPAY_TEST_ENABLED=0
SELLER_AI_RAZORPAY_TEST_PLANS='{}'
EOF
  chmod 600 .env
  echo "created_env"
else
  # Keep existing secrets; force live URL/prefix/cookie.
  python3.12 - <<'PY'
from pathlib import Path
path = Path(".env")
text = path.read_text()
updates = {
    "SELLER_AI_PREFIX": "/vidyora-ai",
    "SELLER_AI_SECURE_COOKIE": "1",
    "SELLER_AI_PUBLIC_URL": "https://vidyora.co.in/vidyora-ai",
}
lines = []
seen = set()
for line in text.splitlines():
    if not line or line.lstrip().startswith("#") or "=" not in line:
        lines.append(line)
        continue
    key, _, _ = line.partition("=")
    key = key.strip()
    if key in updates:
        lines.append(f"{key}={updates[key]}")
        seen.add(key)
    else:
        lines.append(line)
for key, value in updates.items():
    if key not in seen:
        lines.append(f"{key}={value}")
path.write_text("\n".join(lines) + "\n")
print("updated_env")
PY
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

# Create owner once when catalogue is empty.
NEED_OWNER=$(.venv/bin/python - <<'PY'
import sqlite3
from pathlib import Path
import os
db = Path(os.environ.get("SELLER_AI_DB", "data/vidyora-ai.sqlite3"))
if not db.exists():
    print("yes")
else:
    conn = sqlite3.connect(db)
    try:
        count = conn.execute("select count(*) from users").fetchone()[0]
    except sqlite3.Error:
        count = 0
    print("yes" if count == 0 else "no")
PY
)
if [ "$NEED_OWNER" = "yes" ]; then
  if [ -z "$PASSWORD" ]; then
    PASSWORD="$(python3.12 -c 'import secrets; print(secrets.token_urlsafe(18))')"
  fi
  .venv/bin/python -m flask --app seller_ai.app create-owner \
    --email "$EMAIL" --password "$PASSWORD" --workspace 'Vidyora' >/tmp/vidyora-ai-owner.log 2>&1
  umask 077
  printf 'Email: %s\nPassword: %s\nURL: https://vidyora.co.in/vidyora-ai/\n' "$EMAIL" "$PASSWORD" > data/production-login.txt
  chmod 600 data/production-login.txt
  echo "owner_created"
else
  echo "owner_exists"
fi

# PM2 process file (no secrets inline; env_file loaded by wrapper)
cat > /home/ec2-user/VIDYORA/vidyora-ai.ecosystem.cjs <<'ECO'
module.exports = {
  apps: [
    {
      name: "vidyora-ai-web",
      cwd: "/home/ec2-user/VIDYORA/seller-ai",
      script: "scripts/run-web.sh",
      interpreter: "bash",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 20,
    },
    {
      name: "vidyora-ai-worker",
      cwd: "/home/ec2-user/VIDYORA/seller-ai",
      script: "scripts/run-worker.sh",
      interpreter: "bash",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_restarts: 20,
    },
  ],
};
ECO

# Ensure env vars are visible to PM2 children
cd /home/ec2-user/VIDYORA/seller-ai
set -a
# shellcheck disable=SC1091
. ./.env
set +a
pm2 delete vidyora-ai.ecosystem vidyora-ai-web vidyora-ai-worker >/dev/null 2>&1 || true
pm2 start scripts/run-web.sh --name vidyora-ai-web --interpreter bash || pm2 restart vidyora-ai-web --update-env
pm2 start scripts/run-worker.sh --name vidyora-ai-worker --interpreter bash || pm2 restart vidyora-ai-worker --update-env
pm2 save >/dev/null

# Nginx location for /vidyora-ai before catch-all /
CONF=/etc/nginx/conf.d/vidyora.conf
TS=$(date -u +%Y%m%d%H%M%S)
sudo cp "$CONF" "${CONF}.bak-${TS}"
if ! sudo grep -q 'location ^~ /vidyora-ai' "$CONF"; then
  sudo python3.12 - <<'PY'
from pathlib import Path
path = Path("/etc/nginx/conf.d/vidyora.conf")
text = path.read_text()
block = """
    location ^~ /vidyora-ai/ {
        proxy_pass http://127.0.0.1:5071/vidyora-ai/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
        client_max_body_size 50M;
    }

    location = /vidyora-ai {
        return 301 /vidyora-ai/;
    }

"""
marker = "    location / {"
if marker not in text:
    raise SystemExit("Could not find location / in vidyora.conf")
# Only inject into the first HTTPS server block occurrence of location /
idx = text.find(marker)
text = text[:idx] + block + text[idx:]
path.write_text(text)
print("nginx_patched")
PY
else
  echo "nginx_already_patched"
fi
sudo nginx -t
sudo systemctl reload nginx

sleep 1
curl -sS -o /dev/null -w 'local_health:%{http_code}\n' http://127.0.0.1:5071/vidyora-ai/api/health
curl -sS -o /dev/null -w 'local_ui:%{http_code}\n' http://127.0.0.1:5071/vidyora-ai/
pm2 describe vidyora-ai-web | sed -n '1,20p'
REMOTE

echo "=== 3) public checks ==="
curl -sS -o /dev/null -w 'public_ui:%{http_code}\n' https://vidyora.co.in/vidyora-ai/
curl -sS -o /dev/null -w 'public_health:%{http_code}\n' https://vidyora.co.in/vidyora-ai/api/health
echo "DEPLOY_VIDYORA_AI_OK"
echo "Login file on server (if newly created): $REMOTE_DIR/data/production-login.txt"
