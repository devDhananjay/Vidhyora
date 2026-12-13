import type { Cart, CartItem, CartItemCustomization, Product, ProductVariant } from "@prisma/client";

export type CartWithItems = Cart & {
  items: CartItemWithDetails[];
};

export type CartItemWithDetails = CartItem & {
  product: Product;
  variant: ProductVariant;
  customization?: CartItemCustomization | null;
};

export type CartSummary = {
  subtotal: number;
  mrpTotal: number;
  productDiscount: number;
  tax: number;
  shipping: number;
  giftPackaging: number;
  discount: number;
  couponCode: string | null;
  total: number;
  itemCount: number;
  freeShippingThreshold: number;
  shippingFee: number;
  fastDeliveryFee: number;
  fastDeliveryEnabled: boolean;
  gstPercent: number;
  youSave: number;
};
