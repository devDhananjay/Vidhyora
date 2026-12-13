CREATE SEQUENCE IF NOT EXISTS reward_event_sequence;
ALTER TABLE "RewardTransaction"
  ADD COLUMN IF NOT EXISTS "checkoutRef" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceCreditId" TEXT,
  ADD COLUMN IF NOT EXISTS "pointSequence" BIGINT;
ALTER TABLE "RewardTransaction" ALTER COLUMN "pointSequence" SET DEFAULT nextval('reward_event_sequence'::regclass);
CREATE INDEX IF NOT EXISTS "RewardTransaction_expiresAt_userId_idx" ON "RewardTransaction" ("expiresAt", "userId");

CREATE TABLE IF NOT EXISTS "DigitalGiftCard" (
  "id" TEXT PRIMARY KEY,
  "purchaserId" TEXT NOT NULL,
  "ownerId" TEXT,
  "codeHash" TEXT NOT NULL UNIQUE,
  "gatewayOrderId" TEXT NOT NULL UNIQUE,
  "gatewayPaymentId" TEXT UNIQUE,
  "faceValuePaise" INTEGER NOT NULL CHECK ("faceValuePaise" > 0),
  "balancePaise" INTEGER NOT NULL DEFAULT 0 CHECK ("balancePaise" >= 0 AND "balancePaise" <= "faceValuePaise"),
  "purchaseRefundedPaise" INTEGER NOT NULL DEFAULT 0 CHECK ("purchaseRefundedPaise" >= 0 AND "purchaseRefundedPaise" <= "faceValuePaise"),
  "suspended" BOOLEAN NOT NULL DEFAULT false,
  "activatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "DigitalGiftCard_purchaserId_createdAt_idx" ON "DigitalGiftCard" ("purchaserId", "createdAt");
CREATE INDEX IF NOT EXISTS "DigitalGiftCard_ownerId_createdAt_idx" ON "DigitalGiftCard" ("ownerId", "createdAt");

CREATE TABLE IF NOT EXISTS "GiftCardSpend" (
  "id" TEXT PRIMARY KEY,
  "cardId" TEXT NOT NULL REFERENCES "DigitalGiftCard"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "checkoutRef" TEXT NOT NULL UNIQUE,
  "orderId" TEXT UNIQUE REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "amountPaise" INTEGER NOT NULL CHECK ("amountPaise" > 0),
  "restoredPaise" INTEGER NOT NULL DEFAULT 0 CHECK ("restoredPaise" BETWEEN 0 AND "amountPaise"),
  "returnedValuePaise" INTEGER NOT NULL DEFAULT 0 CHECK ("returnedValuePaise" >= 0),
  "cashRefundedPaise" INTEGER NOT NULL DEFAULT 0 CHECK ("cashRefundedPaise" >= 0),
  "releasedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "GiftCardSpend_cardId_idx" ON "GiftCardSpend" ("cardId");

ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'GIFT_CARD';

CREATE TABLE IF NOT EXISTS "InsiderClubConfig" (
  "id" TEXT PRIMARY KEY DEFAULT 'default',
  "tiers" JSONB NOT NULL,
  "isEnabled" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "InsiderMembershipEvent" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tier" TEXT,
  "isMember" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "InsiderMembershipEvent_userId_createdAt_idx" ON "InsiderMembershipEvent" ("userId", "createdAt");
