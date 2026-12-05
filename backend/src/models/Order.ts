import mongoose, { Document, Schema } from "mongoose";

export interface IOrder extends Document {
  // Order Info
  orderNumber: string;
  invoiceNumber?: string;
  orderDate: Date;
  timeSlot?: string;

  // Customer Info
  customer: mongoose.Types.ObjectId;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;

  // Delivery Info
  deliveryAddress: {
    address: string;
    city: string;
    state?: string;
    pincode: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
  };

  // Order Items
  items: mongoose.Types.ObjectId[]; // References to OrderItem

  // Pricing
  subtotal: number;
  tax: number;
  shipping: number;
  platformFee: number;
  discount: number;
  couponCode?: string;
  couponUsageCommitted?: boolean;
  total: number;
  grandTotal?: number; // Alias or computed total used in some controllers

  // Payment
  paymentMethod: string;
  paymentStatus: "Pending" | "Paid" | "Failed" | "Refunded";
  paymentId?: string;
  /** When admin received COD for this order (settled); null = pending pay to admin */
  codPaidToAdminAt?: Date;

  // Payment Allocation Breakdown
  walletAmountUsed?: number;
  onlineAmountPaid?: number;
  codAmountPending?: number;

  // Order Status
  status:
  | "Received"
  | "Accepted"
  | "Pending"
  | "Processed"
  | "Shipped"
  | "Picked up"
  | "On the way"
  | "Out for Delivery"
  | "Delivered"
  | "Cancelled"
  | "Rejected"
  | "Returned"
  | "RTO";

  // Delivery Assignment
  deliveryBoy?: mongoose.Types.ObjectId;
  deliveryBoyStatus?:
  | "Assigned"
  | "Picked Up"
  | "In Transit"
  | "Delivered"
  | "Failed";
  assignedAt?: Date;
  /** Riders who accepted this order and then cancelled; they are not rung again for it. */
  deliveryCancelledBy?: mongoose.Types.ObjectId[];

  // Tracking
  trackingNumber?: string;
  estimatedDeliveryDate?: Date;
  deliveredAt?: Date;

  // Delivery OTP
  deliveryOtp?: string;
  deliveryOtpExpiresAt?: Date;
  deliveryOtpAttempts?: number;
  deliveryOtpVerified?: boolean;
  invoiceEnabled?: boolean;
  deliveryDistanceKm?: number;

  // Seller Pickups (for multi-seller orders)
  sellerPickups?: Array<{
    seller: mongoose.Types.ObjectId;
    pickedUpAt?: Date;
    pickedUpBy?: mongoose.Types.ObjectId;
    latitude?: number;
    longitude?: number;
  }>;

  // Per-seller acceptance tracking for multi-seller orders
  sellerResponses?: Array<{
    seller: mongoose.Types.ObjectId;
    status: "Pending" | "Accepted" | "Rejected";
    respondedAt?: Date;
  }>;
  sellerConfirmationStatus?:
    | "Pending"
    | "Partial"
    | "Resolved"
    | "Rejected";
  deliveryAssignmentStatus?:
    | "NotStarted"
    | "Queued"
    | "Searching"
    | "Assigned"
    | "Failed"
    | "Cancelled";
  deliveryAssignmentTriggeredAt?: Date;
  deliveryAssignmentResolvedAt?: Date;
  acceptedSellerIds?: mongoose.Types.ObjectId[];
  rejectedSellerIds?: mongoose.Types.ObjectId[];
  fulfillableItems?: mongoose.Types.ObjectId[];

  // Notes
  adminNotes?: string;
  customerNotes?: string;
  /** Set on a replacement order created for an exchange; shown to the customer, seller and rider. */
  exchangeInfo?: {
    returnId: mongoose.Types.ObjectId;
    originalOrderId: mongoose.Types.ObjectId;
    originalOrderNumber?: string;
    /** Who bears the delivery charge for this exchange. */
    payer: "Customer" | "Seller";
    /** Delivery charge (₹). Customer-borne: collected on delivery; seller-borne: deducted from the seller. */
    deliveryCharge: number;
    /** The rider collects the old item when delivering this replacement. */
    collectOldItem: boolean;
    note: string;
  };
  deliveryInstructions?: string;
  specialRequests?: string;

  // Cancellation/Return
  cancellationReason?: string;
  cancelledAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;

  deliveryOption: "Instant" | "Standard";
  deliveryPreference?: "Self" | "Admin";
  tipAmount: number;
  giftPackaging: boolean;

  // Commerce channel this order was placed under
  channel: "Quick" | "ECommerce";

  /** Shared id linking two orders created from ONE checkout whose cart had
   *  both Quick and E-commerce items — absent for ordinary single-channel
   *  orders (the vast majority). */
  checkoutGroupId?: string;
  replacementFor?: mongoose.Types.ObjectId;

  // Shiprocket shipment tracking (ECommerce channel only)
  shiprocket?: {
    orderId?: string;
    shipmentId?: string;
    awbCode?: string;
    courierName?: string;
    trackingUrl?: string;
    status?: string;
    pickupScheduledAt?: Date;
    /** Courier sorting codes printed on the shipping label (when the courier provides them). */
    routingCode?: string;
    rtoRoutingCode?: string;
  };
  // One entry per seller: a Shiprocket shipment has a single pickup address,
  // so multi-seller orders ship as several shipments. `shiprocket` mirrors the first.
  shiprocketShipments?: Array<{
    seller?: mongoose.Types.ObjectId;
    channelOrderId?: string;
    pickupLocation?: string;
    orderId?: string;
    shipmentId?: string;
    awbCode?: string;
    courierName?: string;
    trackingUrl?: string;
    status?: string;
    routingCode?: string;
    rtoRoutingCode?: string;
    pickupScheduledAt?: Date;
    awbAssignedAt?: Date;
    /** Shiprocket courier booked for this parcel, and what Shiprocket charges for it (freight + COD fee). */
    courierId?: number;
    courierMode?: "Surface" | "Air";
    courierCharge?: number;
    /** "Self" =the seller booked their own courier (courierName + awbCode hold the courier and tracking number). */
    provider?: "Shiprocket" | "Self";
  }>;

  // RTO (Return To Origin — courier tried to deliver, customer refused or was
  // unreachable, parcel goes back to the seller without ever being accepted).
  // ECommerce/courier-shipped orders only — see RTOEvent for the queryable
  // per-seller record this snapshot summarizes.
  rtoDetails?: {
    markedAt: Date;
    markedBy?: mongoose.Types.ObjectId;
    markedByRole: "Delivery" | "Admin" | "System";
    reasonCode: string;
    reason?: string;
    courierName?: string;
    reverseShippingCost: number;
    resolutionStatus:
      | "Pending"
      | "InTransitBackToSeller"
      | "ReceivedBySeller"
      | "Lost"
      | "Disposed";
    resolvedAt?: Date;
  };

  createdAt: Date;
  updatedAt: Date;
}

const OrderSchema = new Schema<IOrder>(
  {
    // Order Info
    orderNumber: {
      type: String,
      required: [true, "Order number is required"],
      unique: true,
      trim: true,
    },
    invoiceNumber: {
      type: String,
      trim: true,
    },
    orderDate: {
      type: Date,
      default: Date.now,
    },
    timeSlot: {
      type: String,
      trim: true,
    },

    // Customer Info
    customer: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: [true, "Customer is required"],
    },
    customerName: {
      type: String,
      required: [true, "Customer name is required"],
      trim: true,
    },
    customerEmail: {
      type: String,
      required: false,
      trim: true,
    },
    customerPhone: {
      type: String,
      required: [true, "Customer phone is required"],
      trim: true,
    },

    // Delivery Info
    deliveryAddress: {
      address: {
        type: String,
        required: [true, "Delivery address is required"],
        trim: true,
      },
      city: {
        type: String,
        required: [true, "City is required"],
        trim: true,
      },
      state: {
        type: String,
        trim: true,
      },
      pincode: {
        type: String,
        required: [true, "Pincode is required"],
        trim: true,
      },
      landmark: {
        type: String,
        trim: true,
      },
      latitude: {
        type: Number,
      },
      longitude: {
        type: Number,
      },
    },

    // Order Items
    items: [
      {
        type: Schema.Types.ObjectId,
        ref: "OrderItem",
      },
    ],

    // Pricing
    subtotal: {
      type: Number,
      required: [true, "Subtotal is required"],
      min: [0, "Subtotal cannot be negative"],
    },
    tax: {
      type: Number,
      default: 0,
      min: [0, "Tax cannot be negative"],
    },
    shipping: {
      type: Number,
      default: 0,
      min: [0, "Shipping cannot be negative"],
    },
    platformFee: {
      type: Number,
      default: 0,
      min: [0, "Platform fee cannot be negative"],
    },
    discount: {
      type: Number,
      default: 0,
      min: [0, "Discount cannot be negative"],
    },
    couponCode: {
      type: String,
      trim: true,
    },
    couponUsageCommitted: {
      type: Boolean,
      default: false,
    },
    total: {
      type: Number,
      required: [true, "Total is required"],
      min: [0, "Total cannot be negative"],
    },
    grandTotal: {
      type: Number,
    },

    // Payment
    paymentMethod: {
      type: String,
      required: [true, "Payment method is required"],
      trim: true,
    },
    paymentStatus: {
      type: String,
      enum: ["Pending", "Paid", "Failed", "Refunded"],
      default: "Pending",
    },
    paymentId: {
      type: String,
      trim: true,
    },
    codPaidToAdminAt: {
      type: Date,
      default: null,
    },
    // Payment Allocation Breakdown
    walletAmountUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    onlineAmountPaid: {
      type: Number,
      default: 0,
      min: 0,
    },
    codAmountPending: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Order Status
    status: {
      type: String,
      enum: [
        "Received",
        "Accepted",
        "Pending",
        "Processed",
        "Shipped",
        "Picked up",
        "On the way",
        "Out for Delivery",
        "Delivered",
        "Cancelled",
        "Rejected",
        "Returned",
        "RTO",
      ],
      default: "Received",
    },

    // Delivery Assignment
    deliveryBoy: {
      type: Schema.Types.ObjectId,
      ref: "Delivery",
    },
    deliveryBoyStatus: {
      type: String,
      enum: ["Assigned", "Picked Up", "In Transit", "Delivered", "Failed"],
    },
    deliveryCancelledBy: { type: [Schema.Types.ObjectId], default: undefined },
    assignedAt: {
      type: Date,
    },

    // Tracking
    trackingNumber: {
      type: String,
      trim: true,
    },
    estimatedDeliveryDate: {
      type: Date,
    },
    deliveredAt: {
      type: Date,
    },

    // Delivery OTP
    deliveryOtp: {
      type: String,
      trim: true,
    },
    deliveryOtpExpiresAt: {
      type: Date,
    },
    deliveryOtpAttempts: {
      type: Number,
      default: 0,
    },
    deliveryOtpVerified: {
      type: Boolean,
      default: false,
    },
    invoiceEnabled: {
      type: Boolean,
      default: false,
    },
    deliveryDistanceKm: {
      type: Number,
    },

    // Seller Pickups (for multi-seller orders)
    sellerPickups: [
      {
        seller: {
          type: Schema.Types.ObjectId,
          ref: "Seller",
          required: true,
        },
        pickedUpAt: {
          type: Date,
        },
        pickedUpBy: {
          type: Schema.Types.ObjectId,
          ref: "Delivery",
        },
        latitude: {
          type: Number,
        },
        longitude: {
          type: Number,
        },
      },
    ],

    // Per-seller acceptance tracking for multi-seller orders
    sellerResponses: [
      {
        seller: {
          type: Schema.Types.ObjectId,
          ref: "Seller",
          required: true,
        },
        status: {
          type: String,
          enum: ["Pending", "Accepted", "Rejected"],
          default: "Pending",
        },
        respondedAt: {
          type: Date,
        },
      },
    ],
    sellerConfirmationStatus: {
      type: String,
      enum: ["Pending", "Partial", "Resolved", "Rejected"],
      default: "Pending",
    },
    deliveryAssignmentStatus: {
      type: String,
      enum: ["NotStarted", "Queued", "Searching", "Assigned", "Failed", "Cancelled"],
      default: "NotStarted",
    },
    deliveryAssignmentTriggeredAt: {
      type: Date,
    },
    deliveryAssignmentResolvedAt: {
      type: Date,
    },
    acceptedSellerIds: [
      {
        type: Schema.Types.ObjectId,
        ref: "Seller",
      },
    ],
    rejectedSellerIds: [
      {
        type: Schema.Types.ObjectId,
        ref: "Seller",
      },
    ],
    fulfillableItems: [
      {
        type: Schema.Types.ObjectId,
        ref: "OrderItem",
      },
    ],

    // Notes
    adminNotes: {
      type: String,
      trim: true,
    },
    exchangeInfo: {
      type: new Schema(
        {
          returnId: { type: Schema.Types.ObjectId, ref: "Return", required: true },
          originalOrderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
          originalOrderNumber: { type: String },
          payer: { type: String, enum: ["Customer", "Seller"], required: true },
          deliveryCharge: { type: Number, default: 0, min: 0 },
          collectOldItem: { type: Boolean, default: false },
          note: { type: String },
        },
        { _id: false }
      ),
      default: undefined,
    },
    customerNotes: {
      type: String,
      trim: true,
    },
    deliveryInstructions: {
      type: String,
      trim: true,
    },
    specialRequests: {
      type: String,
      trim: true,
    },

    // Cancellation/Return
    cancellationReason: {
      type: String,
      trim: true,
    },
    cancelledAt: {
      type: Date,
    },
    cancelledBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
    },
    deliveryOption: {
      type: String,
      enum: ["Instant", "Standard"],
      default: "Standard",
    },
    deliveryPreference: {
      type: String,
      enum: ["Self", "Admin"],
    },
    tipAmount: {
      type: Number,
      default: 0,
    },
    giftPackaging: {
      type: Boolean,
      default: false,
    },
    channel: {
      type: String,
      enum: ["Quick", "ECommerce"],
      default: "Quick",
    },
    checkoutGroupId: {
      type: String,
    },
    // Set on a ₹0 replacement order: the order whose item was exchanged.
    replacementFor: {
      type: Schema.Types.ObjectId,
      ref: "Order",
    },
    shiprocket: {
      orderId: { type: String, trim: true },
      shipmentId: { type: String, trim: true },
      awbCode: { type: String, trim: true },
      courierName: { type: String, trim: true },
      trackingUrl: { type: String, trim: true },
      status: { type: String, trim: true },
      pickupScheduledAt: { type: Date },
      routingCode: { type: String, trim: true },
      rtoRoutingCode: { type: String, trim: true },
    },
    shiprocketShipments: [
      {
        _id: false,
        seller: { type: Schema.Types.ObjectId, ref: "Seller" },
        channelOrderId: { type: String, trim: true },
        pickupLocation: { type: String, trim: true },
        orderId: { type: String, trim: true },
        shipmentId: { type: String, trim: true },
        awbCode: { type: String, trim: true },
        courierName: { type: String, trim: true },
        trackingUrl: { type: String, trim: true },
        status: { type: String, trim: true },
        routingCode: { type: String, trim: true },
        rtoRoutingCode: { type: String, trim: true },
        pickupScheduledAt: { type: Date },
        awbAssignedAt: { type: Date },
        courierId: { type: Number },
        courierMode: { type: String, enum: ["Surface", "Air"] },
        courierCharge: { type: Number, min: 0 },
        provider: { type: String, enum: ["Shiprocket", "Self"] },
      },
    ],
    rtoDetails: {
      markedAt: { type: Date },
      markedBy: { type: Schema.Types.ObjectId },
      markedByRole: { type: String, enum: ["Delivery", "Admin", "System"] },
      reasonCode: { type: String, trim: true },
      reason: { type: String, trim: true },
      courierName: { type: String, trim: true },
      reverseShippingCost: { type: Number, default: 0, min: 0 },
      resolutionStatus: {
        type: String,
        enum: ["Pending", "InTransitBackToSeller", "ReceivedBySeller", "Lost", "Disposed"],
        default: "Pending",
      },
      resolvedAt: { type: Date },
    },
  },
  {
    timestamps: true,
  },
);

// Generate order number before validation
OrderSchema.pre("validate", async function (this: IOrder, next) {
  if (!this.orderNumber) {
    const timestamp = Date.now().toString();
    const random = Math.floor(Math.random() * 1000)
      .toString()
      .padStart(3, "0");
    this.orderNumber = `ORD${timestamp}${random}`;
  }
  next();
});

// Indexes for faster queries
OrderSchema.index({ customer: 1, orderDate: -1 });
OrderSchema.index({ status: 1 });
OrderSchema.index({ orderDate: -1 });
OrderSchema.index({ sellerConfirmationStatus: 1, deliveryAssignmentStatus: 1 });
OrderSchema.index({ deliveryBoy: 1 });
OrderSchema.index({ channel: 1 });
OrderSchema.index({ checkoutGroupId: 1 });

const Order =
  (mongoose.models.Order as mongoose.Model<IOrder>) ||
  mongoose.model<IOrder>("Order", OrderSchema);

export default Order;
