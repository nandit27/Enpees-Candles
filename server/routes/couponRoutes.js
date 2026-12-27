const express = require('express');
const router = express.Router();
const Coupon = require('../models/Coupon');
const { normaliseCode, redeemCoupon } = require('../services/couponService');
const { authMiddleware, adminMiddleware } = require('../middleware/auth');

const adminOnly = [authMiddleware, adminMiddleware];

// POST /api/coupons/validate - Check a code at checkout (public)
router.post('/validate', async (req, res) => {
    try {
        if (!normaliseCode(req.body.code)) {
            return res.status(400).json({ error: 'Enter a coupon code' });
        }
        const coupon = await redeemCoupon(req.body.code);
        if (!coupon) return res.status(404).json({ error: 'This coupon code is not valid' });
        res.json(coupon);
    } catch (error) {
        console.error('Error validating coupon:', error);
        res.status(500).json({ error: 'Failed to check coupon' });
    }
});

// GET /api/coupons - All coupons (admin only)
router.get('/', adminOnly, async (req, res) => {
    try {
        res.json(await Coupon.find().sort({ createdAt: -1 }));
    } catch (error) {
        console.error('Error fetching coupons:', error);
        res.status(500).json({ error: 'Failed to fetch coupons' });
    }
});

// POST /api/coupons - Create a coupon (admin only)
router.post('/', adminOnly, async (req, res) => {
    try {
        const code = normaliseCode(req.body.code);
        const type = req.body.type === 'flat' ? 'flat' : 'percent';
        const minOrder = Number(req.body.minOrder || 0);
        if (!/^[A-Z0-9_-]{3,20}$/.test(code)) {
            return res.status(400).json({ error: 'Use 3 to 20 letters, numbers, - or _ for the code' });
        }
        const terms = { code, type, minOrder };
        if (type === 'flat') {
            terms.amount = Number(req.body.amount);
            if (!(terms.amount >= 1 && Number.isFinite(terms.amount))) {
                return res.status(400).json({ error: 'Discount must be at least ₹1' });
            }
        } else {
            terms.percent = Number(req.body.percent);
            if (!(terms.percent >= 1 && terms.percent <= 100)) {
                return res.status(400).json({ error: 'Discount must be between 1 and 100 percent' });
            }
        }
        if (!(minOrder >= 0 && Number.isFinite(minOrder))) {
            return res.status(400).json({ error: 'Minimum order must be ₹0 or more' });
        }
        res.status(201).json(await Coupon.create(terms));
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ error: 'This coupon code already exists' });
        }
        console.error('Error creating coupon:', error);
        res.status(500).json({ error: 'Failed to create coupon' });
    }
});

// PATCH /api/coupons/:id - Enable or disable a coupon (admin only)
router.patch('/:id', adminOnly, async (req, res) => {
    try {
        const { active } = req.body;
        if (typeof active !== 'boolean') {
            return res.status(400).json({ error: 'active must be true or false' });
        }
        const coupon = await Coupon.findByIdAndUpdate(req.params.id, { active }, { new: true });
        if (!coupon) return res.status(404).json({ error: 'Coupon not found' });
        res.json(coupon);
    } catch (error) {
        console.error('Error updating coupon:', error);
        res.status(500).json({ error: 'Failed to update coupon' });
    }
});

// DELETE /api/coupons/:id - Delete a coupon (admin only)
router.delete('/:id', adminOnly, async (req, res) => {
    try {
        const coupon = await Coupon.findByIdAndDelete(req.params.id);
        if (!coupon) return res.status(404).json({ error: 'Coupon not found' });
        res.json({ message: 'Coupon deleted successfully' });
    } catch (error) {
        console.error('Error deleting coupon:', error);
        res.status(500).json({ error: 'Failed to delete coupon' });
    }
});

module.exports = router;
