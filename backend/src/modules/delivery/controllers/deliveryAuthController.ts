import { Request, Response } from "express";
import Delivery from "../../../models/Delivery";
import {
  sendSmsOtp as sendSmsOtpService,
  verifySmsOtp as verifySmsOtpService,
  sendEmailOtp,
  verifyEmailOtp,
} from "../../../services/otpService";
import { generateToken } from "../../../services/jwtService";
import { asyncHandler } from "../../../utils/asyncHandler";
// import { uploadDocument } from "../../../services/uploadService"; // File does not exist

/**
 * Send OTP to delivery partner — by email (current default login method) or,
 * if a mobile number is sent instead, falls back to the original SMS OTP flow.
 */
export const sendSmsOtp = asyncHandler(async (req: Request, res: Response) => {
  const email = req.body.email ? String(req.body.email).trim() : '';

  if (email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Valid email address is required",
      });
    }

    const delivery = await Delivery.findOne({ email: email.toLowerCase() });
    if (!delivery) {
      return res.status(400).json({
        success: false,
        message: "Delivery partner not found with this email. Please register first.",
      });
    }

    try {
      // A delivery partner registers via a plain form (no OTP at signup) then
      // the frontend immediately calls this same endpoint to verify their
      // email — treat an account created moments ago as "just registered"
      // for a welcome-toned email instead of a plain login code.
      const isJustRegistered = Date.now() - new Date(delivery.createdAt).getTime() < 5 * 60 * 1000;
      const result = await sendEmailOtp(email, "Delivery", delivery.name, isJustRegistered ? "register" : "login");
      return res.status(200).json({
        success: true,
        message: result.message,
        sessionId: result.sessionId,
      });
    } catch (error: any) {
      console.error(`[DELIVERY_AUTH] send-email-otp error for ${email}:`, error.message);
      return res.status(400).json({
        success: false,
        message: error.message || "Failed to send OTP. Please try again.",
      });
    }
  }

  const rawMobile = req.body.mobile;
  const mobile = rawMobile != null ? String(rawMobile).trim().replace(/\D/g, '').slice(0, 10) : '';

  if (!mobile || mobile.length !== 10) {
    return res.status(400).json({
      success: false,
      message: "Valid 10-digit mobile number is required",
    });
  }

  // Check if delivery partner exists with this mobile
  const delivery = await Delivery.findOne({ mobile });
  if (!delivery) {
    return res.status(400).json({
      success: false,
      message:
        "Delivery partner not found with this mobile number. Please register first.",
    });
  }

  try {
    // Send SMS OTP
    const result = await sendSmsOtpService(mobile, "Delivery");

    return res.status(200).json({
      success: true,
      message: result.message,
      sessionId: result.sessionId,
    });
  } catch (error: any) {
    console.error(`[DELIVERY_AUTH] send-sms-otp error for ${mobile}:`, error.message);
    return res.status(400).json({
      success: false,
      message: error.message || "Failed to send OTP. Please try again.",
    });
  }
});

/**
 * Verify OTP and login delivery partner — by email or mobile, matching
 * whichever sendSmsOtp was called with.
 */
export const verifySmsOtp = asyncHandler(
  async (req: Request, res: Response) => {
    const { mobile, email, otp, sessionId } = req.body;

    if (!otp || !/^[0-9]{4,6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: "Valid 6-digit OTP is required",
      });
    }

    // Only the SMS flow needs the provider's session id; email codes are checked by address.
    if (!email && !sessionId) {
      return res.status(400).json({
        success: false,
        message: "Session ID is required",
      });
    }

    let delivery;

    if (email) {
      const isValid = await verifyEmailOtp(email, otp, "Delivery");
      if (!isValid) {
        return res.status(401).json({
          success: false,
          message: "OTP should be valid. Please try again.",
        });
      }
      delivery = await Delivery.findOne({ email: email.toLowerCase().trim() }).select("-password");
    } else {
      if (!mobile || !/^[0-9]{10}$/.test(mobile)) {
        return res.status(400).json({
          success: false,
          message: "Valid 10-digit mobile number is required",
        });
      }

      const isValid = await verifySmsOtpService(sessionId, otp, mobile, "Delivery");
      if (!isValid) {
        return res.status(401).json({
          success: false,
          message: "OTP should be valid. Please try again.",
        });
      }
      delivery = await Delivery.findOne({ mobile }).select("-password");
    }

    if (!delivery) {
      return res.status(401).json({
        success: false,
        message: "Delivery partner not found. Please Register first.",
      });
    }

    // Generate JWT token
    const token = generateToken(delivery._id.toString(), "Delivery");

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        token,
        user: {
          id: delivery._id,
          name: delivery.name,
          mobile: delivery.mobile,
          email: delivery.email,
          city: delivery.city,
          status: delivery.status,
        },
      },
    });
  },
);

/**
 * Register new delivery partner
 */
export const register = asyncHandler(async (req: Request, res: Response) => {
  const {
    name,
    mobile,
    email,
    dateOfBirth,
    password,
    address,
    city,
    pincode,
    drivingLicense,
    nationalIdentityCard,
    accountName,
    bankName,
    accountNumber,
    ifscCode,
    bonusType,
    vehicleType,
    vehicleNumber,
  } = req.body;

  // Validation
  if (!name || !mobile || !email || !password) {
    return res.status(400).json({
      success: false,
      message: "Name, mobile, email, and password are required",
    });
  }

  if (!/^[0-9]{10}$/.test(mobile)) {
    return res.status(400).json({
      success: false,
      message: "Valid 10-digit mobile number is required",
    });
  }

  // Everything the admin has to verify before activating the partner.
  const str = (v: any) => String(v ?? "").trim();
  const bad = (message: string) => res.status(400).json({ success: false, message });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(email))) return bad("Enter a valid email address");
  if (String(password).length < 6) return bad("Password must be at least 6 characters");
  if (str(address).length < 5 || !str(city)) return bad("Address and city are required");
  if (!/^[1-9][0-9]{5}$/.test(str(pincode))) return bad("Enter a valid 6-digit pincode");
  if (dateOfBirth) {
    const dob = new Date(dateOfBirth);
    if (Number.isNaN(dob.getTime()) || (Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000) < 18) return bad("You must be at least 18 years old");
  }
  if (!/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/.test(str(vehicleNumber).toUpperCase())) return bad("Enter a valid vehicle number, e.g. RJ14AB1234");
  if (!["Bike", "Scooter", "Car", "Cycle"].includes(str(vehicleType))) return bad("Choose your vehicle type");
  if (str(accountName).length < 2 || !str(bankName)) return bad("Bank account holder name and bank name are required");
  if (!/^[0-9]{9,18}$/.test(str(accountNumber))) return bad("Account number must be 9 to 18 digits");
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(str(ifscCode).toUpperCase())) return bad("Enter a valid IFSC code, e.g. SBIN0001234");

  // Check if delivery partner already exists
  const existingDelivery = await Delivery.findOne({
    $or: [{ mobile }, { email }],
  });

  if (existingDelivery) {
    return res.status(409).json({
      success: false,
      message: "Delivery partner already exists with this mobile or email",
    });
  }

  // Create new delivery partner
  await Delivery.create({
    name,
    mobile,
    email,
    dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
    password,
    address,
    city,
    pincode: str(pincode),
    accountName: str(accountName),
    bankName: str(bankName),
    accountNumber: str(accountNumber),
    ifscCode: str(ifscCode).toUpperCase(),
    bonusType,
    vehicleType: str(vehicleType),
    vehicleNumber: str(vehicleNumber).toUpperCase(),
    status: "Inactive", // New delivery partners start as Inactive
    balance: 0,
    cashCollected: 0,
  } as any);

  // Generate token (Optional: usually registration doesn't login immediately if approval needed, but for seamless UX we can)
  // However, FE Flow: Register -> OTP -> Login. So we return success, then FE calls sendSmsOtp.

  return res.status(201).json({
    success: true,
    message: "Delivery partner registered successfully.",
    // No token returned here, flow continues to OTP
  });

  // Admin bell + push: a new delivery partner needs document review and approval
  try {
    const { sendBroadcastNotification } = await import("../../../services/notificationService");
    await sendBroadcastNotification("Admin", "New delivery partner registered", `${name} (${city || "—"}, ${mobile}) signed up. Review their documents to approve them.`, {
      type: "Info",
      priority: "High",
      link: "/admin/delivery-boy/manage",
    });
  } catch (err: any) {
    console.error("[Delivery signup] Admin notification failed:", err?.message);
  }
});

/**
 * Get current delivery partner profile
 */
export const getProfile = asyncHandler(async (req: Request, res: Response) => {
  // @ts-ignore - req.user is added by middleware
  const userId = (req.user as any).userId;

  if (!userId) {
    return res
      .status(401)
      .json({ success: false, message: "User not authenticated" });
  }

  const delivery = await Delivery.findById(userId).select("-password");

  if (!delivery) {
    // The token is still validly signed/unexpired, but the account it
    // points to no longer exists (e.g. after a database reset) — treat
    // this the same as an invalid session so the client logs out cleanly.
    return res.status(401).json({
      success: false,
      message: "Delivery partner not found",
    });
  }

  return res.status(200).json({
    success: true,
    data: delivery,
  });
});
