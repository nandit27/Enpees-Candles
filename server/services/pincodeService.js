const axios = require('axios');

// Pincode lookup: is it real, which city/state is it, and can we deliver there?
//
// Location: ShipRocket's open postcode API, then India Post.
// Delivery: ShipRocket's courier serviceability API when credentials are set,
//           otherwise India Post's own delivery status for the pincode.

const SHIPROCKET_URL = 'https://apiv2.shiprocket.in/v1/external';
const INDIA_POST_URL = 'https://api.postalpincode.in/pincode';

const REQUEST_TIMEOUT_MS = 4000;
const SERVICEABILITY_DEADLINE_MS = 8000; // may include a login and one retry
const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000; // ShipRocket tokens last ~10 days
const LOGIN_BACKOFF_MS = 10 * 60 * 1000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 5000;

// Any HTTP status resolves; only network errors and timeouts reject.
const http = axios.create({ timeout: REQUEST_TIMEOUT_MS, validateStatus: () => true });

// Source spellings -> the names used in the checkout state dropdown.
const STATE_ALIASES = {
    'andaman and nicobar': 'Andaman and Nicobar Islands',
    'chattisgarh': 'Chhattisgarh',
    'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
    'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
    'orissa': 'Odisha',
    'pondicherry': 'Puducherry',
    'uttaranchal': 'Uttarakhand',
};

const normaliseLocation = (rawCity, rawState) => {
    let city = String(rawCity || '').replace(/\(.*?\)/g, '').trim();
    let state = String(rawState || '').replace(/&/g, 'and').replace(/\s+/g, ' ').trim();
    state = STATE_ALIASES[state.toLowerCase()] || state;

    if (/^gandhi nagar$/i.test(city)) city = 'Gandhinagar';
    if (state === 'Delhi') city = 'Delhi'; // sources return "Central Delhi" etc.
    // India Post still lists Ladakh's districts under Jammu & Kashmir.
    if (/^(leh|kargil)$/i.test(city)) state = 'Ladakh';

    return city && state ? { city, state } : null;
};

const lookupShiprocketLocation = async (pincode) => {
    const { data } = await http.get(`${SHIPROCKET_URL}/open/postcode/details`, {
        params: { postcode: pincode },
    });
    const details = data?.postcode_details;
    return details ? normaliseLocation(details.city, details.state) : null;
};

// { found, location, delivers }. Throws if India Post gives no usable answer.
const lookupIndiaPost = async (pincode) => {
    const { data } = await http.get(`${INDIA_POST_URL}/${pincode}`);
    const result = Array.isArray(data) ? data[0] : null;
    if (result?.Status === 'Success' && result.PostOffice?.length) {
        const offices = result.PostOffice;
        return {
            found: true,
            location: normaliseLocation(offices[0].District, offices[0].State),
            delivers: offices.some((o) => o.DeliveryStatus === 'Delivery'),
        };
    }
    if (/no records/i.test(result?.Message || '')) return { found: false };
    throw new Error('Unexpected India Post response');
};

// ── ShipRocket serviceability ──

let token = null; // { value, expiresAt }
let loginPromise = null;
let loginBlockedUntil = 0;

const hasCredentials = () =>
    Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);

const login = async () => {
    // Don't hammer the login endpoint with credentials that were just refused.
    if (Date.now() < loginBlockedUntil) throw new Error('ShipRocket login is backing off');
    const { status, data } = await http.post(`${SHIPROCKET_URL}/auth/login`, {
        email: process.env.SHIPROCKET_EMAIL,
        password: process.env.SHIPROCKET_PASSWORD,
    });
    if (!data?.token) {
        loginBlockedUntil = Date.now() + LOGIN_BACKOFF_MS;
        throw new Error(`ShipRocket login failed (HTTP ${status})`);
    }
    token = { value: data.token, expiresAt: Date.now() + TOKEN_TTL_MS };
    return token.value;
};

const getToken = async () => {
    if (token && token.expiresAt > Date.now()) return token.value;
    if (!loginPromise) loginPromise = login().finally(() => { loginPromise = null; });
    return loginPromise;
};

// true / false. Throws if ShipRocket gives no usable answer.
const checkShiprocketDelivery = async (pincode) => {
    const request = async () => {
        const bearer = await getToken();
        return http.get(`${SHIPROCKET_URL}/courier/serviceability/`, {
            headers: { Authorization: `Bearer ${bearer}` },
            params: {
                pickup_postcode: process.env.SHIPROCKET_PICKUP_PINCODE || '360005',
                delivery_postcode: pincode,
                weight: process.env.SHIPROCKET_DEFAULT_WEIGHT_KG || '0.5',
                cod: 0,
            },
        });
    };

    let response = await request();
    if (response.status === 401) {
        token = null;
        response = await request();
    }

    const { status, data } = response;
    const couriers = data?.data?.available_courier_companies;
    if (Array.isArray(couriers)) return couriers.length > 0;
    // "No courier serviceable" arrives as a 404, in the body or as the HTTP status.
    if ((status === 404 || data?.status === 404) && /servic/i.test(data?.message || '')) return false;
    throw new Error(`Unexpected ShipRocket response (HTTP ${status})`);
};

const withDeadline = (promise, ms) => {
    let timer;
    const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out')), ms);
    });
    return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
};

// ── Public API ──

const cache = new Map(); // pincode -> { result, expiresAt }

/**
 * @returns {Promise<{pincode, found, city, state, deliverable}>}
 * found / deliverable are null when no provider could answer, so the caller
 * can let the order through rather than lose it to a third-party outage.
 */
const checkPincode = async (pincode) => {
    const cached = cache.get(pincode);
    if (cached && cached.expiresAt > Date.now()) return cached.result;

    const attempt = (name, promise) => promise.catch((error) => {
        console.error(`Pincode ${pincode}: ${name} failed: ${error.message}`);
        return null;
    });

    const useShiprocket = hasCredentials();
    const [shiprocketLocation, indiaPost, shiprocketDelivers] = await Promise.all([
        attempt('ShipRocket location', lookupShiprocketLocation(pincode)),
        attempt('India Post', lookupIndiaPost(pincode)),
        useShiprocket
            ? attempt('ShipRocket serviceability', withDeadline(checkShiprocketDelivery(pincode), SERVICEABILITY_DEADLINE_MS))
            : null,
    ]);

    const location = shiprocketLocation || indiaPost?.location || null;
    let found = null;
    if (location || shiprocketDelivers) found = true;
    else if (indiaPost) found = indiaPost.found;

    let deliverable = null;
    if (found === false) deliverable = false;
    else if (shiprocketDelivers !== null) deliverable = shiprocketDelivers;
    else if (indiaPost?.found) deliverable = indiaPost.delivers;

    const result = {
        pincode,
        found,
        city: location?.city || '',
        state: location?.state || '',
        deliverable,
    };

    // Cache complete answers only, so a provider outage isn't remembered.
    const complete = found === false
        || (location && deliverable !== null && (!useShiprocket || shiprocketDelivers !== null));
    if (complete) {
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
        cache.set(pincode, { result, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return result;
};

module.exports = { checkPincode };
