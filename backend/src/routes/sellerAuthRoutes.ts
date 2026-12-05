import { Router } from "express";
import * as sellerAuthController from "../modules/seller/controllers/sellerAuthController";
import { otpRateLimiter, loginRateLimiter } from "../middleware/rateLimiter";
import { authenticate } from "../middleware/auth";

const router = Router();

// Send OTP route
router.post("/send-otp", otpRateLimiter, sellerAuthController.sendOTP);

// Verify OTP and login route
router.post("/verify-otp", loginRateLimiter, sellerAuthController.verifyOTP);

// Register route
router.post("/register", sellerAuthController.register);

// Profile routes (protected)
router.get("/profile", authenticate, sellerAuthController.getProfile);
router.put("/profile", authenticate, sellerAuthController.updateProfile);
router.put("/toggle-shop-status", authenticate, sellerAuthController.toggleShopStatus);

// Email verification (protected)
router.post("/send-email-verification", authenticate, sellerAuthController.sendEmailVerification);
router.post("/verify-email", authenticate, sellerAuthController.verifyEmail);

// Change the login email / mobile (OTP sent to the new one)
router.post("/contact-change/send", authenticate, otpRateLimiter, sellerAuthController.sendContactChangeOtp);
router.post("/contact-change/verify", authenticate, loginRateLimiter, sellerAuthController.verifyContactChange);

export default router;
