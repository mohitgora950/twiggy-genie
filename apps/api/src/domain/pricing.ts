const DELIVERY_FEE = 25;
const TAX_PERCENT = 5;

/** Above this total, the user must confirm a second time. */
export const HIGH_VALUE_LIMIT = 2000;

export interface PriceBreakdown {
  food_total: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

/** All amounts are whole rupees. An empty cart costs nothing. */
export function priceBreakdown(foodTotal: number): PriceBreakdown {
  const deliveryFee = foodTotal > 0 ? DELIVERY_FEE : 0;
  const tax = Math.round((foodTotal * TAX_PERCENT) / 100);
  return {
    food_total: foodTotal,
    delivery_fee: deliveryFee,
    tax,
    total: foodTotal + deliveryFee + tax,
  };
}
