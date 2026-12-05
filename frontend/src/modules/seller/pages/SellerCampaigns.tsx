import { useState, useEffect, useMemo } from 'react';
import {
    getMyCampaigns,
    createCampaign,
    updateCampaignStatus,
    deleteCampaign,
    archiveCampaign,
    Campaign,
} from '../../../services/api/campaignService';
import { getProducts, Product } from '../../../services/api/productService';
import { useToast } from '../../../context/ToastContext';
import ProductMultiSelect, { SelectedProductBid } from '../components/ProductMultiSelect';
import CampaignPerformance from '../components/CampaignPerformance';
import CampaignBidEditor from '../components/CampaignBidEditor';

type Preset = 'all' | 'noSales' | 'noImpressions' | 'topSales';
const PRESETS: { key: Preset; label: string }[] = [
    { key: 'all', label: 'All campaigns' },
    { key: 'noSales', label: 'Campaigns with no sales' },
    { key: 'noImpressions', label: 'Campaigns with no impressions' },
    { key: 'topSales', label: 'Sorted by sales' },
];

export default function SellerCampaigns() {
    const { showToast } = useToast();
    const [campaigns, setCampaigns] = useState<Campaign[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [detailsCampaign, setDetailsCampaign] = useState<Campaign | null>(null);
    // Campaign whose bids / budget are being changed
    const [bidCampaign, setBidCampaign] = useState<Campaign | null>(null);
    const [adFunds, setAdFunds] = useState<number | null>(null);
    const [preset, setPreset] = useState<Preset>('all');
    const [showArchived, setShowArchived] = useState(false);
    const [name, setName] = useState('');
    const [noEndDate, setNoEndDate] = useState(false);

    const [selectedProducts, setSelectedProducts] = useState<SelectedProductBid[]>([]);
    const [dailyBudget, setDailyBudget] = useState('');
    const [totalBudget, setTotalBudget] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    const fetchData = async () => {
        try {
            setLoading(true);
            const [campaignsRes, productsRes] = await Promise.all([getMyCampaigns(showArchived ? 'only' : undefined), getProducts({ status: 'Active' } as any)]);
            if (campaignsRes.success && campaignsRes.data) setCampaigns(campaignsRes.data);
            if (campaignsRes.adFunds !== undefined) setAdFunds(campaignsRes.adFunds);
            if (productsRes.success && productsRes.data) setProducts(productsRes.data);
        } catch (err) {
            showToast('Failed to load campaigns', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showArchived]);

    const visible = useMemo(() => {
        const list = campaigns.filter((c) => {
            if (preset === 'noSales') return (c.metrics?.overall.orders || 0) === 0;
            if (preset === 'noImpressions') return c.impressions === 0;
            return true;
        });
        return preset === 'topSales' ? [...list].sort((a, b) => (b.metrics?.overall.revenue || 0) - (a.metrics?.overall.revenue || 0)) : list;
    }, [campaigns, preset]);

    const exportCsv = () => {
        const header = ['Name', 'Products', 'Status', 'Start', 'End', 'Daily budget', 'Total budget', 'Spend', 'Impressions', 'Clicks', 'CTR %', 'Orders', 'Conversion %', 'Revenue', 'ROAS'];
        const rows = visible.map((c) => [
            c.name || '',
            getProductsLabel(c),
            c.status,
            new Date(c.startDate).toLocaleString('en-GB'),
            c.noEndDate ? 'No end date' : new Date(c.endDate).toLocaleString('en-GB'),
            c.dailyBudget,
            c.totalBudget,
            c.spend.toFixed(2),
            c.impressions,
            c.clicks,
            (c.metrics?.overall.ctr || 0).toFixed(2),
            c.metrics?.overall.orders || 0,
            (c.metrics?.overall.conversionRate || 0).toFixed(2),
            (c.metrics?.overall.revenue || 0).toFixed(2),
            (c.metrics?.overall.roas || 0).toFixed(2),
        ]);
        const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `campaigns-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleArchive = async (c: Campaign) => {
        try {
            const res = await archiveCampaign(c._id, !c.archived);
            showToast(res.message || (c.archived ? 'Campaign restored' : 'Campaign archived'), 'success');
            fetchData();
        } catch (err: any) {
            showToast(err.response?.data?.message || 'Could not update the campaign', 'error');
        }
    };

    const openCreateModal = () => {
        setName('');
        setNoEndDate(false);
        setSelectedProducts([]);
        setDailyBudget('');
        setTotalBudget('');
        // The date-time boxes need "YYYY-MM-DDTHH:mm" in local time; a bare date shows as an
        // empty box and was then sent unchanged, so the ad ran to a date the seller never chose.
        const local = (d: Date) => {
            const p = (n: number) => String(n).padStart(2, '0');
            return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
        };
        const now = new Date();
        const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        nextWeek.setHours(23, 59, 0, 0);
        setStartDate(local(now));
        setEndDate(local(nextWeek));
        setIsModalOpen(true);
    };

    const handleCreate = async () => {
        if (selectedProducts.length === 0 || !dailyBudget || !totalBudget || !startDate || (!endDate && !noEndDate)) {
            showToast('Select at least one product and fill all fields', 'error');
            return;
        }
        const missingBid = selectedProducts.find((p) => !p.cpcBid || Number(p.cpcBid) <= 0);
        if (missingBid) {
            showToast('Every selected product needs a bid greater than ₹0', 'error');
            return;
        }
        try {
            setSaving(true);
            const response = await createCampaign({
                name: name.trim() || undefined,
                noEndDate,
                products: selectedProducts.map((p) => ({ productId: p.productId, cpcBid: Number(p.cpcBid) })),
                dailyBudget: Number(dailyBudget),
                totalBudget: Number(totalBudget),
                startDate,
                endDate: noEndDate ? undefined : endDate,
            });
            if (response.success) {
                showToast('Campaign created as Draft', 'success');
                setIsModalOpen(false);
                fetchData();
            } else {
                showToast(response.message || 'Failed to create campaign', 'error');
            }
        } catch (err: any) {
            showToast(err.response?.data?.message || 'Failed to create campaign', 'error');
        } finally {
            setSaving(false);
        }
    };

    const toggleStatus = async (campaign: Campaign) => {
        const newStatus = campaign.status === 'Active' ? 'Paused' : 'Active';
        try {
            const response = await updateCampaignStatus(campaign._id, newStatus);
            if (response.success) {
                fetchData();
            } else {
                showToast(response.message || 'Failed to update campaign', 'error');
            }
        } catch (err: any) {
            showToast(err.response?.data?.message || 'Failed to update campaign', 'error');
        }
    };

    const handleDelete = async (id: string) => {
        try {
            const response = await deleteCampaign(id);
            if (response.success) {
                showToast('Campaign deleted', 'success');
                setCampaigns((prev) => prev.filter((c) => c._id !== id));
            } else {
                showToast(response.message || 'Failed to delete campaign', 'error');
            }
        } catch (err: any) {
            showToast(err.response?.data?.message || 'Failed to delete campaign', 'error');
        }
    };

    const getProductsLabel = (campaign: Campaign) => {
        const names = campaign.products.map((p) =>
            typeof p.product === 'string' ? p.product : p.product?.productName || '—'
        );
        if (names.length <= 2) return names.join(', ');
        return `${names.slice(0, 2).join(', ')} +${names.length - 2} more`;
    };

    const statusBadge = (status: Campaign['status']) => {
        const styles: Record<Campaign['status'], string> = {
            Draft: 'bg-neutral-100 text-neutral-600',
            Active: 'bg-green-100 text-green-800',
            Paused: 'bg-amber-100 text-amber-800',
            Completed: 'bg-blue-100 text-blue-800',
        };
        return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${styles[status]}`}>{status}</span>;
    };

    const servingNote = (campaign: Campaign) => {
        const notes: Partial<Record<NonNullable<Campaign['servingState']>, { text: string; cls: string }>> = {
            Running: { text: 'Live — shown first on the customer app with a Sponsored tag (higher bid = higher spot)', cls: 'text-green-700' },
            Scheduled: { text: 'Starts at the start time', cls: 'text-neutral-500' },
            DailyBudgetReached: { text: "Today's budget used — resumes tomorrow", cls: 'text-amber-700' },
            TotalBudgetReached: { text: 'Total budget used', cls: 'text-amber-700' },
            LowPayoutBalance: { text: 'Not showing — your wallet balance plus credit limit is lower than your bid. Add money to go live.', cls: 'text-red-600' },
        };
        const note = campaign.servingState ? notes[campaign.servingState] : undefined;
        return note ? <p className={`text-[11px] mt-1 leading-tight max-w-[140px] ${note.cls}`}>{note.text}</p> : null;
    };

    const fmtDateTime = (d: string) =>
        new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

    return (
        <div className="flex flex-col h-full">
            <div className="bg-white rounded-lg shadow-sm border border-neutral-200 overflow-hidden">
                <div className="bg-teal-600 text-white px-4 sm:px-6 py-3 flex items-center justify-between">
                    <div>
                        <h2 className="text-lg font-semibold">Advertisement Campaigns</h2>
                        <p className="text-sm text-teal-100 mt-1">Promote products to appear as "Sponsored" in customer search and category listings.</p>
                    </div>
                    <button
                        onClick={openCreateModal}
                        className="bg-white text-teal-700 hover:bg-teal-50 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap"
                    >
                        + New Campaign
                    </button>
                </div>

                {adFunds !== null && (
                    <div className="px-4 sm:px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
                        Ad clicks are deducted from your payout. Payout available for ads: <b>₹{adFunds.toFixed(2)}</b> (wallet balance + earnings on hold).
                    </div>
                )}

                <CampaignPerformance />

                <div className="px-4 sm:px-6 py-3 border-b border-neutral-200 flex flex-wrap items-center gap-2">
                    {PRESETS.map((p) => (
                        <button
                            key={p.key}
                            onClick={() => setPreset(p.key)}
                            className={`px-3 py-1 rounded-full text-xs font-semibold border ${preset === p.key ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-neutral-300 text-neutral-600 hover:bg-neutral-50'}`}
                        >
                            {p.label}
                        </button>
                    ))}
                    <label className="ml-auto flex items-center gap-1.5 text-xs text-neutral-600 cursor-pointer">
                        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
                        Show archived only
                    </label>
                    <button
                        onClick={exportCsv}
                        disabled={visible.length === 0}
                        className="px-3 py-1 rounded-full text-xs font-semibold border border-teal-600 text-teal-700 hover:bg-teal-50 disabled:opacity-40"
                    >
                        Export CSV
                    </button>
                </div>

                {loading ? (
                    <div className="p-8 text-center text-neutral-500">Loading campaigns...</div>
                ) : campaigns.length === 0 ? (
                    <div className="p-12 text-center text-neutral-400">{showArchived ? 'No archived campaigns.' : 'No campaigns yet. Create one to start promoting your products.'}</div>
                ) : visible.length === 0 ? (
                    <div className="p-12 text-center text-neutral-400">No campaigns match this filter.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-neutral-50 text-xs font-bold text-neutral-800 border-b border-neutral-200">
                                    <th className="p-4">Products</th>
                                    <th className="p-4">Duration</th>
                                    <th className="p-4">Budget</th>
                                    <th className="p-4">Spend</th>
                                    <th className="p-4">Impressions</th>
                                    <th className="p-4">Clicks</th>
                                    <th className="p-4">CTR</th>
                                    <th className="p-4">Orders</th>
                                    <th className="p-4">Conversion</th>
                                    <th className="p-4">Revenue</th>
                                    <th className="p-4">ROAS</th>
                                    <th className="p-4">Status</th>
                                    <th className="p-4">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visible.map((campaign) => (
                                    <tr key={campaign._id} className="hover:bg-neutral-50 transition-colors text-sm text-neutral-700 border-b border-neutral-200">
                                        <td className="p-4 align-middle font-medium max-w-[220px]">
                                            <button onClick={() => setDetailsCampaign(campaign)} className="text-left hover:underline">
                                                {campaign.name || getProductsLabel(campaign)}
                                            </button>
                                            {campaign.name && <p className="text-[11px] font-normal text-neutral-400 truncate">{getProductsLabel(campaign)}</p>}
                                            {/* The bid on each product, right in the list */}
                                            <div className="mt-1 space-y-0.5">
                                                {campaign.products.map((p, i) => (
                                                    <p key={i} className="text-[11px] font-normal text-neutral-600 truncate">
                                                        {campaign.products.length > 1 && <span>{typeof p.product === 'string' ? 'Product' : p.product?.productName}: </span>}
                                                        Bid <b className="text-teal-700">₹{p.cpcBid}/click</b>
                                                    </p>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="p-4 align-middle text-xs whitespace-nowrap">
                                            {fmtDateTime(campaign.startDate)}<br />
                                            {campaign.noEndDate ? 'No end date' : `to ${fmtDateTime(campaign.endDate)}`}
                                        </td>
                                        <td className="p-4 align-middle text-xs">₹{campaign.dailyBudget}/day<br />₹{campaign.totalBudget} total</td>
                                        <td className="p-4 align-middle">₹{campaign.spend.toFixed(0)}</td>
                                        <td className="p-4 align-middle">{campaign.impressions}</td>
                                        <td className="p-4 align-middle">{campaign.clicks}</td>
                                        <td className="p-4 align-middle">{campaign.metrics?.overall.ctr.toFixed(1) || 0}%</td>
                                        <td className="p-4 align-middle">{campaign.metrics?.overall.orders || 0}</td>
                                        <td className="p-4 align-middle">{campaign.metrics?.overall.conversionRate.toFixed(1) || 0}%</td>
                                        <td className="p-4 align-middle">₹{campaign.metrics?.overall.revenue.toFixed(0) || 0}</td>
                                        <td className="p-4 align-middle">{campaign.metrics?.overall.roas.toFixed(2) || 0}x</td>
                                        <td className="p-4 align-middle">{statusBadge(campaign.status)}{servingNote(campaign)}</td>
                                        <td className="p-4 align-middle">
                                            <div className="flex items-center gap-2">
                                                {(campaign.status === 'Active' || campaign.status === 'Paused' || campaign.status === 'Draft') && (
                                                    <button
                                                        onClick={() => toggleStatus(campaign)}
                                                        className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium rounded transition-colors"
                                                    >
                                                        {campaign.status === 'Active' ? 'Pause' : 'Activate'}
                                                    </button>
                                                )}
                                                {(campaign.status === 'Active' || campaign.status === 'Paused' || campaign.status === 'Draft') && !campaign.archived && (
                                                    <button
                                                        onClick={() => setBidCampaign(campaign)}
                                                        className="px-3 py-1.5 border border-teal-300 text-teal-700 hover:bg-teal-50 text-xs font-medium rounded transition-colors whitespace-nowrap"
                                                    >
                                                        Change bid
                                                    </button>
                                                )}
                                                {campaign.status !== 'Active' && (
                                                    <button
                                                        onClick={() => handleArchive(campaign)}
                                                        className="px-2 py-1.5 text-neutral-600 hover:bg-neutral-100 text-xs font-medium rounded transition-colors"
                                                    >
                                                        {campaign.archived ? 'Restore' : 'Archive'}
                                                    </button>
                                                )}
                                                {campaign.status !== 'Active' && campaign.status !== 'Completed' && (
                                                    <button
                                                        onClick={() => handleDelete(campaign._id)}
                                                        className="px-2 py-1.5 text-red-600 hover:bg-red-50 text-xs font-medium rounded transition-colors"
                                                    >
                                                        Delete
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {isModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4" onClick={() => setIsModalOpen(false)}>
                    <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <div className="bg-teal-600 text-white px-6 py-4 rounded-t-lg sticky top-0">
                            <h3 className="text-lg font-semibold">New Campaign</h3>
                        </div>
                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-neutral-700 mb-1">Campaign name <span className="text-xs text-neutral-400">(optional)</span></label>
                                <input type="text" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Diwali kurta sale" className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-neutral-700 mb-1">Select Products &amp; Set Bids</label>
                                <ProductMultiSelect products={products} selected={selectedProducts} onChange={setSelectedProducts} />
                                {products.length === 0 && (
                                    <p className="text-xs text-neutral-400 mt-1">No active products found. Add and get a product approved first.</p>
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-neutral-700 mb-1">Daily Budget (₹)</label>
                                    <input type="number" min="0" value={dailyBudget} onChange={(e) => setDailyBudget(e.target.value)} className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-neutral-700 mb-1">Total Budget (₹)</label>
                                    <input type="number" min="0" value={totalBudget} onChange={(e) => setTotalBudget(e.target.value)} className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-neutral-700 mb-1">Start (date &amp; time)</label>
                                    <DateTimeFields value={startDate} onChange={setStartDate} />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-neutral-700 mb-1">End (date &amp; time)</label>
                                    <DateTimeFields value={endDate} disabled={noEndDate} onChange={setEndDate} />
                                    <label className="mt-1.5 flex items-center gap-1.5 text-xs text-neutral-600 cursor-pointer">
                                        <input type="checkbox" checked={noEndDate} onChange={(e) => setNoEndDate(e.target.checked)} />
                                        No end date (runs until I stop it)
                                    </label>
                                </div>
                            </div>
                            <p className="text-xs text-neutral-400">
                                Pick one or more products. You pay only per click, at the cost-per-click you set for each product, and it is taken from your payout. Once the daily budget is used the ad pauses for that day and resumes the next day; the ad stops at the end time you set. Campaigns are created as Draft — activate from the list when ready.
                            </p>
                        </div>
                        <div className="px-6 py-4 border-t border-neutral-200 flex justify-end gap-2 sticky bottom-0 bg-white">
                            <button onClick={() => setIsModalOpen(false)} className="px-4 py-2 border border-neutral-300 text-neutral-700 hover:bg-neutral-50 rounded text-sm font-medium">Cancel</button>
                            <button onClick={handleCreate} disabled={saving} className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded text-sm font-medium disabled:opacity-50">
                                {saving ? 'Creating...' : 'Create Campaign'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {bidCampaign && (
                <CampaignBidEditor campaign={bidCampaign} onClose={() => setBidCampaign(null)} onSaved={fetchData} />
            )}

            {detailsCampaign && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4" onClick={() => setDetailsCampaign(null)}>
                    <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <div className="bg-teal-600 text-white px-6 py-4 rounded-t-lg flex items-center justify-between sticky top-0">
                            <h3 className="text-lg font-semibold">{detailsCampaign.name || 'Campaign'} — Performance</h3>
                            <button onClick={() => setDetailsCampaign(null)} className="text-teal-100 hover:text-white text-sm">Close</button>
                        </div>
                        <CampaignPerformance campaignId={detailsCampaign._id} />
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-neutral-50 text-xs font-bold text-neutral-800 border-b border-neutral-200">
                                        <th className="p-3">Product</th>
                                        <th className="p-3">CPC Bid</th>
                                        <th className="p-3">Orders</th>
                                        <th className="p-3">Revenue</th>
                                        <th className="p-3">CTR</th>
                                        <th className="p-3">ROAS</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {detailsCampaign.metrics?.byProduct.map((row) => {
                                        const productEntry = detailsCampaign.products.find(
                                            (p) => (typeof p.product === 'string' ? p.product : p.product._id) === row.product
                                        );
                                        const name = productEntry && typeof productEntry.product !== 'string' ? productEntry.product.productName : row.product;
                                        return (
                                            <tr key={row.product} className="text-sm text-neutral-700 border-b border-neutral-100">
                                                <td className="p-3">{name}</td>
                                                <td className="p-3">₹{row.cpcBid}</td>
                                                <td className="p-3">{row.orders}</td>
                                                <td className="p-3">₹{row.revenue.toFixed(0)}</td>
                                                <td className="p-3">{row.ctr.toFixed(1)}%</td>
                                                <td className="p-3">{row.roas.toFixed(2)}x</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        <div className="px-6 py-4 border-t border-neutral-200">
                            <h4 className="text-sm font-bold text-neutral-800 mb-2">History</h4>
                            {(detailsCampaign.history || []).length === 0 ? (
                                <p className="text-xs text-neutral-400">No changes recorded yet.</p>
                            ) : (
                                <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                                    {[...(detailsCampaign.history || [])].reverse().map((h, i) => (
                                        <li key={i} className="text-xs text-neutral-600 flex gap-3">
                                            <span className="text-neutral-400 whitespace-nowrap">{new Date(h.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                                            <span><b className="text-neutral-800">{h.action}</b>{h.detail ? ` · ${h.detail}` : ''}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

/** Separate date and time boxes (clearer than one date-time box); value is "YYYY-MM-DDTHH:mm". */
function DateTimeFields({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
    const [d = '', t = ''] = (value || '').split('T');
    const set = (date: string, time: string) => onChange(date ? `${date}T${time || '00:00'}` : '');
    return (
        <div className="flex gap-2">
            <input type="date" aria-label="Date" value={d} disabled={disabled} onChange={(e) => set(e.target.value, t)} className="flex-1 min-w-0 px-3 py-2 border border-neutral-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 disabled:bg-neutral-100 disabled:text-neutral-400" />
            <input type="time" aria-label="Time" value={t} disabled={disabled} onChange={(e) => set(d, e.target.value)} className="w-28 px-3 py-2 border border-neutral-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 disabled:bg-neutral-100 disabled:text-neutral-400" />
        </div>
    );
}
