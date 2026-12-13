import type { Prisma } from "@prisma/client";

export async function lockGiftCard(tx: Prisma.TransactionClient, cardId: string) {
  await tx.$queryRaw`SELECT id FROM "DigitalGiftCard" WHERE id = ${cardId} FOR UPDATE`;
}

// The caller holds the card row lock. An externally initiated refund can exceed
// the unspent value, so a later order refund must first cover that shortfall.
export async function recalculateGiftCardBalance(tx: Prisma.TransactionClient, cardId: string) {
  await tx.$executeRaw`
    WITH spent AS (
      SELECT COALESCE(SUM("amountPaise" - "restoredPaise"), 0) AS paise
      FROM "GiftCardSpend" WHERE "cardId" = ${cardId}
    )
    UPDATE "DigitalGiftCard" card
    SET "balancePaise" = CASE WHEN card."activatedAt" IS NULL THEN 0 ELSE
          GREATEST(0, card."faceValuePaise" - card."purchaseRefundedPaise" - spent.paise)::integer END,
        suspended = card."purchaseRefundPendingPaise" > 0
          OR card."purchaseRefundedPaise" = card."faceValuePaise"
          OR card."purchaseRefundedPaise" + spent.paise > card."faceValuePaise"
    FROM spent WHERE card.id = ${cardId}
  `;
}
