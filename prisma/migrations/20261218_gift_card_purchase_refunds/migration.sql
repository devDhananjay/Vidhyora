ALTER TABLE "DigitalGiftCard"
  ADD COLUMN IF NOT EXISTS "purchaseRefundPendingPaise" INTEGER NOT NULL DEFAULT 0 CHECK ("purchaseRefundPendingPaise" >= 0),
  ADD COLUMN IF NOT EXISTS "purchaseRefundVerifiedAt" TIMESTAMP(3);

-- Older versions suspended a card as soon as they received a refund event.
-- Preserve that hold until the first provider reconciliation.
UPDATE "DigitalGiftCard"
SET "purchaseRefundPendingPaise" = GREATEST(0, "faceValuePaise" - "purchaseRefundedPaise")
WHERE "suspended" AND "purchaseRefundVerifiedAt" IS NULL AND "purchaseRefundPendingPaise" = 0;

CREATE TABLE IF NOT EXISTS "GiftCardPurchaseRefund" (
  "id" TEXT PRIMARY KEY,
  "cardId" TEXT NOT NULL REFERENCES "DigitalGiftCard"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "requestedById" TEXT NOT NULL,
  "amountPaise" INTEGER NOT NULL CHECK ("amountPaise" > 0),
  "status" TEXT NOT NULL CHECK ("status" IN ('REQUESTED', 'PENDING', 'PROCESSED', 'FAILED', 'REJECTED')),
  "gatewayRefundId" TEXT UNIQUE,
  "providerError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS "GiftCardPurchaseRefund_cardId_createdAt_idx" ON "GiftCardPurchaseRefund" ("cardId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "GiftCardPurchaseRefund_one_open_per_card_idx"
  ON "GiftCardPurchaseRefund" ("cardId")
  WHERE "status" IN ('REQUESTED', 'PENDING');
