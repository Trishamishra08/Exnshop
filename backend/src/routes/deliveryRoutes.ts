import { Router } from "express";
import * as deliveryDashboardController from "../modules/delivery/controllers/deliveryDashboardController";
import * as deliveryOrderController from "../modules/delivery/controllers/deliveryOrderController";
import * as deliveryEarningController from "../modules/delivery/controllers/deliveryEarningController";
import { getProfile } from "../modules/delivery/controllers/deliveryAuthController";
import { requireApprovedUser } from "../middleware/auth";
import * as deliveryReturnController from "../modules/delivery/controllers/deliveryReturnController";

import * as deliveryProfileController from "../modules/delivery/controllers/deliveryProfileController";
import * as deliveryDocumentController from "../modules/delivery/controllers/deliveryDocumentController";
import { uploadDocument as documentUpload, handleUploadError } from "../middleware/upload";
import * as deliveryNotificationController from "../modules/delivery/controllers/deliveryNotificationController";

const router = Router();

// Profile & Non-Operational Status (accessible to unapproved/pending delivery partners)
router.get("/profile", getProfile);
router.put("/profile", deliveryProfileController.updateProfile);

// KYC documents (available before approval, so new partners can complete them)
router.get("/documents", deliveryDocumentController.getMyDocuments);
router.post("/documents", documentUpload.single("file"), handleUploadError, deliveryDocumentController.uploadMyDocument);
router.get("/documents/:docId/url", deliveryDocumentController.getMyDocumentUrl);
router.put("/settings", deliveryProfileController.updateSettings);

// Help & Support
router.get("/help", deliveryDashboardController.getHelpSupport);

import Policy from "../models/Policy";
import AppSettings from "../models/AppSettings";

router.get("/policy", async (req, res) => {
  try {
    const docType = (req.query.type || req.query.docType || "").toString().toLowerCase();
    let query: any = { type: "delivery", isActive: true };
    if (docType === "privacy") {
      query.title = { $regex: /privacy/i };
    } else if (docType === "terms") {
      query.title = { $regex: /terms|condition/i };
    }

    let policy = await Policy.findOne(query).sort({ createdAt: -1 });
    if (!policy && docType) {
      policy = await Policy.findOne({ type: "delivery", isActive: true }).sort({ createdAt: -1 });
    }

    return res.status(200).json({
      success: true,
      data: policy,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});

router.get("/app-info", async (_req, res) => {
  try {
    const settings = await AppSettings.findOne();
    return res.status(200).json({
      success: true,
      data: {
        appName: settings?.appName || "Exnshop Delivery",
        appLogo: settings?.appLogo || "",
        version: "1.0.0",
        contactEmail: settings?.supportEmail || settings?.contactEmail || "support@dhakadsnazzy.com",
        contactPhone: settings?.supportPhone || settings?.contactPhone || "+91 7846940429",
        address: `${settings?.companyAddress || 'Jaipur'}, ${settings?.companyCity || 'Jaipur'}`,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});

// Notifications
router.get("/notifications", deliveryNotificationController.getNotifications);
router.put("/notifications/:id/read", deliveryNotificationController.markNotificationRead);

// Operational Status (Going Online/Offline requires approval)
router.put("/status", requireApprovedUser, deliveryProfileController.updateStatus);

// Dashboard Stats (requires approval)
router.get("/dashboard/stats", requireApprovedUser, deliveryDashboardController.getDashboardStats);

// Orders (all operational routes require approval)
router.get("/orders/history", requireApprovedUser, deliveryOrderController.getAllOrdersHistory);
router.get("/orders/today", requireApprovedUser, deliveryOrderController.getTodayOrders);
router.get("/orders/pending-alerts", requireApprovedUser, deliveryOrderController.getPendingOrderAlerts);
router.get("/orders/pending", requireApprovedUser, deliveryOrderController.getPendingOrders);
router.get("/orders/returns", requireApprovedUser, deliveryOrderController.getReturnOrders);
router.get("/orders/:id", requireApprovedUser, deliveryOrderController.getOrderDetails); // Specific order details
router.get("/orders/:id/seller-locations", requireApprovedUser, deliveryOrderController.getSellerLocationsForOrder);
router.put("/orders/:id/status", requireApprovedUser, deliveryOrderController.updateOrderStatus);
router.post("/orders/:id/send-delivery-otp", requireApprovedUser, deliveryOrderController.sendDeliveryOtp);
router.post("/orders/:id/verify-delivery-otp", requireApprovedUser, deliveryOrderController.verifyDeliveryOtpController);
router.post("/orders/:id/accept", requireApprovedUser, deliveryOrderController.acceptOrderController);
router.post("/orders/:id/reject", requireApprovedUser, deliveryOrderController.rejectOrderController);
router.get("/cancel-info", requireApprovedUser, deliveryOrderController.getCancelInfoController);
router.post("/orders/:id/cancel-accepted", requireApprovedUser, deliveryOrderController.cancelAcceptedOrderController);
router.post("/orders/:id/mark-rto", requireApprovedUser, deliveryOrderController.markOrderRtoController);

// Proximity and pickup routes (require approval)
router.post("/orders/:id/check-seller-proximity", requireApprovedUser, deliveryOrderController.checkSellerProximity);
router.post("/orders/:id/confirm-seller-pickup", requireApprovedUser, deliveryOrderController.confirmSellerPickup);
router.post("/orders/:id/check-customer-proximity", requireApprovedUser, deliveryOrderController.checkCustomerProximity);

// Earnings & Withdrawals (require approval)
router.get("/earnings", requireApprovedUser, deliveryEarningController.getEarningsHistory);
router.post("/withdraw", requireApprovedUser, deliveryEarningController.requestWithdrawal);

// ==================== Return Pickup Routes ====================
// All return routes require approval — DP must be verified and active
router.get("/returns/offers", requireApprovedUser, deliveryReturnController.getReturnOffers);
router.get("/returns", requireApprovedUser, deliveryReturnController.getAssignedReturns);
router.post("/returns/:id/claim", requireApprovedUser, deliveryReturnController.claimReturn);
router.get("/returns/:id", requireApprovedUser, deliveryReturnController.getReturnDetails);
router.post("/returns/:id/accept", requireApprovedUser, deliveryReturnController.acceptReturnAssignment);
router.post("/returns/:id/generate-pickup-otp", requireApprovedUser, deliveryReturnController.generateReturnPickupOtpController);
router.post("/returns/:id/verify-pickup-otp", requireApprovedUser, deliveryReturnController.verifyReturnPickupOtpController);
router.patch("/returns/:id/mark-in-transit", requireApprovedUser, deliveryReturnController.markReturnInTransit);
router.patch("/returns/:id/mark-handed-to-seller", requireApprovedUser, deliveryReturnController.markHandedToSeller);
router.post("/returns/:id/verify-handover-otp", requireApprovedUser, deliveryReturnController.verifyReturnHandoverOtpController);

export default router;
