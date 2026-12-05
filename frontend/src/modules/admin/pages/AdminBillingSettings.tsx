import { useState, useEffect } from 'react';
import { useToast } from '../../../context/ToastContext';
import { getAppSettings, updateAppSettings, AppSettings } from '../../../services/api/admin/adminSettingsService';
import { motion } from 'framer-motion';

export default function AdminBillingSettings() {
    const { showToast } = useToast();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [settings, setSettings] = useState<AppSettings | null>(null);

    // Form State
    const [platformFee, setPlatformFee] = useState<number>(0);
    const [freeDeliveryThreshold, setFreeDeliveryThreshold] = useState<number>(0);
    const [minimumOrderValue, setMinimumOrderValue] = useState<number>(0);
    const [deliveryCharges, setDeliveryCharges] = useState<number>(0);
    const [packagingFee, setPackagingFee] = useState<number>(30);

    // Tax (GST)
    const [gstEnabled, setGstEnabled] = useState<boolean>(false);
    const [gstRate, setGstRate] = useState<number>(0);

    // Seller Settlement Approval Mode
    const [settlementApprovalMode, setSettlementApprovalMode] = useState<'auto' | 'manual'>('auto');

    // Days a seller has to accept an E-commerce order before it is auto-cancelled
    const [ecommerceSellerAcceptDays, setEcommerceSellerAcceptDays] = useState<number>(3);
    // Penalty for a delivery partner who accepts a Quick order and then cancels it
    const [deliveryCancelPenalty, setDeliveryCancelPenalty] = useState<number>(50);

    // Seller Category Visibility
    const [sellerCategoryVisibility, setSellerCategoryVisibility] = useState<'all' | 'assigned'>('assigned');

    // Distance Based Config
    const [isDistanceBased, setIsDistanceBased] = useState(false);
    const [baseCharge, setBaseCharge] = useState<number>(0);
    const [baseDistance, setBaseDistance] = useState<number>(0);
    const [kmRate, setKmRate] = useState<number>(0);
    const [deliveryBoyKmRate, setDeliveryBoyKmRate] = useState<number>(0);
    const [googleMapsKey, setGoogleMapsKey] = useState<string>('');

    // Feature Flags
    const [showSellerDetails, setShowSellerDetails] = useState<boolean>(true);

    useEffect(() => {
        fetchSettings();
    }, []);

    const fetchSettings = async () => {
        try {
            setLoading(true);
            const response = await getAppSettings();
            if (response && response.success && response.data) {
                const data = response.data;
                setSettings(data);

                // Initialize State
                setPlatformFee(data.platformFee || 0);
                setFreeDeliveryThreshold(data.freeDeliveryThreshold || 0);
                setMinimumOrderValue(data.minimumOrderValue || 0);
                setDeliveryCharges(data.deliveryCharges || 0);
                setPackagingFee(data.packagingFee ?? 30);
                setGstEnabled(data.gstEnabled || false);
                setGstRate(data.gstRate || 0);
                setSettlementApprovalMode(data.settlementApprovalMode === 'manual' ? 'manual' : 'auto');
                setDeliveryCancelPenalty(Number(data.deliveryCancelPenalty) >= 0 ? Number(data.deliveryCancelPenalty) : 50);
                setEcommerceSellerAcceptDays(Number(data.ecommerceSellerAcceptDays) >= 1 ? Number(data.ecommerceSellerAcceptDays) : 3);
                setSellerCategoryVisibility(data.sellerCategoryVisibility === 'all' ? 'all' : 'assigned');

                if (data.deliveryConfig) {
                    setIsDistanceBased(data.deliveryConfig.isDistanceBased || false);
                    setBaseCharge(data.deliveryConfig.baseCharge || 0);
                    setBaseDistance(data.deliveryConfig.baseDistance || 0);
                    setKmRate(data.deliveryConfig.kmRate || 0);
                    setDeliveryBoyKmRate(data.deliveryConfig.deliveryBoyKmRate || 0);
                    setGoogleMapsKey(data.deliveryConfig.googleMapsKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '');
                } else {
                    // If no config exists, try to pre-fill from env
                    setGoogleMapsKey(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '');
                }

                if (data.features) {
                    setShowSellerDetails(data.features.showSellerDetails ?? true);
                }
            }
        } catch (error: any) {
            console.error(error);
            showToast(error.message || 'Failed to fetch settings', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        try {
            setSaving(true);

            const updatePayload: any = {
                platformFee,
                freeDeliveryThreshold,
                minimumOrderValue,
                deliveryCharges,
                packagingFee,
                gstEnabled,
                gstRate,
                settlementApprovalMode,
                ecommerceSellerAcceptDays,
                deliveryCancelPenalty,
                sellerCategoryVisibility,
                deliveryConfig: {
                    isDistanceBased,
                    baseCharge,
                    baseDistance,
                    kmRate,
                    deliveryBoyKmRate,
                    googleMapsKey
                },
                features: {
                    ...(settings?.features || {
                        sellerRegistration: true,
                        productApproval: true,
                        orderTracking: true,
                        wallet: true,
                        coupons: true,
                    }),
                    showSellerDetails: showSellerDetails
                }
            };

            const response = await updateAppSettings(updatePayload);
            if (response.success) {
                showToast('Billing settings updated successfully');
                setSettings(response.data);
            } else {
                showToast('Failed to update settings', 'error');
            }
        } catch (error: any) {
            console.error(error);
            showToast(error.response?.data?.message || 'Error updating settings', 'error');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center p-12">
                <div className="w-8 h-8 border-4 border-green-600 border-t-transparent rounded-full animate-spin"></div>
            </div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto"
        >
            <div className="flex justify-between items-center mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900">Billing & Charges</h1>
                    <p className="text-sm text-gray-500">Manage delivery fees, platform charges, and thresholds.</p>
                </div>
                <button
                    onClick={handleSave}
                    disabled={saving}
                    className="px-6 py-2.5 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {saving ? (
                        <>
                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                            Saving...
                        </>
                    ) : (
                        'Save Changes'
                    )}
                </button>
            </div>

            <div className="space-y-6">
                {/* General Billing Section */}
                <div className="bg-white rounded-xl shadow-sm border border-neutral-200 p-6">
                    <h2 className="text-lg font-semibold text-gray-900 mb-4 pb-2 border-b">General Charges</h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Platform/Handling Fee (₹)
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                                <input
                                    type="number"
                                    min="0"
                                    value={platformFee === 0 ? '' : platformFee}
                                    onChange={(e) => setPlatformFee(e.target.value === '' ? 0 : Number(e.target.value))}
                                    className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                    placeholder="e.g. 2"
                                />
                            </div>
                            <p className="mt-1 text-xs text-gray-500">Added to every order as handling charge.</p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Free Delivery Threshold (₹)
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                                <input
                                    type="number"
                                    min="0"
                                    value={freeDeliveryThreshold === 0 ? '' : freeDeliveryThreshold}
                                    onChange={(e) => setFreeDeliveryThreshold(e.target.value === '' ? 0 : Number(e.target.value))}
                                    className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                    placeholder="e.g. 499"
                                />
                            </div>
                            <p className="mt-1 text-xs text-gray-500">Orders above this amount will have free delivery.</p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Minimum Order Value (₹)
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                                <input
                                    type="number"
                                    min="0"
                                    value={minimumOrderValue === 0 ? '' : minimumOrderValue}
                                    onChange={(e) => setMinimumOrderValue(e.target.value === '' ? 0 : Number(e.target.value))}
                                    className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                    placeholder="e.g. 99"
                                />
                            </div>
                            <p className="mt-1 text-xs text-gray-500">
                                Cart subtotal must reach this amount before an order can be placed. Set 0 to disable.
                            </p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Gift Packaging Fee (₹)
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                                <input
                                    type="number"
                                    min="0"
                                    value={packagingFee === 0 ? '' : packagingFee}
                                    onChange={(e) => setPackagingFee(e.target.value === '' ? 0 : Number(e.target.value))}
                                    className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                    placeholder="e.g. 30"
                                />
                            </div>
                            <p className="mt-1 text-xs text-gray-500">Charged only when the customer opts into gift packaging at checkout.</p>
                        </div>
                    </div>
                </div>

                {/* Tax (GST) Section */}
                <div className="bg-white rounded-xl shadow-sm border border-neutral-200 p-6">
                    <h2 className="text-lg font-semibold text-gray-900 mb-2">Tax (GST)</h2>
                    <p className="text-sm text-gray-500 mb-6">
                        When enabled, GST is calculated on the product subtotal (after any coupon discount) and shown
                        to customers as a separate line item at checkout. The actual rate charged comes from each
                        product's own Category (set on the Categories page) — not the flat rate below.
                    </p>

                    <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-100 hover:bg-gray-100/50 transition-all mb-4">
                        <div className="flex-1 pr-4">
                            <h3 className="text-sm font-semibold text-gray-900 mb-0.5">Enable GST</h3>
                            <p className="text-xs text-gray-500">Turn on to charge GST on customer orders.</p>
                        </div>

                        <label className="relative inline-flex items-center cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={gstEnabled}
                                onChange={(e) => setGstEnabled(e.target.checked)}
                                className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-600"></div>
                        </label>
                    </div>

                    {gstEnabled && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="max-w-md">
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Legacy flat GST Rate (%) — no longer used
                            </label>
                            <div className="relative">
                                <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.01"
                                    value={gstRate === 0 ? '' : gstRate}
                                    onChange={(e) => setGstRate(e.target.value === '' ? 0 : Number(e.target.value))}
                                    className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                    placeholder="e.g. 5"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">%</span>
                            </div>
                            <p className="mt-1 text-xs text-gray-500">
                                Checkout no longer uses this — set a GST rate on each Category instead. Kept here only for old reporting references.
                            </p>
                            <p className="mt-1 text-xs text-gray-500">Applied to the product subtotal on every order.</p>
                        </motion.div>
                    )}
                </div>

                {/* Delivery Configuration Section */}
                <div className="bg-white rounded-xl shadow-sm border border-neutral-200 p-6">
                    <div className="flex justify-between items-start mb-6 pb-2 border-b">
                        <div>
                            <h2 className="text-lg font-semibold text-gray-900">Delivery Configuration</h2>
                            <p className="text-sm text-gray-500">Choose between fixed or distance-based pricing</p>
                        </div>

                        <div className="flex items-center gap-2 bg-neutral-100 p-1 rounded-lg">
                            <button
                                onClick={() => setIsDistanceBased(false)}
                                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${!isDistanceBased ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                                    }`}
                            >
                                Fixed Price
                            </button>
                            <button
                                onClick={() => setIsDistanceBased(true)}
                                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${isDistanceBased ? 'bg-white text-green-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                                    }`}
                            >
                                Distance Based
                            </button>
                        </div>
                    </div>

                    {!isDistanceBased ? (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="max-w-md"
                        >
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Fixed Delivery Charge (₹)
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                                <input
                                    type="number"
                                    min="0"
                                    value={deliveryCharges === 0 ? '' : deliveryCharges}
                                    onChange={(e) => setDeliveryCharges(e.target.value === '' ? 0 : Number(e.target.value))}
                                    className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                    placeholder="e.g. 40"
                                />
                            </div>
                            <p className="mt-1 text-xs text-gray-500">Flat fee charged for all deliveries below threshold.</p>
                        </motion.div>
                    ) : (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6"
                        >
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    Base Charge (₹)
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                                    <input
                                        type="number"
                                        min="0"
                                        value={baseCharge === 0 ? '' : baseCharge}
                                        onChange={(e) => setBaseCharge(e.target.value === '' ? 0 : Number(e.target.value))}
                                        className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                        placeholder="0"
                                    />
                                </div>
                                <p className="mt-1 text-xs text-gray-500">Min charge for first X kms.</p>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    Base Distance (km)
                                </label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.1"
                                        value={baseDistance === 0 ? '' : baseDistance}
                                        onChange={(e) => setBaseDistance(e.target.value === '' ? 0 : Number(e.target.value))}
                                        className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                        placeholder="0"
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500">km</span>
                                </div>
                                <p className="mt-1 text-xs text-gray-500">Distance covered in base charge.</p>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    Extra per km Charge (₹)
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                                    <input
                                        type="number"
                                        min="0"
                                        value={kmRate === 0 ? '' : kmRate}
                                        onChange={(e) => setKmRate(e.target.value === '' ? 0 : Number(e.target.value))}
                                        className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                        placeholder="0"
                                    />
                                </div>
                                <p className="mt-1 text-xs text-gray-500">Charged for every km after base distance.</p>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    Delivery Boy Commission (₹/km)
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                                    <input
                                        type="number"
                                        min="0"
                                        value={deliveryBoyKmRate === 0 ? '' : deliveryBoyKmRate}
                                        onChange={(e) => setDeliveryBoyKmRate(e.target.value === '' ? 0 : Number(e.target.value))}
                                        className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-green-500 focus:border-green-500"
                                        placeholder="0"
                                    />
                                </div>
                                <p className="mt-1 text-xs text-gray-500">Amount paid to delivery partner per km.</p>
                            </div>
                        </motion.div>
                    )}
                </div>

                {/* Seller Settlement Section */}
                <div className="bg-white rounded-xl shadow-sm border border-neutral-200 p-6">
                    <h2 className="text-lg font-semibold text-gray-900 mb-2">Seller Settlement</h2>
                    <p className="text-sm text-gray-500 mb-6">
                        Sellers are only paid for successfully delivered items — immediately if the item is
                        non-returnable, or after the return window passes if it is returnable. COD cash is
                        reconciled by admin from the delivery partner, never by the seller. Choose whether that
                        return-window release happens automatically or needs your approval.
                    </p>

                    <div className="flex items-center gap-2 bg-neutral-100 p-1 rounded-lg w-fit">
                        <button
                            onClick={() => setSettlementApprovalMode('auto')}
                            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${settlementApprovalMode === 'auto' ? 'bg-white text-green-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                                }`}
                        >
                            Auto-release
                        </button>
                        <button
                            onClick={() => setSettlementApprovalMode('manual')}
                            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${settlementApprovalMode === 'manual' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                                }`}
                        >
                            Manual approval
                        </button>
                    </div>
                    <p className="mt-2 text-xs text-gray-500">
                        {settlementApprovalMode === 'auto'
                            ? 'Held seller earnings release to their wallet automatically once the return window expires.'
                            : 'Held seller earnings wait for your approval even after the return window expires — review and release them from Wallet & Finance → Seller Settlements.'}
                    </p>
                </div>

                {/* E-commerce order acceptance window */}
                <div className="bg-white rounded-xl shadow-sm border border-neutral-200 p-6">
                    <h2 className="text-lg font-semibold text-gray-900 mb-2">E-commerce Order Acceptance</h2>
                    <p className="text-sm text-gray-500 mb-4">
                        How long a seller has to accept a new E-commerce (courier) order. If they don't accept it in time,
                        it is cancelled automatically and the customer is refunded. Quick orders keep their short response time.
                    </p>
                    <label className="flex items-center gap-3 text-sm text-gray-700">
                        Seller must accept within
                        <input
                            type="number"
                            min={1}
                            max={30}
                            value={ecommerceSellerAcceptDays}
                            onChange={(e) => setEcommerceSellerAcceptDays(Math.min(30, Math.max(1, Math.round(Number(e.target.value) || 1))))}
                            className="w-20 px-3 py-2 border border-neutral-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                        days
                    </label>
                </div>

                {/* Delivery partner cancellation penalty */}
                <div className="bg-white rounded-xl shadow-sm border border-neutral-200 p-6">
                    <h2 className="text-lg font-semibold text-gray-900 mb-2">Delivery Cancellation Penalty</h2>
                    <p className="text-sm text-gray-500 mb-4">
                        Charged to a delivery partner's wallet when they accept a Quick order and then cancel it. Refund it from
                        Delivery Cancellations if their reason is genuine.
                    </p>
                    <label className="flex items-center gap-3 text-sm text-gray-700">
                        Penalty ₹
                        <input
                            type="number"
                            min={0}
                            max={10000}
                            value={deliveryCancelPenalty}
                            onChange={(e) => setDeliveryCancelPenalty(Math.min(10000, Math.max(0, Math.round(Number(e.target.value) || 0))))}
                            className="w-24 px-3 py-2 border border-neutral-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                    </label>
                </div>

                {/* Seller Category Visibility Section */}
                <div className="bg-white rounded-xl shadow-sm border border-neutral-200 p-6">
                    <h2 className="text-lg font-semibold text-gray-900 mb-2">Seller Category Visibility</h2>
                    <p className="text-sm text-gray-500 mb-6">
                        Controls what a seller sees in their "Select Header Category" dropdown when adding a product.
                    </p>

                    <div className="flex items-center gap-2 bg-neutral-100 p-1 rounded-lg w-fit">
                        <button
                            onClick={() => setSellerCategoryVisibility('all')}
                            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${sellerCategoryVisibility === 'all' ? 'bg-white text-green-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                                }`}
                        >
                            Show all categories
                        </button>
                        <button
                            onClick={() => setSellerCategoryVisibility('assigned')}
                            className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${sellerCategoryVisibility === 'assigned' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                                }`}
                        >
                            Only assigned categories
                        </button>
                    </div>
                    <p className="mt-2 text-xs text-gray-500">
                        {sellerCategoryVisibility === 'all'
                            ? 'Every seller sees every currently Published category, regardless of what they picked at signup — no per-seller assignment needed.'
                            : 'Each seller only sees the categories they picked at signup, or that you\'ve granted them from Manage Seller List → Manage Categories.'}
                    </p>
                </div>

                {/* Display & Visibility Settings Section */}
                <div className="bg-white rounded-xl shadow-sm border border-neutral-200 p-6">
                    <h2 className="text-lg font-semibold text-gray-900 mb-2">Display & Visibility Settings</h2>
                    <p className="text-sm text-gray-500 mb-6">Control what information is visible to the customers on the mobile and web application.</p>
                    
                    <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-100 hover:bg-gray-100/50 transition-all">
                        <div className="flex-1 pr-4">
                            <h3 className="text-sm font-semibold text-gray-900 mb-0.5">Show Seller Details</h3>
                            <p className="text-xs text-gray-500">When enabled, customer can see store/seller info under the product description. Turn off to hide seller info.</p>
                        </div>
                        
                        <label className="relative inline-flex items-center cursor-pointer select-none">
                            <input 
                                type="checkbox" 
                                checked={showSellerDetails}
                                onChange={(e) => setShowSellerDetails(e.target.checked)}
                                className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-600"></div>
                        </label>
                    </div>
                </div>
            </div>
        </motion.div>
    );
}
