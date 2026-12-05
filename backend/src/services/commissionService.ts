import Commission from "../models/Commission";
import Order from "../models/Order";
import OrderItem from "../models/OrderItem";
import Seller from "../models/Seller";
import Delivery from "../models/Delivery";
import AppSettings from "../models/AppSettings";
import { chargeWalletDue, creditWallet } from "./walletManagementService";
import mongoose from "mongoose";
import Category from "../models/Category";
import Product from "../models/Product";
import WalletTransaction from "../models/WalletTransaction";
import { companyShippedSellerIds } from "./sellerShippingService";
import { allocateByValue } from "./shippingChargeService";
import { sellerCourierCharge } from "./courierChargeService";

/** What a seller actually receives for an item: price − commission − courier shipping billed to them. */
export const sellerNetOf = (c: { orderAmount: number; commissionAmount: number; shippingCharge?: number }) =>
  c.orderAmount - c.commissionAmount - (c.shippingCharge || 0);

/**
 * Get the effective commission rate for a product/item
 * New Priority: Seller's categoryCommissions[headerCategoryId] → 0 (no commission)
 */
export const getOrderItemCommissionRate = async (
  productIdOrProduct: string | any,
  sellerId?: string,
  _settings?: any,
): Promise<number> => {
  try {
    // If productIdOrProduct is already an object (product), use it
    let product;
    if (
      typeof productIdOrProduct === "object" &&
      productIdOrProduct !== null &&
      productIdOrProduct._id
    ) {
      product = productIdOrProduct;
    } else {
      product = await Product.findById(productIdOrProduct);
    }

    if (!product) return 0; // No product = no commission

    const finalSellerId = sellerId || product.seller.toString();

    // Find the product's headerCategoryId
    let headerCategoryId = product.headerCategoryId;

    // If product doesn't have headerCategoryId directly, look it up from Category
    if (!headerCategoryId && product.category) {
      const cat =
        typeof product.category === "object" && product.category !== null
          ? product.category
          : await Category.findById(product.category);
      if (cat?.headerCategoryId) {
        headerCategoryId = cat.headerCategoryId;
      }
    }

    // Fetch settings if not provided
    const settings = _settings || (await AppSettings.getSettings());
    const globalRate = settings?.globalCommissionRate ?? 0;

    const seller = await Seller.findById(finalSellerId);

    // Level 1: Category Commission
    if (headerCategoryId && seller && seller.categoryCommissions && seller.categoryCommissions.length > 0) {
      const headerCatIdStr = headerCategoryId.toString();
      const entry = seller.categoryCommissions.find(
        (cc: any) => cc.headerCategory.toString() === headerCatIdStr,
      );

      if (entry && entry.commissionRate > 0) {
        return entry.commissionRate;
      }
    }

    // Level 2: Seller Profile Commission Rate
    if (seller && typeof seller.commissionRate === "number" && seller.commissionRate > 0) {
      return seller.commissionRate;
    }

    // Level 3: Global AppSettings Commission Rate Default
    return globalRate;
  } catch (error) {
    console.error("Error calculating commission rate:", error);
    return 0; // Default fallback on error
  }
};

/**
 * Get commission rate for a seller
 */
/**
 * Get commission rate for a seller
 */
export const getSellerCommissionRate = async (
  sellerId: string,
): Promise<number> => {
  try {
    const seller = await Seller.findById(sellerId);
    if (!seller) {
      throw new Error("Seller not found");
    }

    // Use individual rate if set, otherwise use global default
    if (seller.commissionRate !== undefined && seller.commissionRate !== null) {
      return seller.commissionRate;
    }

    const settings = await AppSettings.findOne();
    // @ts-ignore
    return settings && settings.globalCommissionRate !== undefined
      ? settings.globalCommissionRate
      : 0;
  } catch (error) {
    console.error("Error getting seller commission rate:", error);
    return 0; // Default fallback
  }
};

/**
 * Get commission rate for a delivery boy
 */
export const getDeliveryBoyCommissionRate = async (
  deliveryBoyId: string,
): Promise<number> => {
  try {
    const deliveryBoy = await Delivery.findById(deliveryBoyId);
    if (!deliveryBoy) {
      throw new Error("Delivery boy not found");
    }

    // Use individual rate if set, otherwise use global default
    if (
      deliveryBoy.commissionRate !== undefined &&
      deliveryBoy.commissionRate !== null
    ) {
      return deliveryBoy.commissionRate;
    }

    return 5; // Default 5%
  } catch (error) {
    console.error("Error getting delivery boy commission rate:", error);
    return 5; // Default fallback
  }
};

/**
 * Calculate commissions for an order
 */
export const calculateOrderCommissions = async (orderId: string) => {
  try {
    const order = await Order.findById(orderId).populate("items");
    if (!order) {
      throw new Error("Order not found");
    }

    const commissions: {
      seller?: {
        sellerId: string;
        amount: number;
        rate: number;
        orderAmount: number;
      }[];
      deliveryBoy?: {
        deliveryBoyId: string;
        amount: number;
        rate: number;
        orderAmount: number;
      };
    } = {};

    // Calculate seller commissions (per item/seller)
    const sellerCommissions = new Map<
      string,
      { amount: number; rate: number; orderAmount: number }
    >();

    for (const itemId of order.items) {
      const orderItem = await OrderItem.findById(itemId);
      if (!orderItem) continue;

      const sellerId = orderItem.seller.toString();
      const itemTotal = orderItem.total;

      // Get commission rate for this seller
      const commissionRate = await getSellerCommissionRate(sellerId);
      const commissionAmount = (itemTotal * commissionRate) / 100;

      if (sellerCommissions.has(sellerId)) {
        const existing = sellerCommissions.get(sellerId)!;
        existing.amount += commissionAmount;
        existing.orderAmount += itemTotal;
      } else {
        sellerCommissions.set(sellerId, {
          amount: commissionAmount,
          rate: commissionRate,
          orderAmount: itemTotal,
        });
      }
    }

    // Convert to array
    commissions.seller = Array.from(sellerCommissions.entries()).map(
      ([sellerId, data]) => ({
        sellerId,
        ...data,
      }),
    );

    // Calculate delivery boy commission whenever delivery boy is assigned
    if (order.deliveryBoy) {
      const deliveryBoyId = order.deliveryBoy.toString();

      // Check for distance based commission
      let commissionAmount = 0;
      let commissionRate = 0;
      let usedDistanceBased = false;

      try {
        // @ts-ignore - getSettings is static on model
        const settings = await AppSettings.getSettings();
        if (
          settings &&
          settings.deliveryConfig?.isDistanceBased === true &&
          settings.deliveryConfig?.deliveryBoyKmRate &&
          order.deliveryDistanceKm &&
          order.deliveryDistanceKm > 0
        ) {
          commissionRate = settings.deliveryConfig.deliveryBoyKmRate;
          commissionAmount = order.deliveryDistanceKm * commissionRate;
          usedDistanceBased = true;
          console.log(
            `DEBUG: Distance Commission: Dist=${order.deliveryDistanceKm}km, Rate=${commissionRate}/km, Amt=${commissionAmount}`,
          );
        }
      } catch (err) {
        console.error("Error checking settings for commission:", err);
      }

      if (!usedDistanceBased) {
        // Fallback to percentage based logic
        commissionRate = await getDeliveryBoyCommissionRate(deliveryBoyId);
        commissionAmount = (order.subtotal * commissionRate) / 100;
      }

      commissions.deliveryBoy = {
        deliveryBoyId,
        amount: Math.round(commissionAmount * 100) / 100, // Round to 2 decimals
        rate: commissionRate,
        orderAmount: usedDistanceBased
          ? order.deliveryDistanceKm || 0
          : order.subtotal,
      };
    }

    return {
      success: true,
      data: commissions,
    };
  } catch (error: any) {
    console.error("Error calculating order commissions:", error);
    return {
      success: false,
      message: error.message || "Failed to calculate commissions",
    };
  }
};

/**
 * Distribute commissions for an order
 */
/**
 * Create Pending Commissions (called on Order Payment)
 */
export const createPendingCommissions = async (orderId: string) => {
  try {
    const order = await Order.findById(orderId).populate("items");
    if (!order) throw new Error("Order not found");

    // Check if commissions already exist
    const existingCommissions = await Commission.find({ order: orderId });
    if (existingCommissions.length > 0) {
      console.log(`Commissions already exist for order ${orderId}`);
      return;
    }

    const items = order.items;

    // Courier-shipped (E-commerce) orders: sellers on "By Company" shipping are billed the
    // parcel's courier charge, spread over their items. Self-shipping sellers pay their own courier.
    const shippingByItem = new Map<string, number>();
    if ((order as any).channel === "ECommerce") {
      const docs: any[] = [];
      for (const itemId of items) {
        const d = await OrderItem.findById(itemId);
        if (d) docs.push(d);
      }
      const bySeller = new Map<string, any[]>();
      for (const d of docs) bySeller.set(String(d.seller), [...(bySeller.get(String(d.seller)) || []), d]);
      for (const sellerId of await companyShippedSellerIds([...bySeller.keys()])) {
        const sellerItems = bySeller.get(sellerId)!;
        // What Shiprocket charges for this parcel (booked courier, else its live quote; rate card only as a fallback).
        const charge = (await sellerCourierCharge(String(orderId), sellerId)).charge;
        const parts = allocateByValue(charge, sellerItems.map((i) => i.total));
        sellerItems.forEach((it, idx) => shippingByItem.set(String(it._id), parts[idx]));
      }
    }

    for (const itemId of items) {
      const item = await OrderItem.findById(itemId);
      if (!item) continue;

      const seller = await Seller.findById(item.seller);
      if (!seller) continue;

      const commissionRate = await getOrderItemCommissionRate(
        item.product.toString(),
        item.seller.toString(),
      );
      const commissionAmount = (item.total * commissionRate) / 100;
      const shippingCharge = shippingByItem.get(String(item._id)) || 0;
      const netEarning = item.total - commissionAmount - shippingCharge;
      if (shippingCharge > 0) {
        item.shippingCharge = shippingCharge;
        await item.save();
      }

      console.log(
        `[Commission] Item: ${item.product}, Rate: ${commissionRate}%, Amount: ${commissionAmount}, Net: ${netEarning}`,
      );

      // Create commission record as Pending (to be released upon delivery)
      await Commission.create({
        order: item.order,
        orderItem: item._id,
        seller: item.seller,
        type: "SELLER",
        orderAmount: item.total,
        commissionRate,
        commissionAmount,
        shippingCharge,
        status: "Pending",
      });
    }

    console.log(`Pending commissions created for order ${orderId}`);
  } catch (error) {
    console.error("Error creating commissions:", error);
    throw error;
  }
};

/**
 * Distribute commissions for an order (Pending -> Paid)
 */
export const distributeCommissions = async (orderId: string) => {
  // E-commerce COD has no earning records yet (those are made on online payment), so
  // make them here, whoever marks it delivered (admin, seller or the courier update).
  // Without them nothing reached the seller's hold/wallet and no commission was taken.
  try {
    const ecom: any = await Order.findById(orderId).select("channel").lean();
    if (ecom?.channel === "ECommerce" && !(await Commission.exists({ order: orderId, type: "SELLER" }))) {
      await createPendingCommissions(orderId);
    }
  } catch (err) {
    console.error("[Commission] Could not create missing commission records:", err);
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const order = await Order.findById(orderId).session(session);
    if (!order) {
      throw new Error("Order not found");
    }

    // Check if order is delivered
    if (order.status !== "Delivered") {
      throw new Error(
        "Commissions can only be distributed for delivered orders",
      );
    }

    // Find Pending commissions
    const pendingCommissions = await Commission.find({
      order: orderId,
      status: "Pending",
    }).session(session);

    // If no pending commissions, maybe we missed creating them (e.g. legacy/error), try to create them now?
    // Or if they are already Paid?

    // Do not block here. We will check specifically for each type later.

    let commissionsToProcess = pendingCommissions;

    if (pendingCommissions.length === 0) {
      console.warn(
        `No pending commissions found for order ${orderId}, attempting to calculate now...`,
      );
      // Fallback: If for some reason they weren't created on payment, create them now directly as Paid?
      // Or create as Pending and then Process.
      // Since we are inside a transaction, calling the async createPendingCommissions (which doesn't take session) is risky.
      // Better to fail or handle gracefully. For now, let's assume strict flow.
      // Actually, let's allow "Lazy Creation" logic here if needed, but for now strict.
      // Reverting to throw error might block delivery if data is missing.
      // Let's implement inline calculation if missing (copy of logic) or just return if truly nothing to do.
      console.log(
        "Skipping commission distribution as no pending records found.",
      );
      // return { success: true, message: "No pending commissions to distribute" };
      // Wait, if we return here, seller gets nothing. We SHOULD calculate if missing.
      // But for this task, let's assume they will be created.
      // Ideally we should call `createPendingCommissions` here but pass the session.
    }

    const deliveredAt = order.deliveredAt || new Date();
    if (!order.deliveredAt) {
      order.deliveredAt = deliveredAt;
      await order.save({ session });
    }

    const processedCommissions: any[] = [];
    const sellerEarnings = new Map<
      string,
      { netAmount: number; orderAmount: number; commissionIds: string[]; maxDeadline: Date; hasHold: boolean }
    >();

    for (const comm of commissionsToProcess) {
      let itemDeadline = new Date(deliveredAt.getTime() + 7 * 24 * 60 * 60 * 1000);
      let itemIsReturnable = true;
      if (comm.orderItem) {
        const item = await OrderItem.findById(comm.orderItem).session(session);
        if (item) {
          itemIsReturnable = item.isReturnable !== false;
          const windowDays = item.returnWindowDays ?? 7;
          itemDeadline = new Date(deliveredAt.getTime() + windowDays * 24 * 60 * 60 * 1000);
          item.returnDeadline = itemDeadline;
          await item.save({ session });
        }
      }

      // Non-returnable items are settled to the seller immediately on delivery —
      // there is no return window to protect against, so no escrow hold applies.
      const isHoldActive = itemIsReturnable && itemDeadline.getTime() > Date.now();
      if (isHoldActive) {
        comm.status = "OnHold";
        comm.onHoldUntil = itemDeadline;
      } else {
        comm.status = "Paid";
        comm.paidAt = new Date();
      }
      await comm.save({ session });
      processedCommissions.push(comm);

      if (comm.type === "SELLER" && comm.seller) {
        const sellerId = comm.seller.toString();
        const netAmount = sellerNetOf(comm);

        if (!sellerEarnings.has(sellerId)) {
          sellerEarnings.set(sellerId, {
            netAmount: 0,
            orderAmount: 0,
            commissionIds: [] as string[],
            maxDeadline: itemDeadline,
            hasHold: isHoldActive,
          });
        }
        const data = sellerEarnings.get(sellerId)!;
        data.netAmount += netAmount;
        data.orderAmount = (data.orderAmount || 0) + comm.orderAmount;
        data.commissionIds.push(comm._id.toString());
        if (itemDeadline > data.maxDeadline) data.maxDeadline = itemDeadline;
        if (isHoldActive) data.hasHold = true;
      }
    }

    // Courier (e-commerce) shipments: the courier collects any COD cash and
    // remits it to the platform, and the platform pays the courier — so they
    // settle like prepaid orders, with no rider-cash or seller-delivery logic.
    const isCourierShipment = (order as any).channel === "ECommerce";
    const treatAsCOD = !isCourierShipment && order.paymentMethod?.toUpperCase() === "COD";
    const isSelfAssign = !order.deliveryBoy && !isCourierShipment;
    const shippingTotal = order.shipping || 0;

    // Self Delivery without rider: add delivery charge to seller earnings (proportional by item total)
    if (isSelfAssign && shippingTotal > 0) {
      let totalOrderAmount = 0;
      for (const [, data] of sellerEarnings.entries()) {
        totalOrderAmount += (data as any).orderAmount || 0;
      }
      if (totalOrderAmount > 0) {
        for (const [, data] of sellerEarnings.entries()) {
          const sellerOrderAmt = (data as any).orderAmount || 0;
          const proportion = sellerOrderAmt / totalOrderAmount;
          const shippingShare = Math.round(shippingTotal * proportion * 100) / 100;
          data.netAmount += shippingShare;
        }
      }
    }

    // E-commerce COD shipped by the seller themselves: the seller collected the customer's
    // cash, so nothing is paid out to them; the platform's share (commission + platform fee)
    // is debited from their wallet instead. Company-shipped orders settle as usual.
    const isCodOrder = order.paymentMethod?.toUpperCase() === "COD";
    let selfCollectingSellers = new Set<string>();
    if (isCourierShipment && isCodOrder && sellerEarnings.size) {
      const ids = [...sellerEarnings.keys()];
      const companyIds = new Set(await companyShippedSellerIds(ids));
      selfCollectingSellers = new Set(ids.filter((id) => !companyIds.has(id)));
    }
    const allSellersAmount = [...sellerEarnings.values()].reduce((t, d) => t + (d.orderAmount || 0), 0) || 1;

    // Credit / Hold Seller Wallets
    for (const [sellerId, data] of sellerEarnings.entries()) {
      if (selfCollectingSellers.has(sellerId)) {
        const commission = commissionsToProcess
          .filter((c: any) => c.type === "SELLER" && String(c.seller) === sellerId)
          .reduce((t: number, c: any) => t + (Number(c.commissionAmount) || 0), 0);
        const platformFeeShare = ((order as any).platformFee || 0) * ((data.orderAmount || 0) / allSellersAmount);
        await chargeWalletDue(
          "SELLER",
          sellerId,
          commission + platformFeeShare,
          `Commission + platform fee for COD order ${order.orderNumber} (you shipped it and collected the cash)`,
          `PLATFORMDUE-${orderId}-${sellerId}`,
          "PLATFORM_FEE_DEBIT",
          orderId,
          session,
        );
        await Commission.updateMany(
          { _id: { $in: data.commissionIds } },
          { $set: { status: "Paid", paidAt: new Date() }, $unset: { onHoldUntil: "" } },
          { session },
        );
        continue;
      }
      if (treatAsCOD) {
        if (!isSelfAssign) {
          console.log(
            `[COD] Delaying seller credit for order ${order.orderNumber}. Will be credited when delivery boy pays admin.`,
          );
          await Commission.updateMany(
            { _id: { $in: data.commissionIds } },
            { $set: { status: "Pending", paidAt: null } },
            { session },
          );
        }
        continue;
      }

      if (data.netAmount < 0) {
        // The courier charge is more than the sale (after commission): there is nothing to
        // hold or pay out, and the hold can't go below zero, so the shortfall is taken from
        // the seller's wallet now (it may go below zero, like other charges).
        await chargeWalletDue(
          "SELLER",
          sellerId,
          -data.netAmount,
          `Courier charge above the sale value for order ${order.orderNumber}`,
          `SHIPSHORT-${orderId}-${sellerId}`,
          "SHIPPING_CHARGE_DEBIT",
          orderId,
          session,
        );
      } else if (data.hasHold) {
        // Place seller earning on hold
        await Seller.findByIdAndUpdate(
          sellerId,
          { $inc: { onHoldBalance: data.netAmount } },
          { session }
        );
      } else {
        // Return window expired or 0 return days: credit directly to Available Wallet balance
        await creditWallet(
          sellerId,
          "SELLER",
          data.netAmount,
          isSelfAssign && shippingTotal > 0
            ? `Sale proceeds + delivery charge (self-delivered) for order ${order.orderNumber}`
            : `Sale proceeds for order ${order.orderNumber}`,
          orderId,
          data.commissionIds[0],
          session,
        );
      }
    }

    // For COD orders, delegate to the specialized COD processing logic
    if (treatAsCOD) {
      if (isSelfAssign) {
        await session.commitTransaction();
        await processCODOrderDeliverySelf(orderId);
        const codCommissions = await Commission.find({ order: orderId });
        return {
          success: true,
          message: "COD Self-delivery commissions processed",
          data: { commissions: codCommissions },
        };
      }
      console.log(
        `[Commission] Delegating COD order ${order.orderNumber} to processCODOrderDelivery`,
      );
      // End the current session as processCODOrderDelivery might start its own
      await session.commitTransaction();
      await processCODOrderDelivery(orderId);

      // Fetch the commissions created by processCODOrderDelivery to return them
      const codCommissions = await Commission.find({ order: orderId });

      return {
        success: true,
        message: "COD Commissions processed or already exists",
        data: {
          commissions: codCommissions,
        },
      };
    }

    // Handle Delivery Boy Commission whenever delivery boy is assigned
    if (order.deliveryBoy) {
      const deliveryBoyId = order.deliveryBoy.toString();
      const existingDeliveryComm = await Commission.findOne({
        order: orderId,
        type: "DELIVERY_BOY",
      }).session(session);

      if (!existingDeliveryComm) {
        console.log(
          `Creating missing commission for Delivery Boy ${deliveryBoyId}`,
        );

        // Calculate Commission Logic (Copied from calculateOrderCommissions)
        let commissionAmount = 0;
        let commissionRate = 0;
        let usedDistanceBased = false;

        try {
          // @ts-ignore
          const settings = await AppSettings.getSettings();
          if (
            settings &&
            settings.deliveryConfig?.isDistanceBased === true &&
            settings.deliveryConfig?.deliveryBoyKmRate &&
            order.deliveryDistanceKm &&
            order.deliveryDistanceKm > 0
          ) {
            commissionRate = settings.deliveryConfig.deliveryBoyKmRate;
            commissionAmount = order.deliveryDistanceKm * commissionRate;
            usedDistanceBased = true;
          }
        } catch (err) {
          console.error("Error checking settings for commission:", err);
        }

        if (!usedDistanceBased) {
          // Fallback to percentage based logic
          const { getDeliveryBoyCommissionRate } =
            await import("./commissionService");
          commissionRate = await getDeliveryBoyCommissionRate(deliveryBoyId);
          commissionAmount = (order.subtotal * commissionRate) / 100;
        }

        // Create Commission Record
        const newComm = await Commission.create(
          [
            {
              order: order._id,
              deliveryBoy: order.deliveryBoy,
              type: "DELIVERY_BOY",
              orderAmount: usedDistanceBased
                ? order.deliveryDistanceKm || 0
                : order.subtotal,
              commissionRate,
              commissionAmount: Math.round(commissionAmount * 100) / 100,
              status: "Paid",
              paidAt: new Date(),
            },
          ],
          { session },
        );

        const comm = newComm[0];
        processedCommissions.push(comm);

        // Credit Wallet Immediately
        await creditWallet(
          deliveryBoyId,
          "DELIVERY_BOY",
          comm.commissionAmount,
          `Delivery earning for order ${order.orderNumber}`,
          orderId,
          comm._id.toString(),
          session,
        );
      } else if (
        existingDeliveryComm &&
        existingDeliveryComm.status === "Pending"
      ) {
        // If it existed as pending, mark as paid and credit
        existingDeliveryComm.status = "Paid";
        existingDeliveryComm.paidAt = new Date();
        await existingDeliveryComm.save({ session });
        processedCommissions.push(existingDeliveryComm);

        await creditWallet(
          deliveryBoyId,
          "DELIVERY_BOY",
          existingDeliveryComm.commissionAmount,
          `Delivery earning for order ${order.orderNumber}`,
          orderId,
          existingDeliveryComm._id.toString(),
          session,
        );
      }
    }

    await session.commitTransaction();

    return {
      success: true,
      message: "Commissions distributed successfully",
      data: {
        commissions: processedCommissions,
      },
    };
  } catch (error: any) {
    await session.abortTransaction();
    console.error("Error distributing commissions:", error);
    return {
      success: false,
      message: error.message || "Failed to distribute commissions",
    };
  } finally {
    session.endSession();
  }
};

/**
 * Process pending COD commissions when delivery boy pays admin
 */
export const processPendingCODPayouts = async (
  deliveryBoyId: string,
  amountPaid: number,
  session?: mongoose.ClientSession,
) => {
  try {
    // Round amount paid for precision
    let remainingAmount = Math.round(amountPaid * 100) / 100;

    // Find all orders delivered by this delivery boy that have pending SELLER commissions
    const pendingCommissions = await Commission.find({
      type: "SELLER",
      status: "Pending",
    })
      .populate({
        path: "order",
        match: { deliveryBoy: deliveryBoyId, paymentMethod: "COD" },
      })
      .session(session || null)
      .sort({ createdAt: 1 }); // FIFO

    // Filter out commissions where order didn't match the populate criteria
    const validCommissions = pendingCommissions.filter(
      (comm) => comm.order !== null,
    );

    const processedOrders = new Set<string>();
    const PlatformWallet = (await import("../models/PlatformWallet")).default;
    let platformWallet = await PlatformWallet.findOne().session(
      session || null,
    );

    for (const comm of validCommissions) {
      if (remainingAmount <= 0.01) break; // Use small epsilon

      const order = comm.order as any;

      // Calculate how much this order contributes to the admin payout
      const deliveryComm = await Commission.findOne({
        order: order._id,
        type: "DELIVERY_BOY",
      }).session(session || null);

      if (!deliveryComm) continue;

      // Amount delivery boy owes for this order = Total Amount (since commission is credited to wallet)
      const orderAdminPayoutPart = Math.round(order.total * 100) / 100;

      // We process the commission if the amount paid covers this order's part (with small epsilon)
      if (remainingAmount >= orderAdminPayoutPart - 0.01) {
        comm.status = "Paid";
        comm.paidAt = new Date();
        await comm.save({ session });

        // Credit Seller Wallet
        const netEarning =
          Math.round(sellerNetOf(comm) * 100) / 100;
        if (comm.seller) {
          await creditWallet(
            comm.seller.toString(),
            "SELLER",
            netEarning,
            `Sale proceeds for COD order ${order.orderNumber} (Delivery boy payout confirmed)`,
            order._id.toString(),
            comm._id.toString(),
            session,
          );

          // Update platform wallet counters for this specifically processed order
          if (platformWallet) {
            // How much admin actually earned from this order (Commission + platform fee + admin shipping)
            const { calculateCODOrderBreakdown } =
              await import("./commissionService");
            const breakdown = await calculateCODOrderBreakdown(
              order._id.toString(),
            );

            platformWallet.totalAdminEarning += breakdown.totalAdminEarning;
            platformWallet.sellerPendingPayouts = Math.max(
              0,
              platformWallet.sellerPendingPayouts + netEarning,
            );
          }
        }

        remainingAmount -= orderAdminPayoutPart;
        processedOrders.add(order.orderNumber);
      }
    }

    if (platformWallet) {
      await platformWallet.save({ session });
    }

    console.log(
      `[COD Payout] Processed ${processedOrders.size} orders for delivery boy ${deliveryBoyId}. Remaining payment: ${remainingAmount}`,
    );

    return {
      success: true,
      processedCount: processedOrders.size,
      remainingAmount: Math.max(0, remainingAmount),
    };
  } catch (error) {
    console.error("Error processing pending COD payouts:", error);
    throw error;
  }
};

/**
 * Get commission summary for a user
 */
export const getCommissionSummary = async (
  userId: string,
  userType: "SELLER" | "DELIVERY_BOY",
) => {
  try {
    const query =
      userType === "SELLER" ? { seller: userId } : { deliveryBoy: userId };

    const commissions = await Commission.find(query).sort({ createdAt: -1 });

    const summary = {
      total: 0,
      paid: 0,
      // "pending" = every commission not yet Paid — includes both commissions still
      // awaiting seller action (e.g. COD not yet reconciled by admin, status "Pending")
      // and commissions held in escrow pending the return window ("OnHold"). Previously
      // this only counted "Pending" and silently dropped "OnHold" amounts, so sellers
      // never saw the money that was genuinely on its way (their "next settlement").
      pending: 0,
      onHold: 0,
      /** Earliest date an OnHold commission is due to release, if any. */
      nextSettlementDate: null as Date | null,
      count: commissions.length,
      commissions: commissions.map((c) => ({
        id: c._id,
        orderId: c.order,
        amount: c.commissionAmount,
        rate: c.commissionRate,
        orderAmount: c.orderAmount,
        status: c.status,
        onHoldUntil: c.onHoldUntil,
        paidAt: c.paidAt,
        createdAt: c.createdAt,
      })),
    };

    let earliestOnHoldUntil: Date | null = null;

    commissions.forEach((c) => {
      // For Sellers, earning is Order Amount - Commission Amount
      // For Delivery Boys, earning is the Commission Amount itself
      const earningAmount =
        userType === "SELLER"
          ? sellerNetOf(c)
          : c.commissionAmount;

      summary.total += earningAmount;
      if (c.status === "Paid") {
        summary.paid += earningAmount;
      } else if (c.status === "Pending") {
        summary.pending += earningAmount;
      } else if (c.status === "OnHold") {
        summary.onHold += earningAmount;
        summary.pending += earningAmount;
        if (c.onHoldUntil && (!earliestOnHoldUntil || c.onHoldUntil < earliestOnHoldUntil)) {
          earliestOnHoldUntil = c.onHoldUntil;
        }
      }
    });

    summary.nextSettlementDate = earliestOnHoldUntil;

    return {
      success: true,
      data: summary,
    };
  } catch (error: any) {
    console.error("Error getting commission summary:", error);
    return {
      success: false,
      message: error.message || "Failed to get commission summary",
    };
  }
};

/**
 * Reverse commissions for a cancelled/returned order
 */
export const reverseCommissions = async (orderId: string) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const commissions = await Commission.find({ order: orderId }).session(
      session,
    );

    if (commissions.length === 0) {
      // No commissions to reverse
      return {
        success: true,
        message: "No commissions to reverse",
      };
    }

    for (const commission of commissions) {
      // Only reverse if status is Paid
      if (commission.status === "Paid") {
        commission.status = "Cancelled";
        await commission.save({ session });

        // Debit from wallet
        const userId =
          commission.type === "SELLER"
            ? commission.seller
            : commission.deliveryBoy;
        const userType = commission.type;

        if (userId) {
          const { debitWallet } = await import("./walletManagementService");
          await debitWallet(
            userId.toString(),
            userType,
            commission.commissionAmount,
            `Commission reversal for cancelled order`,
            orderId,
            session,
          );
        }
      }
    }

    await session.commitTransaction();

    return {
      success: true,
      message: "Commissions reversed successfully",
    };
  } catch (error: any) {
    await session.abortTransaction();
    console.error("Error reversing commissions:", error);
    return {
      success: false,
      message: error.message || "Failed to reverse commissions",
    };
  } finally {
    session.endSession();
  }
};

/**
 * COD Order Breakdown Interface
 */
export interface ICODOrderBreakdown {
  orderId: string;
  orderNumber: string;

  // Product breakdown
  productCost: number; // Subtotal of all products
  adminProductCommission: number; // Admin's commission on products
  sellerEarnings: Map<string, number>; // Seller ID -> their earning (product cost - admin commission)

  // Fees
  platformFee: number;

  // Delivery breakdown
  totalDeliveryCharge: number;
  deliveryBoyCommission: number; // Delivery boy's earning from delivery
  adminDeliveryCommission: number; // Admin's portion of delivery charge

  // Totals
  totalAdminEarning: number; // adminProductCommission + platformFee + adminDeliveryCommission
  totalOrderAmount: number; // Grand total customer pays
  amountDeliveryBoyOwesAdmin: number; // Total - deliveryBoyCommission

  // Metadata
  deliveryBoyId?: string;
  deliveryDistanceKm?: number;
  isSelfAssign?: boolean; // true = delivery charge goes to seller(s), no delivery boy
}

/**
 * Calculate complete COD order breakdown
 * This function calculates how money flows for a COD order:
 * - Product commission (admin vs seller)
 * - Platform fee (goes to admin)
 * - Delivery charge split (delivery boy commission vs admin commission)
 */
export const calculateCODOrderBreakdown = async (
  orderId: string,
): Promise<ICODOrderBreakdown> => {
  try {
    const order = await Order.findById(orderId).populate("items");
    if (!order) {
      throw new Error("Order not found");
    }

    if (order.paymentMethod !== "COD") {
      throw new Error("This function is only for COD orders");
    }

    // Seller delivered it themselves: no delivery partner on the order.
    const isSelfAssign = !order.deliveryBoy;
    const breakdown: ICODOrderBreakdown = {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      productCost: order.subtotal,
      adminProductCommission: 0,
      sellerEarnings: new Map<string, number>(),
      platformFee: order.platformFee || 0,
      totalDeliveryCharge: order.shipping || 0,
      deliveryBoyCommission: 0,
      adminDeliveryCommission: 0,
      totalAdminEarning: 0,
      totalOrderAmount: order.total,
      amountDeliveryBoyOwesAdmin: 0,
      deliveryBoyId: order.deliveryBoy?.toString(),
      deliveryDistanceKm: order.deliveryDistanceKm,
      isSelfAssign,
    };

    // 1. Calculate Product Commissions (Admin vs Seller)
    for (const itemId of order.items) {
      const item = await OrderItem.findById(itemId);
      if (!item) continue;

      const product = await Product.findById(item.product);
      if (!product) continue;

      const commissionRate =
        item.commissionRate ||
        (await getOrderItemCommissionRate(
          item.product.toString(),
          item.seller.toString(),
        ));

      // Calculate commission and seller earning for this item
      const itemCommission = (item.total * commissionRate) / 100;
      const itemSellerEarning = item.total - itemCommission;

      breakdown.adminProductCommission += itemCommission;

      // Aggregate seller earnings
      const sellerId = item.seller.toString();
      const currentEarning = breakdown.sellerEarnings.get(sellerId) || 0;
      breakdown.sellerEarnings.set(
        sellerId,
        currentEarning + itemSellerEarning,
      );
    }

    // 2. Calculate Delivery Commission Split
    if (!order.deliveryBoy) {
      // Self Delivery without rider: delivery charge to seller, no delivery boy
      breakdown.deliveryBoyCommission = 0;
      breakdown.adminDeliveryCommission = 0;
      breakdown.amountDeliveryBoyOwesAdmin = 0;
      // totalAdminEarning computed below (no delivery share for admin)
    } else if (order.deliveryBoy) {
      const settings = await AppSettings.getSettings();

      // Check if distance-based delivery is enabled
      if (
        settings?.deliveryConfig?.isDistanceBased &&
        settings.deliveryConfig.deliveryBoyKmRate &&
        order.deliveryDistanceKm &&
        order.deliveryDistanceKm > 0
      ) {
        // Distance-based calculation
        const deliveryBoyKmRate = settings.deliveryConfig.deliveryBoyKmRate;
        breakdown.deliveryBoyCommission =
          order.deliveryDistanceKm * deliveryBoyKmRate;

        // Admin gets the rest of the delivery charge (possibly negative if they pay extra)
        breakdown.adminDeliveryCommission =
          breakdown.totalDeliveryCharge - breakdown.deliveryBoyCommission;
      } else {
        // Fallback: If no distance-based config, use percentage of order subtotal (matches prepaid logic)
        // Get delivery boy commission rate (default 5%)
        const deliveryBoy = await Delivery.findById(order.deliveryBoy);
        const deliveryBoyRate = deliveryBoy?.commissionRate || 5;

        // Use subtotal instead of shipping charge to avoid zero commission on free delivery.
        // This ensures the delivery boy always gets paid even if shipping is free.
        breakdown.deliveryBoyCommission =
          (order.subtotal * deliveryBoyRate) / 100;

        // Use subtotal based delivery boy pay, but admin still keeps the full delivery charge 
        // We will subtract the DB commission from total admin earning later
        breakdown.adminDeliveryCommission = breakdown.totalDeliveryCharge;
      }
    } else {
      // No delivery boy assigned (and not Self), all delivery charge goes to admin
      breakdown.adminDeliveryCommission = breakdown.totalDeliveryCharge;
    }

    // 3. Calculate Total Admin Net Earning (Product Commission + Platform Fee + Shipping - Delivery Partner Share)
    const deliveryPartnerShare = (isSelfAssign || !order.deliveryBoy) ? 0 : breakdown.deliveryBoyCommission;
    const customerShipping = isSelfAssign ? 0 : breakdown.totalDeliveryCharge;
    breakdown.totalAdminEarning = Math.round(
      (breakdown.adminProductCommission + breakdown.platformFee + customerShipping - deliveryPartnerShare) * 100
    ) / 100;

    // 4. Amount Delivery Boy Owes Admin (only when delivery boy assigned)
    breakdown.amountDeliveryBoyOwesAdmin = order.deliveryBoy ? breakdown.totalOrderAmount : 0;

    console.log(`[COD Breakdown] Order ${order.orderNumber}:`, {
      productCost: breakdown.productCost,
      adminProductCommission: breakdown.adminProductCommission,
      platformFee: breakdown.platformFee,
      deliveryCharge: breakdown.totalDeliveryCharge,
      deliveryBoyCommission: breakdown.deliveryBoyCommission,
      adminDeliveryCommission: breakdown.adminDeliveryCommission,
      totalAdminEarning: breakdown.totalAdminEarning,
      amountDeliveryBoyOwes: breakdown.amountDeliveryBoyOwesAdmin,
    });

    return breakdown;
  } catch (error: any) {
    console.error("Error calculating COD order breakdown:", error);
    throw error;
  }
};

/**
 * Unified earning breakdown for any order (COD or Online).
 * For COD returns same as calculateCODOrderBreakdown.
 * For Online computes: product commission, platform fee, seller earnings, delivery split (Self → seller gets delivery; else delivery boy share).
 */
export const getOrderEarningBreakdown = async (
  orderId: string,
): Promise<ICODOrderBreakdown> => {
  const order = await Order.findById(orderId).populate("items");
  if (!order) {
    throw new Error("Order not found");
  }

  if (order.paymentMethod === "COD") {
    return calculateCODOrderBreakdown(orderId);
  }

  // Online / Prepaid: compute same-shaped breakdown
  // Seller delivered it themselves: no delivery partner on a Quick order.
  const isSelfAssign = !order.deliveryBoy && (order as any).channel !== "ECommerce";
  const breakdown: ICODOrderBreakdown = {
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    productCost: order.subtotal,
    adminProductCommission: 0,
    sellerEarnings: new Map<string, number>(),
    platformFee: order.platformFee || 0,
    totalDeliveryCharge: order.shipping || 0,
    deliveryBoyCommission: 0,
    adminDeliveryCommission: 0,
    totalAdminEarning: 0,
    totalOrderAmount: order.total,
    amountDeliveryBoyOwesAdmin: 0,
    deliveryBoyId: order.deliveryBoy?.toString(),
    deliveryDistanceKm: order.deliveryDistanceKm,
    isSelfAssign,
  };

  const itemRefs = Array.isArray(order.items) ? order.items : [];
  for (const itemRef of itemRefs) {
    const item =
      itemRef &&
      typeof itemRef === "object" &&
      (itemRef as any).total != null
        ? (itemRef as any)
        : await OrderItem.findById((itemRef as any)?._id ?? itemRef);
    if (!item) continue;

    const commissionRate =
      item.commissionRate ||
      (await getOrderItemCommissionRate(
        item.product?.toString?.() ?? item.product,
        item.seller?.toString?.() ?? item.seller,
      ));
    const itemCommission = (item.total * commissionRate) / 100;
    const itemSellerEarning = item.total - itemCommission - (item.shippingCharge || 0);

    breakdown.adminProductCommission += itemCommission;
    const sellerId = (item.seller?.toString?.() ?? item.seller).toString();
    const current = breakdown.sellerEarnings.get(sellerId) || 0;
    breakdown.sellerEarnings.set(sellerId, current + itemSellerEarning);
  }

  if (isSelfAssign) {
    breakdown.deliveryBoyCommission = 0;
    breakdown.adminDeliveryCommission = 0;
    const totalSellerEarning = Array.from(breakdown.sellerEarnings.values()).reduce((a, b) => a + b, 0);
    const shippingTotal = breakdown.totalDeliveryCharge || 0;
    if (totalSellerEarning > 0 && shippingTotal > 0) {
      for (const [sid, amt] of breakdown.sellerEarnings.entries()) {
        const proportion = amt / totalSellerEarning;
        const shippingShare = Math.round(shippingTotal * proportion * 100) / 100;
        breakdown.sellerEarnings.set(sid, amt + shippingShare);
      }
    }
  } else if (order.deliveryBoy) {
    const settings = await AppSettings.getSettings();
    if (
      settings?.deliveryConfig?.isDistanceBased &&
      settings.deliveryConfig.deliveryBoyKmRate &&
      order.deliveryDistanceKm &&
      order.deliveryDistanceKm > 0
    ) {
      const rate = settings.deliveryConfig.deliveryBoyKmRate;
      breakdown.deliveryBoyCommission = order.deliveryDistanceKm * rate;
      breakdown.adminDeliveryCommission =
        breakdown.totalDeliveryCharge - breakdown.deliveryBoyCommission;
    } else {
      const deliveryBoy = await Delivery.findById(order.deliveryBoy);
      const rate = deliveryBoy?.commissionRate ?? 5;
      breakdown.deliveryBoyCommission = (order.subtotal * rate) / 100;
      breakdown.adminDeliveryCommission = breakdown.totalDeliveryCharge;
    }
  } else {
    breakdown.adminDeliveryCommission = breakdown.totalDeliveryCharge;
  }

  const deliveryPartnerShare = (isSelfAssign || !order.deliveryBoy) ? 0 : breakdown.deliveryBoyCommission;
  const customerShipping = isSelfAssign ? 0 : breakdown.totalDeliveryCharge;
  breakdown.totalAdminEarning = Math.round(
    (breakdown.adminProductCommission + breakdown.platformFee + customerShipping - deliveryPartnerShare) * 100
  ) / 100;

  return breakdown;
};

/**
 * Process COD Order Delivery when seller self-delivers (Self Assign).
 * Credits sellers with net + proportional delivery charge; no delivery boy involved.
 */
export const processCODOrderDeliverySelf = async (
  orderId: string,
): Promise<void> => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const order = await Order.findById(orderId).populate("items").session(session);
    if (!order) throw new Error("Order not found");
    if (order.paymentMethod !== "COD") throw new Error("This function is only for COD orders");
    // Delivered by the seller: no delivery partner on the order.
    if (order.deliveryBoy) throw new Error("This function is only for orders the seller delivered themselves");

    const breakdown = await calculateCODOrderBreakdown(orderId);
    const shippingTotal = breakdown.totalDeliveryCharge || 0;
    const sellerEarningsArray = Array.from(breakdown.sellerEarnings.entries());
    const totalSellerEarning = sellerEarningsArray.reduce((s, [, amt]) => s + amt, 0);
    const proportionDenom = totalSellerEarning > 0 ? totalSellerEarning : 1;

    // The seller delivered it and collected the customer's cash (product price, delivery
    // charge and platform fee). So nothing is paid out: the seller keeps their earning and the
    // delivery charge from that cash, and the platform's share — commission plus platform
    // fee — is debited from their wallet.
    const platformFee = breakdown.platformFee || 0;
    for (const [sellerId, netEarning] of sellerEarningsArray) {
      const proportion = netEarning / proportionDenom;
      let sellerCommission = 0;

      const orderItems = await OrderItem.find({ order: orderId, seller: sellerId }).session(session);
      for (const item of orderItems) {
        const commRate =
          item.commissionRate ||
          (await getOrderItemCommissionRate(item.product.toString(), item.seller.toString()));
        const itemCommission = (item.total * commRate) / 100;
        sellerCommission += itemCommission;
        // Commission records made when the order was paid/placed are settled, not duplicated.
        const existing = await Commission.findOneAndUpdate(
          { order: orderId, orderItem: item._id, type: "SELLER" },
          { $set: { status: "Paid", paidAt: new Date() } },
          { session },
        );
        if (existing) continue;
        await Commission.create(
          [
            {
              order: orderId,
              orderItem: item._id,
              seller: sellerId,
              type: "SELLER",
              orderAmount: item.total,
              commissionRate: commRate,
              commissionAmount: itemCommission,
              status: "Paid",
              paidAt: new Date(),
            },
          ],
          { session },
        );
      }

      await chargeWalletDue(
        "SELLER",
        sellerId,
        sellerCommission + platformFee * proportion,
        `Commission + platform fee for COD order ${order.orderNumber} (you delivered it and collected the cash)`,
        `PLATFORMDUE-${orderId}-${sellerId}`,
        "PLATFORM_FEE_DEBIT",
        orderId,
        session,
      );
    }

    await session.commitTransaction();
    console.log(`[COD Self Delivery] Order ${order.orderNumber}: seller kept the cash; commission + platform fee debited from their wallet.`);
  } catch (error: any) {
    await session.abortTransaction();
    console.error("Error in processCODOrderDeliverySelf:", error);
    throw error;
  } finally {
    session.endSession();
  }
};

/**
 * Process COD Order Delivery
 * Called when a COD order is marked as delivered (with delivery boy)
 * Updates delivery boy wallet, platform wallet, and creates commission records
 */
export const processCODOrderDelivery = async (
  orderId: string,
  session?: mongoose.ClientSession,
): Promise<void> => {
  const useExternalSession = !!session;
  if (!session) {
    session = await mongoose.startSession();
    session.startTransaction();
  }

  try {
    const order = await Order.findById(orderId).session(session);
    if (!order) {
      throw new Error("Order not found");
    }

    if (order.paymentMethod !== "COD") {
      throw new Error("This function is only for COD orders");
    }

    if (!order.deliveryBoy) {
      throw new Error("Use processCODOrderDeliverySelf for Self Delivery COD orders without assigned delivery boy");
    }

    // Calculate complete breakdown
    const breakdown = await calculateCODOrderBreakdown(orderId);

    // Import PlatformWallet
    const PlatformWallet = (await import("../models/PlatformWallet")).default;

    // Check if already processed to avoid double-counting
    const existingTx = await WalletTransaction.findOne({
      userId: order.deliveryBoy.toString(),
      relatedOrder: orderId,
      description: { $regex: /Delivery earning for COD order/i },
    }).session(session);

    if (existingTx) {
      console.log(
        `[COD Delivery] Order ${order.orderNumber} already processed. Skipping all financial updates.`,
      );
    } else {
      // 1. Update Delivery Boy Wallet
      const deliveryBoy = await Delivery.findById(order.deliveryBoy).session(
        session,
      );
      if (!deliveryBoy) {
        throw new Error("Delivery boy not found");
      }

      // Delivery boy owes admin the rest. Use safety addition to prevent NaN
      const currentPayout = deliveryBoy.pendingAdminPayout || 0;
      deliveryBoy.pendingAdminPayout =
        currentPayout + breakdown.amountDeliveryBoyOwesAdmin;

      // Track cash collected
      const currentCash = deliveryBoy.cashCollected || 0;
      deliveryBoy.cashCollected = currentCash + breakdown.totalOrderAmount;

      await deliveryBoy.save({ session });

      // Create wallet transaction for delivery boy commission
      await creditWallet(
        order.deliveryBoy.toString(),
        "DELIVERY_BOY",
        breakdown.deliveryBoyCommission,
        `Delivery earning for COD order ${order.orderNumber}`,
        orderId,
        undefined,
        session,
      );

      // 2. Update Platform Wallet
      const platformWallet = await PlatformWallet.findOne().session(session);

      if (!platformWallet) {
        // Create new platform wallet if it doesn't exist
        await PlatformWallet.create(
          [
            {
              totalPlatformEarning: 0,
              currentPlatformBalance: 0,
              totalAdminEarning: 0,
              pendingFromDeliveryBoy: breakdown.amountDeliveryBoyOwesAdmin,
              sellerPendingPayouts: 0,
              deliveryBoyPendingPayouts: breakdown.deliveryBoyCommission,
            },
          ],
          { session },
        );
      } else {
        // Update existing platform wallet
        platformWallet.pendingFromDeliveryBoy +=
          breakdown.amountDeliveryBoyOwesAdmin;
        platformWallet.deliveryBoyPendingPayouts +=
          breakdown.deliveryBoyCommission;
        await platformWallet.save({ session });
      }

      // 3. Create Commission Records (marked as Pending for sellers, Paid for delivery boy)

      // Create delivery boy commission record
      const deliveryCommission = new Commission({
        order: orderId,
        deliveryBoy: order.deliveryBoy,
        type: "DELIVERY_BOY",
        orderAmount:
          breakdown.deliveryDistanceKm || breakdown.totalDeliveryCharge,
        commissionRate: breakdown.deliveryDistanceKm && breakdown.deliveryDistanceKm > 0
          ? breakdown.deliveryBoyCommission / breakdown.deliveryDistanceKm
          : (breakdown.totalDeliveryCharge && breakdown.totalDeliveryCharge > 0
              ? (breakdown.deliveryBoyCommission / breakdown.totalDeliveryCharge) * 100
              : 5),
        commissionAmount: breakdown.deliveryBoyCommission,
        status: "Paid", // Delivery boy gets paid immediately
        paidAt: new Date(),
      });
      await deliveryCommission.save({ session });

      // Create seller commission records (marked as Pending - will be paid when delivery boy pays admin)
      const sellerEarningsArray = Array.from(
        breakdown.sellerEarnings.entries(),
      );
      for (const [sellerId] of sellerEarningsArray) {
        // Find order items for this seller to get commission details
        const orderItems = await OrderItem.find({
          order: orderId,
          seller: sellerId,
        }).session(session);

        for (const item of orderItems) {
          const commRate =
            item.commissionRate ||
            (await getOrderItemCommissionRate(
              item.product.toString(),
              item.seller.toString(),
            ));
          const itemCommission = (item.total * commRate) / 100;

          const sellerCommission = new Commission({
            order: orderId,
            orderItem: item._id,
            seller: sellerId,
            type: "SELLER",
            orderAmount: item.total,
            commissionRate: commRate,
            commissionAmount: itemCommission,
            status: "Pending", // Seller will be paid when delivery boy pays admin
            paidAt: null,
          });
          await sellerCommission.save({ session });
        }
      }

      console.log(`[COD Delivery] Order ${order.orderNumber} fully processed.`);

      // 4. Create a Pending Cash Collection record for Admin to track
      const { default: CashCollection } = await import("../models/CashCollection");
      await CashCollection.create([
        {
          deliveryBoy: order.deliveryBoy,
          order: orderId,
          amount: breakdown.totalOrderAmount,
          remark: `Auto-generated from delivered COD order ${order.orderNumber}`,
          status: "Pending"
        }
      ], { session });

      console.log(`[COD Delivery] Pending Cash Collection record created for order ${order.orderNumber}`);
    }

    if (!useExternalSession) {
      await session.commitTransaction();
    }
  } catch (error: any) {
    if (!useExternalSession) {
      await session.abortTransaction();
    }
    console.error("Error processing COD order delivery:", error);
    throw error;
  } finally {
    if (!useExternalSession) {
      session.endSession();
    }
  }
};

/**
 * Automatically releases expired seller escrow earnings (OnHold -> Paid & Available Wallet balance)
 *
 * @param respectApprovalMode When true (default), this is a no-op if the admin has
 *   set AppSettings.settlementApprovalMode to "manual" — expired holds then wait for
 *   an admin to explicitly approve release via the admin settlement endpoint, which
 *   calls this function with respectApprovalMode=false.
 */
export const releaseExpiredEscrow = async (
  respectApprovalMode: boolean = true
): Promise<{ success: boolean; releasedCount: number }> => {
  if (respectApprovalMode) {
    const settings = await AppSettings.findOne().select("settlementApprovalMode").lean();
    if (settings?.settlementApprovalMode === "manual") {
      return { success: true, releasedCount: 0 };
    }
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const expiredCommissions = await Commission.find({
      status: "OnHold",
      onHoldUntil: { $lte: new Date() },
    }).session(session);

    let releasedCount = 0;

    for (const comm of expiredCommissions) {
      if (comm.type === "SELLER" && comm.seller) {
        const netAmount = sellerNetOf(comm);
        const sellerId = comm.seller.toString();

        // A negative earning (courier charge above the sale) was never held: it was taken
        // from the wallet at delivery, so there is nothing to release.
        if (netAmount > 0) {
          // Take it off hold here; creditWallet adds it to the available balance
          // (incrementing balance here too would credit the seller twice).
          await Seller.findByIdAndUpdate(
            sellerId,
            { $inc: { onHoldBalance: -netAmount } },
            { session }
          );

          await creditWallet(
            sellerId,
            "SELLER",
            netAmount,
            `Released held sale proceeds after return window expired (Order ${comm.order})`,
            comm.order.toString(),
            comm._id.toString(),
            session,
            `ESCROW-${comm._id}`
          );
        }

        comm.status = "Paid";
        comm.paidAt = new Date();
        await comm.save({ session });
        releasedCount++;
      }
    }

    await session.commitTransaction();
    return { success: true, releasedCount };
  } catch (error: any) {
    await session.abortTransaction();
    console.error("Error releasing expired escrow:", error);
    return { success: false, releasedCount: 0 };
  } finally {
    session.endSession();
  }
};
