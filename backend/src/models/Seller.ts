import mongoose, { Document, Schema } from 'mongoose';
import bcrypt from 'bcrypt';

export const ONBOARDING_STATUSES = [
  'Draft',
  'KYCPending',
  'UnderReview',
  'ActionRequired',
  'Approved',
  'Active',
  'Suspended',
  'Rejected',
] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

export const SELLER_DOCUMENT_TYPES = [
  'PAN_CARD',
  'ADDRESS_PROOF',
  'BUSINESS_REGISTRATION',
  'GST_CERTIFICATE',
  'CANCELLED_CHEQUE',
  'FSSAI_LICENSE',
  'ID_PROOF',
  'SELFIE',
] as const;

export const VERIFICATION_CHECK_TYPES = ['PAN', 'CHEQUE', 'BANK', 'FACE'] as const;
export type VerificationCheckType = (typeof VERIFICATION_CHECK_TYPES)[number];
export interface IVerificationCheck {
  type: VerificationCheckType;
  /** TestMode = ran against APIclub UAT, which only returns dummy data. */
  status: 'Passed' | 'Failed' | 'Inconclusive' | 'TestMode' | 'Error';
  summary: string;
  details?: Record<string, string>;
  ranAt: Date;
  ranBy?: string;
}
export type SellerDocumentType = (typeof SELLER_DOCUMENT_TYPES)[number];

export type ReviewSectionStatus = 'NotSubmitted' | 'Submitted' | 'Approved' | 'ChangesRequired';
export interface IReviewSection {
  status: ReviewSectionStatus;
  remarks?: string;
  reviewedAt?: Date;
}

export interface ISellerDocument {
  docType: SellerDocumentType;
  publicId: string;
  resourceType: string;
  format?: string;
  originalName?: string;
  bytes?: number;
  uploadedAt: Date;
  status: 'Pending' | 'Approved' | 'Rejected';
  remarks?: string;
}

const reviewSectionSchema = new Schema(
  {
    status: {
      type: String,
      enum: ['NotSubmitted', 'Submitted', 'Approved', 'ChangesRequired'],
      default: 'NotSubmitted',
    },
    remarks: { type: String, trim: true },
    reviewedAt: { type: Date },
  },
  { _id: false }
);

export interface ISeller extends Document {
  // Authentication
  sellerName: string;
  password: string;
  email: string;
  isEmailVerified: boolean;
  emailVerificationCode?: string;
  emailVerificationExpiry?: Date;
  mobile: string;

  // Store Info
  storeName: string;
  panCard?: string;
  gstin?: string;
  businessType?: string;
  category: string;
  taxName?: string;
  address: string; // Pickup / warehouse address
  returnAddress?: string; // Where customer returns should be shipped back to (defaults to pickup address if unset)
  taxNumber?: string;
  storeDescription?: string;
  storeBanner?: string;
  fssaiLicNo?: string;
  workingHours?: {
    open: string;
    close: string;
    offDays: string[];
  };
  socialLinks?: {
    facebook?: string;
    instagram?: string;
    twitter?: string;
  };

  // Store Location Info
  city: string;
  serviceableArea?: string;
  searchLocation?: string;
  latitude?: string;
  longitude?: string;
  // GeoJSON location for geospatial queries
  location?: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
  };
  // Service radius in kilometers
  serviceRadiusKm?: number;

  // Payment Details
  accountName?: string;
  bankName?: string;
  branch?: string;
  accountNumber?: string;
  ifsc?: string;
  upiId?: string;

  // Documents (URLs pointing to cloud storage)
  profile?: string;
  idProof?: string;
  addressProof?: string;

  // Settings
  requireProductApproval: boolean;
  viewCustomerDetails: boolean;
  commission: number;
  commissionRate?: number; // Individual commission rate (overrides global setting)

  // Per-category commission rates (set by admin per seller per header category)
  categoryCommissions: Array<{
    headerCategory: mongoose.Types.ObjectId;
    commissionRate: number;
  }>;

  // Status
  status: 'Approved' | 'Pending' | 'Rejected';
  balance: number;
  onHoldBalance: number;
  /** Admin-set credit: how far below zero `balance` may go for COD orders and ad clicks. null = the platform default. */
  creditLimit?: number | null;
  /** Amount the admin has held back from `balance` (e.g. against a chargeback); not withdrawable. */
  frozenBalance?: number;
  categories: string[];
  logo?: string;
  isShopOpen: boolean;

  // Commerce channel(s) this seller sells through
  channels: ('Quick' | 'ECommerce')[];
  /** Whether this seller offers Instant/Quick delivery (admin-controlled). Defaults to
   *  true; when false, customers checking out with this seller's items in their cart
   *  only see the Standard delivery option, mirroring per-restaurant gating in
   *  reference delivery apps. */
  supportsInstantDelivery: boolean;

  onboardingStatus?: OnboardingStatus;
  onboardingSubmittedAt?: Date;
  onboardingStatusReason?: string;
  legalBusinessName?: string;
  gstRegistered?: boolean;
  documents: mongoose.Types.DocumentArray<ISellerDocument & mongoose.Types.Subdocument>;
  verificationChecks?: IVerificationCheck[];
  onboardingReview?: {
    business?: IReviewSection;
    kyc?: IReviewSection;
    bank?: IReviewSection;
    store?: IReviewSection;
  };
  bankVerificationStatus?: "Unverified" | "Verified" | "Failed";
  bankVerificationMethod?: "Manual" | "API" | "Legacy";
  bankVerifiedAt?: Date;
  bankVerificationRemarks?: string;

  shiprocketPickupLocation?: string;
  shiprocketPickupSignature?: string;
  shiprocketPickupSyncedAt?: Date;
  shiprocketPickupSyncError?: string;

  /**
   * How this seller ships E-commerce orders: "Self" (seller books their own
   * courier and enters the tracking number) or "Company" (Exnshop ships it via
   * Shiprocket/other). Unset until chosen; unset behaves as "Company". The
   * first choice applies immediately; any later change needs admin approval.
   */
  shippingMethod?: "Self" | "Company";
  shippingMethodChosenAt?: Date;
  /** Admin switched off Cash on Delivery for this seller's own (self) deliveries. */
  selfCodDisabled?: boolean;
  /** Where couriers collect parcels (entered by the seller; used instead of the map pin). */
  pickupAddress?: SellerPostalAddress;
  /** Returns go to the pickup address unless this is false. */
  returnSameAsPickup?: boolean;
  /** Where returned parcels go when it isn't the pickup address. */
  returnAddressDetails?: SellerPostalAddress;
  /** Used to work out each order's ship-by date (see shipByService). */
  handlingTimeDays?: number;
  operatingDays?: number[]; // 0 = Sunday … 6 = Saturday
  holidays?: string[]; // YYYY-MM-DD (India date)
  orderCutoffTime?: string; // HH:mm India time; orders after this count as next working day
  defaultCourier?: string; // pre-selected courier on self-shipped orders
  shippingMethodRequest?: {
    requestedMethod: "Self" | "Company";
    reason?: string;
    status: "Pending" | "Approved" | "Rejected";
    requestedAt: Date;
    decidedAt?: Date;
    decidedBy?: string;
    adminNote?: string;
  };
  /**
   * Profile / store / bank changes an approved seller made, waiting for admin approval.
   * The approved values stay live until then (see sellerProfileChangeService).
   */
  pendingProfileChange?: {
    data: Record<string, any>;
    submittedAt: Date;
  };

  createdAt: Date;
  updatedAt: Date;
  // FCM Push Notification Tokens
  fcmTokens?: string[];        // Web push notification tokens
  fcmTokenMobile?: string[];   // Mobile push notification tokens
  comparePassword(candidatePassword: string): Promise<boolean>;
}

export interface SellerPostalAddress {
  contactName?: string;
  phone?: string;
  line1: string;
  line2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
}

const PostalAddressSchema = new Schema(
  {
    contactName: { type: String, trim: true },
    phone: { type: String, trim: true },
    line1: { type: String, trim: true, required: true },
    line2: { type: String, trim: true },
    landmark: { type: String, trim: true },
    city: { type: String, trim: true, required: true },
    state: { type: String, trim: true, required: true },
    pincode: { type: String, trim: true, required: true },
  },
  { _id: false },
);

const SellerSchema = new Schema<ISeller>(
  {
    // Authentication
    sellerName: {
      type: String,
      required: [true, 'Seller name is required'],
      trim: true,
    },
    password: {
      type: String,
      required: false, // Password not required during signup
      minlength: [6, 'Password must be at least 6 characters'],
      select: false, // Don't return password by default
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: function (v: string) {
          return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        },
        message: 'Please enter a valid email address',
      },
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerificationCode: {
      type: String,
      select: false,
    },
    emailVerificationExpiry: {
      type: Date,
      select: false,
    },
    mobile: {
      type: String,
      required: [true, 'Mobile number is required'],
      unique: true,
      trim: true,
      validate: {
        validator: function (v: string) {
          return /^[0-9]{10}$/.test(v);
        },
        message: 'Mobile number must be 10 digits',
      },
    },

    // Store Info
    storeName: {
      type: String,
      required: [true, 'Store name is required'],
      trim: true,
    },
    panCard: {
      type: String,
      trim: true,
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
    },
    businessType: {
      type: String,
      trim: true,
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
    },
    taxName: {
      type: String,
      trim: true,
    },
    address: {
      type: String,
      required: false,
      trim: true,
    },
    returnAddress: {
      type: String,
      trim: true,
    },
    taxNumber: {
      type: String,
      trim: true,
    },
    storeDescription: {
      type: String,
      trim: true,
    },
    storeBanner: {
      type: String,
      trim: true,
    },
    fssaiLicNo: {
      type: String,
      trim: true,
    },
    workingHours: {
      open: { type: String },
      close: { type: String },
      offDays: [{ type: String }],
    },
    socialLinks: {
      facebook: { type: String },
      instagram: { type: String },
      twitter: { type: String },
    },

    // Store Location Info
    city: {
      type: String,
      required: false,
      trim: true,
    },
    serviceableArea: {
      type: String,
      trim: true,
    },
    searchLocation: {
      type: String,
      trim: true,
    },
    latitude: {
      type: String,
      trim: true,
    },
    longitude: {
      type: String,
      trim: true,
    },
    // GeoJSON location for geospatial queries
    location: {
      type: {
        type: String,
        enum: ['Point'],
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
      },
    },
    // Service radius in kilometers (default: 10km if not specified)
    // Whole kilometres (a decimal from older clients is rounded)
    serviceRadiusKm: {
      type: Number,
      default: 10,
      set: (v: any) => (v === null || v === undefined || v === '' ? v : Math.round(Number(v))),
      min: [1, 'Service radius must be at least 1 km'],
      max: [300, 'Service radius cannot exceed 300 km'],
    },

    // Payment Details
    accountName: {
      type: String,
      trim: true,
    },
    bankName: {
      type: String,
      trim: true,
    },
    branch: {
      type: String,
      trim: true,
    },
    accountNumber: {
      type: String,
      trim: true,
    },
    ifsc: {
      type: String,
      trim: true,
    },
    upiId: {
      type: String,
      trim: true,
    },

    // Documents (URLs)
    profile: {
      type: String,
      trim: true,
    },
    idProof: {
      type: String,
      trim: true,
    },
    addressProof: {
      type: String,
      trim: true,
    },

    // Settings
    requireProductApproval: {
      type: Boolean,
      default: false,
    },
    viewCustomerDetails: {
      type: Boolean,
      default: true,
    },
    commission: {
      type: Number,
      required: [true, 'Commission is required'],
      default: 0,
      min: [0, 'Commission cannot be negative'],
    },
    commissionRate: {
      type: Number,
      min: [0, 'Commission rate cannot be negative'],
      max: [100, 'Commission rate cannot exceed 100%'],
    },
    categoryCommissions: [{
      headerCategory: {
        type: Schema.Types.ObjectId,
        ref: 'HeaderCategory',
        required: true,
      },
      commissionRate: {
        type: Number,
        default: 0,
        min: [0, 'Commission rate cannot be negative'],
        max: [100, 'Commission rate cannot exceed 100%'],
      },
    }],

    // Status
    status: {
      type: String,
      enum: ['Approved', 'Pending', 'Rejected'],
      default: 'Pending',
    },
    // Available balance. It may go below zero (dues on self-delivered COD, ad clicks, courier
    // charges), down to the seller's credit limit for new COD orders and ads.
    balance: {
      type: Number,
      default: 0,
    },
    onHoldBalance: {
      type: Number,
      default: 0,
      min: [0, 'On-hold balance cannot be negative'],
    },
    creditLimit: {
      type: Number,
      default: null,
      min: [0, 'Credit limit cannot be negative'],
    },
    frozenBalance: {
      type: Number,
      default: 0,
      min: [0, 'Frozen balance cannot be negative'],
    },
    categories: {
      type: [String],
      default: [],
    },
    logo: {
      type: String,
      trim: true,
    },
    isShopOpen: {
      type: Boolean,
      default: true,
    },
    // Commerce channel(s) this seller sells through
    channels: {
      type: [String],
      enum: ['Quick', 'ECommerce'],
      default: ['Quick'],
      validate: {
        validator: function (v: string[]) {
          return Array.isArray(v) && v.length > 0;
        },
        message: 'At least one commerce channel must be selected',
      },
    },
    supportsInstantDelivery: {
      type: Boolean,
      default: true,
    },
    // ── Onboarding / KYC ──
    // No schema default on purpose: Mongoose applies defaults to documents
    // loaded without the field, which would turn legacy approved sellers into
    // "Draft". New sellers set it explicitly; legacy ones are migrated.
    onboardingStatus: {
      type: String,
      enum: ONBOARDING_STATUSES,
    },
    onboardingSubmittedAt: { type: Date },
    onboardingStatusReason: { type: String, trim: true },
    legalBusinessName: { type: String, trim: true },
    gstRegistered: { type: Boolean },
    documents: [
      {
        docType: { type: String, enum: SELLER_DOCUMENT_TYPES, required: true },
        publicId: { type: String, required: true },
        resourceType: { type: String, default: "image" },
        format: { type: String },
        originalName: { type: String },
        bytes: { type: Number },
        uploadedAt: { type: Date, default: Date.now },
        status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
        remarks: { type: String, trim: true },
      },
    ],
    verificationChecks: [
      {
        _id: false,
        type: { type: String, enum: VERIFICATION_CHECK_TYPES, required: true },
        status: { type: String, enum: ['Passed', 'Failed', 'Inconclusive', 'TestMode', 'Error'], required: true },
        summary: { type: String },
        details: { type: Map, of: String },
        ranAt: { type: Date, default: Date.now },
        ranBy: { type: String },
      },
    ],
    onboardingReview: {
      business: reviewSectionSchema,
      kyc: reviewSectionSchema,
      bank: reviewSectionSchema,
      store: reviewSectionSchema,
    },
    bankVerificationStatus: {
      type: String,
      enum: ["Unverified", "Verified", "Failed"],
    },
    bankVerificationMethod: { type: String, enum: ["Manual", "API", "Legacy"] },
    bankVerifiedAt: { type: Date },
    bankVerificationRemarks: { type: String, trim: true },
    // Shiprocket pickup location registered for this seller's address
    shiprocketPickupLocation: { type: String, trim: true },
    // Fingerprint of the address last registered; a change triggers re-registration
    shiprocketPickupSignature: { type: String },
    shiprocketPickupSyncedAt: { type: Date },
    shiprocketPickupSyncError: { type: String },
    shippingMethod: { type: String, enum: ["Self", "Company"] },
    shippingMethodChosenAt: { type: Date },
    selfCodDisabled: { type: Boolean, default: false },
    pickupAddress: { type: PostalAddressSchema, default: undefined },
    returnSameAsPickup: { type: Boolean, default: true },
    returnAddressDetails: { type: PostalAddressSchema, default: undefined },
    handlingTimeDays: { type: Number, min: 0, max: 7 },
    operatingDays: { type: [Number] },
    holidays: { type: [String] },
    orderCutoffTime: { type: String, trim: true },
    defaultCourier: { type: String, trim: true },
    shippingMethodRequest: {
      type: new Schema(
        {
          requestedMethod: { type: String, enum: ["Self", "Company"], required: true },
          reason: { type: String, trim: true, maxlength: 500 },
          status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
          requestedAt: { type: Date, default: Date.now },
          decidedAt: { type: Date },
          decidedBy: { type: String },
          adminNote: { type: String, trim: true, maxlength: 500 },
        },
        { _id: false }
      ),
      default: undefined,
    },
    pendingProfileChange: {
      type: new Schema(
        {
          data: { type: Schema.Types.Mixed, default: {} },
          submittedAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
      default: undefined,
    },
    // FCM Push Notification Tokens
    fcmTokens: {
      type: [String],
      default: []
    },
    fcmTokenMobile: {
      type: [String],
      default: []
    },
  },
  {
    timestamps: true,
  }
);

// Hash password before saving (only if password is provided)
SellerSchema.pre('save', async function (next) {
  // Skip password hashing if password is not provided or not modified
  if (!this.isModified('password') || !this.password) {
    return next();
  }

  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error: any) {
    next(error);
  }
});

// Method to compare password
SellerSchema.methods.comparePassword = async function (
  candidatePassword: string
): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.password);
};

// Create geospatial index on location field for efficient queries
SellerSchema.index({ location: '2dsphere' });
SellerSchema.index({ status: 1 }); // Compound index for status + location queries

const Seller = (mongoose.models.Seller as mongoose.Model<ISeller>) || mongoose.model<ISeller>('Seller', SellerSchema);

// Register Alias for refPath 'SELLER'
if (!(mongoose.models.SELLER as mongoose.Model<ISeller>)) {
  mongoose.model<ISeller>('SELLER', SellerSchema, 'sellers');
}

export default Seller;

