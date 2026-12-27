import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { API_ENDPOINTS } from '../../config/api';
import { couponLabel } from '../../lib/checkoutHelpers';

/* Admin API call. Resolves with the JSON body, or throws the server's message. */
const request = async (url, method = 'GET', body) => {
    const res = await fetch(url, {
        method,
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
    return data;
};

const Coupons = () => {
    const [coupons, setCoupons] = useState([]);
    const [status, setStatus] = useState('loading'); // loading | ready | error
    const [code, setCode] = useState('');
    const [type, setType] = useState('percent'); // percent | flat
    const [value, setValue] = useState('');
    const [minOrder, setMinOrder] = useState('');
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState(null);

    const load = () => {
        setStatus('loading');
        request(API_ENDPOINTS.COUPONS)
            .then((data) => { setCoupons(data); setStatus('ready'); })
            .catch((err) => { console.error('Error fetching coupons:', err); setStatus('error'); });
    };
    useEffect(load, []);

    const handleAdd = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            const created = await request(API_ENDPOINTS.COUPONS, 'POST', {
                code,
                type,
                [type === 'flat' ? 'amount' : 'percent']: Number(value),
                minOrder: Number(minOrder) || 0
            });
            setCoupons((prev) => [created, ...prev]);
            setCode('');
            setValue('');
            setMinOrder('');
            toast.success(`${created.code} is active`);
        } catch (err) {
            toast.error(err.message);
        } finally {
            setSaving(false);
        }
    };

    const handleToggle = async (coupon) => {
        setBusyId(coupon._id);
        try {
            const updated = await request(API_ENDPOINTS.COUPON_BY_ID(coupon._id), 'PATCH', { active: !coupon.active });
            setCoupons((prev) => prev.map((c) => (c._id === updated._id ? updated : c)));
            toast.success(`${updated.code} ${updated.active ? 'enabled' : 'disabled'}`);
        } catch (err) {
            toast.error(err.message);
        } finally {
            setBusyId(null);
        }
    };

    const handleDelete = async (coupon) => {
        if (!window.confirm(`Delete coupon ${coupon.code}? This cannot be undone.`)) return;
        setBusyId(coupon._id);
        try {
            await request(API_ENDPOINTS.COUPON_BY_ID(coupon._id), 'DELETE');
            setCoupons((prev) => prev.filter((c) => c._id !== coupon._id));
            toast.success(`${coupon.code} deleted`);
        } catch (err) {
            toast.error(err.message);
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-1 sm:gap-2">
                <p className="text-2xl sm:text-3xl lg:text-4xl font-black leading-tight tracking-tighter text-[#FFF7ED]">Coupon Management</p>
                <p className="text-sm sm:text-base font-normal leading-normal text-[#EAD2C0]">Customers enter a code at checkout and get the discount off their subtotal. A minimum order counts the subtotal, before shipping.</p>
            </div>

            <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1fr_11rem_8rem_10rem_auto] items-end gap-3 max-w-2xl xl:max-w-5xl">
                <label className="text-sm text-[#EAD2C0] font-medium">
                    Coupon code
                    <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={20}
                        placeholder="e.g. DIWALI20"
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                        className="mt-1 w-full p-3 rounded-lg bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-white placeholder-white/50"
                    />
                </label>
                <label className="text-sm text-[#EAD2C0] font-medium">
                    Discount type
                    <select
                        value={type}
                        onChange={(e) => { setType(e.target.value); setValue(''); }}
                        className="mt-1 w-full p-3 rounded-lg bg-[#4A3830] border border-[#FFF7ED]/20 text-white"
                    >
                        <option value="percent">Percentage (%)</option>
                        <option value="flat">Fixed amount (₹)</option>
                    </select>
                </label>
                <label className="text-sm text-[#EAD2C0] font-medium">
                    {type === 'flat' ? 'Amount off ₹' : 'Discount %'}
                    <input
                        type="number"
                        required
                        min={1}
                        max={type === 'flat' ? undefined : 100}
                        step="any"
                        placeholder={type === 'flat' ? 'e.g. 100' : 'e.g. 20'}
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        className="mt-1 w-full p-3 rounded-lg bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-white placeholder-white/50"
                    />
                </label>
                <label className="text-sm text-[#EAD2C0] font-medium">
                    Minimum order ₹
                    <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="No minimum"
                        value={minOrder}
                        onChange={(e) => setMinOrder(e.target.value)}
                        className="mt-1 w-full p-3 rounded-lg bg-[#FFF7ED]/10 border border-[#FFF7ED]/20 text-white placeholder-white/50"
                    />
                </label>
                <button type="submit" disabled={saving} className="flex cursor-pointer items-center justify-center gap-2 rounded-lg px-6 py-3 bg-[#FAF6EF] text-[#3B2A23] text-sm font-bold shadow-md hover:brightness-110 transition-all disabled:opacity-60">
                    <span className="material-symbols-outlined">add</span>
                    Add
                </button>
            </form>

            {status === 'loading' && <p className="text-[#EAD2C0]">Loading coupons…</p>}

            {status === 'error' && (
                <div className="text-[#EAD2C0]">
                    <p>Could not load coupons.</p>
                    <button onClick={load} className="mt-2 font-bold text-[#FFF7ED] underline">Try again</button>
                </div>
            )}

            {status === 'ready' && coupons.length === 0 && (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <span className="material-symbols-outlined text-6xl text-[#EAD2C0] mb-4">sell</span>
                    <p className="text-xl text-[#EAD2C0] mb-2">No coupons yet</p>
                    <p className="text-sm text-[#EAD2C0]/70">Add the first code above</p>
                </div>
            )}

            {status === 'ready' && coupons.length > 0 && (
                <ul className="flex flex-col gap-3 max-w-2xl">
                    {coupons.map((coupon) => (
                        <li key={coupon._id} className="flex flex-wrap items-center gap-3 rounded-lg p-4 bg-[#FFF7ED]/10 border border-[#FFF7ED]/20">
                            <div className={`min-w-0 flex-1 ${coupon.active ? '' : 'opacity-60'}`}>
                                <p className="text-base font-bold tracking-wide text-[#FFF7ED] break-all">{coupon.code}</p>
                                <p className="text-sm text-[#EAD2C0]">{couponLabel(coupon)} · {coupon.minOrder > 0 ? `Orders of ₹${coupon.minOrder} or more` : 'No minimum'} · {coupon.active ? 'Active' : 'Disabled'}</p>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={coupon.active}
                                aria-label={`${coupon.code} active`}
                                disabled={busyId === coupon._id}
                                onClick={() => handleToggle(coupon)}
                                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${coupon.active ? 'bg-green-600' : 'bg-white/25'}`}
                            >
                                <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white transition-transform ${coupon.active ? 'translate-x-5' : ''}`} />
                            </button>
                            <button
                                type="button"
                                disabled={busyId === coupon._id}
                                onClick={() => handleDelete(coupon)}
                                aria-label={`Delete ${coupon.code}`}
                                className="flex p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors disabled:opacity-60"
                            >
                                <span className="material-symbols-outlined text-lg">delete</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

export default Coupons;
