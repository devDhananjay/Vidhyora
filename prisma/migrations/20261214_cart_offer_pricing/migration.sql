ALTER TABLE "CartItem"
    ADD COLUMN IF NOT EXISTS "lineKey" TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS "bundlePercent" DECIMAL(5, 2),
    ADD COLUMN IF NOT EXISTS "bundleSize" INTEGER;

UPDATE "CartItem" AS item
SET "lineKey" = 'personal:' || item.id
FROM "CartItemCustomization" AS custom
WHERE custom."cartItemId" = item.id AND item."lineKey" = '';

CREATE UNIQUE INDEX IF NOT EXISTS "CartItem_cartId_variantId_lineKey_key"
    ON "CartItem" ("cartId", "variantId", "lineKey");
DROP INDEX IF EXISTS "CartItem_cartId_variantId_key";
