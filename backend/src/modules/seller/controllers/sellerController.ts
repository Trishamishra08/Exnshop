import { Request, Response } from "express";
import Seller from "../../../models/Seller";
import { asyncHandler } from "../../../utils/asyncHandler";
import { queueSellerPickupSync } from "../../../services/shiprocketService";
import {
  auditSeller,
  diffFields,
  effectiveStatus,
  refreshActiveStatus,
  setOnboardingStatus,
} from "../../../services/sellerOnboardingService";

/**
 * Get all sellers (Admin only)
 */
export const getAllSellers = asyncHandler(
  async (req: Request, res: Response) => {
    const { status, search, channel } = req.query;

    // Build query
    const query: any = {};
    if (status) {
      query.status = status;
    }
    if (channel === "Quick" || channel === "ECommerce") {
      query.channels = channel;
    }
    if (search) {
      query.$or = [
        { sellerName: { $regex: search, $options: "i" } },
        { storeName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { mobile: { $regex: search, $options: "i" } },
      ];
    }

    const sellers = await Seller.find(query)
      .select("-password") // Exclude password
      .sort({ createdAt: -1 }); // Sort by newest first

    return res.status(200).json({
      success: true,
      message: "Sellers fetched successfully",
      data: sellers,
    });
  }
);

/**
 * Get seller by ID
 */
export const getSellerById = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;

    const seller = await Seller.findById(id).select("-password");

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Seller fetched successfully",
      data: seller,
    });
  }
);

/**
 * The quick Approve/Reject shortcuts (seller list) may only act on an application
 * the seller has actually submitted. Returns why a change is refused, or null.
 */
const quickStatusBlockReason = (current: string, requested: string): string | null => {
  if (requested === "Approved" && ["Draft", "KYCPending", "ActionRequired"].includes(current)) {
    return "This seller hasn't submitted their application yet, so it can't be approved. They need to finish onboarding and submit it for review first.";
  }
  if (requested === "Rejected" && ["Approved", "Active"].includes(current)) {
    return "This seller is already live. Use Suspend on the seller's review page instead of Reject.";
  }
  return null;
};

/**
 * Update seller status (Approve/Reject)
 */
export const updateSellerStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !["Approved", "Pending", "Rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Valid status is required (Approved, Pending, or Rejected)",
      });
    }

    const seller = await Seller.findById(id).select("-password");

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    const blocked = quickStatusBlockReason(effectiveStatus(seller), status);
    if (blocked) return res.status(409).json({ success: false, message: blocked });

    const previous = effectiveStatus(seller);
    if (status === "Pending") {
      return res.status(200).json({ success: true, message: "No change", data: seller });
    }
    setOnboardingStatus(seller, status === "Approved" ? "Approved" : "Rejected", req.body.remarks);
    await seller.save();
    if (status === "Approved") await refreshActiveStatus(seller);

    await auditSeller({
      sellerId: seller._id,
      actorType: "Admin",
      actorId: (req as any).user?.userId,
      action: "STATUS_OVERRIDE",
      changes: [{ field: "onboardingStatus", from: previous, to: seller.onboardingStatus }],
      remarks: "Quick status change from seller list (KYC sections not individually reviewed)",
    });

    queueSellerPickupSync(id);

    // Trigger push notification and in-app alert to seller asynchronously
    import("../../../services/notificationService").then(({ sendSellerApprovalNotification }) => {
      sendSellerApprovalNotification(id, status).catch((err: any) => {
        console.error(`❌ [Push Notification Error] Failed to send approval notification to seller ${id}:`, err?.message);
      });
    });

    return res.status(200).json({
      success: true,
      message: `Seller status updated to ${status}`,
      data: seller,
    });
  }
);

/**
 * Update seller details
 */
export const updateSeller = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const updateData = req.body;

    // Remove password from update data if present
    delete updateData.password;
    // Onboarding state only changes through the dedicated review endpoints.
    [
      "onboardingStatus",
      "onboardingStatusReason",
      "onboardingSubmittedAt",
      "onboardingReview",
      "documents",
      "verificationChecks",
      "bankVerificationStatus",
      "bankVerificationMethod",
      "bankVerifiedAt",
      "bankVerificationRemarks",
    ].forEach((field) => delete updateData[field]);

    const existing = await Seller.findById(id).select("-password");
    if (!existing) {
      return res.status(404).json({ success: false, message: "Seller not found" });
    }
    // `status` is the selling gate. Editing details must never flip it; the legacy
    // status is only ever changed through the guarded status endpoint above.
    delete updateData.status;
    const auditChanges = diffFields(existing, updateData, [
      "sellerName", "storeName", "address", "city", "status", "commission", "commissionRate",
      "requireProductApproval", "serviceRadiusKm", "panCard", "gstin", "businessType",
      "accountName", "accountNumber", "ifsc", "bankName", "upiId", "channels",
    ]);
    if (updateData.status && updateData.status !== existing.status) {
      const mapped = updateData.status === "Approved" ? "Approved" : updateData.status === "Rejected" ? "Rejected" : "UnderReview";
      updateData.onboardingStatus = mapped;
    }
    if (diffFields(existing, updateData, ["accountName", "accountNumber", "ifsc"]).length) {
      updateData.bankVerificationStatus = "Unverified";
      updateData.bankVerificationMethod = null;
      updateData.bankVerifiedAt = null;
    }

    // Handle location update (convert lat/lng to GeoJSON).
    // Note: use presence checks, not truthy checks — "0" is a non-empty string so
    // `updateData.latitude && updateData.longitude` alone would incorrectly accept
    // an unresolved/garbage 0,0 coordinate pair as valid.
    if (updateData.latitude !== undefined && updateData.longitude !== undefined) {
      const latitude = parseFloat(updateData.latitude);
      const longitude = parseFloat(updateData.longitude);
      const isRealCoordinate =
        !isNaN(latitude) && !isNaN(longitude) && !(latitude === 0 && longitude === 0);

      if (isRealCoordinate) {
        // Update GeoJSON location for geospatial queries
        updateData.location = {
          type: "Point",
          coordinates: [longitude, latitude], // MongoDB GeoJSON: [longitude, latitude]
        };
        // Ensure string fields are also synchronized
        updateData.latitude = latitude.toString();
        updateData.longitude = longitude.toString();
      } else {
        delete updateData.latitude;
        delete updateData.longitude;
      }
    }

    // Handle serviceRadiusKm update
    if (
      updateData.serviceRadiusKm !== undefined &&
      updateData.serviceRadiusKm !== null &&
      updateData.serviceRadiusKm !== ""
    ) {
      const radius =
        typeof updateData.serviceRadiusKm === "string"
          ? parseFloat(updateData.serviceRadiusKm)
          : Number(updateData.serviceRadiusKm);

      if (!isNaN(radius) && radius >= 0.1 && radius <= 300) {
        updateData.serviceRadiusKm = radius; // Ensure it's saved as a number
      } else {
        return res.status(400).json({
          success: false,
          message: "Service radius must be between 0.1 and 300 kilometers",
        });
      }
    } else if (
      updateData.serviceRadiusKm === "" ||
      updateData.serviceRadiusKm === null
    ) {
      // If empty string or null is sent, remove it from updates to keep existing value
      delete updateData.serviceRadiusKm;
    }

    const seller = await Seller.findByIdAndUpdate(id, updateData, {
      new: true,
      runValidators: true,
    }).select("-password");

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    queueSellerPickupSync(id);

    if (auditChanges.length) {
      await auditSeller({
        sellerId: id,
        actorType: "Admin",
        actorId: (req as any).user?.userId,
        action: "ADMIN_EDIT",
        changes: auditChanges,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Seller updated successfully",
      data: seller,
    });
  }
);

/**
 * Delete seller
 */
export const deleteSeller = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;

    const seller = await Seller.findByIdAndDelete(id);

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Seller deleted successfully",
    });
  }
);

/**
 * Update seller category commissions (Admin only)
 * Sets per-header-category commission rates for a specific seller
 */
export const updateSellerCategoryCommissions = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const { categoryCommissions } = req.body;

    if (!Array.isArray(categoryCommissions)) {
      return res.status(400).json({
        success: false,
        message: "categoryCommissions must be an array",
      });
    }

    // Validate each entry
    for (const entry of categoryCommissions) {
      if (!entry.headerCategory) {
        return res.status(400).json({
          success: false,
          message: "Each entry must have a headerCategory ID",
        });
      }
      if (
        entry.commissionRate === undefined ||
        entry.commissionRate < 0 ||
        entry.commissionRate > 100
      ) {
        return res.status(400).json({
          success: false,
          message: "commissionRate must be between 0 and 100",
        });
      }
    }

    const seller = await Seller.findByIdAndUpdate(
      id,
      { categoryCommissions },
      { new: true, runValidators: true }
    ).select("-password");

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Category commissions updated successfully",
      data: seller,
    });
  }
);

