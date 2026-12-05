import WalletTransaction from "../models/WalletTransaction";
import WithdrawRequest from "../models/WithdrawRequest";
import Seller from "../models/Seller";
import Delivery from "../models/Delivery";
import Customer from "../models/Customer";
import AppSettings from "../models/AppSettings";
import mongoose from "mongoose";
import { payoutBlockReason } from "./sellerOnboardingService";

export type WalletUserType = "SELLER" | "DELIVERY_BOY" | "CUSTOMER";
export type WalletCategory = "COD_RETURN_REFUND" | "ORDER_CANCELLATION_REFUND" | "ORDER_PAYMENT" | "MANUAL_ADMIN_CREDIT" | "MANUAL_ADMIN_DEBIT" | "RTO_REVERSE_SHIPPING_DEBIT" | "AD_SPEND" | "RETURN_SHIPPING_DEBIT" | "PLATFORM_FEE_DEBIT" | "DELIVERY_CANCEL_PENALTY" | "PENALTY_REFUND" | "WALLET_TOPUP" | "BALANCE_FREEZE" | "BALANCE_RELEASE" | "CHARGEBACK_DEBIT" | "SHIPPING_CHARGE_DEBIT" | "SHIPPING_CHARGE_REFUND";

/**
 * Bill a courier return-pickup charge to a seller. Unlike an ordinary debit it
 * is always applied: if the available balance can't cover it the balance goes
 * negative and is recovered from the next settlement credited, so a return
 * never leaves the platform paying the courier for the seller. Idempotent by
 * `reference` (a repeat call does nothing).
 */
export const chargeSellerShipping = async (
  sellerId: string,
  amount: number,
  description: string,
  reference: string,
  relatedOrderId?: string,
  session?: mongoose.ClientSession,
): Promise<boolean> => {
  if (amount <= 0) return false;
  const existing = session ? await WalletTransaction.findOne({ reference }).session(session) : await WalletTransaction.findOne({ reference });
  if (existing) return false;

  const updated = await Seller.findByIdAndUpdate(sellerId, { $inc: { balance: -amount } }, { new: true, session }).select("balance");
  if (!updated) return false;
  const balanceAfter = updated.balance || 0;
  await WalletTransaction.create(
    [
      {
        userId: sellerId,
        userType: "SELLER",
        category: "RETURN_SHIPPING_DEBIT",
        amount,
        balanceBefore: balanceAfter + amount,
        balanceAfter,
        type: "Debit",
        description,
        status: "Completed",
        reference,
        relatedOrder: relatedOrderId,
      },
    ],
    session ? { session } : {},
  );
  return true;
};

/**
 * Charges a seller or delivery partner something they owe the platform (platform fee
 * on cash they collected themselves, a cancellation penalty…). Always applied: if the
 * balance can't cover it, it goes negative and is recovered from their next earnings.
 * Idempotent by `reference`. Returns true when charged.
 */
export const chargeWalletDue = async (
  userType: "SELLER" | "DELIVERY_BOY",
  userId: string,
  amount: number,
  description: string,
  reference: string,
  category: WalletCategory,
  relatedOrderId?: string,
  session?: mongoose.ClientSession,
): Promise<boolean> => {
  amount = Math.round(amount * 100) / 100;
  if (!(amount > 0)) return false;
  const existing = session ? await WalletTransaction.findOne({ reference }).session(session) : await WalletTransaction.findOne({ reference });
  if (existing) return false;

  const Model: any = userType === "SELLER" ? Seller : Delivery;
  const updated = await Model.findByIdAndUpdate(userId, { $inc: { balance: -amount } }, { new: true, session }).select("balance");
  if (!updated) return false;
  const balanceAfter = updated.balance || 0;
  await WalletTransaction.create(
    [
      {
        userId,
        userType,
        category,
        amount,
        balanceBefore: balanceAfter + amount,
        balanceAfter,
        type: "Debit",
        description,
        status: "Completed",
        reference,
        relatedOrder: relatedOrderId,
      },
    ],
    session ? { session } : {},
  );
  return true;
};

/**
 * Charge an ad click to a seller's wallet. A click is allowed while the available
 * balance plus the seller's credit limit (their own, or the platform default) covers
 * it, so the wallet can go below zero only as far as the credit limit; the shortfall
 * is recovered automatically from the next settlement credited.
 * Returns false (nothing charged) when it can't be covered.
 */
export const chargeAdSpend = async (
  sellerId: string,
  amount: number,
  description: string,
  reference: string,
): Promise<boolean> => {
  if (amount <= 0) return true;
  const settings = await AppSettings.findOne().select("defaultSellerCreditLimit").lean();
  const defaultLimit = Number((settings as any)?.defaultSellerCreditLimit || 0);
  const updated = await Seller.findOneAndUpdate(
    {
      _id: sellerId,
      $expr: {
        $gte: [{ $add: [{ $ifNull: ["$balance", 0] }, { $ifNull: ["$creditLimit", defaultLimit] }] }, amount],
      },
    },
    { $inc: { balance: -amount } },
    { new: true },
  ).select("balance");
  if (!updated) return false;

  const balanceAfter = updated.balance || 0;
  await WalletTransaction.create({
    userId: sellerId,
    userType: "SELLER",
    category: "AD_SPEND",
    amount,
    balanceBefore: balanceAfter + amount,
    balanceAfter,
    type: "Debit",
    description,
    status: "Completed",
    reference,
  });
  return true;
};

/**
 * Credit wallet
 */
export const creditWallet = async (
  userId: string,
  userType: WalletUserType,
  amount: number,
  description: string,
  relatedOrderId?: string,
  relatedCommissionId?: string,
  session?: mongoose.ClientSession,
  customReference?: string,
  category?: WalletCategory,
  relatedReturnId?: string,
) => {
  try {
    const reference = customReference || `CR-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;

    // Idempotency check: check if transaction with this reference or relatedOrder/return already exists
    const existingQuery: any = { userId, userType, type: "Credit" };
    if (customReference) {
      existingQuery.reference = customReference;
    } else if (relatedOrderId) {
      existingQuery.relatedOrder = relatedOrderId;
    }

    const existingTxn = session
      ? await WalletTransaction.findOne(existingQuery).session(session)
      : await WalletTransaction.findOne(existingQuery);

    if (existingTxn) {
      console.warn(
        `[Idempotency Warning] Credit wallet skipped: Transaction already exists for ${userType} ${userId} (Txn: ${existingTxn._id})`,
      );
      return {
        success: true,
        message: "Wallet already credited for this operation",
        data: {
          transactionId: existingTxn._id,
          newBalance: await getWalletBalance(userId, userType, session),
        },
      };
    }

    const currentBalance = await getWalletBalance(userId, userType, session);
    const balanceAfter = currentBalance + amount;

    // Create transaction record
    const transactionData: any = {
      userId,
      userType,
      category,
      amount,
      balanceBefore: currentBalance,
      balanceAfter,
      type: "Credit",
      description,
      status: "Completed",
      reference,
      relatedOrder: relatedOrderId,
      relatedCommission: relatedCommissionId,
      relatedReturn: relatedReturnId,
    };

    const transaction = new WalletTransaction(transactionData);
    if (session) {
      await transaction.save({ session });
    } else {
      await transaction.save();
    }

    // Update user balance
    if (userType === "CUSTOMER") {
      const updateQuery = { $inc: { walletAmount: amount } };
      if (session) {
        await Customer.findByIdAndUpdate(userId, updateQuery, { session });
      } else {
        await Customer.findByIdAndUpdate(userId, updateQuery);
      }
    } else {
      const Model: any = userType === "SELLER" ? Seller : Delivery;
      const updateQuery = { $inc: { balance: amount } };
      if (session) {
        await Model.findByIdAndUpdate(userId, updateQuery, { session });
      } else {
        await Model.findByIdAndUpdate(userId, updateQuery);
      }
    }

    return {
      success: true,
      message: "Wallet credited successfully",
      data: {
        transactionId: transaction._id,
        newBalance: balanceAfter,
      },
    };
  } catch (error: any) {
    console.error("Error crediting wallet:", error);
    return {
      success: false,
      message: error.message || "Failed to credit wallet",
    };
  }
};

/**
 * Debit wallet
 */
export const debitWallet = async (
  userId: string,
  userType: WalletUserType,
  amount: number,
  description: string,
  relatedOrderId?: string,
  session?: mongoose.ClientSession,
  customReference?: string,
  category?: WalletCategory,
) => {
  try {
    const reference = customReference || `DR-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;

    // Idempotency check
    if (customReference) {
      const existingTxn = session
        ? await WalletTransaction.findOne({ reference }).session(session)
        : await WalletTransaction.findOne({ reference });

      if (existingTxn) {
        return {
          success: true,
          message: "Wallet already debited for this reference",
          data: {
            transactionId: existingTxn._id,
            newBalance: await getWalletBalance(userId, userType, session),
          },
        };
      }
    }

    const currentBalance = await getWalletBalance(userId, userType, session);
    if (currentBalance < amount) {
      throw new Error("Insufficient wallet balance");
    }

    const balanceAfter = currentBalance - amount;

    // Create transaction record
    const transactionData: any = {
      userId,
      userType,
      category,
      amount,
      balanceBefore: currentBalance,
      balanceAfter,
      type: "Debit",
      description,
      status: "Completed",
      reference,
      relatedOrder: relatedOrderId,
    };

    const transaction = new WalletTransaction(transactionData);
    if (session) {
      await transaction.save({ session });
    } else {
      await transaction.save();
    }

    // Atomic update user balance with $gte check to guarantee no negative balances under race conditions
    if (userType === "CUSTOMER") {
      const updatedCust = session
        ? await Customer.findOneAndUpdate(
            { _id: userId, walletAmount: { $gte: amount } },
            { $inc: { walletAmount: -amount } },
            { session, new: true }
          )
        : await Customer.findOneAndUpdate(
            { _id: userId, walletAmount: { $gte: amount } },
            { $inc: { walletAmount: -amount } },
            { new: true }
          );

      if (!updatedCust) {
        throw new Error("Insufficient wallet balance for debit");
      }
    } else {
      const Model: any = userType === "SELLER" ? Seller : Delivery;
      const updatedUser = session
        ? await Model.findOneAndUpdate(
            { _id: userId, balance: { $gte: amount } },
            { $inc: { balance: -amount } },
            { session, new: true }
          )
        : await Model.findOneAndUpdate(
            { _id: userId, balance: { $gte: amount } },
            { $inc: { balance: -amount } },
            { new: true }
          );

      if (!updatedUser) {
        throw new Error("Insufficient wallet balance for debit");
      }
    }

    return {
      success: true,
      message: "Wallet debited successfully",
      data: {
        transactionId: transaction._id,
        newBalance: balanceAfter,
      },
    };
  } catch (error: any) {
    console.error("Error debiting wallet:", error);
    return {
      success: false,
      message: error.message || "Failed to debit wallet",
    };
  }
};

/**
 * Get wallet balance
 */
export const getWalletBalance = async (
  userId: string,
  userType: WalletUserType,
  session?: mongoose.ClientSession,
): Promise<number> => {
  try {
    if (userType === "CUSTOMER") {
      const customer = session
        ? await Customer.findById(userId).session(session)
        : await Customer.findById(userId);
      return customer?.walletAmount || 0;
    }

    const Model: any = userType === "SELLER" ? Seller : Delivery;
    const user = session
      ? await Model.findById(userId).session(session)
      : await Model.findById(userId);

    if (!user) {
      throw new Error("User not found");
    }

    return user.balance || 0;
  } catch (error: any) {
    console.error("Error getting wallet balance:", error);
    return 0;
  }
};

/**
 * Get wallet transactions
 */
export const getWalletTransactions = async (
  userId: string,
  userType: WalletUserType,
  page: number = 1,
  limit: number = 20,
) => {
  try {
    const skip = (page - 1) * limit;

    const transactions = await WalletTransaction.find({ userId, userType })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("relatedOrder", "orderNumber")
      .populate("relatedCommission", "commissionAmount");

    const total = await WalletTransaction.countDocuments({ userId, userType });

    return {
      success: true,
      data: {
        transactions,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
    };
  } catch (error: any) {
    console.error("Error getting wallet transactions:", error);
    return {
      success: false,
      message: error.message || "Failed to get wallet transactions",
    };
  }
};

/**
 * Validate withdrawal request
 */
export const validateWithdrawal = async (
  userId: string,
  userType: "SELLER" | "DELIVERY_BOY",
  amount: number,
  paymentMethod: "Bank Transfer" | "UPI" = "Bank Transfer",
) => {
  try {
    // Check minimum withdrawal amount
    const settings = await AppSettings.findOne();
    const minAmount = settings?.minimumWithdrawalAmount || 100;

    if (amount < minAmount) {
      return {
        success: false,
        message: `Minimum withdrawal amount is ₹${minAmount}`,
      };
    }

    // Check balance
    const balance = await getWalletBalance(userId, userType);
    if (balance < amount) {
      return {
        success: false,
        message: "Insufficient wallet balance",
      };
    }

    // Check for pending withdrawal requests
    const pendingRequests = await WithdrawRequest.countDocuments({
      userId,
      userType,
      status: { $in: ["Pending", "Approved"] },
    });

    if (pendingRequests > 0) {
      return {
        success: false,
        message:
          "You have a pending withdrawal request. Please wait for it to be processed.",
      };
    }

    // Check user profile details according to payment method
    const Model: any = userType === "SELLER" ? Seller : Delivery;
    const user = await Model.findById(userId);

    if (!user) {
      return {
        success: false,
        message: "User not found",
      };
    }

    if (userType === "SELLER") {
      const blocked = payoutBlockReason(user, paymentMethod);
      if (blocked) return { success: false, message: blocked };
    }

    if (paymentMethod === "UPI") {
      const upiId = (user as any).upiId;
      if (!upiId || typeof upiId !== "string" || !upiId.trim()) {
        return {
          success: false,
          message: "Please complete your UPI details before requesting a UPI withdrawal.",
        };
      }
      const upiRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
      if (!upiRegex.test(upiId.trim())) {
        return {
          success: false,
          message: "Invalid UPI ID format. Please update your UPI ID in Account Settings.",
        };
      }
    } else {
      const ifsc = (user as any).ifsc || (user as any).ifscCode;
      if (!user.accountNumber || !ifsc || !user.bankName) {
        return {
          success: false,
          message:
            "Please complete your bank account details before requesting withdrawal",
        };
      }
    }

    return {
      success: true,
      message: "Withdrawal request is valid",
    };
  } catch (error: any) {
    console.error("Error validating withdrawal:", error);
    return {
      success: false,
      message: error.message || "Failed to validate withdrawal",
    };
  }
};

/**
 * Create withdrawal request
 */
export const createWithdrawalRequest = async (
  userId: string,
  userType: "SELLER" | "DELIVERY_BOY",
  amount: number,
  paymentMethod: "Bank Transfer" | "UPI",
) => {
  try {
    // Validate withdrawal
    const validation = await validateWithdrawal(userId, userType, amount, paymentMethod);
    if (!validation.success) {
      return validation;
    }

    // Get user details
    const Model: any = userType === "SELLER" ? Seller : Delivery;
    const user = await Model.findById(userId);

    if (!user) {
      throw new Error("User not found");
    }

    let accountDetails = "";
    let upiIdSnapshot: string | undefined = undefined;

    if (paymentMethod === "UPI") {
      upiIdSnapshot = (user as any).upiId?.trim();
      accountDetails = upiIdSnapshot || "";
    } else {
      const ifsc = user.ifsc || user.ifscCode || "";
      accountDetails = `${user.bankName || 'Bank'} - ${user.accountNumber || ''} (${ifsc})`;
    }

    // Create withdrawal request
    const withdrawRequest = new WithdrawRequest({
      userId,
      userType,
      amount,
      status: "Pending",
      paymentMethod,
      accountDetails,
      upiId: upiIdSnapshot,
    });

    await withdrawRequest.save();

    // Notify Admin about new withdrawal request (wrapped safely in try/catch)
    try {
      const { sendBroadcastNotification } = await import("./notificationService");
      const userName = (user as any).sellerName || (user as any).name || (user as any).storeName || "Seller";
      const formattedAmount = `₹${amount.toLocaleString("en-IN")}`;
      const batchKey = `${withdrawRequest._id}_REQUESTED`;

      const Notification = (await import("../models/Notification")).default;
      const existingNotif = await Notification.findOne({ broadcastBatchId: batchKey });

      if (!existingNotif) {
        const title = userType === "DELIVERY_BOY" ? "New Delivery Withdrawal Request" : "New Withdrawal Request";
        await sendBroadcastNotification(
          "Admin",
          title,
          `${userName} has requested a withdrawal of ${formattedAmount} via ${paymentMethod}.`,
          {
            type: "Payment",
            link: "/admin/wallet",
            priority: "High",
            broadcastBatchId: batchKey,
            data: {
              withdrawalId: withdrawRequest._id.toString(),
              amount: amount.toString(),
              paymentMethod,
              userType,
            },
          }
        );
      }
    } catch (notifErr) {
      console.error("Warning: Failed to dispatch Admin withdrawal notification:", notifErr);
    }

    return {
      success: true,
      message: "Withdrawal request created successfully",
      data: withdrawRequest,
    };
  } catch (error: any) {
    console.error("Error creating withdrawal request:", error);
    return {
      success: false,
      message: error.message || "Failed to create withdrawal request",
    };
  }
};

/**
 * Get withdrawal requests
 */
export const getWithdrawalRequests = async (
  userId: string,
  userType: "SELLER" | "DELIVERY_BOY",
  status?: string,
) => {
  try {
    const query: any = { userId, userType };
    if (status) {
      query.status = status;
    }

    const requests = await WithdrawRequest.find(query)
      .sort({ createdAt: -1 })
      .populate("processedBy", "name email");

    return {
      success: true,
      data: requests,
    };
  } catch (error: any) {
    console.error("Error getting withdrawal requests:", error);
    return {
      success: false,
      message: error.message || "Failed to get withdrawal requests",
    };
  }
};
