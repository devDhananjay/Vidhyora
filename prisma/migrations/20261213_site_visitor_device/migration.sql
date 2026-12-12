-- Unique device visitors for storefront counter
CREATE TABLE IF NOT EXISTS "SiteVisitorDevice" (
  "id" TEXT NOT NULL,
  "deviceKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SiteVisitorDevice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SiteVisitorDevice_deviceKey_key"
  ON "SiteVisitorDevice"("deviceKey");

CREATE INDEX IF NOT EXISTS "SiteVisitorDevice_createdAt_idx"
  ON "SiteVisitorDevice"("createdAt");
