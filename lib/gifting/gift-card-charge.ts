export function giftCardChargePaise(balancePaise: number, totalPaise: number) {
  if (balancePaise >= totalPaise) return totalPaise;
  return Math.max(0, Math.min(balancePaise, totalPaise - 100));
}

export function splitGiftCardRefund(refundPaise: number, totalPaise: number, giftCardPaise: number) {
  const gift = totalPaise > 0 ? Math.round(refundPaise * giftCardPaise / totalPaise) : 0;
  return { gift, cash: refundPaise - gift };
}
