/**
 * seller/returnController.ts
 *
 * Seller return management with:
 * - AUTHORIZATION: Seller can only view/act on returns for THEIR order items
 * - STATE MACHINE: Seller can only transition Pending→Approved/Rejected and confirm Handed To Seller→Completed
 * - SETTLEMENT: Financial settlement triggered ONLY on seller's confirmSellerReceipt (→ Completed)
 */

import { Request, Response } from "express";
import { asyncHandler } from "../../../utils/asyncHandler";
import Return from "../../../models/Return";
import OrderItem from "../../../models/OrderItem";
import Order from "../../../models/Order";


/**
 * Helper: verify the return's orderItem belongs to the authenticated seller.
 * Returns the orderItem if valid, throws a 403 error if not.
 */
async function assertReturnBelongsToSeller(
  returnId: string,
  sellerId: string
): Promise<any> {
  const returnReq = await Return.findById(returnId).populate("orderItem");
  if (!returnReq) {
    throw Object.assign(new Error("Return request not found"), { statusCode: 404 });
  }

  const orderItem = returnReq.orderItem as any;
  if (!orderItem || orderItem.seller?.toString() !== sellerId) {
    throw Object.assign(
      new Error("You are not authorized to manage this return. It does not belong to your store."),
      { statusCode: 403 }
    );
  }

  return { returnReq, orderItem };
}

/**
 * GET /returns
 * Seller's return requests — filtered to ONLY their own order items.
 */
export const getReturnRequests = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user?.userId;
    const { status, requestType, page = 1, limit = 10 } = req.query;

    // Find this seller's OrderItem IDs
    const sellerOrderItems = await OrderItem.find({ seller: sellerId }).select("_id");
    const sellerOrderItemIds = sellerOrderItems.map((item) => item._id);

    const query: any = { orderItem: { $in: sellerOrderItemIds } };
    if (status && status !== "All Status") {
      query.status = status;
    }
    if (requestType && requestType !== "All Types") {
      query.requestType = requestType;
    }

    const returns = await Return.find(query)
      .populate({ path: "orderItem", select: "productName productImage quantity unitPrice total sku" })
      .populate({ path: "order", select: "orderNumber customerName" })
      .populate("customer", "name email mobile")
      .sort({ createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit));

    const total = await Return.countDocuments(query);

    // The seller reads this code to the rider who brings the item back.
    const { ensureHandoverOtp } = await import("../../../services/returnHandoverService");
    const handoverCodes = new Map<string, string | undefined>();
    await Promise.all(
      returns
        .filter((r) => ["Picked Up", "In Transit"].includes(r.status))
        .map(async (r) => handoverCodes.set(String(r._id), await ensureHandoverOtp(String(r._id)))),
    );

    const formattedReturns = returns.map((ret) => {
      const item = ret.orderItem as any;
      const order = ret.order as any;
      const price = Number(item?.unitPrice || 0);
      const quantity = Number(ret.quantity || item?.quantity || 1);
      const totalAmount = Number(item?.total || price * quantity || 0);

      return {
        id: ret._id,
        orderItemId: item?._id?.toString() || ret._id?.toString(),
        product: item?.productName || "Unknown Product",
        productName: item?.productName || "Unknown Product",
        variant: item?.sku || "Standard",
        requestType: ret.requestType || "RETURN",
        requestedVariation: ret.requestedVariation,
        // The customer's photos, video, reason and condition are reviewed by the Exnshop admin only.
        exchangeState: ret.exchangeState,
        qc: ret.qc,
        sellerProof: (ret as any).sellerProof,
        sellerIssue: (ret as any).sellerIssue,
        handoverOtp: handoverCodes.get(String(ret._id)),
        shiprocketReturn: (ret as any).shiprocketReturn?.awbCode
          ? { awbCode: (ret as any).shiprocketReturn.awbCode, courierName: (ret as any).shiprocketReturn.courierName, status: (ret as any).shiprocketReturn.status }
          : undefined,
        price,
        discPrice: price,
        quantity,
        total: totalAmount,
        customerName: order?.customerName || (ret.customer as any)?.name || "Unknown Customer",
        orderId: order?.orderNumber || "Unknown Order",
        amount: totalAmount,
        status: ret.status,
        date: ret.createdAt,
        returnReason: "Reviewed by Exnshop",
        image: item?.productImage,
        lifecycleStage: (() => {
          const stages: Record<string, number> = {
            Pending: 1, Approved: 2, "Pickup Pending": 3,
            "Delivery Partner Assigned": 4, "Picked Up": 5, "In Transit": 6,
            "Handed To Seller": 7, Completed: 8, Rejected: 0,
          };
          return stages[ret.status] || 1;
        })(),
      };
    });

    return res.status(200).json({
      success: true,
      data: formattedReturns,
      pagination: { total, page: Number(page), pages: Math.ceil(total / Number(limit)) },
    });
  }
);

/**
 * GET /returns/:id
 * Return detail — seller must own the item.
 */
export const getReturnRequestById = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const sellerId = (req as any).user?.userId;

    let returnReq: any;
    let orderItem: any;

    try {
      const result = await assertReturnBelongsToSeller(id, sellerId!);
      returnReq = result.returnReq;
      orderItem = result.orderItem;
    } catch (err: any) {
      return res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }

    const order = returnReq.order as any;
    const fullReturn = await Return.findById(id)
      .populate({ path: "orderItem", select: "productName productImage quantity unitPrice total sku" })
      .populate({ path: "order", select: "orderNumber customerName deliveryAddress paymentMethod" })
      .populate("customer", "name email mobile")
      .populate("deliveryBoy", "name mobile");

    if (!fullReturn) {
      return res.status(404).json({ success: false, message: "Return request not found" });
    }

    const item = fullReturn.orderItem as any;
    const orderDoc = fullReturn.order as any;

    const { getReturnLifecycleSummary } = await import("../../../services/returnLifecycleService");
    const lifecycle = getReturnLifecycleSummary(fullReturn.status as any);

    const formattedDetail = {
      id: fullReturn._id,
      orderId: orderDoc?.orderNumber,
      status: fullReturn.status,
      requestType: fullReturn.requestType || "RETURN",
      requestedVariation: (fullReturn as any).requestedVariation,
      // The customer's photos, video, reason and condition are reviewed by the Exnshop admin only.
      exchangeState: (fullReturn as any).exchangeState,
      qc: (fullReturn as any).qc,
      sellerProof: (fullReturn as any).sellerProof,
      sellerIssue: (fullReturn as any).sellerIssue,
      handoverOtp: ["Picked Up", "In Transit"].includes(fullReturn.status)
        ? await (await import("../../../services/returnHandoverService")).ensureHandoverOtp(String(fullReturn._id))
        : undefined,
      // E-commerce: courier reverse pickup; exchange: the replacement order
      shiprocketReturn: (fullReturn as any).shiprocketReturn,
      replacementOrderId: (fullReturn as any).replacementOrder,
      lifecycle,
      customerName: orderDoc?.customerName,
      customerEmail: (fullReturn.customer as any)?.email,
      customerPhone: (fullReturn.customer as any)?.mobile,
      shippingAddress: orderDoc?.deliveryAddress
        ? `${orderDoc.deliveryAddress.address}, ${orderDoc.deliveryAddress.city}, ${orderDoc.deliveryAddress.pincode}`
        : "N/A",
      paymentMethod: orderDoc?.paymentMethod,
      deliveryPartner: fullReturn.deliveryBoy
        ? {
            name: (fullReturn.deliveryBoy as any)?.name,
            mobile: (fullReturn.deliveryBoy as any)?.mobile,
          }
        : null,
      items: [
        {
          id: item?._id,
          name: item?.productName,
          sku: item?.sku || "N/A",
          price: item?.unitPrice || 0,
          quantity: fullReturn.quantity,
          total: (item?.unitPrice || 0) * fullReturn.quantity,
          image: item?.productImage,
        },
      ],
      subtotal: (item?.unitPrice || 0) * fullReturn.quantity,
      total: (item?.unitPrice || 0) * fullReturn.quantity,
      reason: "Reviewed by Exnshop",
      // Lifecycle timestamps
      approvedAt: fullReturn.approvedAt,
      pickedUpAt: fullReturn.pickedUpAt,
      inTransitAt: fullReturn.inTransitAt,
      handedToSellerAt: fullReturn.handedToSellerAt,
      completedAt: fullReturn.completedAt,
    };

    return res.status(200).json({ success: true, data: formattedDetail });
  }
);

/**
 * PATCH /returns/:id/status
 * Seller can ONLY approve or reject a Pending return/exchange.
 * Transitions enforced: Pending → Approved | Rejected
 * On Approved: status atomically becomes "Pickup Pending" (admin then assigns DP).
 *
 * NO financial settlement is triggered here.
 */
/**
 * PATCH /returns/:id/status
 * Sellers no longer accept or reject return / replacement requests: the Exnshop admin does.
 * (The seller still confirms receipt of the returned item.)
 */
export const updateReturnStatus = asyncHandler(async (_req: Request, res: Response) => {
  return res.status(403).json({
    success: false,
    message: "Return and replacement requests are accepted by the Exnshop admin. You will be notified when the item is on its way back to you.",
  });
});


/**
 * POST /returns/:id/confirm-receipt
 *
 * Seller confirms they physically received the returned item from the delivery partner.
 * This is the FINAL physical step that advances the lifecycle to "Completed" and
 * TRIGGERS FINANCIAL SETTLEMENT:
 *   - For RETURN: Customer receives refund, Seller earning reversed
 *   - For EXCHANGE: Zero refund, replacement dispatch fulfilled
 *
 * Transition: "Handed To Seller" → "Completed" → executeReturnRefundAndReversal()
 */
export const confirmSellerReceipt = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const sellerId = (req as any).user?.userId;

    // Authorization
    let returnReq: any;
    try {
      const result = await assertReturnBelongsToSeller(id, sellerId!);
      returnReq = result.returnReq;
    } catch (err: any) {
      return res.status(err.statusCode || 500).json({ success: false, message: err.message });
    }

    // Idempotency: if already Completed with settlement done, return success
    if (
      returnReq.status === "Completed" &&
      returnReq.financialSettlementStatus === "Completed"
    ) {
      return res.status(200).json({
        success: true,
        message: `${returnReq.requestType === "EXCHANGE" ? "Exchange" : "Return"} is already completed and settled (idempotent).`,
        data: returnReq,
      });
    }

    // State machine check: must be in "Handed To Seller"
    if (returnReq.status !== "Handed To Seller") {
      return res.status(400).json({
        success: false,
        message: `Cannot confirm receipt — request is in "${returnReq.status}" status. Delivery partner must first hand the item to you.`,
      });
    }

    // Quality check of what came back. An exchange needs it; a return may carry it.
    const isExchangeReq = returnReq.requestType === "EXCHANGE";
    const qcResult = req.body?.qcResult;
    const qcNote = typeof req.body?.qcNote === "string" ? req.body.qcNote.trim().slice(0, 500) : undefined;
    if (isExchangeReq && !["Passed", "Failed"].includes(qcResult)) {
      return res.status(400).json({
        success: false,
        message: "Check the item you received and record whether it passed or failed the quality check.",
      });
    }
    if (["Passed", "Failed"].includes(qcResult)) {
      if (qcResult === "Failed" && !qcNote) {
        return res.status(400).json({ success: false, message: "Describe what is wrong with the returned item." });
      }
      returnReq.qc = { result: qcResult, note: qcNote, at: new Date(), by: String(sellerId) };
      await returnReq.save();
    }
    // The seller's own photos / videos of what arrived, so the admin can be sure the product is right.
    const httpsList = (v: unknown, max: number): string[] =>
      Array.isArray(v) ? v.filter((u) => typeof u === "string" && /^https:\/\/\S+$/.test(u)).slice(0, max) : [];
    const proofImages = httpsList(req.body?.proofImages, 5);
    const proofVideos = httpsList(req.body?.proofVideos, 2);
    if (qcResult === "Failed" && proofImages.length + proofVideos.length === 0) {
      return res.status(400).json({ success: false, message: "Add a photo or video of the item as proof of the problem." });
    }
    if (proofImages.length || proofVideos.length) {
      returnReq.sellerProof = { images: proofImages, videos: proofVideos, at: new Date(), by: sellerId };
      await returnReq.save();
    }

    // Doorstep swap: the replacement already reached the customer, so a failed check can't hold it.
    // Record it, tell the admin, and let the exchange close normally.
    if (isExchangeReq && qcResult === "Failed" && returnReq.replacementOrder) {
      returnReq.flags = [...(returnReq.flags || []), "QC_FAILED_AFTER_SWAP"];
      await returnReq.save();
      try {
        const { sendBroadcastNotification } = await import("../../../services/notificationService");
        await sendBroadcastNotification("Admin", "Swapped item failed quality check", `The replacement was already delivered, but the seller reports the old item has a problem: ${qcNote}`, {
          type: "Warning",
          priority: "High",
          link: "/admin/returns",
        });
      } catch (notifErr) {
        console.error("Error notifying admin of failed swap QC:", notifErr);
      }
    } else if (isExchangeReq && qcResult === "Failed") {
      // The returned item doesn't match the claim: nothing is replaced until an admin decides.
      returnReq.exchangeState = "QCFailed";
      await returnReq.save();
      try {
        const { sendBroadcastNotification, sendNotification } = await import("../../../services/notificationService");
        await sendBroadcastNotification("Admin", "Exchange needs review", `The seller reported the returned item failed the quality check: ${qcNote}`, {
          type: "Warning",
          priority: "High",
          link: "/admin/returns",
        });
        await sendNotification("Customer", returnReq.customer.toString(), "Your exchange is under review", "The returned item is being checked by our team. We'll update you soon.", {
          type: "Info",
          priority: "Medium",
        });
      } catch (notifErr) {
        console.error("Error notifying about failed exchange QC:", notifErr);
      }
      return res.status(200).json({
        success: true,
        message: "Quality check recorded as failed. The exchange is held for admin review.",
        data: { return: returnReq },
      });
    }

    // *** TRIGGER FINANCIAL SETTLEMENT & COMPLETE RETURN ATOMICALLY ***
    // This is the ONLY place settlement is triggered in the return lifecycle.
    let settlementResult: any = null;
    try {
      const { triggerReturnFinancialSettlement } = await import(
        "../../../services/returnLifecycleService"
      );
      settlementResult = await triggerReturnFinancialSettlement(id, sellerId);

      if (!settlementResult.success) {
        return res.status(500).json({
          success: false,
          message: `Receipt confirmation failed: ${settlementResult.message}`,
        });
      }
    } catch (settleErr: any) {
      return res.status(500).json({
        success: false,
        message: `Receipt confirmation error: ${settleErr.message}`,
      });
    }

    const reqType = returnReq.requestType || "RETURN";

    // Exchange: send the replacement unit as a new ₹0 order.
    let replacementNote = "";
    if (reqType === "EXCHANGE") {
      const { createReplacementOrder } = await import("../../../services/replacementOrderService");
      const replacement = await createReplacementOrder(id, req.app.get("io"));
      if (replacement.success) {
        await Return.updateOne({ _id: id }, { $unset: { exchangeState: "" } });
      } else if (/out of stock/i.test(replacement.message || "")) {
        // No unit to send: the customer decides between a refund and waiting for stock.
        await Return.updateOne({ _id: id }, { $set: { exchangeState: "OutOfStock" } });
        try {
          const { sendNotification } = await import("../../../services/notificationService");
          await sendNotification(
            "Customer",
            returnReq.customer.toString(),
            "Your replacement is out of stock",
            "We received your item, but the replacement is out of stock. Open your order to choose a refund or wait for the seller to restock.",
            { type: "Warning", priority: "High" },
          );
        } catch (notifErr) {
          console.error("Error notifying customer about out-of-stock replacement:", notifErr);
        }
      }
      replacementNote = replacement.success
        ? ` Replacement order #${replacement.orderNumber} created — accept it to send the new unit.`
        : ` Replacement not created yet: ${replacement.message}`;
    }

    const finalReturn = await Return.findById(id)
      .populate("order", "orderNumber")
      .populate("customer", "name email");

    // Send customer notification that return/exchange is completed
    try {
      const { sendReturnStatusNotificationToCustomer } = await import("../../../services/notificationService");
      const order = await Order.findById(returnReq.order);
      const item = await OrderItem.findById(returnReq.orderItem);
      const productName = item?.productName || "Product";
      const orderNum = order?.orderNumber || "Order";
      const io = req.app.get("io");

      await sendReturnStatusNotificationToCustomer(
        returnReq.customer.toString(),
        orderNum,
        productName,
        "Completed",
        undefined,
        returnReq.order.toString(),
        io,
        reqType,
        returnReq._id.toString()
      );
    } catch (notifErr) {
      console.error("Error sending customer completion notification:", notifErr);
    }

    return res.status(200).json({
      success: true,
      message:
        reqType === "EXCHANGE"
          ? `Exchange: item received (no cash refund).${replacementNote}`
          : "Return completed. Financial settlement executed — customer refund issued.",
      data: {
        return: finalReturn,
        settlement: settlementResult?.data,
      },
    });

  }
);

/**
 * POST /returns/:id/replacement
 * Exchange whose replacement could not be created at receipt (usually out of
 * stock): try again once the seller has restocked.
 */
export const retryReplacementOrder = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user?.userId;
  let returnReq: any;
  try {
    returnReq = (await assertReturnBelongsToSeller(req.params.id, sellerId!)).returnReq;
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
  if (returnReq.requestType !== "EXCHANGE" || returnReq.status !== "Completed") {
    return res.status(400).json({ success: false, message: "A replacement is created only for a completed exchange." });
  }
  const { createReplacementOrder } = await import("../../../services/replacementOrderService");
  const result = await createReplacementOrder(req.params.id, req.app.get("io"));
  if (result.success) await Return.updateOne({ _id: req.params.id }, { $unset: { exchangeState: "" } });
  return res.status(result.success ? 200 : 400).json({
    success: result.success,
    message: result.success ? `Replacement order #${result.orderNumber} created.` : result.message,
    data: result,
  });
});

/**
 * POST /returns/:id/report-issue
 * The item was received (confirmed with the handover code) but it is defective, damaged or not the
 * product that was sold. The seller reports it to the Exnshop admin with a note and photos / videos.
 */
export const reportReturnIssue = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user?.userId;
  let returnReq: any;
  try {
    returnReq = (await assertReturnBelongsToSeller(req.params.id, sellerId!)).returnReq;
  } catch (err: any) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
  if (!["Handed To Seller", "Completed"].includes(returnReq.status)) {
    return res.status(400).json({ success: false, message: "You can report a problem once the item has been handed to you." });
  }
  const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
  if (!note) return res.status(400).json({ success: false, message: "Describe what is wrong with the item." });
  const httpsList = (v: unknown, max: number): string[] =>
    Array.isArray(v) ? v.filter((u) => typeof u === "string" && /^https:\/\/\S+$/.test(u)).slice(0, max) : [];
  const images = httpsList(req.body?.proofImages, 5);
  const videos = httpsList(req.body?.proofVideos, 2);
  if (images.length + videos.length === 0) {
    return res.status(400).json({ success: false, message: "Add a photo or video of the item as proof." });
  }
  if (returnReq.sellerIssue?.status === "Open") {
    return res.status(400).json({ success: false, message: "You have already reported a problem for this item. The admin is reviewing it." });
  }

  returnReq.sellerIssue = { note, images, videos, at: new Date(), by: sellerId, status: "Open" };
  returnReq.flags = Array.from(new Set([...(returnReq.flags || []), "SELLER_REPORTED_ISSUE"]));
  await returnReq.save();

  try {
    const { sendBroadcastNotification } = await import("../../../services/notificationService");
    await sendBroadcastNotification("Admin", "Seller reported a defective / wrong item", note, {
      type: "Warning",
      priority: "High",
      link: "/admin/returns",
    });
  } catch (notifErr) {
    console.error("Error notifying admin of the seller's report:", notifErr);
  }
  return res.status(200).json({ success: true, message: "Reported to the admin. They will review the photos and video.", data: { sellerIssue: returnReq.sellerIssue } });
});
