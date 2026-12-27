// Helpers for checkout: coupons, shipping, totals, OTP utils (frontend helpers)

// Discount in rupees for a coupon. Zero below its minimum order, and never more
// than the subtotal. The server does the same in server/services/couponService.js.
export function couponDiscountFor(coupon, subtotal) {
  if (!coupon || subtotal < (coupon.minOrder || 0)) return 0;
  const discount = coupon.type === 'flat' ? coupon.amount : (subtotal * coupon.percent) / 100;
  return Math.round((Math.min(discount, subtotal) + Number.EPSILON) * 100) / 100;
}

// "20% off" or "₹100 off"
export function couponLabel(coupon) {
  return coupon.type === 'flat' ? `₹${coupon.amount} off` : `${coupon.percent}% off`;
}

// Shipping fee calculator based on order value tiers
export function calculateShipping(subtotal) {
  // Based on order value ranges:
  if (subtotal >= 10000) return 0; // Free shipping
  if (subtotal >= 8000) return 1000;
  if (subtotal >= 6000) return 900;
  if (subtotal >= 5000) return 750;
  if (subtotal >= 4000) return 600;
  if (subtotal >= 3500) return 480;
  if (subtotal >= 3000) return 400;
  if (subtotal >= 2500) return 350;
  if (subtotal >= 2000) return 300;
  if (subtotal >= 1500) return 250;
  if (subtotal >= 1000) return 200;
  if (subtotal >= 701) return 150;
  if (subtotal >= 300) return 120;
  if (subtotal >= 150) return 90;
  return 70; // Below 300
}

// Totals calculator
export function calculateTotals(subtotal, options = {}) {
  const { giftWrap = false, couponDiscount = 0, codCharge = 0 } = options;
  const shipping = calculateShipping(subtotal);
  const gift = giftWrap ? 100 : 0; // gift wrap fixed fee
  const cod = codCharge; // COD charge if applicable
  const total = Math.max(0, subtotal - couponDiscount) + shipping + gift + cod;
  return { subtotal, shipping, gift, couponDiscount, cod, total };
}

// Helper to create UPI link (upi://pay?pa=...&pn=...)
// If amount is 0 or not provided, it will just open the UPI app without pre-filled amount
export function makeUpiLink({ pa = 'enpeehandcrafts@axl', pn = 'ENPEE HANDCRAFTS', amount = 0, tn = 'Order Payment' } = {}) {
  // Basic UPI link with just merchant details (opens app without amount)
  if (!amount || amount <= 0) {
    const url = `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(pn)}`;
    return url;
  }
  // Full UPI link with amount
  const url = `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(pn)}&am=${encodeURIComponent(amount)}&cu=INR&tn=${encodeURIComponent(tn)}`;
  return url;
}

export default {
  couponDiscountFor,
  couponLabel,
  calculateShipping,
  calculateTotals,
  makeUpiLink
};
