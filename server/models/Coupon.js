const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema({
    code: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        trim: true
    },
    // 'percent' takes `percent`% off, 'flat' takes ₹`amount` off
    type: {
        type: String,
        enum: ['percent', 'flat'],
        default: 'percent'
    },
    percent: {
        type: Number,
        min: 1,
        max: 100,
        required: function () { return this.type === 'percent'; }
    },
    amount: {
        type: Number,
        min: 1,
        required: function () { return this.type === 'flat'; }
    },
    // Smallest subtotal (₹) the coupon works on; 0 means no minimum
    minOrder: {
        type: Number,
        min: 0,
        default: 0
    },
    active: {
        type: Boolean,
        default: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Coupon', couponSchema);
