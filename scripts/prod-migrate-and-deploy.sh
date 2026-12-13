#!/usr/bin/env bash
# Controlled prod migration + EC2 deploy for Antigravity expansion.
set -euo pipefail

PEM="${PEM:-/Users/meondev/Downloads/content.pem}"
HOST="${HOST:-ec2-user@52.66.204.66}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)"
SSH=(ssh -F /dev/null -i "$PEM" -o StrictHostKeyChecking=no -o IdentitiesOnly=yes)
SCP=(scp -F /dev/null -i "$PEM" -o StrictHostKeyChecking=no -o IdentitiesOnly=yes)
WT="/tmp/vidyora-platform-deploy"
DEPLOY_SRC="/tmp/vidyora-deploy-platform"
LOG="/tmp/vidyora-prod-deploy.log"

exec > >(tee "$LOG") 2>&1
echo "=== START $(date -u) commit=$COMMIT ==="

echo "=== 1) PROD MIGRATIONS ==="
"${SSH[@]}" "$HOST" 'mkdir -p /tmp/vidyora-migrations'
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261213_vidyora_platform_expansion/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/platform_expansion.sql"
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261213_site_visitor_device/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/site_visitor_device.sql"
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261213_visual_search_embeddings/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/visual_search_embeddings.sql"
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261214_cart_offer_pricing/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/cart_offer_pricing.sql"
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261214_consultation_slots/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/consultation_slots.sql"
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261215_seasonal_collections/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/seasonal_collections.sql"
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261216_customer_growth/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/customer_growth.sql"
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261217_insider_launch/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/insider_launch.sql"
"${SCP[@]}" \
  "$ROOT/prisma/migrations/20261218_gift_card_purchase_refunds/migration.sql" \
  "$HOST:/tmp/vidyora-migrations/gift_card_purchase_refunds.sql"

"${SSH[@]}" "$HOST" bash <<'REMOTE'
set -euo pipefail
cd /home/ec2-user/VIDYORA/app
set -a
# shellcheck disable=SC1091
. ./.env
set +a
test -n "${DATABASE_URL:-}"
# psql rejects Prisma's ?schema= query param
PSQL_URL="$(python3 -c 'import os,urllib.parse as u; p=u.urlparse(os.environ["DATABASE_URL"]); q=[(k,v) for k,v in u.parse_qsl(p.query, keep_blank_values=True) if k.lower()!="schema"]; print(u.urlunparse(p._replace(query=u.urlencode(q))))')"

echo "BEFORE:"
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -c "SELECT to_regclass('\"SiteVisitorDevice\"') AS visitor, to_regclass('\"LoyaltyAccount\"') AS loyalty, to_regclass('\"ProductVisualEmbedding\"') AS visual_emb;"

psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/platform_expansion.sql
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/site_visitor_device.sql
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/visual_search_embeddings.sql
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/cart_offer_pricing.sql
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/consultation_slots.sql
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/seasonal_collections.sql
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/customer_growth.sql
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/insider_launch.sql
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -f /tmp/vidyora-migrations/gift_card_purchase_refunds.sql

echo "AFTER:"
psql "$PSQL_URL" -v ON_ERROR_STOP=1 -c "SELECT to_regclass('\"SiteVisitorDevice\"') AS visitor, to_regclass('\"LoyaltyAccount\"') AS loyalty, to_regclass('\"ProductVisualEmbedding\"') AS visual_emb, to_regclass('\"JewelleryLook\"') AS look, to_regclass('\"ConsultationSlot\"') AS consultation_slot, to_regclass('\"GiftCardPurchaseRefund\"') AS gift_card_refund; SELECT column_name FROM information_schema.columns WHERE table_name='CartItem' AND column_name IN ('lineKey','bundlePercent','bundleSize') ORDER BY 1; SELECT column_name FROM information_schema.columns WHERE table_name='BridalConsultation' AND column_name IN ('slotId','meetingUrl') ORDER BY 1;"

psql "$PSQL_URL" -v ON_ERROR_STOP=0 <<'SQL' || true
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261213_vidyora_platform_expansion', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261213_vidyora_platform_expansion');
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261213_site_visitor_device', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261213_site_visitor_device');
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261213_visual_search_embeddings', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261213_visual_search_embeddings');
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261214_cart_offer_pricing', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261214_cart_offer_pricing');
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261214_consultation_slots', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261214_consultation_slots');
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261215_seasonal_collections', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261215_seasonal_collections');
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261216_customer_growth', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261216_customer_growth');
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261217_insider_launch', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261217_insider_launch');
    INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    SELECT gen_random_uuid()::text, 'manual-sql', NOW(), '20261218_gift_card_purchase_refunds', NULL, NULL, NOW(), 1
    WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261218_gift_card_purchase_refunds');
  END IF;
END $$;
SQL

rm -f /tmp/vidyora-migrations/*.sql
echo MIGRATION_OK
REMOTE

echo "=== 2) CLEAN WORKTREE BUILD ==="
cd "$ROOT"
git worktree remove "$WT" --force 2>/dev/null || true
rm -rf "$WT" "$DEPLOY_SRC"
git worktree add "$WT" "$COMMIT"
cd "$WT"
npm ci
npx prisma generate
npm run build

echo "=== 3) PACKAGE + PATH REWRITE ==="
rm -rf .next/standalone/public .next/standalone/.next/static
cp -R public .next/standalone/public
mkdir -p .next/standalone/.next
cp -R .next/static .next/standalone/.next/static
mkdir -p .next/standalone/prisma
cp prisma/schema.prisma .next/standalone/prisma/schema.prisma

mkdir -p "$DEPLOY_SRC"
cp -R .next/standalone/. "$DEPLOY_SRC"/
rm -f "$DEPLOY_SRC/.env"
rm -rf "$DEPLOY_SRC/public/uploads"
rm -f "$DEPLOY_SRC"/node_modules/.prisma/client/libquery_engine-darwin* 2>/dev/null || true
rm -rf "$DEPLOY_SRC"/node_modules/@img/sharp-darwin-* \
       "$DEPLOY_SRC"/node_modules/@img/sharp-libvips-darwin-* 2>/dev/null || true

# Rewrite Mac / worktree absolute paths baked into RSC manifests
find "$DEPLOY_SRC/.next" -type f \( -name '*.js' -o -name '*.json' \) -print0 | \
  xargs -0 perl -pi -e \
  "s#/tmp/vidyora-platform-deploy#/home/ec2-user/VIDYORA/app#g; s#/Users/meondev/Desktop/VIDYORA#/home/ec2-user/VIDYORA/app#g"

test -f "$DEPLOY_SRC/server.js"
echo "PATH_REWRITE_DONE server.js_ok"

echo "=== 4) RSYNC + PM2 ==="
"${SSH[@]}" "$HOST" bash <<'REMOTE'
set -e
rm -rf /home/ec2-user/.npm/_cacache /home/ec2-user/.npm/_logs /home/ec2-user/.npm/_npx 2>/dev/null || true
rm -rf /home/ec2-user/.cache /tmp/vidyora-deploy /tmp/npm-* /tmp/v8-* 2>/dev/null || true
pm2 flush 2>/dev/null || true
rm -rf /home/ec2-user/VIDYORA/app/node_modules/@img/sharp-darwin-* \
       /home/ec2-user/VIDYORA/app/node_modules/@img/sharp-libvips-darwin-* \
       /home/ec2-user/VIDYORA/app/node_modules/@img/sharp-wasm32 \
       /home/ec2-user/VIDYORA/app/node_modules/.prisma/client/libquery_engine-darwin* \
       2>/dev/null || true
df -h /
REMOTE

rsync -az \
  --exclude '.env' \
  --exclude 'node_modules/.cache' \
  --exclude 'public/uploads/' \
  --exclude 'node_modules/@img/sharp-darwin-*' \
  --exclude 'node_modules/@img/sharp-libvips-darwin-*' \
  --exclude 'node_modules/@img/sharp-wasm32' \
  --exclude 'node_modules/.prisma/client/libquery_engine-darwin*' \
  --exclude 'node_modules/@prisma/engines/*darwin*' \
  -e "ssh -F /dev/null -i $PEM -o StrictHostKeyChecking=no -o IdentitiesOnly=yes" \
  "$DEPLOY_SRC/" "$HOST:/home/ec2-user/VIDYORA/app/"

"${SSH[@]}" "$HOST" bash <<'REMOTE'
set -e
mkdir -p /home/ec2-user/VIDYORA/app/.next/cache/images \
         /home/ec2-user/VIDYORA/app/public/uploads/homepage
rm -rf /tmp/sharp-install
mkdir -p /tmp/sharp-install
printf '%s\n' '{"name":"sharp-scratch","private":true}' > /tmp/sharp-install/package.json
(cd /tmp/sharp-install && npm install --os=linux --cpu=x64 --include=optional sharp@0.35.4) || true
if [ -d /tmp/sharp-install/node_modules/sharp ]; then
  mkdir -p /home/ec2-user/VIDYORA/app/node_modules
  rm -rf /home/ec2-user/VIDYORA/app/node_modules/sharp \
         /home/ec2-user/VIDYORA/app/node_modules/@img
  cp -a /tmp/sharp-install/node_modules/sharp /home/ec2-user/VIDYORA/app/node_modules/
  cp -a /tmp/sharp-install/node_modules/@img /home/ec2-user/VIDYORA/app/node_modules/
fi
rm -rf /tmp/sharp-install /home/ec2-user/.npm/_cacache
node -e 'try{require("/home/ec2-user/VIDYORA/app/node_modules/sharp");console.log("sharp_ok")}catch(e){console.log("sharp_fail",e.message)}' || true
cd /home/ec2-user/VIDYORA/app
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
cd /home/ec2-user/VIDYORA
pm2 startOrReload ecosystem.config.cjs --update-env
sleep 3
curl -s -o /dev/null -w "local_home:%{http_code}\n" http://127.0.0.1:3002/ || true
curl -s -o /dev/null -w "local_visitors:%{http_code}\n" http://127.0.0.1:3002/api/visitors || true
curl -s -o /dev/null -w "local_stylist:%{http_code}\n" http://127.0.0.1:3002/ai-stylist || true
pm2 list | grep vidyora || true
df -h /
REMOTE

echo "=== 5) PUBLIC SMOKE ==="
sleep 2
for path in / /api/visitors /ai-stylist /tools /virtual-try-on /compare /checkout /products; do
  code=$(curl -sL -A 'Mozilla/5.0' -o /dev/null -w '%{http_code}' "https://vidyora.co.in$path" || echo ERR)
  echo "smoke $path -> $code"
done

echo "DEPLOY_OK commit=$COMMIT"
echo "Log: $LOG"
