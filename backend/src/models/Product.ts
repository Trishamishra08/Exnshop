import mongoose, { Document, Schema } from "mongoose";

export interface IProduct extends Document {
  // Basic Info
  productName: string;
  smallDescription?: string;
  description?: string;

  // Categorization
  category: mongoose.Types.ObjectId;
  subcategory?: mongoose.Types.ObjectId;
  subSubCategory?: mongoose.Types.ObjectId;
  headerCategoryId?: mongoose.Types.ObjectId;
  brand?: mongoose.Types.ObjectId;

  // Seller Info
  seller: mongoose.Types.ObjectId;

  // Images
  mainImage?: string;
  galleryImages: string[];

  // Pricing & Inventory
  price: number;
  discPrice?: number;
  compareAtPrice?: number;
  stock: number;
  sku?: string;
  barcode?: string;

  // Variations
  variationType?: string; // e.g., 'Size', 'Color', 'Weight'
  /** The option types a product varies by, in display order (e.g. RAM/Storage, Color).
   *  Absent for single-type and legacy products. */
  variantAxes?: Array<{ name: string; values: string[] }>;
  /** Option types (names from variantAxes) the seller wants shown to customers as ONE choice,
   *  e.g. ["RAM", "Storage"] → "8 GB + 128 GB". Empty/absent = every option type is its own picker. */
  combinedAxes?: string[];
  variations?: Array<{
    name: string;
    value: string;
    price?: number;
    discPrice?: number;
    stock?: number;
    sku?: string;
    status?: string;
    /** Shipping weight of this variant in grams (falls back to the product's weight). */
    weightGrams?: number;
    /** Off = hidden from customers and can't be ordered, without deleting the variant. */
    isActive?: boolean;
    images?: string[];
    /** This combination's value for each axis, e.g. [{ name: "Color", value: "Black" }]. */
    options?: Array<{ name: string; value: string }>;
  }>;

  // Status Flags
  publish: boolean;
  popular: boolean;
  dealOfDay: boolean;
  status: "Draft" | "Active" | "Inactive" | "Pending" | "Rejected";

  // Product Details
  manufacturer?: string;
  madeIn?: string;
  tax?: string;
  fssaiLicNo?: string;
  totalAllowedQuantity?: number;

  // Return Policy
  isReturnable: boolean;
  maxReturnDays?: number;

  // SEO
  seoTitle?: string;
  seoKeywords?: string;
  seoDescription?: string;
  seoImageAlt?: string;

  // Details
  pack?: string;
  shelfLife?: string;
  marketer?: string;

  // Ratings
  rating: number;
  reviewsCount: number;
  discount: number; // Calculated percentage

  returnPolicyText?: string;

  // Tags
  tags: string[];

  // Approval
  requiresApproval: boolean;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectionReason?: string;
  // Edits to a live listing's customer-facing details (name, images, category…)
  // wait here for admin review while the approved version stays live.
  pendingRevision?: {
    data: Record<string, any>;
    submittedAt: Date;
  };

  // Commission
  commission?: number;

  // Listing workflow
  /** 2 = created through the guided listing flow (strict requirements); absent = legacy product. */
  listingVersion?: number;
  listingMethod?: "single" | "bulk" | "copy";
  condition?: "New" | "Used" | "Refurbished";
  modelNumber?: string;
  hsnCode?: string;
  /** Category-specific attribute values, keyed by the attribute's key (e.g. { size: "M" }). */
  attributes?: Record<string, any>;
  handlingTimeDays?: number;
  weightGrams?: number;
  dimensionsCm?: { length?: number; width?: number; height?: number };
  complianceDocs?: Array<{
    docType: string;
    publicId: string;
    resourceType: string;
    format?: string;
    originalName?: string;
    uploadedAt: Date;
    status: "Pending" | "Approved" | "Rejected";
    remarks?: string;
  }>;
  /** Non-blocking warnings found by the automated checks at submission, shown to the reviewer. */
  qualityFlags?: string[];
  reviewStartedAt?: Date;
  reviewStartedBy?: mongoose.Types.ObjectId;
  reviewStartedByName?: string;

  // Shop by Store
  isShopByStoreOnly?: boolean;
  shopId?: mongoose.Types.ObjectId;

  // Multilingual Translations (hi, mr, gu)
  translations?: Record<string, Record<string, string>>;

  createdAt: Date;
  updatedAt: Date;
}

const ProductSchema = new Schema<IProduct>(
  {
    // Basic Info
    productName: {
      type: String,
      required: [true, "Product name is required"],
      trim: true,
    },
    smallDescription: {
      type: String,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },

    // Categorization
    category: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: [
        function (this: any) {
          return !this.isShopByStoreOnly;
        },
        "Category is required",
      ],
    },
    subcategory: {
      type: Schema.Types.ObjectId,
      ref: "Category",
    },
    subSubCategory: {
      type: Schema.Types.ObjectId,
      ref: "Category",
    },
    headerCategoryId: {
      type: Schema.Types.ObjectId,
      ref: "HeaderCategory",
    },
    brand: {
      type: Schema.Types.ObjectId,
      ref: "Brand",
    },

    // Seller Info
    seller: {
      type: Schema.Types.ObjectId,
      ref: "Seller",
      required: [true, "Seller is required"],
    },

    // Images
    mainImage: {
      type: String,
      trim: true,
    },
    galleryImages: {
      type: [String],
      default: [],
    },

    // Pricing & Inventory
    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0, "Price cannot be negative"],
    },
    discPrice: {
      type: Number,
      default: 0,
      min: [0, "Discounted price cannot be negative"],
    },
    compareAtPrice: {
      type: Number,
      min: [0, "Compare at price cannot be negative"],
    },
    stock: {
      type: Number,
      required: [true, "Stock is required"],
      default: 0,
      min: [0, "Stock cannot be negative"],
    },
    // Unique per seller (see the compound index below), not across the marketplace.
    sku: {
      type: String,
      trim: true,
    },
    barcode: {
      type: String,
      trim: true,
    },

    // Variations
    variationType: {
      type: String,
      trim: true,
    },
    variantAxes: {
      type: [{ _id: false, name: { type: String, trim: true }, values: [String] }],
      default: undefined,
    },
    combinedAxes: {
      type: [String],
      default: undefined,
    },
    variations: {
      type: [
        {
          name: String,
          value: String,
          price: Number,
          discPrice: { type: Number, default: 0 },
          stock: Number,
          status: {
            type: String,
            enum: ["Available", "Sold out", "In stock"],
            default: "Available",
          },
          sku: String,
          weightGrams: { type: Number, min: 0 },
          isActive: { type: Boolean, default: true },
          // Photos for this option (e.g. the Red colour). The product page shows them
          // when the option is selected; without them the product's own photos are used.
          images: {
            type: [String],
            default: undefined,
            validate: {
              validator: (v: string[]) => !v || (v.length <= 8 && v.every((u) => /^https?:\/\//.test(u))),
              message: "Each option can have up to 8 photos, given as web addresses",
            },
          },
          options: {
            type: [{ _id: false, name: String, value: String }],
            default: undefined,
          },
        },
      ],
      default: [],
    },

    // Status Flags
    publish: {
      type: Boolean,
      default: true,
    },
    popular: {
      type: Boolean,
      default: false,
    },
    dealOfDay: {
      type: Boolean,
      default: false,
    },
    // Catalog lifecycle: Draft (seller still editing, never submitted) →
    // Pending (submitted, awaiting admin review) → Active (approved, live) OR
    // Rejected (seller edits and resubmits → back to Pending). Inactive is the
    // seller's own "unpublish a live product" state, independent of approval.
    status: {
      type: String,
      enum: ["Draft", "Active", "Inactive", "Pending", "Rejected"],
      default: "Active",
    },

    // Product Details
    manufacturer: {
      type: String,
      trim: true,
    },
    madeIn: {
      type: String,
      trim: true,
    },
    tax: {
      type: String,
      trim: true,
    },
    fssaiLicNo: {
      type: String,
      trim: true,
    },
    totalAllowedQuantity: {
      type: Number,
      min: [0, "Total allowed quantity cannot be negative"],
    },

    // Return Policy
    isReturnable: {
      type: Boolean,
      default: false,
    },
    maxReturnDays: {
      type: Number,
      min: [0, "Max return days cannot be negative"],
    },

    // SEO
    seoTitle: {
      type: String,
      trim: true,
    },
    seoKeywords: {
      type: String,
      trim: true,
    },
    seoDescription: {
      type: String,
      trim: true,
    },
    seoImageAlt: {
      type: String,
      trim: true,
    },

    // Details
    pack: { type: String, trim: true },
    shelfLife: { type: String, trim: true },
    marketer: { type: String, trim: true },

    // Ratings
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewsCount: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0, max: 100 },

    returnPolicyText: { type: String, trim: true },

    // Tags
    tags: {
      type: [String],
      default: [],
    },

    // Approval — every seller-created product starts Pending and is hidden
    // from customers (query filters on status:"Active") until an admin
    // approves it via adminProductController.approveProductRequest.
    requiresApproval: {
      type: Boolean,
      default: true,
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: "Admin",
    },
    approvedAt: {
      type: Date,
    },
    rejectionReason: {
      type: String,
      trim: true,
    },
    pendingRevision: {
      type: new Schema(
        {
          data: { type: Schema.Types.Mixed },
          submittedAt: { type: Date },
        },
        { _id: false }
      ),
      default: undefined,
    },

    // Commission
    commission: {
      type: Number,
      min: [0, "Commission cannot be negative"],
    },

    // Listing workflow
    listingVersion: { type: Number },
    listingMethod: { type: String, enum: ["single", "bulk", "copy"] },
    condition: { type: String, enum: ["New", "Used", "Refurbished"], default: "New" },
    modelNumber: { type: String, trim: true, maxlength: 80 },
    hsnCode: { type: String, trim: true },
    attributes: { type: Schema.Types.Mixed, default: undefined },
    handlingTimeDays: { type: Number, min: 0, max: 30 },
    weightGrams: { type: Number, min: 1, max: 100000 },
    dimensionsCm: {
      type: new Schema(
        {
          length: { type: Number, min: 0.1, max: 500 },
          width: { type: Number, min: 0.1, max: 500 },
          height: { type: Number, min: 0.1, max: 500 },
        },
        { _id: false }
      ),
      default: undefined,
    },
    complianceDocs: {
      type: [
        new Schema(
          {
            docType: { type: String, required: true, trim: true },
            publicId: { type: String, required: true },
            resourceType: { type: String, default: "image" },
            format: { type: String },
            originalName: { type: String, trim: true },
            uploadedAt: { type: Date, default: Date.now },
            status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
            remarks: { type: String, trim: true },
          },
          { _id: true }
        ),
      ],
      default: [],
    },
    qualityFlags: { type: [String], default: undefined },
    reviewStartedAt: { type: Date },
    reviewStartedBy: { type: Schema.Types.ObjectId, ref: "Admin" },
    reviewStartedByName: { type: String, trim: true },

    // Shop by Store
    isShopByStoreOnly: {
      type: Boolean,
      default: false,
    },
    shopId: {
      type: Schema.Types.ObjectId,
      ref: "Shop",
    },
    // Multilingual Translations
    translations: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      // Storage ids of private documents and internal reviewer notes never leave the
      // server through a plain product response; admin endpoints add back what they need.
      transform: (_doc: any, ret: any) => {
        if (Array.isArray(ret.complianceDocs)) {
          ret.complianceDocs = ret.complianceDocs.map(({ publicId, resourceType, ...rest }: any) => rest);
        }
        delete ret.qualityFlags;
        delete ret.reviewStartedBy;
        delete ret.reviewStartedByName;
        return ret;
      },
    },
    toObject: { virtuals: true },
  }
);

// Virtual for mrp (alias for compareAtPrice to match frontend)
ProductSchema.virtual("mrp").get(function () {
  return this.compareAtPrice;
});

// Calculate discount and sync stock/price from variations before saving
ProductSchema.pre("save", function (next) {
  // Sync price and stock from variations if they exist
  if (this.variations && this.variations.length > 0) {
    // Set price to the price of the first variation if top-level price is not set or if we want to keep it in sync
    if (this.variations[0].price !== undefined) {
      this.price = this.variations[0].price;
    }

    // Calculate total stock as sum of all variation stocks
    this.stock = this.variations.reduce(
      (acc: number, curr: any) => acc + (Number(curr.stock) || 0),
      0
    );
  }

  // Calculate discount
  if (this.compareAtPrice && this.compareAtPrice > this.price) {
    this.discount = Math.round(
      ((this.compareAtPrice - this.price) / this.compareAtPrice) * 100
    );
  } else {
    this.discount = 0;
  }
  next();
});

// Indexes for faster queries
ProductSchema.index(
  { seller: 1, sku: 1 },
  { unique: true, partialFilterExpression: { sku: { $type: "string" } } }
);
ProductSchema.index({ seller: 1, status: 1 });
ProductSchema.index({ category: 1 });
ProductSchema.index({ subcategory: 1 });
ProductSchema.index({ brand: 1 });
ProductSchema.index({ status: 1 });
ProductSchema.index({ publish: 1 });
// Compound indexes for common queries
ProductSchema.index({ status: 1, publish: 1 }); // For getProducts
ProductSchema.index({ category: 1, status: 1, publish: 1 }); // For category products
ProductSchema.index({ subcategory: 1, status: 1, publish: 1 }); // For subcategory products
ProductSchema.index({
  productName: "text",
  smallDescription: "text",
  description: "text",
  tags: "text",
  pack: "text",
});

const Product = (mongoose.models.Product as mongoose.Model<IProduct>) || mongoose.model<IProduct>("Product", ProductSchema);

export default Product;
