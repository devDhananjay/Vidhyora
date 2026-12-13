export const giftVoucherPrefix = "VDY-GIFT-";

export function isGiftVoucher(code: string) {
  return code.trim().toUpperCase().startsWith(giftVoucherPrefix);
}
