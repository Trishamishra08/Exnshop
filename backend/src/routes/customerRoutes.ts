import { Router } from "express";
import * as customerController from "../modules/customer/controllers/customerController";
import { authenticate } from "../middleware/auth";
import AppSettings from "../models/AppSettings";
import FAQ from "../models/FAQ";
import Policy from "../models/Policy";
import { EXNSHOP_TERMS_AND_CONDITIONS, EXNSHOP_REFUND_POLICY } from "../constants/exnshopTermsPolicy";

const router = Router();

// Get public app settings (app name, logo, delivery time, etc.)
router.get("/app-settings", async (_req, res) => {
  try {
    let settings = await AppSettings.findOne();
    if (!settings) {
      settings = await AppSettings.create({
        appName: "Exnshop",
        appLogo: "/exnshop_logo.png",
        appFavicon: "/exnshop_logo.png",
        estimatedDeliveryTime: "12-15 mins",
        contactEmail: "support@exnshop.in",
        contactPhone: "6399376602",
        termsOfService: EXNSHOP_TERMS_AND_CONDITIONS,
        returnPolicy: EXNSHOP_REFUND_POLICY,
        refundPolicy: EXNSHOP_REFUND_POLICY,
        customerAppPolicy: EXNSHOP_TERMS_AND_CONDITIONS,
      });
    }
    // Only expose fields that are safe for a public, unauthenticated endpoint —
    // never leak payment gateway secrets, SMS gateway credentials, etc.
    const publicSettings = {
      appName: settings.appName,
      appLogo: settings.appLogo,
      appFavicon: settings.appFavicon,
      estimatedDeliveryTime: settings.estimatedDeliveryTime,
      contactEmail: settings.contactEmail,
      contactPhone: settings.contactPhone,
      supportEmail: settings.supportEmail,
      supportPhone: settings.supportPhone,
      companyAddress: settings.companyAddress,
      companyCity: settings.companyCity,
      companyState: settings.companyState,
      companyPincode: settings.companyPincode,
      companyCountry: settings.companyCountry,
      paymentMethods: settings.paymentMethods,
      // Which online gateways the admin has switched on (no keys, only on/off).
      onlineGateways: {
        razorpay: (settings as any).paymentGateways?.razorpay?.enabled !== false,
        cashfree: (settings as any).paymentGateways?.cashfree?.enabled !== false,
      },
      platformFee: settings.platformFee,
      deliveryCharges: settings.deliveryCharges,
      freeDeliveryThreshold: settings.freeDeliveryThreshold,
      minimumOrderValue: settings.minimumOrderValue,
      packagingFee: settings.packagingFee,
      deliveryConfig: settings.deliveryConfig
        ? {
            isDistanceBased: settings.deliveryConfig.isDistanceBased,
            baseCharge: settings.deliveryConfig.baseCharge,
            baseDistance: settings.deliveryConfig.baseDistance,
            kmRate: settings.deliveryConfig.kmRate,
            deliveryBoyKmRate: settings.deliveryConfig.deliveryBoyKmRate,
            // googleMapsKey intentionally omitted — not for public consumption
          }
        : undefined,
      gstEnabled: settings.gstEnabled,
      gstRate: settings.gstRate,
      privacyPolicy: settings.privacyPolicy,
      termsOfService: settings.termsOfService,
      returnPolicy: settings.returnPolicy,
      refundPolicy: settings.refundPolicy,
      customerAppPolicy: settings.customerAppPolicy,
      returnConfig: settings.returnConfig,
      faq: settings.faq,
      homeSections: settings.homeSections,
      features: settings.features,
      aboutUs: settings.aboutUs,
    };

    return res.status(200).json({
      success: true,
      data: publicSettings,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});

// Get customer profile (protected route)
router.get("/profile", authenticate, customerController.getProfile);

// Update customer profile (protected route)
router.put("/profile", authenticate, customerController.updateProfile);

// Delete own account (refused while an order, return or withdrawal is in progress)
router.delete("/profile", authenticate, customerController.deleteAccount);

// Update customer location (protected route)
router.post("/location", authenticate, customerController.updateLocation);

// Update customer language preference (protected route)
router.put("/language", authenticate, customerController.updateLanguagePreference);

import * as walletController from "../modules/customer/controllers/customerWalletController";
import { uploadDocument as bankProofUpload, handleUploadError } from "../middleware/upload";
import * as supportController from "../modules/customer/controllers/customerSupportController";
import * as ticketController from "../modules/customer/controllers/customerTicketController";

// Customer Wallet routes (protected)
router.get("/wallet/balance", authenticate, walletController.getCustomerWalletBalance);
router.get("/wallet/transactions", authenticate, walletController.getCustomerWalletTransactions);
router.post("/wallet/withdraw", authenticate, walletController.requestCustomerWithdrawal);
router.get("/wallet/withdrawals", authenticate, walletController.getCustomerWithdrawals);
router.get("/bank-details", authenticate, walletController.getCustomerBankDetails);
router.put("/bank-details", authenticate, bankProofUpload.single("proof"), handleUploadError, walletController.saveCustomerBankDetails);
router.delete("/bank-details/pending", authenticate, walletController.cancelPendingBankChange);
router.get("/statement", authenticate, walletController.getCustomerStatement);

// Customer Support Contact route (optional authentication)
const optionalAuthenticate = (req: any, res: any, next: any) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return next();
  return authenticate(req, res, next);
};

router.post("/support/contact", optionalAuthenticate, supportController.submitCustomerSupport);

// Track Ticket (customer's own support tickets)
router.get("/support/tickets", authenticate, ticketController.listMyTickets);
router.get("/support/tickets/:id", authenticate, ticketController.getMyTicket);
router.post("/support/tickets/:id/reply", authenticate, ticketController.replyToMyTicket);
router.post("/support/tickets/:id/rate", authenticate, ticketController.rateMyTicket);
router.post("/support/tickets/:id/escalate", authenticate, ticketController.appealMyTicket);

// Get active FAQs for customer app
router.get("/faqs", async (_req, res) => {
  try {
    const faqs = await FAQ.find({ status: "Active" }).sort({ order: 1, createdAt: -1 });
    return res.status(200).json({
      success: true,
      data: faqs,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});

// Public policy text for the seller / delivery sign-in screens (shown in a popup there,
// so the half-filled form is kept). Read-only; no account needed.
router.get("/app-policy", async (req, res) => {
  try {
    const app = String(req.query.app || "").toLowerCase();
    const doc = String(req.query.doc || "terms").toLowerCase();
    let policy: any = null;
    if (app === "delivery") {
      const titleRe = doc === "privacy" ? /privacy/i : /terms|condition/i;
      policy =
        (await Policy.findOne({ type: "delivery", isActive: true, title: { $regex: titleRe } }).sort({ createdAt: -1 }).lean()) ||
        (doc === "terms" ? await Policy.findOne({ type: "delivery", isActive: true }).sort({ createdAt: -1 }).lean() : null);
    }
    if (!policy) {
      const settings: any = await AppSettings.findOne().select("privacyPolicy termsOfService").lean();
      const content = doc === "privacy" ? settings?.privacyPolicy : settings?.termsOfService;
      if (content) policy = { title: doc === "privacy" ? "Privacy Policy" : "Terms & Conditions", content };
    }
    return res.status(200).json({ success: true, data: policy ? { title: policy.title, content: policy.content } : null });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// Get active Customer Terms & Conditions (auto-seed ExnShop terms if missing/outdated)
router.get("/policy", async (_req, res) => {
  try {
    let policy = await Policy.findOne({ type: "customer", isActive: true }).sort({ createdAt: -1 });

    const needsSeed =
      !policy ||
      !policy.content ||
      /Olovely|10 Minute App|ExnShop Commerce Pvt Ltd/i.test(policy.content) ||
      policy.version !== "2.2" ||
      policy.title !== "Terms & Conditions";

    if (needsSeed) {
      if (policy) {
        policy.title = "Terms & Conditions";
        policy.content = EXNSHOP_TERMS_AND_CONDITIONS;
        policy.version = "2.2";
        policy.isActive = true;
        await policy.save();
      } else {
        policy = await Policy.create({
          type: "customer",
          title: "Terms & Conditions",
          content: EXNSHOP_TERMS_AND_CONDITIONS,
          version: "2.2",
          isActive: true,
        });
      }

      // Keep AppSettings terms fields in sync (do not overwrite refund policy here)
      const settings = await AppSettings.findOne();
      if (settings) {
        settings.termsOfService = EXNSHOP_TERMS_AND_CONDITIONS;
        settings.customerAppPolicy = EXNSHOP_TERMS_AND_CONDITIONS;
        if (
          !settings.refundPolicy ||
          /Olovely|10 Minute App|ExnShop Commerce Pvt Ltd/i.test(settings.refundPolicy) ||
          settings.refundPolicy === EXNSHOP_TERMS_AND_CONDITIONS
        ) {
          settings.refundPolicy = EXNSHOP_REFUND_POLICY;
          settings.returnPolicy = EXNSHOP_REFUND_POLICY;
        }
        await settings.save();
      }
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

// Get Refund & Cancellation Policy
router.get("/refund-policy", async (_req, res) => {
  try {
    let settings = await AppSettings.findOne();
    const needsSeed =
      !settings?.refundPolicy ||
      /Olovely|10 Minute App|ExnShop Commerce Pvt Ltd/i.test(settings.refundPolicy) ||
      settings.refundPolicy === EXNSHOP_TERMS_AND_CONDITIONS ||
      (!settings.refundPolicy.includes("1. Overview") &&
        !settings.refundPolicy.includes("Refund Eligibility"));

    if (!settings) {
      settings = await AppSettings.create({
        appName: "Exnshop",
        appLogo: "/exnshop_logo.png",
        contactEmail: "support@exnshop.in",
        contactPhone: "6399376602",
        termsOfService: EXNSHOP_TERMS_AND_CONDITIONS,
        returnPolicy: EXNSHOP_REFUND_POLICY,
        refundPolicy: EXNSHOP_REFUND_POLICY,
        customerAppPolicy: EXNSHOP_TERMS_AND_CONDITIONS,
      });
    } else if (needsSeed) {
      settings.refundPolicy = EXNSHOP_REFUND_POLICY;
      settings.returnPolicy = EXNSHOP_REFUND_POLICY;
      await settings.save();
    }

    return res.status(200).json({
      success: true,
      data: {
        title: "Refund & Cancellation Policy",
        content: settings.refundPolicy || EXNSHOP_REFUND_POLICY,
        updatedAt: settings.updatedAt,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});

export default router;

