import { Router } from "express";
import { authenticate, requireUserType } from "../middleware/auth";
import { decideExchangeAfterQc } from "../modules/admin/controllers/adminExchangeController";
import { getRefundRequests, decideRefund } from "../modules/admin/controllers/adminRefundRequestController";
import { getDeliveryDocuments, getDeliveryDocumentUrl, reviewDocument } from "../modules/admin/controllers/adminDeliveryDocumentController";
import { getDeliveryChangeRequests, decideDeliveryChangeRequest, getDeliveryHistory } from "../modules/admin/controllers/adminDeliveryChangeController";
import { getDeliveryCancellations, decideDeliveryCancellation } from "../modules/admin/controllers/adminDeliveryCancellationController";
import { getShippingMethodRequests, decideShippingMethod, setSellerShippingMethod, listSellerShippingMethods, setSellerSelfCod, getSellerAddressesAdmin, saveSellerAddressesAdmin, getPaymentGateways, updatePaymentGateways, getRates as getShippingRatesAdmin, updateRates as updateShippingRatesAdmin } from "../modules/admin/controllers/adminShippingMethodController";

// Dashboard Controllers
import * as dashboardController from "../modules/admin/controllers/adminDashboardController";

// Product Controllers
import * as productController from "../modules/admin/controllers/adminProductController";
import * as listingController from "../modules/admin/controllers/adminListingController";

// Order Controllers
import * as orderController from "../modules/admin/controllers/adminOrderController";

// Return Controllers
import * as returnController from "../modules/admin/controllers/adminReturnController";

// Customer Controllers
import * as customerController from "../modules/admin/controllers/adminCustomerController";
import { getSidebarCounts } from "../modules/admin/controllers/adminSidebarCountsController";
import { getAdminSalesReport, getAdminLedger, getAdminEarningsLedgerReport, getAdminReportsOverview, getAdminSalesOrderReport } from "../modules/admin/controllers/adminReportController";
import { getPlatformReport, downloadPlatformReport, downloadGstReportAdmin, searchSellersForReport, getSellerIncomeAdmin, downloadSellerIncomeAdmin, sendSellerReport } from "../modules/admin/controllers/adminReportDownloadController";
import { getCustomerAccountView, getSellerAccountView } from "../modules/admin/controllers/adminAccountViewController";

// Delivery Controllers
import * as deliveryController from "../modules/admin/controllers/adminDeliveryController";

// Settings Controllers
import * as settingsController from "../modules/admin/controllers/adminSettingsController";

// Coupon Controllers
import * as couponController from "../modules/admin/controllers/adminCouponController";

// Notification Controllers
import * as notificationController from "../modules/admin/controllers/adminNotificationController";

// Wallet Controllers
import * as walletController from "../modules/admin/controllers/adminWalletController";
import * as withdrawalController from "../modules/admin/controllers/adminWithdrawalController";



// Tax Controllers
import * as taxController from "../modules/admin/controllers/adminTaxController";

// Cash Collection Controllers
import * as cashCollectionController from "../modules/admin/controllers/adminCashCollectionController";

// FAQ Controllers
import * as faqController from "../modules/admin/controllers/adminFAQController";

// Role Controllers - Manage Roles functionality removed
// import * as roleController from "../modules/admin/controllers/adminRoleController";

import * as policyController from "../modules/admin/controllers/adminPolicyController";
import * as sellerController from "../modules/admin/controllers/adminSellerController";
import * as sellerCreditController from "../modules/admin/controllers/adminSellerCreditController";
import * as courierController from "../modules/admin/controllers/adminCourierController";
import { getAllClaims, decideClaim } from "../modules/seller/controllers/claimController";
import {
  getAllTickets,
  getTicketByIdAdmin,
  replyToTicketAsAdmin,
  escalateTicketAsAdmin,
} from "../modules/seller/controllers/supportTicketController";
import { getAllCampaignsAdmin, forcePauseCampaign } from "../modules/seller/controllers/campaignController";

// Profile Controllers
import * as profileController from "../modules/admin/controllers/adminProfileController";

// Shop Controllers (Shop by Store)
import {
  createShop,
  getAllShops,
  getShopById,
  updateShop,
  deleteShop,
} from "../modules/admin/controllers/adminShopController";

// System User Controllers
import * as systemUserController from "../modules/admin/controllers/adminSystemUserController";

// Home Section Controllers
import * as homeSectionController from "../modules/admin/controllers/adminHomeSectionController";

// Bestseller Card Controllers
import * as bestsellerCardController from "../modules/admin/controllers/adminBestsellerCardController";

// Lowest Prices Controllers
import * as lowestPricesController from "../modules/admin/controllers/adminLowestPricesController";

// Service ON/OFF controls
import * as serviceControlController from "../modules/admin/controllers/adminServiceControlController";

// Home Page Content (banners, trust strip, offer cards, home section titles)
import * as homePageContentController from "../modules/admin/controllers/adminHomePageContentController";

// PromoStrip Controllers
import * as promoStripController from "../modules/admin/controllers/adminPromoStripController";

// RTO Promo Banner Controllers
import * as rtoPromoBannerController from "../modules/admin/controllers/adminRtoPromoBannerController";

const router = Router();

// All routes require admin authentication
router.use(authenticate);
router.use(requireUserType("Admin"));

// ==================== Profile Routes ====================
router.get("/profile", profileController.getProfile);
router.put("/profile", profileController.updateProfile);

// ==================== Dashboard Routes ====================
router.get("/dashboard/stats", dashboardController.getDashboardStatsController);
router.get(
  "/dashboard/analytics",
  dashboardController.getSalesAnalyticsController
);
router.get(
  "/dashboard/top-sellers",
  dashboardController.getTopSellersController
);
router.get(
  "/dashboard/recent-orders",
  dashboardController.getRecentOrdersController
);
router.get(
  "/dashboard/sales-by-location",
  dashboardController.getSalesByLocationController
);
router.get(
  "/dashboard/today-sales",
  dashboardController.getTodaySalesController
);
router.get(
  "/dashboard/order-analytics",
  dashboardController.getOrderAnalyticsController
);

// ==================== Category Routes ====================
router.post("/categories", productController.createCategory);
router.get("/categories", productController.getCategories);
// "/reorder" must come before "/:id", or Express treats "reorder" as a category id
router.put("/categories/reorder", productController.updateCategoryOrder);
router.put("/categories/:id", productController.updateCategory);
router.delete("/categories/:id", productController.deleteCategory);
router.patch("/categories/:id/status", productController.toggleCategoryStatus);
router.post("/categories/bulk-delete", productController.bulkDeleteCategories);

// ==================== SubCategory Routes ====================
router.post("/subcategories", productController.createSubCategory);
router.get("/subcategories", productController.getSubCategories);
router.put("/subcategories/:id", productController.updateSubCategory);
router.delete("/subcategories/:id", productController.deleteSubCategory);

// ==================== Brand Routes ====================
router.post("/brands", productController.createBrand);
router.get("/brands", productController.getBrands);
router.put("/brands/:id", productController.updateBrand);
router.delete("/brands/:id", productController.deleteBrand);

// ==================== Product Routes ====================
// Admin cannot create products - only sellers can add products
// router.post("/products", productController.createProduct);
router.get("/products", productController.getProducts);
// Product order functionality removed
// router.put("/products/order", productController.updateProductOrder);
router.get("/products/revisions", productController.getProductRevisions);
router.get("/products/review-counts", productController.getReviewCounts);
router.post("/products/:id/submit-draft", productController.submitDraftForReview);
router.put("/products/:id/variants", productController.updateProductVariants);
router.get("/products/:id/variant-attributes", productController.getProductVariantAttributes);
router.get("/products/:id/audit", productController.getProductAuditLog);
router.get("/products/:id/review", listingController.getProductReviewDetails);
router.post("/products/:id/start-review", listingController.startProductReview);
router.get("/products/:id/compliance/:docId/url", listingController.getProductComplianceDocUrl);
router.patch("/products/:id/compliance/:docId", listingController.reviewProductComplianceDoc);
// Listing setup: per-category attributes and rules
router.get("/listing-setup", listingController.getListingSetup);
router.post("/listing-setup/attributes", listingController.createAttribute);
router.put("/listing-setup/attributes/:id", listingController.updateAttribute);
router.delete("/listing-setup/attributes/:id", listingController.deleteAttribute);
router.put("/listing-setup/rule", listingController.saveListingRule);
router.patch("/products/:id/revision", productController.decideProductRevision);
router.get("/products/:id", productController.getProductById);
router.put("/products/:id", productController.updateProduct);
router.delete("/products/:id", productController.deleteProduct);
router.patch("/products/:id/approve", productController.approveProductRequest);
router.post("/products/bulk-import", productController.bulkImportProducts);
router.put("/products/bulk-update", productController.bulkUpdateProducts);

// ==================== Order Routes ====================
router.get("/orders", orderController.getAllOrders);
router.get("/orders/status/:status", orderController.getOrdersByStatus);
router.get("/settlement", orderController.getSettlementOrders);
router.get("/orders/:id", orderController.getOrderById);
router.get("/orders/:id/cod-breakdown", orderController.getOrderCODBreakdown);
router.get("/orders/:id/earning-breakdown", orderController.getOrderEarningBreakdown);
router.patch("/orders/:id/mark-cod-paid", orderController.markOrderCODPaid);
router.patch("/orders/:id/status", orderController.updateOrderStatus);
router.patch("/orders/:id/assign-delivery", orderController.assignDeliveryBoy);
router.get("/orders/:id/shipping-label", orderController.getShippingLabels);
router.get("/orders/:id/tax-invoice", orderController.getTaxInvoices);
router.get("/orders/:id/delivery-slip", orderController.getDeliverySlips);
router.get("/orders/export/csv", orderController.exportOrders);

// ==================== Shipment Routes (E-Commerce channel, manual pre-Shiprocket) ====================
router.get("/shipments", orderController.getShipmentOrders);
router.patch("/shipments/:id", orderController.updateShipment);

// ==================== RTO Routes ====================
router.get("/rto-events", orderController.getRtoEventsAdmin);
router.post("/orders/:id/mark-rto", orderController.markOrderRtoAdmin);
router.patch("/rto-events/:rtoEventId/resolution", orderController.updateRtoResolutionAdmin);

// ==================== Return Request Routes ====================
router.get("/return-requests", orderController.getReturnRequests);
router.get("/return-requests/:id", orderController.getReturnRequestById);
router.put("/return-requests/:id", orderController.processReturnRequest);
// Legacy route support if needed, but frontend uses /return-requests
router.patch("/returns/:id/process", orderController.processReturnRequest);

// Return management routes (extended lifecycle, DP assignment)
router.get("/returns", returnController.getAdminReturns);
router.post("/returns/:id/exchange-decision", decideExchangeAfterQc);
router.get("/returns/:id/detail", returnController.getAdminReturnById);
router.post("/return-requests/:id/assign-delivery", returnController.assignDeliveryPartnerToReturn);
router.post("/returns/:id/decision", returnController.decideReturn);
router.post("/returns/:id/ring-again", returnController.ringReturnAgain);
router.post("/returns/:id/seller-issue/resolve", returnController.resolveSellerIssue);
router.get("/delivery/available-for-return", returnController.getAvailableDeliveryPartnersForReturn);

// ==================== Customer Routes ====================
router.get("/customers", customerController.getAllCustomers);
router.get("/customers/:id", customerController.getCustomerById);
router.patch("/customers/:id/status", customerController.updateCustomerStatus);
router.get("/customers/:id/orders", customerController.getCustomerOrders);
router.get("/customers/:id/payouts", customerController.getCustomerPayoutInfo);
router.get("/customers/:id/bank-proof", customerController.getCustomerBankProofUrl);
router.post("/customers/:id/bank-decision", customerController.decideCustomerBankChange);
router.post("/customers/:id/payouts", customerController.createCustomerPayout);
router.get("/customers/:id/account", getCustomerAccountView);

// ==================== Delivery Routes ====================
router.post("/delivery", deliveryController.createDeliveryBoy);
router.get("/delivery", deliveryController.getAllDeliveryBoys);
router.get("/delivery/:id", deliveryController.getDeliveryBoyById);
router.put("/delivery/:id", deliveryController.updateDeliveryBoy);
router.patch("/delivery/:id/status", deliveryController.updateDeliveryStatus);
router.patch(
  "/delivery/:id/availability",
  deliveryController.updateDeliveryBoyAvailability
);
router.delete("/delivery/:id", deliveryController.deleteDeliveryBoy);
router.get(
  "/delivery/:id/assignments",
  deliveryController.getDeliveryAssignments
);
router.post("/delivery/:id/collect-cash", deliveryController.collectCash);
router.get(
  "/delivery/:id/cash-collections",
  deliveryController.getDeliveryBoyCashCollections
);

// ==================== Settings Routes ====================
router.get("/settings", settingsController.getAppSettings);
router.put("/settings", settingsController.updateAppSettings);

// ==================== Coupon Routes ====================
router.post("/coupons", couponController.createCoupon);
router.get("/coupons", couponController.getCoupons);
router.get("/coupons/:id", couponController.getCouponById);
router.put("/coupons/:id", couponController.updateCoupon);
router.delete("/coupons/:id", couponController.deleteCoupon);
router.post("/coupons/validate", couponController.validateCoupon);

// ==================== Notification Routes ====================
router.post("/notifications", notificationController.createNotification);
router.get("/notifications", notificationController.getNotifications);
router.get("/notifications/:id", notificationController.getNotificationById);
router.put("/notifications/:id", notificationController.updateNotification);
router.delete("/notifications/:id", notificationController.deleteNotification);
router.post("/notifications/:id/send", notificationController.sendNotification);
router.patch("/notifications/:id/read", notificationController.markAsRead);
router.patch(
  "/notifications/read-all",
  notificationController.markMultipleAsRead
);
router.patch(
  "/notifications/mark-read",
  notificationController.markMultipleAsRead
); // Legacy support

// ==================== Wallet & Withdrawal Routes ====================
router.get("/financial/dashboard", walletController.getFinancialDashboard);
router.get("/wallet/earnings", walletController.getAdminEarnings);
router.get("/wallet/transactions", walletController.getWalletTransactions);
router.get("/wallet/summary", walletController.getWalletSummary);
router.post("/wallet/transfer", walletController.createManualTransfer);
router.get("/settlements/due", walletController.getDueSettlements);
router.post("/settlements/approve", walletController.approveDueSettlements);
router.get("/wallet/withdrawals", withdrawalController.getAllWithdrawals);
router.post("/wallet/withdrawal/process", walletController.processWithdrawalWrapper);

// Direct withdrawal routes (if used elsewhere)
router.put("/withdrawals/:id/approve", withdrawalController.approveWithdrawal);
router.put("/withdrawals/:id/reject", withdrawalController.rejectWithdrawal);
router.put("/withdrawals/:id/complete", withdrawalController.completeWithdrawal);
router.post("/withdrawals/:id/pay-razorpay", withdrawalController.payWithdrawalViaRazorpayX);



// ==================== Tax Routes ====================
router.get("/taxes", taxController.getTaxes);
router.get("/taxes/:id", taxController.getTaxById);
router.post("/taxes", taxController.createTax);
router.put("/taxes/:id", taxController.updateTax);
router.patch("/taxes/:id/status", taxController.updateTaxStatus);
router.delete("/taxes/:id", taxController.deleteTax);

// ==================== Cash Collection Routes ====================
router.get("/cash-collections", cashCollectionController.getCashCollections);
router.get(
  "/cash-collections/:id",
  cashCollectionController.getCashCollectionById
);
router.post("/cash-collections", cashCollectionController.createCashCollection);
router.put(
  "/cash-collections/:id",
  cashCollectionController.updateCashCollection
);
router.patch(
  "/cash-collections/:id/confirm",
  cashCollectionController.confirmCashCollection
);
router.delete(
  "/cash-collections/:id",
  cashCollectionController.deleteCashCollection
);

// ==================== FAQ Routes ====================
router.get("/faqs", faqController.getFAQs);
router.get("/faqs/:id", faqController.getFAQById);
router.post("/faqs", faqController.createFAQ);
router.put("/faqs/:id", faqController.updateFAQ);
router.patch("/faqs/:id/status", faqController.updateFAQStatus);
router.delete("/faqs/:id", faqController.deleteFAQ);
router.put("/faqs/order", faqController.updateFAQOrder);

// ==================== Role Routes ====================
// Manage Roles functionality removed from admin panel
// router.get("/roles/permissions", roleController.getPermissions);
// router.get("/roles", roleController.getRoles);
// router.get("/roles/:id", roleController.getRoleById);
// router.post("/roles", roleController.createRole);
// router.put("/roles/:id", roleController.updateRole);
// router.delete("/roles/:id", roleController.deleteRole);

// ==================== Policy Routes ====================
router.post("/policies", policyController.createPolicy);
router.get("/policies", policyController.getPolicies);
router.put("/policies/:id", policyController.updatePolicy);
router.delete("/policies/:id", policyController.deletePolicy);

// ==================== Seller Routes ====================
router.get("/sellers", sellerController.getAllSellers);
router.get("/sellers/drafts", sellerController.getDraftSellers);
router.get("/sellers/:id/account", getSellerAccountView);

// Seller credit limit (all sellers / one seller) and balance holds (chargebacks)
router.get("/seller-credit", sellerCreditController.getSellerCredits);
router.put("/seller-credit/default", sellerCreditController.setDefaultCreditLimit);
router.put("/seller-credit/:sellerId/limit", sellerCreditController.setSellerCreditLimit);
router.post("/seller-credit/:sellerId/hold", sellerCreditController.holdSellerBalance);

// ==================== Courier/Logistics Routes ====================
router.get("/shipping-method-requests", getShippingMethodRequests);
router.get("/delivery-cancellations", getDeliveryCancellations);
router.get("/delivery-change-requests", getDeliveryChangeRequests);
router.post("/delivery/:id/change-request/decision", decideDeliveryChangeRequest);
router.get("/delivery/:id/history", getDeliveryHistory);
router.get("/delivery/:id/documents", getDeliveryDocuments);
router.get("/delivery/:id/documents/:docId/url", getDeliveryDocumentUrl);
router.patch("/delivery/:id/documents/:docId", reviewDocument);
router.post("/delivery-cancellations/:id/decision", decideDeliveryCancellation);
router.get("/sellers/shipping-methods", listSellerShippingMethods);
router.post("/sellers/:sellerId/shipping-method/decision", decideShippingMethod);
router.put("/sellers/:sellerId/shipping-method", setSellerShippingMethod);
router.put("/sellers/:sellerId/self-cod", setSellerSelfCod);
router.get("/sellers/:sellerId/addresses", getSellerAddressesAdmin);
router.put("/sellers/:sellerId/addresses", saveSellerAddressesAdmin);
router.get("/payment-gateways", getPaymentGateways);
router.put("/payment-gateways", updatePaymentGateways);
router.get("/refund-requests", getRefundRequests);
router.post("/refund-requests/:id/decide", decideRefund);
router.get("/shipping-rates", getShippingRatesAdmin);
router.put("/shipping-rates", updateShippingRatesAdmin);
router.get("/couriers", courierController.getCouriers);
router.get("/couriers/:id", courierController.getCourierById);
router.post("/couriers", courierController.createCourier);
router.put("/couriers/:id", courierController.updateCourier);
router.delete("/couriers/:id", courierController.deleteCourier);

// ==================== Dispute/Claim Routes ====================
router.get("/claims", getAllClaims);
router.patch("/claims/:id/decide", decideClaim);

// ==================== Support Ticket Routes ====================
router.get("/sidebar-counts", getSidebarCounts);
router.get("/reports/sales", getAdminSalesReport);
router.get("/reports/ledger", getAdminLedger);
router.get("/reports/earnings-ledger", getAdminEarningsLedgerReport);
router.get("/reports/overview", getAdminReportsOverview);
router.get("/reports/sales-orders", getAdminSalesOrderReport);
router.get("/reports/platform", getPlatformReport);
router.get("/reports/platform/download", downloadPlatformReport);
router.get("/reports/gst/download", downloadGstReportAdmin);
router.get("/reports/sellers", searchSellersForReport);
router.get("/reports/sellers/:sellerId/income", getSellerIncomeAdmin);
router.get("/reports/sellers/:sellerId/income/download", downloadSellerIncomeAdmin);
router.post("/reports/sellers/:sellerId/send", sendSellerReport);
router.get("/support-tickets", getAllTickets);
router.get("/support-tickets/:id", getTicketByIdAdmin);
router.post("/support-tickets/:id/reply", replyToTicketAsAdmin);
router.post("/support-tickets/:id/escalate", escalateTicketAsAdmin);

// ==================== Advertisement Campaign Routes ====================
router.get("/campaigns", getAllCampaignsAdmin);
router.patch("/campaigns/:id/pause", forcePauseCampaign);

// ==================== Shop Management ====================
// Legacy routes (keep for backward compatibility)
router.post("/shop/create", createShop);
router.get("/shops", getAllShops);
router.get("/shop/:id", getShopById);
router.put("/shop/:id", updateShop);
router.delete("/shop/:id", deleteShop);

// Shop by Store routes (matching frontend API expectations)
router.post("/shop-by-stores", createShop);
router.get("/shop-by-stores", getAllShops);
router.get("/shop-by-stores/:id", getShopById);
router.put("/shop-by-stores/:id", updateShop);
router.delete("/shop-by-stores/:id", deleteShop);

// ==================== System User Routes ====================
router.get("/system-users", systemUserController.getAllSystemUsers);
router.get("/system-users/:id", systemUserController.getSystemUserById);
router.post("/system-users", systemUserController.createSystemUser);
router.put("/system-users/:id", systemUserController.updateSystemUser);
router.delete("/system-users/:id", systemUserController.deleteSystemUser);

// ==================== Service ON/OFF Control Routes ====================
router.get("/service-controls", serviceControlController.getServiceControls);
router.get("/service-controls/logs", serviceControlController.getServiceControlLogs);
router.put("/service-controls/:key", serviceControlController.setServiceControl);

// ==================== Home Page Content Routes ====================
router.get("/home-page-content", homePageContentController.getHomePageContent);
router.put("/home-page-content", homePageContentController.updateHomePageContent);

// ==================== Home Section Routes ====================
router.get("/home-sections", homeSectionController.getHomeSections);
router.get("/home-sections/:id", homeSectionController.getHomeSectionById);
router.post("/home-sections", homeSectionController.createHomeSection);
router.put("/home-sections/reorder", homeSectionController.reorderHomeSections);
router.put("/home-sections/:id", homeSectionController.updateHomeSection);
router.delete("/home-sections/:id", homeSectionController.deleteHomeSection);

// ==================== Bestseller Card Routes ====================
router.get("/bestseller-cards", bestsellerCardController.getBestsellerCards);
router.get("/bestseller-cards/:id", bestsellerCardController.getBestsellerCardById);
router.post("/bestseller-cards", bestsellerCardController.createBestsellerCard);
router.put("/bestseller-cards/reorder", bestsellerCardController.reorderBestsellerCards);
router.put("/bestseller-cards/:id", bestsellerCardController.updateBestsellerCard);
router.delete("/bestseller-cards/:id", bestsellerCardController.deleteBestsellerCard);

// ==================== Lowest Prices Product Routes ====================
router.get("/lowest-prices-products", lowestPricesController.getLowestPricesProducts);
router.get("/lowest-prices-products/:id", lowestPricesController.getLowestPricesProductById);
router.post("/lowest-prices-products", lowestPricesController.createLowestPricesProduct);
router.put("/lowest-prices-products/reorder", lowestPricesController.reorderLowestPricesProducts);
router.put("/lowest-prices-products/:id", lowestPricesController.updateLowestPricesProduct);
router.delete("/lowest-prices-products/:id", lowestPricesController.deleteLowestPricesProduct);

// ==================== PromoStrip Routes ====================
router.get("/promo-strips", promoStripController.getAllPromoStrips);
router.get("/promo-strips/:id", promoStripController.getPromoStripById);
router.post("/promo-strips", promoStripController.createPromoStrip);
router.put("/promo-strips/:id", promoStripController.updatePromoStrip);
router.delete("/promo-strips/:id", promoStripController.deletePromoStrip);

// ==================== RTO Promo Banner Routes ====================
router.get("/rto-promo-banners", rtoPromoBannerController.getAllRtoPromoBanners);
router.post("/rto-promo-banners", rtoPromoBannerController.createRtoPromoBanner);
router.put("/rto-promo-banners/:id", rtoPromoBannerController.updateRtoPromoBanner);
router.delete("/rto-promo-banners/:id", rtoPromoBannerController.deleteRtoPromoBanner);

export default router;
