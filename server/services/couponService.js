const jwt = require('jsonwebtoken');
const Coupon = require('../models/Coupon');
const { JWT_SECRET } = require('../middleware/auth');

// Applying a coupon returns a signed token holding its code and percentage. The
// order is priced from that token, so the browser can't invent a discount, and a
// customer who is already paying keeps theirs if the admin disables the coupon.
const TOKEN_PURPOSE = 'coupon';
const TOKEN_EXPIRES_IN = '24h';

const normaliseCode = (code) => String(code || '').trim().toUpperCase();
const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;

// Returns { code, percent, token }, or null if the code can't be used.
const redeemCoupon = async (rawCode) => {
    const code = normaliseCode(rawCode);
    if (!code) return null;
    const coupon = await Coupon.findOne({ code, active: true });
    if (!coupon) return null;
    const { percent } = coupon;
    const token = jwt.sign({ purpose: TOKEN_PURPOSE, code, percent }, JWT_SECRET, { expiresIn: TOKEN_EXPIRES_IN });
    return { code, percent, token };
};

class CouponError extends Error {}

// Returns the order with its coupon, discount and total set by the server.
// Throws CouponError when a discount is claimed without a valid coupon token.
const applyCouponToOrder = (order) => {
    const totals = order.totals || {};
    if (!order.coupon && !order.couponToken && !(totals.couponDiscount > 0)) {
        return { ...order, coupon: null, totals: { ...totals, discount: 0 } };
    }

    let coupon;
    try {
        coupon = jwt.verify(order.couponToken, JWT_SECRET);
    } catch (error) {
        coupon = null;
    }
    if (coupon?.purpose !== TOKEN_PURPOSE) {
        throw new CouponError('This coupon could not be verified. Please go back to checkout and apply it again.');
    }

    const amount = (value) => Number(value) || 0;
    const subtotal = amount(totals.subtotal);
    const discount = roundMoney((subtotal * coupon.percent) / 100);
    const total = roundMoney(
        subtotal - discount + amount(totals.shipping) + amount(totals.gift) + amount(totals.cod)
    );
    return { ...order, coupon: coupon.code, totals: { ...totals, discount, total } };
};

module.exports = { normaliseCode, redeemCoupon, applyCouponToOrder, CouponError };
