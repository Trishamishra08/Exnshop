import mongoose from "mongoose";
import Order from "../models/Order";
import OrderItem from "../models/OrderItem";
import Payment from "../models/Payment";
import Commission from "../models/Commission";
import Return from "../models/Return";
import Customer from "../models/Customer";
import Refund from "../models/Refund";
import WithdrawRequest from "../models/WithdrawRequest";
import { processRefund } from "./paymentService";
import { processCashfreeRefundForPayment } from "./cashfreeService";
import { creditWallet, chargeSellerShipping, chargeWalletDue } from "./walletManagementService";
import { returnPickupCharge } from "./shippingChargeService";

export interface IItemRefundCalculation {
  returnedItemTotal: number;
  returnedCommissionRate: number;
  returnedCommissionAmount: number;
  sellerNetReversal: number;
  customerRefundAmount: number;
  allocatedCouponDiscount?: number;
}

/**
  * Calculate exact refund and reversal breakdown for a returned item/quantity.
  * Handles partial quantity returns and coupon discount allocations.
  * Ensures customer never receives a refund higher than actual paid amount for the item.
  */
export const calculateItemRefundAmount = (
  orderItem: any,
  quantityToReturn: number,
  orderSubtotal: number = 0,
  orderDiscount: number = 0
): IItemRefundCalculation => {
  const returnQty = Math.min(quantityToReturn, orderItem.quantity);
  const proportion = returnQty / orderItem.quantity;
  const returnedItemTotal = Math.round(orderItem.total * proportion * 100) / 100;

  // BUG FIX: Use ?? (nullish coalescing) not || (logical or).
  // With ||, commissionRate=0 would fall back to 10, charging sellers a 10% fee when they have 0% commission.
  const returnedCommissionRate = orderItem.commissionRate ?? 10;
  const returnedCommissionAmount = Math.round((returnedItemTotal * returnedCommissionRate) / 100 * 100) / 100;
  // The seller was paid price − commission − the courier charge billed on this item, so only that is taken back.
  const returnedShippingShare = Math.round((orderItem.shippingCharge || 0) * proportion * 100) / 100;
  const sellerNetReversal = Math.round((returnedItemTotal - returnedCommissionAmount - returnedShippingShare) * 100) / 100;

  // Coupon-Aware Customer Refund Calculation:
  // Allocate order-level coupon discount proportionally to the returned item/quantity value.
  let allocatedCouponDiscount = 0;
  if (orderDiscount > 0 && orderSubtotal > 0) {
    const itemProportion = returnedItemTotal / orderSubtotal;
    allocatedCouponDiscount = Math.round(orderDiscount * itemProportion * 100) / 100;
    // Cap allocated coupon discount to never exceed total order discount or returned item total
    allocatedCouponDiscount = Math.min(allocatedCouponDiscount, orderDiscount);
    allocatedCouponDiscount = Math.min(allocatedCouponDiscount, returnedItemTotal);
  }

  const customerRefundAmount = Math.max(0, Math.round((returnedItemTotal - allocatedCouponDiscount) * 100) / 100);

  if (orderDiscount > 0) {
    console.log(`[COUPON REFUND CALCULATION]
Order ID: ${orderItem.order || "N/A"}
Order Subtotal: ₹${orderSubtotal}
Order Discount: ₹${orderDiscount}
Returned Item Value: ₹${returnedItemTotal}
Allocated Coupon Discount: ₹${allocatedCouponDiscount}
Customer Refund Amount: ₹${customerRefundAmount}`);
  }

  return {
    returnedItemTotal,
    returnedCommissionRate,
    returnedCommissionAmount,
    sellerNetReversal,
    customerRefundAmount,
    allocatedCouponDiscount,
  };
};

/**
  * 1. PRE-FULFILLMENT ORDER CANCELLATION REFUND (100% Full Customer Refund)
  * Idempotently refunds 100% of all amounts actually paid by customer (Wallet + Razorpay).
  * Delivery fee and platform fee are 100% refunded because order was cancelled before fulfillment.
  */
export const handleOnlineOrderCancellation = async (
  orderId: string,
  cancellationReason?: string,
  /** RTO: refund only — the order stays "RTO" and its stock was already restored. */
  options: { refundOnly?: boolean } = {}
): Promise<{ success: boolean; message: string; data?: any }> => {
  const maxRetries = 5;
  let attempt = 0;

  while (attempt < maxRetries) {
    attempt++;
    let session: mongoose.ClientSession | null = null;
    try {
      session = await mongoose.startSession();
      session.startTransaction();
    } catch (txErr) {
      session = null;
    }

    try {
      const order = session ? await Order.findById(orderId).session(session) : await Order.findById(orderId);
      if (!order) {
        throw new Error("Order not found");
      }

      // Enforce cancellation timing: Delivered orders CANNOT be cancelled
      if (order.status === "Delivered") {
        throw new Error("Delivered orders cannot be cancelled via cancellation flow. Please use the Customer Return process.");
      }

      if (order.paymentStatus === "Refunded") {
        if (session) await session.commitTransaction();
        return { success: true, message: "Order is already marked Refunded (Idempotent)." };
      }

      let walletRefundExecuted = false;
      let onlineRefundExecuted = false;

      // 1. REFUND WALLET PORTION (100% of wallet amount actually used)
      if (order.walletAmountUsed && order.walletAmountUsed > 0 && order.customer) {
        const walletRes = await creditWallet(
          order.customer.toString(),
          "CUSTOMER",
          order.walletAmountUsed,
          `Order cancellation refund for #${order.orderNumber}`,
          order._id.toString(),
          undefined,
          session || undefined,
          `CANCEL_REFUND_WALLET_${order._id.toString()}`,
          "ORDER_CANCELLATION_REFUND"
        );
        if (!walletRes.success) {
          throw new Error(`Failed to refund wallet portion: ${walletRes.message}`);
        }
        walletRefundExecuted = true;
      }

      // 2. REFUND RAZORPAY ONLINE PORTION (100% of online amount actually paid)
      const onlineAmountToRefund = order.onlineAmountPaid || (order.paymentMethod === "Online" ? order.total : 0);
      let refundResultData: any = null;

      if (onlineAmountToRefund > 0) {
        const queryOrs: any[] = [{ order: order._id }];
        if (order.paymentId) queryOrs.push({ razorpayPaymentId: order.paymentId });

        let payment = session 
          ? await Payment.findOne({ $or: queryOrs }).session(session)
          : await Payment.findOne({ $or: queryOrs });

        if (payment && payment.status !== "Refunded") {
          const refundResult = payment.paymentGateway === "Cashfree"
            ? await processCashfreeRefundForPayment(
                payment._id.toString(),
                onlineAmountToRefund,
                cancellationReason || "Order cancelled before delivery",
                session || undefined
              )
            : await processRefund(
                payment._id.toString(),
                onlineAmountToRefund,
                cancellationReason || "Order cancelled before delivery",
                session || undefined
              );

          if (!refundResult.success) {
            throw new Error(refundResult.message || "Failed to process online refund");
          }

          payment.status = "Refunded";
          payment.refundAmount = onlineAmountToRefund;
          payment.refundedAt = new Date();
          payment.refundReason = cancellationReason || "Order cancelled before delivery";
          if (session) {
            await payment.save({ session });
          } else {
            await payment.save();
          }
          refundResultData = refundResult.data;
          onlineRefundExecuted = true;
        } else if (!payment && order.paymentId) {
          console.warn(`⚠️ Payment document missing for order ${order.orderNumber}, but paymentId ${order.paymentId} exists. Creating payment doc to process refund.`);
          const newPay = new Payment({
            order: order._id,
            customer: order.customer,
            paymentMethod: "Online",
            paymentGateway: "Razorpay",
            razorpayPaymentId: order.paymentId,
            amount: order.total,
            currency: "INR",
            status: "Completed",
            paidAt: new Date(),
          });
          if (session) await newPay.save({ session }); else await newPay.save();

          const refundResult = await processRefund(
            newPay._id.toString(),
            onlineAmountToRefund,
            cancellationReason || "Order cancelled before delivery",
            session || undefined
          );
          if (!refundResult.success) {
            throw new Error(refundResult.message || "Failed to process Razorpay online refund");
          }
          refundResultData = refundResult.data;
          onlineRefundExecuted = true;
        }
      }

      // 3. RESTORE INVENTORY STOCK (ONCE for non-cancelled items)
      if (!options.refundOnly && Array.isArray(order.items) && order.items.length > 0) {
        const Product = (await import("../models/Product")).default;
        for (const itemRef of order.items) {
          const orderItem = await OrderItem.findById(itemRef).session(session);
          if (orderItem && orderItem.status !== "Cancelled") {
            const product = await Product.findById(orderItem.product).session(session);
            if (product) {
              if (orderItem.variation) {
                const variationIndex = product.variations?.findIndex(
                  (v: any) =>
                    v.value === orderItem.variation ||
                    v.title === orderItem.variation ||
                    v.pack === orderItem.variation
                );
                if (
                  variationIndex !== undefined &&
                  variationIndex !== -1 &&
                  product.variations &&
                  product.variations[variationIndex]
                ) {
                  const currentStock = product.variations[variationIndex].stock || 0;
                  product.variations[variationIndex].stock = currentStock + orderItem.quantity;
                } else if (product.variations && product.variations.length > 0) {
                  const currentStock = product.variations[0].stock || 0;
                  product.variations[0].stock = currentStock + orderItem.quantity;
                }
              }
              product.stock += orderItem.quantity;
              await product.save({ session });
            }
            orderItem.status = "Cancelled";
            await orderItem.save({ session });
          }
        }
      }

      // 4. CLEANUP DELIVERY ASSIGNMENT
      if (order.deliveryBoy) {
        const DeliveryAssignment = (await import("../models/DeliveryAssignment")).default;
        await DeliveryAssignment.findOneAndUpdate(
          { order: order._id },
          { status: "Cancelled", failedAt: new Date(), failureReason: cancellationReason || "Order cancelled" },
          { session }
        );
        order.deliveryBoyStatus = "Failed";
      }

      const prevStatus = order.status;
      const prevPayStatus = order.paymentStatus;

      // Mark order payment status refunded & order status cancelled
      order.paymentStatus = "Refunded";
      if (!options.refundOnly) order.status = "Cancelled";

      console.log(`\n[REFUND ORDER UPDATE]\nOrder ID: ${order._id}\nPrevious status: ${prevStatus}\nNew status: Cancelled\nPrevious paymentStatus: ${prevPayStatus}\nNew paymentStatus: Refunded`);

      if (session) {
        await order.save({ session });
        await Commission.updateMany(
          { order: order._id, status: { $in: ["Pending", "OnHold"] } },
          { $set: { status: "Cancelled" } },
          { session }
        );
        await session.commitTransaction();
      } else {
        await order.save();
        await Commission.updateMany(
          { order: order._id, status: { $in: ["Pending", "OnHold"] } },
          { $set: { status: "Cancelled" } }
        );
      }

      // Immediately re-fetch from MongoDB to verify DB persistence
      const verifyOrder = await Order.findById(order._id).lean();
      console.log(`\n[REFUND ORDER DB VERIFY]\nOrder ID: ${verifyOrder?._id}\nstatus: ${verifyOrder?.status}\npaymentStatus: ${verifyOrder?.paymentStatus}\npaymentId: ${verifyOrder?.paymentId}`);

      return {
        success: true,
        message: "Order cancellation refund executed successfully (100% actual customer payment returned)",
        data: {
          orderId: order._id,
          walletRefunded: order.walletAmountUsed || 0,
          onlineRefunded: onlineAmountToRefund,
          onlineResult: refundResultData,
        },
      };
    } catch (error: any) {
      // A failed commit can't be aborted (the driver throws); don't let that hide the real error.
      if (session) await session.abortTransaction().catch(() => {});
      const isWriteConflict =
        error?.message?.includes('Write conflict') ||
        error?.message?.includes('WriteConflict') ||
        error?.code === 112 ||
        error?.codeName === 'WriteConflict' ||
        (typeof error?.hasErrorLabel === 'function' && error.hasErrorLabel('TransientTransactionError'));

      if (isWriteConflict && attempt < maxRetries) {
        await new Promise(r => setTimeout(r, 150 * attempt));
        continue;
      }

      console.error("Error in handleOnlineOrderCancellation:", error);
      return {
        success: false,
        message: error.message || "Failed to handle order cancellation refund",
      };
    } finally {
      if (session) session.endSession();
    }
  }

  return { success: false, message: "Failed to process cancellation refund due to transaction write conflicts" };
};

/**
   * 2. CUSTOMER RETURN FINANCIAL SETTLEMENT & REFUND (Post-delivery)
   * Reverses seller earnings, cancels item commissions, and refunds the customer.
   * Product Price Only is refundable (delivery and platform fees are non-refundable).
   * Uses deterministic refund allocation: consumes wallet-funded portion first, then Razorpay.
   */
export const executeReturnRefundAndReversal = async (
  returnId: string,
  processedByUserId?: string,
  /** keepStatus: settle the money now but leave the return where it is (item still on its way to the seller). */
  options: { keepStatus?: boolean } = {}
): Promise<{ success: boolean; message: string; data?: any }> => {
  const maxRetries = 5;
  let attempt = 0;

  while (attempt < maxRetries) {
    attempt++;
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const returnReq = await Return.findById(returnId).session(session);
      if (!returnReq) {
        throw new Error("Return request not found");
      }

      // Idempotency Protection: If financial settlement was already completed, skip
      if (returnReq.financialSettlementStatus === "Completed") {
        await session.commitTransaction();
        return {
          success: true,
          message: "Return financial settlement already completed (Idempotent).",
          data: returnReq,
        };
      }

      const order = await Order.findById(returnReq.order).session(session);
      if (!order) {
        throw new Error("Associated order not found");
      }

      const orderItem = await OrderItem.findById(returnReq.orderItem).session(session);
      if (!orderItem) {
        throw new Error("Associated order item not found");
      }

      // Calculate exact refund & reversal values (Product Price Only & Coupon-Aware)
      const breakdown = calculateItemRefundAmount(
        orderItem,
        returnReq.quantity,
        order.subtotal,
        order.discount || 0
      );
      let productRefundTotal = breakdown.customerRefundAmount;

      // Cumulative Refund Cap Safety Check:
      // Ensure cumulative customer refunds for this order never exceed order.total
      const existingRefunds = await Refund.find({ order: order._id, status: "Completed" }).session(session);
      const totalAlreadyRefunded = existingRefunds.reduce((sum, r) => sum + (r.amount || 0), 0);
      const remainingMaxRefundable = Math.max(0, Math.round((order.total - totalAlreadyRefunded) * 100) / 100);

      if (productRefundTotal > remainingMaxRefundable) {
        productRefundTotal = remainingMaxRefundable;
      }

      // 1. REVERSE SELLER EARNING (If order was delivered & settled)
      const existingCommission = await Commission.findOne({
        order: order._id,
        orderItem: orderItem._id,
        type: "SELLER",
      }).session(session);

      let sellerReversed = false;
      const sellerId = orderItem.seller.toString();

      // COD the seller delivered or shipped themselves: the seller kept the customer's cash
      // and only the platform's share was taken from their wallet. The customer's refund is
      // paid by Exnshop below, so the seller gives back the cash for this item, less the
      // commission they were charged on it (that commission is refunded to them).
      const isCod = String(order.paymentMethod || "").toUpperCase() === "COD";
      const sellerShipment = ((order as any).shiprocketShipments || []).find(
        (s: any) => String(s.seller?._id || s.seller) === sellerId
      );
      const sellerKeptCash =
        isCod &&
        ((order as any).channel === "ECommerce"
          ? sellerShipment?.provider === "Self"
          : !order.deliveryBoy);

      if (sellerKeptCash) {
        const commissionCharged =
          existingCommission && existingCommission.status === "Paid"
            ? Math.round(
                (Number(existingCommission.commissionAmount) || 0) *
                  (Math.min(returnReq.quantity, orderItem.quantity) / (orderItem.quantity || 1)) * 100
              ) / 100
            : 0;
        // Whatever the customer paid from their Exnshop wallet never reached the seller in cash.
        const cashCollected = Math.max(0, productRefundTotal - Math.min(order.walletAmountUsed || 0, productRefundTotal));
        const cashBack = Math.max(0, Math.round((cashCollected - commissionCharged) * 100) / 100);
        await chargeWalletDue(
          "SELLER",
          sellerId,
          cashBack,
          `Return of COD order #${order.orderNumber} (${returnReq.quantity}x ${orderItem.productName}): cash you collected ₹${cashCollected.toFixed(2)}` +
            (commissionCharged > 0 ? ` less commission refunded ₹${commissionCharged.toFixed(2)}` : ""),
          `RETCASH-${returnReq._id.toString()}`,
          "COD_RETURN_REFUND",
          order._id.toString(),
          session
        );
        if (existingCommission && existingCommission.status !== "Cancelled") {
          existingCommission.status = "Cancelled";
          await existingCommission.save({ session });
        }
        sellerReversed = true;
      } else if (existingCommission && existingCommission.status === "OnHold") {
        // Take the held earning back. A negative earning (courier charge above the sale)
        // was never held but charged to the wallet, so that part is given back instead.
        const { default: Seller } = await import("../models/Seller");
        if (breakdown.sellerNetReversal > 0) {
          await Seller.findByIdAndUpdate(
            sellerId,
            { $inc: { onHoldBalance: -breakdown.sellerNetReversal } },
            { session }
          );
        } else if (breakdown.sellerNetReversal < 0) {
          await creditWallet(
            sellerId,
            "SELLER",
            -breakdown.sellerNetReversal,
            `Courier charge above the sale value given back: order #${order.orderNumber} returned`,
            order._id.toString(),
            undefined,
            session,
            `SHIPSHORT-BACK-${returnReq._id.toString()}`,
            "SHIPPING_CHARGE_REFUND",
            returnReq._id.toString()
          );
        }

        existingCommission.status = "Cancelled";
        await existingCommission.save({ session });
        sellerReversed = true;
      } else if (existingCommission && existingCommission.status === "Paid") {
        // Take the seller's earning for this item back from their wallet. Always applied, so
        // the customer's refund never fails: if the seller already withdrew it, the wallet
        // goes below zero and is recovered from their next settlement.
        if (breakdown.sellerNetReversal >= 0) {
          await chargeWalletDue(
            "SELLER",
            sellerId,
            breakdown.sellerNetReversal,
            `Return reversal for order #${order.orderNumber} (${returnReq.quantity}x ${orderItem.productName})`,
            `RETREV-${returnReq._id.toString()}`,
            "COD_RETURN_REFUND",
            order._id.toString(),
            session
          );
        } else {
          // The earning was negative (courier charge above the sale): give that charge back.
          await creditWallet(
            sellerId,
            "SELLER",
            -breakdown.sellerNetReversal,
            `Courier charge above the sale value given back: order #${order.orderNumber} returned`,
            order._id.toString(),
            undefined,
            session,
            `SHIPSHORT-BACK-${returnReq._id.toString()}`,
            "SHIPPING_CHARGE_REFUND",
            returnReq._id.toString()
          );
        }

        existingCommission.status = "Cancelled";
        await existingCommission.save({ session });
        sellerReversed = true;
      } else if (existingCommission && existingCommission.status === "Pending") {
        existingCommission.status = "Cancelled";
        await existingCommission.save({ session });
      }

      // 1b. RETURN PICKUP SHIPPING: the customer kept the parcel and then sent it back, so the seller
      // bears both directions — the outbound charge already stayed deducted above, and the courier
      // pickup the company booked for this return is billed to the seller now.
      if (
        (order as any).channel === "ECommerce" &&
        (returnReq as any).requestType === "RETURN" &&
        ((returnReq as any).shiprocketReturn?.shipmentId || (returnReq as any).shiprocketReturn?.awbCode)
      ) {
        const pickupCharge = await returnPickupCharge(orderItem.product, returnReq.quantity);
        if (pickupCharge > 0) {
          const charged = await chargeSellerShipping(
            sellerId,
            pickupCharge,
            `Return pickup shipping for order #${order.orderNumber} (${returnReq.quantity}x ${orderItem.productName})`,
            `RETSHIP-${returnReq._id.toString()}`,
            order._id.toString(),
            session
          );
          if (charged) (returnReq as any).returnShippingCharge = pickupCharge;
        }
      }

      // 2. DETERMINISTIC CUSTOMER REFUND ALLOCATION
      // Allocate productRefundTotal between Wallet and Razorpay/COD
      const walletAllocationMax = order.walletAmountUsed || 0;
      const walletRefundPortion = Math.min(walletAllocationMax, productRefundTotal);
      const remainingProductRefund = productRefundTotal - walletRefundPortion;

      let refundDetails: any = { walletRefundPortion, remainingProductRefund };
      let matchedPayment: any = null;

      // Credit wallet portion if any
      if (walletRefundPortion > 0 && order.customer) {
        const walletCreditRes = await creditWallet(
          order.customer.toString(),
          "CUSTOMER",
          walletRefundPortion,
          `Return refund for order #${order.orderNumber} (${returnReq.quantity}x ${orderItem.productName})`,
          order._id.toString(),
          undefined,
          session,
          `RETURN_REFUND_WALLET_${returnReq._id.toString()}`,
          "COD_RETURN_REFUND",
          returnReq._id.toString()
        );
        if (!walletCreditRes.success) {
          throw new Error(`Failed to credit wallet portion of return refund: ${walletCreditRes.message}`);
        }
      }

      // Credit remaining product refund
      if (remainingProductRefund > 0) {
        if (order.onlineAmountPaid && order.onlineAmountPaid > 0) {
          matchedPayment = await Payment.findOne({
            $or: [{ order: order._id }, { razorpayPaymentId: order.paymentId }, { cashfreeOrderId: order.paymentId }]
          }).session(session);

          if (matchedPayment && (matchedPayment.razorpayPaymentId || matchedPayment.cashfreeOrderId)) {
            const onlineRefundAmount = Math.min(order.onlineAmountPaid, remainingProductRefund);
            const refundResult = matchedPayment.paymentGateway === "Cashfree"
              ? await processCashfreeRefundForPayment(
                  matchedPayment._id.toString(),
                  onlineRefundAmount,
                  `Return refund for order #${order.orderNumber}`,
                  session
                )
              : await processRefund(
                  matchedPayment._id.toString(),
                  onlineRefundAmount,
                  `Return refund for order #${order.orderNumber}`,
                  session
                );

            if (refundResult.success) {
              refundDetails.razorpayRefundAmount = onlineRefundAmount;
              refundDetails.refundResult = refundResult.data;
              matchedPayment.refundAmount = (matchedPayment.refundAmount || 0) + onlineRefundAmount;
              if (matchedPayment.refundAmount >= order.total) {
                matchedPayment.status = "Refunded";
                order.paymentStatus = "Refunded";
              }
              matchedPayment.refundedAt = new Date();
              matchedPayment.refundReason = `Return refund: ${returnReq.reason}`;
              await matchedPayment.save({ session });
              await order.save({ session });
            } else {
              console.warn(`[RETURN REFUND] Online refund note: ${refundResult.message}`);
            }
          }
        }

        // Whatever wasn't refunded to the card/UPI (a COD order, or a failed online
        // refund) goes to the customer's wallet — never both, or they'd be paid twice.
        const walletRemainder = Math.max(0, remainingProductRefund - (refundDetails.razorpayRefundAmount || 0));
        const targetCustomerId = (order.customer || returnReq.customer)?.toString();
        if (targetCustomerId && walletRemainder > 0) {
          console.log(`[RETURN REFUND] Return ID: ${returnReq._id}, Customer ID: ${targetCustomerId}, Order ID: ${order._id}, Wallet Refund: ₹${walletRemainder}`);
          console.log(`[RETURN REFUND] Wallet Credit Started`);
          const custWalletRes = await creditWallet(
            targetCustomerId,
            "CUSTOMER",
            walletRemainder,
            `Return refund for order #${order.orderNumber}`,
            order._id.toString(),
            undefined,
            session,
            // Distinct from the wallet-portion credit above, so neither is taken for a duplicate.
            `RETURN_REFUND_WALLET_REST_${returnReq._id.toString()}`,
            "COD_RETURN_REFUND",
            returnReq._id.toString()
          );
          if (!custWalletRes.success) {
            console.error(`[RETURN REFUND ERROR] Customer wallet credit failed: ${custWalletRes.message}`);
            throw new Error(`Failed to credit customer wallet return refund: ${custWalletRes.message}`);
          }
          console.log(`[RETURN REFUND] Wallet Credit Successful. Transaction ID: ${custWalletRes.data?.transactionId}`);
          refundDetails.codWalletRefundAmount = walletRemainder;

          // The customer asked for this COD refund in their bank: queue a payout of it from the
          // wallet (admin pays it from Withdrawals; the wallet is debited when it is paid).
          if ((returnReq as any).codRefundTo === "BANK") {
            const cust: any = await Customer.findById(targetCustomerId).select("bankDetails").session(session).lean();
            const b = cust?.bankDetails || {};
            const useUpi = !(b.accountNumber && b.ifscCode) && !!b.upiId;
            if ((b.accountNumber && b.ifscCode) || b.upiId) {
              await WithdrawRequest.create(
                [{
                  userId: targetCustomerId,
                  userType: "CUSTOMER",
                  amount: walletRemainder,
                  status: "Pending",
                  paymentMethod: useUpi ? "UPI" : "Bank Transfer",
                  accountDetails: useUpi
                    ? `UPI ${b.upiId}`
                    : `${b.accountHolderName || ""} · A/C ${b.accountNumber} · IFSC ${b.ifscCode}${b.bankName ? ` · ${b.bankName}` : ""}`,
                  upiId: b.upiId || undefined,
                  remarks: `COD return refund to bank for order #${order.orderNumber}`,
                }],
                { session }
              );
              refundDetails.codBankPayoutQueued = walletRemainder;
            }
          }
        }
      }


      // 3. RECORD REFUND & COMPLETE RETURN SETTLEMENT
      const refundData: any = {
        order: order._id,
        customer: returnReq.customer,
        amount: productRefundTotal,
        reason: returnReq.reason,
        status: "Completed",
        paymentMethod: order.paymentMethod,
      };

      if (matchedPayment) {
        refundData.payment = matchedPayment._id;
      }

      const refundDoc = new Refund(refundData);
      await refundDoc.save({ session });

      if (!options.keepStatus) returnReq.status = "Completed";
      returnReq.financialSettlementStatus = "Completed";
      returnReq.refundAmount = productRefundTotal;
      returnReq.refundId = refundDoc._id as any;
      if (processedByUserId) {
        returnReq.processedBy = new mongoose.Types.ObjectId(processedByUserId);
      }
      returnReq.processedAt = new Date();
      await returnReq.save({ session });

      orderItem.status = "Returned";
      await orderItem.save({ session });

      // Check if all items in order are returned
      const remainingActiveItems = await OrderItem.countDocuments({
        order: order._id,
        status: { $ne: "Returned" }
      }).session(session);

      if (remainingActiveItems === 0) {
        order.status = "Returned";
        await order.save({ session });
      }

      await session.commitTransaction();

      return {
        success: true,
        message: "Return financial settlement and refund executed successfully",
        data: {
          returnId: returnReq._id,
          breakdown,
          sellerReversed,
          refundDetails,
        },
      };
    } catch (error: any) {
      // A failed commit can't be aborted (the driver throws); never let that hide
      // the real error or skip the retry below.
      await session.abortTransaction().catch(() => {});
      const isWriteConflict =
        error?.message?.includes('Write conflict') ||
        error?.message?.includes('WriteConflict') ||
        error?.code === 112 ||
        error?.codeName === 'WriteConflict' ||
        (typeof error?.hasErrorLabel === 'function' &&
          (error.hasErrorLabel('TransientTransactionError') || error.hasErrorLabel('UnknownTransactionCommitResult')));

      // Safe to retry: a completed return is returned as-is at the top, and each
      // wallet credit carries its own idempotency key, so nothing is paid twice.
      if (isWriteConflict && attempt < maxRetries) {
        console.warn(`[Return Settlement] Write conflict on attempt ${attempt}/${maxRetries}. Retrying in ${200 * attempt}ms...`);
        await new Promise(r => setTimeout(r, 200 * attempt));
        continue;
      }

      console.error("Error executing return refund & reversal:", error);
      return {
        success: false,
        message: error.message || "Failed to execute return refund & reversal",
      };
    } finally {
      session.endSession();
    }
  }

  return { success: false, message: "Failed to execute return refund due to transaction write conflicts" };
};
