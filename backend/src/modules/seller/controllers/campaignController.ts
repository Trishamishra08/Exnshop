import { Request, Response } from "express";
import { asyncHandler } from "../../../utils/asyncHandler";
import Campaign from "../../../models/Campaign";
import Product from "../../../models/Product";
import {
  computeCampaignMetrics,
  completeExpiredCampaigns,
  getBidCompetitiveness,
  getSuggestedMinimumCpc,
  getServingState,
  getSellerAdFunds,
  parseCampaignDate,
  pushHistory,
  campaignAnalytics,
} from "../../../services/campaignService";

interface ProductBidInput {
  productId: string;
  cpcBid: number;
}

export const createCampaign = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const { name, noEndDate, products, dailyBudget, totalBudget, startDate, endDate } = req.body as {
    name?: string;
    noEndDate?: boolean;
    products: ProductBidInput[];
    dailyBudget: number;
    totalBudget: number;
    startDate: string;
    endDate: string;
  };

  if (!Array.isArray(products) || products.length === 0 || !dailyBudget || !totalBudget || !startDate || (!endDate && !noEndDate)) {
    return res.status(400).json({
      success: false,
      message: "products (at least one), dailyBudget, totalBudget, startDate and endDate are required",
    });
  }

  for (const p of products) {
    if (!p.productId || p.cpcBid === undefined || Number(p.cpcBid) < 0) {
      return res.status(400).json({
        success: false,
        message: "Every product needs a productId and a non-negative cpcBid",
      });
    }
  }

  const productIds = products.map((p) => p.productId);
  const ownedProducts = await Product.find({ _id: { $in: productIds }, seller: sellerId }).select("_id");
  if (ownedProducts.length !== productIds.length) {
    return res.status(404).json({
      success: false,
      message: "One or more products were not found or don't belong to you",
    });
  }

  const start = parseCampaignDate(startDate, "start");
  const end = noEndDate ? new Date("2099-12-31T23:59:59.999+05:30") : parseCampaignDate(endDate, "end");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return res.status(400).json({ success: false, message: "Invalid start or end date" });
  }
  if (end <= start) {
    return res.status(400).json({
      success: false,
      message: "End date must be after start date",
    });
  }
  if (end <= new Date()) {
    return res.status(400).json({ success: false, message: "End date must be in the future" });
  }
  if (Number(dailyBudget) <= 0 || Number(totalBudget) <= 0) {
    return res.status(400).json({ success: false, message: "Daily and total budget must be more than 0" });
  }
  if (Number(dailyBudget) > Number(totalBudget)) {
    return res.status(400).json({ success: false, message: "Daily budget cannot be more than the total budget" });
  }
  const minBid = Math.min(...products.map((p) => Number(p.cpcBid)));
  if (minBid <= 0) {
    return res.status(400).json({ success: false, message: "Cost per click must be more than 0" });
  }
  if (minBid > Number(dailyBudget)) {
    return res.status(400).json({ success: false, message: "Daily budget must cover at least one click of every product" });
  }

  const campaign = await Campaign.create({
    seller: sellerId,
    name: name?.trim() || undefined,
    noEndDate: Boolean(noEndDate),
    history: [{ at: new Date(), action: "Created", detail: `${products.length} product(s), ₹${Number(dailyBudget)}/day, ₹${Number(totalBudget)} total` }],
    products: products.map((p) => ({
      product: p.productId,
      cpcBid: Number(p.cpcBid),
      spend: 0,
      todaySpend: 0,
      impressions: 0,
      clicks: 0,
    })),
    dailyBudget: Number(dailyBudget),
    totalBudget: Number(totalBudget),
    startDate: start,
    endDate: end,
    status: "Draft",
  });

  return res.status(201).json({
    success: true,
    message: "Campaign created as Draft. Activate it when you're ready to start spending.",
    data: campaign,
  });
});

export const getMyCampaigns = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  await completeExpiredCampaigns();

  const archivedParam = String(req.query.archived || "");
  const archivedFilter = archivedParam === "only" ? { archived: true } : archivedParam === "all" ? {} : { archived: { $ne: true } };
  const campaigns = await Campaign.find({ seller: sellerId, ...archivedFilter })
    .populate("products.product", "productName mainImage price category")
    .sort({ createdAt: -1 });

  const funds = await getSellerAdFunds(sellerId);
  const withMetrics = await Promise.all(
    campaigns.map(async (c) => ({
      ...c.toObject(),
      metrics: await computeCampaignMetrics(c),
      servingState: getServingState(c, funds),
    }))
  );

  return res.status(200).json({
    success: true,
    message: "Campaigns fetched successfully",
    data: withMetrics,
    adFunds: funds,
  });
});

export const updateCampaign = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const { id } = req.params;
  const { name, noEndDate, dailyBudget, totalBudget, startDate, endDate, products } = req.body as {
    name?: string;
    noEndDate?: boolean;
    dailyBudget?: number;
    totalBudget?: number;
    startDate?: string;
    endDate?: string;
    products?: ProductBidInput[];
  };

  const campaign = await Campaign.findOne({ _id: id, seller: sellerId });
  if (!campaign) {
    return res.status(404).json({ success: false, message: "Campaign not found" });
  }
  if (campaign.status === "Active" || campaign.status === "Completed") {
    return res.status(400).json({
      success: false,
      message: "Pause the campaign before editing its budget, dates, or products",
    });
  }

  if (dailyBudget !== undefined) campaign.dailyBudget = Number(dailyBudget);
  if (totalBudget !== undefined) campaign.totalBudget = Number(totalBudget);
  if (startDate !== undefined) campaign.startDate = parseCampaignDate(startDate, "start");
  if (endDate !== undefined) campaign.endDate = parseCampaignDate(endDate, "end");
  if (campaign.endDate <= campaign.startDate) {
    return res.status(400).json({ success: false, message: "End date must be after start date" });
  }
  if (campaign.dailyBudget > campaign.totalBudget) {
    return res.status(400).json({ success: false, message: "Daily budget cannot be more than the total budget" });
  }

  if (products !== undefined) {
    if (!Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ success: false, message: "At least one product is required" });
    }
    for (const p of products) {
      if (!p.productId || p.cpcBid === undefined || Number(p.cpcBid) < 0) {
        return res.status(400).json({
          success: false,
          message: "Every product needs a productId and a non-negative cpcBid",
        });
      }
    }
    const productIds = products.map((p) => p.productId);
    const ownedProducts = await Product.find({ _id: { $in: productIds }, seller: sellerId }).select("_id");
    if (ownedProducts.length !== productIds.length) {
      return res.status(404).json({
        success: false,
        message: "One or more products were not found or don't belong to you",
      });
    }

    // Preserve existing spend/impressions/clicks for products that stay in
    // the campaign; new products start fresh.
    const existingByProduct = new Map(campaign.products.map((p) => [p.product.toString(), p]));
    campaign.products = products.map((p) => {
      const existing = existingByProduct.get(p.productId);
      return {
        product: p.productId as any,
        cpcBid: Number(p.cpcBid),
        spend: existing?.spend || 0,
        todaySpend: existing?.todaySpend || 0,
        impressions: existing?.impressions || 0,
        clicks: existing?.clicks || 0,
      };
    });
  }

  if (name !== undefined) campaign.name = name.trim() || undefined;
  if (noEndDate !== undefined) {
    campaign.noEndDate = Boolean(noEndDate);
    if (noEndDate) campaign.endDate = new Date("2099-12-31T23:59:59.999+05:30");
  }

  await campaign.save();
  pushHistory(campaign._id, "Edited", [name !== undefined && "name", dailyBudget !== undefined && "daily budget", totalBudget !== undefined && "total budget", (startDate !== undefined || endDate !== undefined || noEndDate !== undefined) && "dates", products !== undefined && "products and bids"].filter(Boolean).join(", ") || undefined);

  return res.status(200).json({
    success: true,
    message: "Campaign updated successfully",
    data: campaign,
  });
});

/**
 * Seller-controlled state transitions: Draft/Paused -> Active, Active -> Paused.
 * "Completed" is system-set only (endDate passed), never seller-triggered.
 */
export const updateCampaignStatus = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const { id } = req.params;
  const { status } = req.body;

  if (!["Active", "Paused"].includes(status)) {
    return res.status(400).json({
      success: false,
      message: "Status must be Active or Paused",
    });
  }

  const campaign = await Campaign.findOne({ _id: id, seller: sellerId });
  if (!campaign) {
    return res.status(404).json({ success: false, message: "Campaign not found" });
  }
  if (campaign.status === "Completed") {
    return res.status(400).json({ success: false, message: "This campaign has already completed" });
  }
  if (status === "Active" && campaign.spend >= campaign.totalBudget) {
    return res.status(400).json({
      success: false,
      message: "This campaign's total budget is exhausted. Increase the budget before reactivating.",
    });
  }

  if (status === "Active") {
    if (campaign.endDate <= new Date()) {
      return res.status(400).json({ success: false, message: "This campaign's end date has passed. Edit the dates first." });
    }
    const funds = await getSellerAdFunds(sellerId);
    const minBid = Math.min(...campaign.products.map((p) => p.cpcBid));
    if (funds < minBid) {
      return res.status(400).json({
        success: false,
        message: `Ad clicks are charged from your wallet (available balance + credit limit). You have ₹${funds.toFixed(2)} to spend, which can't cover a ₹${minBid} click yet. Add money to your wallet or ask the admin for a credit limit.`,
      });
    }
  }

  if (status === "Active" && campaign.archived) {
    return res.status(400).json({ success: false, message: "Restore this campaign from the archive before activating it." });
  }

  campaign.status = status;
  await campaign.save();
  pushHistory(campaign._id, status === "Active" ? "Activated" : "Paused", "By seller");

  return res.status(200).json({
    success: true,
    message: `Campaign ${status === "Active" ? "activated" : "paused"}`,
    data: campaign,
  });
});

/** Hide a campaign from the default list (and stop it); restore brings it back as Paused. */
export const archiveCampaign = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const archive = req.body?.archived !== false;
  const campaign = await Campaign.findOne({ _id: req.params.id, seller: sellerId });
  if (!campaign) return res.status(404).json({ success: false, message: "Campaign not found" });
  campaign.archived = archive;
  if (archive && campaign.status === "Active") campaign.status = "Paused";
  await campaign.save();
  pushHistory(campaign._id, archive ? "Archived" : "Restored from archive");
  return res.status(200).json({ success: true, message: archive ? "Campaign archived" : "Campaign restored", data: campaign });
});

/** Daily performance over the last N days, for all campaigns or one. */
export const getCampaignAnalytics = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const data = await campaignAnalytics(sellerId, Number(req.query.days) || 30, (req.query.campaignId as string) || undefined);
  return res.status(200).json({ success: true, data });
});

export const deleteCampaign = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const campaign = await Campaign.findOneAndDelete({
    _id: req.params.id,
    seller: sellerId,
    status: { $in: ["Draft", "Paused"] },
  });
  if (!campaign) {
    return res.status(404).json({
      success: false,
      message: "Campaign not found, or it can't be deleted while Active/Completed",
    });
  }
  return res.status(200).json({ success: true, message: "Campaign deleted successfully" });
});

/**
 * Live feedback while a seller is choosing a bid: how their proposed CPC
 * compares to other active bids on products in the same category, plus a
 * suggested minimum to reference.
 */
export const getBidFeedback = asyncHandler(async (req: Request, res: Response) => {
  const { categoryId, cpcBid } = req.query;
  if (!categoryId || cpcBid === undefined) {
    return res.status(400).json({ success: false, message: "categoryId and cpcBid are required" });
  }

  const [competitiveness, suggestedMinimum] = await Promise.all([
    getBidCompetitiveness(categoryId as string, Number(cpcBid)),
    getSuggestedMinimumCpc(),
  ]);

  return res.status(200).json({
    success: true,
    data: { ...competitiveness, suggestedMinimum },
  });
});

// ==================== Admin ====================

export const getAllCampaignsAdmin = asyncHandler(async (_req: Request, res: Response) => {
  await completeExpiredCampaigns();
  const campaigns = await Campaign.find({})
    .populate("products.product", "productName mainImage")
    .populate("seller", "sellerName storeName")
    .sort({ createdAt: -1 });

  // Why each Active campaign is or isn't showing right now (daily budget used, low wallet…).
  const { getSpendableBySeller } = await import("../../../services/sellerCreditService");
  const sellerIds = [...new Set(campaigns.map((c: any) => String(c.seller?._id || c.seller)))];
  const funds = await getSpendableBySeller(sellerIds);

  const withMetrics = await Promise.all(
    campaigns.map(async (c: any) => ({
      ...c.toObject(),
      metrics: await computeCampaignMetrics(c),
      servingState: getServingState(c, funds.get(String(c.seller?._id || c.seller)) ?? 0),
    }))
  );

  return res.status(200).json({
    success: true,
    message: "Campaigns fetched successfully",
    data: withMetrics,
  });
});

/**
 * Admin override: force-pause any campaign (e.g. policy violation), regardless
 * of its current status.
 */
export const forcePauseCampaign = asyncHandler(async (req: Request, res: Response) => {
  const campaign = await Campaign.findByIdAndUpdate(
    req.params.id,
    { status: "Paused" },
    { new: true }
  );
  if (!campaign) {
    return res.status(404).json({ success: false, message: "Campaign not found" });
  }
  return res.status(200).json({ success: true, message: "Campaign paused by admin", data: campaign });
});

/**
 * PATCH /campaigns/:id/bids { products?: [{ productId, cpcBid }], dailyBudget?, totalBudget? }
 * Change the cost-per-click bids and the budgets, also while the campaign is running.
 * Only products already in the campaign; clicks, spend and impressions are kept.
 */
export const updateCampaignBids = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const campaign: any = await Campaign.findOne({ _id: req.params.id, seller: sellerId });
  if (!campaign) return res.status(404).json({ success: false, message: "Campaign not found" });
  if (campaign.status === "Completed") {
    return res.status(400).json({ success: false, message: "This campaign has ended. Create a new one to run the ad again." });
  }
  if (campaign.archived) {
    return res.status(400).json({ success: false, message: "Restore this campaign from the archive first." });
  }

  const { products, dailyBudget, totalBudget } = req.body || {};
  const changes: string[] = [];

  if (products !== undefined) {
    if (!Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ success: false, message: "Send the bid for each product" });
    }
    for (const p of products) {
      const entry = campaign.products.find((e: any) => String(e.product) === String(p?.productId));
      if (!entry) return res.status(400).json({ success: false, message: "A product is not in this campaign" });
      const bid = Math.round(Number(p.cpcBid) * 100) / 100;
      if (!(bid > 0) || bid > 1000) {
        return res.status(400).json({ success: false, message: "Each bid must be more than ₹0 and at most ₹1000 per click" });
      }
      if (entry.cpcBid !== bid) {
        changes.push(`bid ₹${entry.cpcBid} → ₹${bid}`);
        entry.cpcBid = bid;
      }
    }
    campaign.markModified("products");
  }

  if (dailyBudget !== undefined) {
    const d = Math.round(Number(dailyBudget) * 100) / 100;
    if (!(d > 0)) return res.status(400).json({ success: false, message: "Daily budget must be more than ₹0" });
    if (d !== campaign.dailyBudget) changes.push(`daily budget ₹${campaign.dailyBudget} → ₹${d}`);
    campaign.dailyBudget = d;
  }
  if (totalBudget !== undefined) {
    const t = Math.round(Number(totalBudget) * 100) / 100;
    if (!(t > 0)) return res.status(400).json({ success: false, message: "Total budget must be more than ₹0" });
    if (t < (campaign.spend || 0)) {
      return res.status(400).json({ success: false, message: `Total budget can't be less than what is already spent (₹${(campaign.spend || 0).toFixed(2)})` });
    }
    if (t !== campaign.totalBudget) changes.push(`total budget ₹${campaign.totalBudget} → ₹${t}`);
    campaign.totalBudget = t;
  }

  if (campaign.dailyBudget > campaign.totalBudget) {
    return res.status(400).json({ success: false, message: "Daily budget cannot be more than the total budget" });
  }
  const maxBid = Math.max(...campaign.products.map((p: any) => Number(p.cpcBid) || 0));
  if (campaign.dailyBudget < maxBid) {
    return res.status(400).json({ success: false, message: `Daily budget must cover at least one click (₹${maxBid})` });
  }

  if (changes.length === 0) {
    return res.status(200).json({ success: true, message: "Nothing changed", data: campaign });
  }
  await campaign.save();
  pushHistory(campaign._id, "Bids / budget changed", changes.join(", "));

  return res.status(200).json({ success: true, message: "Saved. The new bid applies to the next click.", data: campaign });
});
