const express = require('express');
const router = express.Router();
const { checkPincode } = require('../services/pincodeService');

// GET /api/pincode/:pincode - city/state and delivery availability (public)
router.get('/:pincode', async (req, res) => {
    const { pincode } = req.params;
    if (!/^[1-9]\d{5}$/.test(pincode)) {
        return res.status(400).json({ error: 'Enter a valid 6-digit pincode' });
    }
    try {
        res.json(await checkPincode(pincode));
    } catch (error) {
        console.error('Error checking pincode:', error);
        res.status(500).json({ error: 'Failed to check pincode' });
    }
});

module.exports = router;
