import mongoose, { Document, Schema } from "mongoose";

export interface IAppSettings extends Document {
  // App Info
  appName: string;
  appLogo?: string;
  appFavicon?: string;
  estimatedDeliveryTime?: string;

  // Contact Info
  contactEmail: string;
  contactPhone: string;
  supportEmail?: string;
  supportPhone?: string;

  // Address
  companyAddress?: string;
  companyCity?: string;
  companyState?: string;
  companyPincode?: string;
  companyCountry?: string;
  /** Exnshop's own GSTIN: the e-commerce operator GSTIN (eco_tcs_gstin) on sellers' GST/TCS reports. */
  companyGstin?: string;

  // Payment Settings
  paymentMethods: {
    cod: boolean;
    online: boolean;
    wallet: boolean;
    upi: boolean;
  };
  paymentGateways?: {
    razorpay?: {
      enabled: boolean;
      keyId?: string;
      keySecret?: string;
    };
    stripe?: {
      enabled: boolean;
      publishableKey?: string;
      secretKey?: string;
    };
    /** Only the on/off switch; Cashfree keys stay in the server environment. */
    cashfree?: {
      enabled: boolean;
    };
  };

  // SMS Gateway Settings
  smsGateway?: {
    provider: string; // e.g., 'Twilio', 'MSG91', 'TextLocal'
    apiKey?: string;
    apiSecret?: string;
    senderId?: string;
    enabled: boolean;
  };

  // Commission Settings
  globalCommissionRate?: number;

  /** Courier shipping charge billed to sellers (company-shipped orders and customer-return pickups). */
  shippingRates?: {
    baseCharge: number; // ₹ for a parcel up to baseWeightGrams
    baseWeightGrams: number;
    perExtraSlabCharge: number; // ₹ for each extra slab (or part of one)
    slabGrams: number;
    volumetricDivisor: number; // L×W×H (cm) ÷ this = volumetric kg
  };


  // Delivery Settings
  platformFee?: number;
  deliveryCharges: number;
  freeDeliveryThreshold?: number;
  /** Cart subtotal must be at least this amount to place an order. 0 = no minimum. */
  minimumOrderValue?: number;
  /** Flat opt-in fee charged when the customer requests gift/protective packaging. */
  packagingFee?: number;
  deliveryConfig?: {
    isDistanceBased: boolean;
    googleMapsKey?: string;
    baseCharge: number;
    baseDistance: number;
    kmRate: number;
    deliveryBoyKmRate?: number;
  };

  // Tax Settings
  gstEnabled: boolean;
  gstRate?: number;

  // Seller Settlement Settings
  /** "auto" = escrowed seller commissions release automatically once the return
   *  window expires. "manual" = they wait for an admin to approve release, even
   *  after the window expires. */
  settlementApprovalMode: "auto" | "manual";

  /** Days a seller has to accept an E-commerce (courier) order before it is
   *  auto-cancelled. Quick orders keep their minutes-long response timeout. */
  ecommerceSellerAcceptDays: number;

  /** Penalty (₹) charged to a delivery partner who accepts a Quick order and then cancels it. */
  deliveryCancelPenalty: number;

  // Seller Category Visibility
  /** "assigned" = a seller's "Select Header Category" picker only shows the categories
   *  granted to them (picked at signup, or set later via Admin > Manage Seller List).
   *  "all" = every seller sees every currently Published header category, regardless
   *  of what's on their Seller.categories record — no per-seller assignment needed. */
  sellerCategoryVisibility: "all" | "assigned";

  // Advertisement System — flat cost-per-click charged against a campaign's budget
  // each time a sponsored product card is clicked. Admin-editable fee rule.
  adCostPerClick: number;

  // Policies
  privacyPolicy?: string;
  termsOfService?: string;
  returnPolicy?: string;
  refundPolicy?: string;
  customerAppPolicy?: string;
  deliveryAppPolicy?: string;

  returnConfig?: {
    returnsEnabled: boolean;
    defaultReturnWindowDays: number;
    autoApproveReturns?: boolean;
  };

  // FAQ
  faq?: Array<{
    question: string;
    answer: string;
  }>;

  // Home Sections Configuration
  homeSections?: Array<{
    title: string;
    category?: mongoose.Types.ObjectId;
    subcategory?: mongoose.Types.ObjectId;
    city?: string;
    deliverableArea?: string;
    status: string;
    productSortBy?: string;
    productLimit?: number;
    order: number;
  }>;

  // Feature Flags
  features: {
    sellerRegistration: boolean;
    productApproval: boolean;
    orderTracking: boolean;
    wallet: boolean;
    coupons: boolean;
    showSellerDetails: boolean;
  };

  // Maintenance Mode
  maintenanceMode: boolean;
  maintenanceMessage?: string;

  // About Us Content
  aboutUs?: {
    missionText?: string;
    whatWeDoText?: string;
    stats?: Array<{
      label: string;
      value: string;
    }>;
    whyChooseUs?: Array<{
      title: string;
      description: string;
    }>;
  };

  // Updated By
  updatedBy?: mongoose.Types.ObjectId;

  // Withdrawal Settings
  minimumWithdrawalAmount?: number;

  // Default seller credit limit (₹): how far a seller's wallet may go below zero for
  // COD orders and ad clicks, unless the seller has their own limit.
  defaultSellerCreditLimit?: number;

  createdAt: Date;
  updatedAt: Date;
}

// Define the Model type with static methods
interface IAppSettingsModel extends mongoose.Model<IAppSettings> {
  getSettings(): Promise<IAppSettings>;
}

const AppSettingsSchema = new Schema<IAppSettings>(
  {
    // ... (rest of schema is fine, just adding new field)

    // Withdrawal Settings
    minimumWithdrawalAmount: {
      type: Number,
      default: 100
    },
    defaultSellerCreditLimit: {
      type: Number,
      default: 0,
      min: 0,
    },

    // App Info
    appName: {
      type: String,
      default: "Exnshop",
      trim: true,
    },
    appLogo: {
      type: String,
      default: "/exnshop_logo.png",
      trim: true,
    },
    appFavicon: {
      type: String,
      default: "/exnshop_logo.png",
      trim: true,
    },
    estimatedDeliveryTime: {
      type: String,
      default: "12-15 mins",
      trim: true,
    },

    // Contact Info
    contactEmail: {
      type: String,
      required: [true, "Contact email is required"],
      trim: true,
    },
    contactPhone: {
      type: String,
      required: [true, "Contact phone is required"],
      trim: true,
    },
    supportEmail: {
      type: String,
      trim: true,
    },
    supportPhone: {
      type: String,
      trim: true,
    },

    // Address
    companyAddress: {
      type: String,
      trim: true,
    },
    companyCity: {
      type: String,
      trim: true,
    },
    companyState: {
      type: String,
      trim: true,
    },
    companyPincode: {
      type: String,
      trim: true,
    },
    companyCountry: {
      type: String,
      default: "India",
      trim: true,
    },
    companyGstin: {
      type: String,
      trim: true,
      uppercase: true,
    },

    // Payment Settings
    paymentMethods: {
      cod: {
        type: Boolean,
        default: true,
      },
      online: {
        type: Boolean,
        default: true,
      },
      wallet: {
        type: Boolean,
        default: true,
      },
      upi: {
        type: Boolean,
        default: true,
      },
    },
    paymentGateways: {
      razorpay: {
        enabled: Boolean,
        keyId: String,
        keySecret: String,
      },
      stripe: {
        enabled: Boolean,
        publishableKey: String,
        secretKey: String,
      },
      cashfree: {
        enabled: Boolean,
      },
    },

    // SMS Gateway Settings
    smsGateway: {
      provider: {
        type: String,
        trim: true,
      },
      apiKey: {
        type: String,
        trim: true,
      },
      apiSecret: {
        type: String,
        trim: true,
      },
      senderId: {
        type: String,
        trim: true,
      },
      enabled: {
        type: Boolean,
        default: false,
      },
    },

    shippingRates: {
      baseCharge: { type: Number, default: 50, min: 0 },
      baseWeightGrams: { type: Number, default: 500, min: 1 },
      perExtraSlabCharge: { type: Number, default: 25, min: 0 },
      slabGrams: { type: Number, default: 500, min: 1 },
      volumetricDivisor: { type: Number, default: 5000, min: 1 },
    },

    // Commission Settings
    globalCommissionRate: {
      type: Number,
      default: 0,
      min: [0, "Commission rate cannot be negative"],
      max: [100, "Commission rate cannot exceed 100%"],
    },


    // Delivery Settings
    platformFee: {
      type: Number,
      default: 2,
      min: [0, "Platform fee cannot be negative"],
    },
    deliveryCharges: {
      type: Number,
      default: 0,
      min: [0, "Delivery charges cannot be negative"],
    },
    freeDeliveryThreshold: {
      type: Number,
      min: [0, "Free delivery threshold cannot be negative"],
    },
    minimumOrderValue: {
      type: Number,
      default: 0,
      min: [0, "Minimum order value cannot be negative"],
    },
    packagingFee: {
      type: Number,
      default: 30,
      min: [0, "Packaging fee cannot be negative"],
    },
    deliveryConfig: {
      isDistanceBased: { type: Boolean, default: false },
      googleMapsKey: { type: String, trim: true },
      baseCharge: { type: Number, default: 0 },
      baseDistance: { type: Number, default: 0 },
      kmRate: { type: Number, default: 0 },
      deliveryBoyKmRate: { type: Number, default: 0 },
    },
    // Tax Settings
    gstEnabled: {
      type: Boolean,
      default: false,
    },
    gstRate: {
      type: Number,
      min: [0, "GST rate cannot be negative"],
      max: [100, "GST rate cannot exceed 100%"],
    },

    // Seller Settlement Settings
    settlementApprovalMode: {
      type: String,
      enum: ["auto", "manual"],
      default: "auto",
    },

    deliveryCancelPenalty: {
      type: Number,
      default: 50,
      min: [0, "Penalty cannot be negative"],
      max: [10000, "Penalty is too high"],
    },
    ecommerceSellerAcceptDays: {
      type: Number,
      default: 3,
      min: [1, "Sellers need at least 1 day to accept an E-commerce order"],
      max: [30, "Accept window can be at most 30 days"],
    },

    // Seller Category Visibility
    sellerCategoryVisibility: {
      type: String,
      enum: ["all", "assigned"],
      default: "assigned",
    },

    // Advertisement System
    adCostPerClick: {
      type: Number,
      default: 2,
      min: [0, "Cost per click cannot be negative"],
    },

    // Policies
    privacyPolicy: {
      type: String,
      trim: true,
    },
    termsOfService: {
      type: String,
      trim: true,
    },
    returnPolicy: {
      type: String,
      trim: true,
    },
    refundPolicy: {
      type: String,
      trim: true,
    },
    customerAppPolicy: {
      type: String,
      trim: true,
    },
    deliveryAppPolicy: {
      type: String,
      trim: true,
    },
    returnConfig: {
      returnsEnabled: { type: Boolean, default: true },
      defaultReturnWindowDays: { type: Number, default: 7, min: 0 },
      autoApproveReturns: { type: Boolean, default: false },
    },

    // FAQ
    faq: [
      {
        question: {
          type: String,
          required: true,
          trim: true,
        },
        answer: {
          type: String,
          required: true,
          trim: true,
        },
      },
    ],

    // Home Sections Configuration
    homeSections: [
      {
        title: String,
        category: {
          type: Schema.Types.ObjectId,
          ref: "Category",
        },
        subcategory: {
          type: Schema.Types.ObjectId,
          ref: "SubCategory",
        },
        city: String,
        deliverableArea: String,
        status: String,
        productSortBy: String,
        productLimit: Number,
        order: {
          type: Number,
          default: 0,
        },
      },
    ],

    // Feature Flags
    features: {
      sellerRegistration: {
        type: Boolean,
        default: true,
      },
      productApproval: {
        type: Boolean,
        default: true,
      },
      orderTracking: {
        type: Boolean,
        default: true,
      },
      wallet: {
        type: Boolean,
        default: true,
      },
      coupons: {
        type: Boolean,
        default: true,
      },
      showSellerDetails: {
        type: Boolean,
        default: true,
      },
    },

    // Maintenance Mode
    maintenanceMode: {
      type: Boolean,
      default: false,
    },
    maintenanceMessage: {
      type: String,
      trim: true,
    },

    // About Us Content
    aboutUs: {
      missionText: { type: String, trim: true },
      whatWeDoText: { type: String, trim: true },
      stats: [
        {
          label: { type: String, trim: true },
          value: { type: String, trim: true },
        },
      ],
      whyChooseUs: [
        {
          title: { type: String, trim: true },
          description: { type: String, trim: true },
        },
      ],
    },

    // Updated By
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
    },
  },
  {
    timestamps: true,
  },
);

// Ensure only one settings document exists
AppSettingsSchema.statics.getSettings = async function () {
  let settings = await this.findOne();
  if (!settings) {
    settings = await this.create({
      appName: "Exnshop",
      appLogo: "/exnshop_logo.png",
      appFavicon: "/exnshop_logo.png",
      estimatedDeliveryTime: "12-15 mins",
      contactEmail: "contact@exnshop.com",
      contactPhone: "9876543210",
    });
  } else {
    // Migrate legacy Olovely branding to Exnshop
    const logo = settings.appLogo || "";
    const name = settings.appName || "";
    const needsBrandUpdate =
      /olovely/i.test(name) ||
      /olovely/i.test(logo) ||
      !logo ||
      logo === "/assets/olovelylogo_transparent.png";

    if (needsBrandUpdate) {
      settings.appName = "Exnshop";
      settings.appLogo = "/exnshop_logo.png";
      settings.appFavicon = "/exnshop_logo.png";
      await settings.save();
    }
  }
  return settings;
};

// Indexes
AppSettingsSchema.index({ appName: 1 });

if (mongoose.models.AppSettings) {
  delete mongoose.models.AppSettings;
}

const AppSettings = mongoose.model<IAppSettings, IAppSettingsModel>(
  "AppSettings",
  AppSettingsSchema,
);

export default AppSettings;
