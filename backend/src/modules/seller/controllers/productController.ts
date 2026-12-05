import { Request, Response } from "express";
import Product from "../../../models/Product";
import Seller from "../../../models/Seller";
import HeaderCategory from "../../../models/HeaderCategory";
import Category from "../../../models/Category";
import SubCategory from "../../../models/SubCategory";
import Shop from "../../../models/Shop";
import { asyncHandler } from "../../../utils/asyncHandler";
import { resolveSellerAllowedHeaderCategories, sellerDepartmentError } from "../../../services/sellerCategoryService";
import AppSettings from "../../../models/AppSettings";
import OrderItem from "../../../models/OrderItem";
import {
  MATERIAL_FIELDS,
  PRICE_REVIEW_FIELDS,
  applyStockOnly,
  variationsNeedReview,
  auditProduct,
  computeQualityFlags,
  configForProduct,
  describeProblems,
  ensureSkus,
  findSkuProblem,
  listingProblems,
  newListingContext,
  normalizeListingFields,
  notifyAdminsProductsSubmitted,
  ownerView,
  sameValue,
  stripProtectedFields,
  submissionProblems,
  trackedDiff,
} from "../../../services/productListingService";
import { cleanAttributes, resolveListingConfig } from "../../../services/listingConfigService";
import { uploadPrivateDocument, deletePrivateDocument, signedDocumentUrl } from "../../../services/sellerOnboardingService";

const sellerActor = (req: Request) => ({ actorType: "Seller" as const, actorId: (req as any).user?.userId });
const AUDITED_FIELDS = ["productName", "category", "subcategory", "brand", "mainImage", "price", "discPrice", "stock", "sku", "publish", "isReturnable", "maxReturnDays"];
const APPROVED_STATES = ["Active", "Inactive"];
const isDuplicateKey = (err: any) => err?.code === 11000;
// Photos for one option (e.g. a colour): web addresses only, at most 8.
const cleanOptionImages = (images: unknown): string[] | undefined =>
  Array.isArray(images) ? images.filter((u) => typeof u === "string" && /^https?:\/\//.test(u)).slice(0, 8) : undefined;
const MAX_VARIANT_AXES = 3;
// Option types a product varies by (e.g. RAM/Storage, Color): at most 3, each named with at least one value.
const cleanVariantAxes = (axes: unknown): { axes?: Array<{ name: string; values: string[] }>; error?: string } => {
  if (!Array.isArray(axes) || axes.length === 0) return { axes: undefined };
  if (axes.length > MAX_VARIANT_AXES) return { error: `A product can vary by at most ${MAX_VARIANT_AXES} option types` };
  const clean = axes.map((a: any) => ({
    name: String(a?.name || "").trim(),
    values: [...new Set<string>((Array.isArray(a?.values) ? a.values : []).map((v: any) => String(v).trim()).filter(Boolean))],
  }));
  if (clean.some((a) => !a.name || a.values.length === 0)) return { error: "Every option type needs a name and at least one value" };
  if (new Set(clean.map((a) => a.name.toLowerCase())).size !== clean.length) return { error: "Each option type can be used only once" };
  return { axes: clean };
};
// Which option types the seller shows together as one choice: only real option types, at least two, in axis order.
const cleanCombinedAxes = (raw: unknown, axes: Array<{ name: string; values: string[] }> | undefined): string[] => {
  if (!axes || !Array.isArray(raw)) return [];
  const wanted = new Set(raw.map((n) => String(n).trim()));
  const names = axes.map((a) => a.name).filter((n) => wanted.has(n));
  return names.length >= 2 ? names : [];
};
// A combination's own value for every axis, in axis order; null when one is missing or not offered.
const cleanVariationOptions = (options: unknown, axes: Array<{ name: string; values: string[] }>) => {
  const given = Array.isArray(options) ? options : [];
  const picked = axes.map((axis) => {
    const match = given.find((o: any) => String(o?.name || "").trim() === axis.name);
    const value = String(match?.value || "").trim();
    return axis.values.includes(value) ? { name: axis.name, value } : null;
  });
  return picked.every(Boolean) ? (picked as Array<{ name: string; value: string }>) : null;
};

/**
 * Validate that the seller is allowed to add products in the given header category.
 * Returns null if valid, or an error message string if invalid.
 */
async function validateSellerHeaderCategory(
  sellerId: string,
  headerCategoryId: string | undefined
): Promise<string | null> {
  if (!headerCategoryId) return null; // No header category provided, skip validation

  const seller = await Seller.findById(sellerId).select("categories");
  if (!seller) return "Seller not found";

  // Same rules as the department list the seller is shown (renames, admin "all" setting, etc.).
  return sellerDepartmentError(seller.categories, headerCategoryId);
}

/**
 * Create a new product
 */
export const createProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user.userId;

    // Ensure sellerId matches authenticated seller
    if (req.body.sellerId && req.body.sellerId !== sellerId) {
      return res.status(403).json({
        success: false,
        message: "You can only create products for your own account",
      });
    }
    // Sellers can't set review status, commission, ratings, etc. themselves.
    const productData = stripProtectedFields(req.body);
    // The guided listing flow opts in to the stricter (category-aware) requirements.
    const guided = req.body.guidedListing === true;
    delete (productData as any).guidedListing;

    // Validate seller is allowed to add products in the selected header category
    const categoryError = await validateSellerHeaderCategory(
      sellerId,
      productData.headerCategoryId
    );
    if (categoryError) {
      return res.status(403).json({
        success: false,
        message: categoryError,
      });
    }

    // Validate Category & Subcategory hierarchy
    const targetCategoryId = productData.categoryId || productData.category;
    const targetSubcategoryId = productData.subcategoryId || productData.subcategory;

    if (targetCategoryId) {
      const categoryObj = await Category.findById(targetCategoryId);
      if (!categoryObj) {
        return res.status(400).json({
          success: false,
          message: "Invalid product category ID provided",
        });
      }

      if (targetSubcategoryId) {
        const childInCat = await Category.findOne({ _id: targetSubcategoryId, parentId: targetCategoryId });
        const childInSub = await SubCategory.findOne({ _id: targetSubcategoryId, category: targetCategoryId });
        if (!childInCat && !childInSub) {
          return res.status(400).json({
            success: false,
            message: `Selected subcategory does not belong to category "${categoryObj.name}"`,
          });
        }
      }
    }

    // 2. Map fields to match Product model
    const newProductData: any = {
      ...productData,
      seller: sellerId, // Map sellerId to seller
      headerCategoryId: productData.headerCategoryId, // Map headerCategoryId
      category: productData.categoryId, // Map categoryId to category
      subcategory: productData.subcategoryId,
      subSubCategory: productData.subSubCategoryId,
      brand: productData.brandId,
      mainImage: productData.mainImageUrl, // Map mainImageUrl to mainImage
      galleryImages: productData.galleryImageUrls,
    };
    if (!newProductData.subSubCategory) delete newProductData.subSubCategory;

    // Map variations: Ensure 'title' from frontend is mapped to 'value' (or name) expected by Schema
    if (newProductData.variations) {
      newProductData.variations = newProductData.variations.map((v: any) => ({
        ...v,
        value: v.value || v.title, // Map title to value
        name: v.name || "Variation", // Default name
        discPrice: v.discPrice || 0,
        status: v.status || "Available",
        images: cleanOptionImages(v.images),
      }));
    }

    // 3. Set Price and Stock from Variations
    // The Product model requires a top-level price and stock
    if (newProductData.variations && newProductData.variations.length > 0) {
      // Use the price of the first variation as the base price
      newProductData.price = newProductData.variations[0].price;
      newProductData.discPrice = newProductData.variations[0].discPrice || 0;

      // Calculate total stock (sum of all variations)
      // Note: If any variation has stock 0 (unlimited), how should we handle top level?
      // For now, let's sum them up. If purely unlimited, logic might differ.
      newProductData.stock = newProductData.variations.reduce(
        (acc: number, curr: any) => acc + (parseInt(curr.stock) || 0),
        0
      );
    }

    // 4. Validate Price (Model requirement)
    if (newProductData.price === undefined || newProductData.price === null) {
      return res.status(400).json({
        success: false,
        message: "Product price is required (add at least one variation)",
      });
    }

    // 5. Clean up undefined fields
    if (!newProductData.headerCategoryId)
      delete newProductData.headerCategoryId;
    if (!newProductData.subcategory) delete newProductData.subcategory;
    if (!newProductData.brand) delete newProductData.brand;

    // Handle Tax: Frontend sends taxId, Model expects 'tax' (string) or something else?
    // Checking SellerAddProduct.tsx sending taxId -> formData.tax
    // Model Product.ts -> tax: { type: String }
    // Ideally we should store the Tax ID or Name. Since frontend sends ID, let's map it.
    if (productData.taxId) {
      newProductData.tax = productData.taxId;
    }

    // Validate variation prices
    for (const variation of productData.variations || []) {
      if (Number(variation.discPrice) > Number(variation.price)) {
        return res.status(400).json({
          success: false,
          message: `Discounted price (${variation.discPrice}) cannot be greater than price (${variation.price}) for variation ${variation.title}`,
        });
      }
    }

    // Every product and variation gets a SKU (generated if the seller left it blank),
    // unique within this seller's catalog.
    ensureSkus(sellerId, newProductData);
    const skuProblem = await findSkuProblem(sellerId, newProductData);
    if (skuProblem) return res.status(400).json({ success: false, message: skuProblem });

    // Guided-flow fields (condition, HSN, shipping, category attributes).
    const fieldError = normalizeListingFields(newProductData);
    if (fieldError) return res.status(400).json({ success: false, message: fieldError });
    if (newProductData.attributes !== undefined) {
      const config = await configForProduct(newProductData);
      const { values, errors } = cleanAttributes(config.attributes, newProductData.attributes);
      if (errors.length) return res.status(400).json({ success: false, message: errors[0], errors });
      newProductData.attributes = values;
    }
    if (guided) {
      newProductData.listingVersion = 2;
      newProductData.listingMethod = "single";
    }

    // 6. Catalog workflow: a seller can save a product as a Draft (still editing,
    // never sent to admin) or Submit it for review. Customer-facing queries only
    // ever show status:"Active", so both Draft and Pending stay hidden until an
    // admin approves the submission.
    newProductData.status = productData.saveAsDraft === true ? "Draft" : "Pending";
    newProductData.requiresApproval = true;
    newProductData.rejectionReason = undefined;

    // A draft may be incomplete; anything sent for review must be complete.
    if (newProductData.status === "Pending") {
      const problems = await listingProblems(newProductData);
      if (problems.length) {
        return res.status(400).json({ success: false, message: describeProblems(problems), data: { missing: problems } });
      }
      if (guided) newProductData.qualityFlags = await computeQualityFlags(newProductData);
    }

    // Set default values for other required fields if not provided
    // Handle Returnability
    if (productData.isReturnable !== undefined) {
      newProductData.isReturnable = productData.isReturnable === true || productData.isReturnable === "true";
    } else {
      newProductData.isReturnable = true; // Default to returnable unless specified false
    }
    // The return window is set by the admin per header category; a seller-sent value is ignored.
    delete newProductData.maxReturnDays;

    if (!newProductData.popular) newProductData.popular = false;
    if (!newProductData.dealOfDay) newProductData.dealOfDay = false;
    if (!newProductData.rating) newProductData.rating = 0;
    if (!newProductData.reviewsCount) newProductData.reviewsCount = 0;
    if (!newProductData.discount) newProductData.discount = 0;
    if (!newProductData.tags) newProductData.tags = [];

    // Handle Shop by Store fields
    if (productData.isShopByStoreOnly !== undefined) {
      newProductData.isShopByStoreOnly = productData.isShopByStoreOnly === true || productData.isShopByStoreOnly === "true";
    }
    if (productData.shopId) {
      newProductData.shopId = productData.shopId;
    } else if (newProductData.isShopByStoreOnly) {
      // If shop by store only is true but no shopId provided, set to null
      newProductData.shopId = null;
    }

    let product;
    try {
      product = await Product.create(newProductData);
    } catch (err: any) {
      if (isDuplicateKey(err)) {
        return res.status(400).json({ success: false, message: "One of the SKUs is already used by another of your products." });
      }
      throw err;
    }

    await auditProduct({
      product,
      ...sellerActor(req),
      action: product.status === "Draft" ? "CREATED_DRAFT" : "SUBMITTED",
    });
    if (product.status === "Pending") {
      const seller = await Seller.findById(sellerId).select("storeName");
      await notifyAdminsProductsSubmitted(seller?.storeName || "A seller", 1);
    }

    return res.status(201).json({
      success: true,
      message: "Product created successfully",
      data: product,
    });
  }
);

/**
 * Get seller's products with filters
 */
export const getProducts = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const {
    search,
    category,
    status,
    reviewStatus,
    stock,
    page = "1",
    limit = "10",
    sortBy = "createdAt",
    sortOrder = "desc",
  } = req.query;

  // Build query
  const query: any = { seller: sellerId };

  // Search by name, description, tag, SKU (product or variation), or an exact Product / Variation ID.
  if (search) {
    const term = String(search).trim();
    const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [
      { productName: rx },
      { smallDescription: rx },
      { tags: { $in: [rx] } },
      { sku: rx },
      { "variations.sku": rx },
    ];
    // A pasted ID: the table shows "<productId>-default" for products without variations.
    const id = term.replace(/-default$/, "");
    if (/^[a-f0-9]{24}$/i.test(id)) {
      query.$or.push({ _id: id }, { "variations._id": id });
    }
  }

  // Category filter
  if (category) {
    query.category = category;
  }

  // Status filter (publish, popular, dealOfDay)
  if (status) {
    if (status === "published") {
      query.publish = true;
    } else if (status === "unpublished") {
      query.publish = false;
    } else if (status === "popular") {
      query.popular = true;
    } else if (status === "dealOfDay") {
      query.dealOfDay = true;
    }
  }

  // Review-workflow filter: Draft / Pending / Active / Rejected / Inactive, or edits awaiting review
  if (reviewStatus === "RevisionPending") {
    query["pendingRevision.submittedAt"] = { $exists: true };
  } else if (["Draft", "Pending", "Active", "Rejected", "Inactive"].includes(reviewStatus as string)) {
    query.status = reviewStatus;
  }

  // Stock filter
  if (stock === "inStock") {
    query.stock = { $gt: 0 };
  } else if (stock === "outOfStock") {
    // Check for products where total stock is 0
    // This implies all variations are out of stock
    query.stock = 0;
  }

  // Pagination
  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;

  // Sort
  const sort: any = {};
  sort[sortBy as string] = sortOrder === "asc" ? 1 : -1;

  const products = await Product.find(query)
    .populate("category", "name")
    .populate("subcategory", "name")
    .populate("brand", "name")
    .populate("tax", "name rate")
    .sort(sort)
    .skip(skip)
    .limit(limitNum);

  const total = await Product.countDocuments(query);

  // Drafts show what is still missing, so the seller can see why they can't submit yet.
  const ctx = newListingContext();
  const rows = [];
  for (const p of products) {
    const json: any = p.toJSON();
    if (p.status === "Draft") json.missingFields = await listingProblems(p.toObject(), ctx);
    rows.push(json);
  }

  return res.status(200).json({
    success: true,
    message: "Products fetched successfully",
    data: rows,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum),
    },
  });
});

/**
 * Get product by ID
 */
export const getProductById = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user.userId;
    const { id } = req.params;

    // Prevent reserved route names from being treated as product IDs
    const reservedRoutes = ["shops", "brands"];
    if (reservedRoutes.includes(id)) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const product = await Product.findOne({ _id: id, seller: sellerId })
      .populate("category", "name")
      .populate("subcategory", "name subcategoryName")
      .populate("headerCategoryId", "name slug")
      .populate("brand", "name")
      .populate("tax", "name rate");

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product fetched successfully",
      data: ownerView(product),
    });
  }
);

/**
 * Update product
 */
export const updateProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user.userId;
    const { id } = req.params;
    // Owner, review status, commission, ratings etc. can never be changed from here.
    const updateData = stripProtectedFields(req.body);
    const guided = req.body.guidedListing === true;
    delete (updateData as any).guidedListing;

    if (process.env.NODE_ENV !== "production") {
      console.log("DEBUG updateProduct: sellerId from token:", sellerId, "productId:", id);
    }

    // Validate seller is allowed to update products to the selected header category
    const headerCategoryIdToValidate = updateData.headerCategoryId;
    if (headerCategoryIdToValidate) {
      const categoryError = await validateSellerHeaderCategory(
        sellerId,
        headerCategoryIdToValidate
      );
      if (categoryError) {
        return res.status(403).json({
          success: false,
          message: categoryError,
        });
      }
    }

    // Map frontend field names to model field names (same as createProduct)
    if (updateData.headerCategoryId !== undefined) {
      // Allow null/empty to clear header category
      updateData.headerCategoryId = updateData.headerCategoryId || null;
    }
    if (updateData.categoryId) {
      updateData.category = updateData.categoryId;
      delete updateData.categoryId;
    }
    if (updateData.subcategoryId) {
      updateData.subcategory = updateData.subcategoryId;
      delete updateData.subcategoryId;
    }
    if (updateData.subSubCategoryId !== undefined) {
      updateData.subSubCategory = updateData.subSubCategoryId || null;
      delete updateData.subSubCategoryId;
    }
    if (updateData.brandId) {
      updateData.brand = updateData.brandId;
      delete updateData.brandId;
    }
    if (updateData.taxId) {
      updateData.tax = updateData.taxId;
      delete updateData.taxId;
    }
    if (updateData.mainImageUrl) {
      updateData.mainImage = updateData.mainImageUrl;
      delete updateData.mainImageUrl;
    }
    if (updateData.galleryImageUrls) {
      updateData.galleryImages = updateData.galleryImageUrls;
      delete updateData.galleryImageUrls;
    }

    // Validate variations if provided
    if (updateData.variations) {
      if (updateData.variations.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Product must have at least one variation",
        });
      }

      // Forms that don't know about option types (the classic form) send variations
      // without `variantAxes`: keep the product's saved types and each variant's options.
      if (!("variantAxes" in req.body)) {
        const saved: any = await Product.findOne({ _id: id, seller: sellerId }).select("variantAxes variations").lean();
        if (saved?.variantAxes?.length) {
          updateData.variantAxes = saved.variantAxes;
          updateData.variations = updateData.variations.map((v: any) => {
            const match = (saved.variations || []).find(
              (s: any) => (v._id && String(s._id) === String(v._id)) || s.value === (v.value || v.title)
            );
            return v.options || !match?.options ? v : { ...v, options: match.options };
          });
        }
      }

      const { axes, error: axesError } = cleanVariantAxes(updateData.variantAxes);
      if (axesError) return res.status(400).json({ success: false, message: axesError });

      // Map variations and validate prices
      updateData.variations = updateData.variations.map((v: any) => ({
        ...v,
        value: v.value || v.title,
        name: v.name || "Variation",
        discPrice: v.discPrice || 0,
        status: v.status || "Available",
        images: cleanOptionImages(v.images),
        options: axes ? cleanVariationOptions(v.options, axes) : undefined,
        weightGrams: Number(v.weightGrams) > 0 ? Number(v.weightGrams) : undefined,
        isActive: v.isActive !== false,
      }));
      if (!updateData.variations.some((v: any) => v.isActive)) {
        return res.status(400).json({ success: false, message: "Keep at least one variant switched on" });
      }

      // Multi-option products: every combination names a value for each option
      // type, and no two combinations are the same.
      if (axes) {
        if (updateData.variations.some((v: any) => !v.options)) {
          return res.status(400).json({ success: false, message: "Every variant must have a value for each option type" });
        }
        const keys = updateData.variations.map((v: any) => v.options.map((o: any) => o.value).join("\u0000"));
        if (new Set(keys).size !== keys.length) {
          return res.status(400).json({ success: false, message: "The same option combination is listed twice" });
        }
      }
      updateData.variantAxes = axes;
      // Forms that don't send it leave the saved choice alone (only dropped types are removed).
      if ("combinedAxes" in req.body) {
        updateData.combinedAxes = cleanCombinedAxes(updateData.combinedAxes, axes);
      } else {
        const savedCombined: any = await Product.findOne({ _id: id, seller: sellerId }).select("combinedAxes").lean();
        updateData.combinedAxes = cleanCombinedAxes(savedCombined?.combinedAxes, axes);
      }

      for (const variation of updateData.variations) {
        if (Number(variation.discPrice) > Number(variation.price)) {
          return res.status(400).json({
            success: false,
            message: `Discounted price cannot be greater than price for variation ${variation.title || variation.value
              }`,
          });
        }
      }

      // Sync top-level price and stock from variations (same as createProduct)
      updateData.price = updateData.variations[0].price;
      updateData.discPrice = updateData.variations[0].discPrice || 0;
      updateData.stock = updateData.variations.reduce(
        (acc: number, curr: any) => acc + (parseInt(curr.stock) || 0),
        0
      );
    } else {
      // Option types only change together with the variants they describe.
      delete updateData.variantAxes;
      delete updateData.combinedAxes;
    }

    // Handle Shop by Store fields
    if (updateData.isShopByStoreOnly !== undefined) {
      updateData.isShopByStoreOnly = updateData.isShopByStoreOnly === true || updateData.isShopByStoreOnly === "true";
    }
    if (updateData.shopId !== undefined) {
      // Allow null to clear shopId
      updateData.shopId = updateData.shopId || null;
    } else if (updateData.isShopByStoreOnly === false) {
      // If shop by store only is false, clear shopId
      updateData.shopId = null;
    }

    // Use findOne and then save to trigger pre-save hooks
    const product = await Product.findOne({ _id: id, seller: sellerId });

    if (!product) {
      // Check if product exists at all
      const existingProduct = await Product.findById(id).select("seller");
      if (existingProduct) {
        console.log(
          "DEBUG updateProduct: product exists but owned by:",
          existingProduct.seller
        );
      }
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    delete updateData.maxReturnDays; // admin-controlled, per header category
    const submitForReview = updateData.submitForReview === true;
    delete updateData.submitForReview;
    delete updateData.saveAsDraft;

    // Guided-flow fields (condition, HSN, shipping, category attributes).
    const fieldError = normalizeListingFields(updateData);
    if (fieldError) return res.status(400).json({ success: false, message: fieldError });
    if (updateData.attributes !== undefined) {
      const pick = (a: string, b: string) => (updateData[a] !== undefined ? updateData[a] : (product as any)[b]);
      const config = await configForProduct({
        headerCategoryId: pick("headerCategoryId", "headerCategoryId"),
        category: pick("category", "category"),
        subcategory: pick("subcategory", "subcategory"),
        subSubCategory: pick("subSubCategory", "subSubCategory"),
      });
      const { values, errors } = cleanAttributes(config.attributes, updateData.attributes);
      if (errors.length) return res.status(400).json({ success: false, message: errors[0], errors });
      updateData.attributes = values;
    }

    // SKUs: keep the existing ones, fill any gaps, and keep them unique per seller.
    if (updateData.sku !== undefined || updateData.variations) {
      const skuInput: any = {
        sku: updateData.sku !== undefined ? updateData.sku : product.sku,
        variations: updateData.variations,
      };
      ensureSkus(sellerId, skuInput, product.sku);
      updateData.sku = skuInput.sku;
      if (updateData.variations) updateData.variations = skuInput.variations;
      const skuProblem = await findSkuProblem(
        sellerId,
        { sku: updateData.sku, variations: updateData.variations || (product.variations as any) },
        id
      );
      if (skuProblem) return res.status(400).json({ success: false, message: skuProblem });
    }

    // An already-approved listing keeps its approved version live. Edits to its details,
    // price, variants, SKU, weight and size wait for admin review; only stock applies now.
    const wasApproved = APPROVED_STATES.includes(product.status);
    let revisionChanged = false;
    if (wasApproved) {
      const revisionData: Record<string, any> = { ...((product.pendingRevision as any)?.data || {}) };
      const before = JSON.stringify(revisionData);

      // Variants: a stock-only change goes live; anything else (price, SKU, new/removed variant…) is reviewed.
      if (updateData.variations !== undefined) {
        const liveVariations: any[] = (product.variations as any) || [];
        const compareTo = revisionData.variations || liveVariations;
        if (variationsNeedReview(compareTo, updateData.variations)) {
          if (variationsNeedReview(liveVariations, updateData.variations)) revisionData.variations = updateData.variations;
          else delete revisionData.variations;
        } else if (revisionData.variations && !variationsNeedReview(liveVariations, updateData.variations)) {
          delete revisionData.variations; // edited back to what is live
        }
        updateData.variations = applyStockOnly(liveVariations, updateData.variations);
      }

      for (const field of [...MATERIAL_FIELDS, ...PRICE_REVIEW_FIELDS]) {
        if (updateData[field] === undefined) continue;
        const incoming = updateData[field] === "" ? null : updateData[field];
        if (sameValue((product as any)[field], incoming)) delete revisionData[field];
        else revisionData[field] = incoming;
        delete updateData[field];
      }
      if (JSON.stringify(revisionData) !== before) {
        revisionChanged = true;
        if (Object.keys(revisionData).length) {
          const problems = await listingProblems({ ...product.toObject(), ...updateData, ...revisionData });
          if (problems.length) {
            return res.status(400).json({ success: false, message: describeProblems(problems), data: { missing: problems } });
          }
          (product as any).pendingRevision = { data: revisionData, submittedAt: new Date() };
        } else {
          (product as any).pendingRevision = undefined;
        }
      }
    }

    const auditedBefore = trackedDiff(product, updateData, AUDITED_FIELDS);

    // Apply updates
    Object.assign(product, updateData);

    // Explicitly submitting a Draft or a corrected Rejected product (re)sends it
    // to admin review. A plain edit never silently resubmits or re-publishes it.
    let submitted = false;
    if (submitForReview && (product.status === "Draft" || product.status === "Rejected")) {
      if (guided) product.listingVersion = 2;
      const problems = await listingProblems(product.toObject());
      if (problems.length) {
        return res.status(400).json({ success: false, message: describeProblems(problems), data: { missing: problems } });
      }
      submitted = true;
      product.status = "Pending";
      product.rejectionReason = undefined;
      product.reviewStartedAt = undefined;
      product.reviewStartedBy = undefined;
      product.reviewStartedByName = undefined;
      if (product.listingVersion && product.listingVersion >= 2) {
        product.qualityFlags = await computeQualityFlags(product.toObject());
      }
    }

    // If variations were updated, mark as modified
    if (updateData.variations) {
      product.markModified("variations");
    }

    try {
      await product.save();
    } catch (err: any) {
      if (isDuplicateKey(err)) {
        return res.status(400).json({ success: false, message: "That SKU is already used by another of your products." });
      }
      throw err;
    }

    if (auditedBefore.length) {
      await auditProduct({ product, ...sellerActor(req), action: "UPDATED", changes: auditedBefore });
    }
    if (revisionChanged) {
      const data = (product.pendingRevision as any)?.data;
      await auditProduct({
        product,
        ...sellerActor(req),
        action: data ? "REVISION_SUBMITTED" : "REVISION_WITHDRAWN",
        // Old value kept next to the new one, so every edit can be traced later.
        changes: Object.keys(data || {}).map((field) => ({ field, from: (product as any)[field], to: data[field] })),
      });
    }
    if (submitted) {
      await auditProduct({ product, ...sellerActor(req), action: "RESUBMITTED" });
    }
    if (submitted || (revisionChanged && (product.pendingRevision as any)?.data)) {
      const seller = await Seller.findById(sellerId).select("storeName");
      await notifyAdminsProductsSubmitted(seller?.storeName || "A seller", 1);
    }

    // Re-populate for response
    const populatedProduct = await Product.findById(product._id)
      .populate("category", "name")
      .populate("subcategory", "subcategoryName")
      .populate("headerCategoryId", "name slug")
      .populate("brand", "name")
      .populate("tax", "name rate");

    const revisionPending = Boolean((product.pendingRevision as any)?.data);
    return res.status(200).json({
      success: true,
      message: revisionPending && revisionChanged
        ? "Saved. Your changes to the listing details are awaiting review; the approved version stays live until then."
        : "Product updated successfully",
      data: ownerView(populatedProduct),
    });
  }
);

/**
 * Delete product
 */
export const deleteProduct = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user.userId;
    const { id } = req.params;

    if (process.env.NODE_ENV !== "production") {
      console.log("DEBUG deleteProduct: sellerId from token:", sellerId, "productId:", id);
    }

    const existing = await Product.findOne({ _id: id, seller: sellerId });
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }
    if (await OrderItem.exists({ product: existing._id })) {
      return res.status(409).json({
        success: false,
        message: "This product has customer orders, so it can't be deleted. Unpublish it instead.",
      });
    }

    const product = await Product.findOneAndDelete({
      _id: id,
      seller: sellerId,
    });
    if (product) await auditProduct({ product, ...sellerActor(req), action: "DELETED", changes: [{ field: "status", from: product.status }] });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product deleted successfully",
    });
  }
);

/**
 * Update stock for a product variation
 */
export const updateStock = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const { id, variationId } = req.params;
  const { stock, status } = req.body;

  const product = await Product.findOne({ _id: id, seller: sellerId });

  if (!product) {
    return res.status(404).json({
      success: false,
      message: "Product not found",
    });
  }

  const variation: any = product.variations?.find(
    (v: any) => v._id?.toString() === variationId
  );
  if (!variation) {
    return res.status(404).json({
      success: false,
      message: "Variation not found",
    });
  }

  if (stock !== undefined) {
    variation.stock = stock;
    // Automatically update status based on stock
    if (stock === 0) {
      variation.status = "Sold out";
    } else if (stock > 0 && variation.status === "Sold out") {
      variation.status = "Available";
    }
  }
  if (status) {
    variation.status = status;
  }

  // Mark variations as modified since we updated a sub-document field
  product.markModified("variations");
  await product.save();

  return res.status(200).json({
    success: true,
    message: "Stock updated successfully",
    data: product,
  });
});

/**
 * Update product status (publish, popular, dealOfDay)
 */
export const updateProductStatus = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user.userId;
    const { id } = req.params;
    const { publish, popular, dealOfDay } = req.body;

    const updateData: any = {};
    if (publish !== undefined) updateData.publish = publish;
    if (popular !== undefined) updateData.popular = popular;
    if (dealOfDay !== undefined) updateData.dealOfDay = dealOfDay;

    const previous = await Product.findOne({ _id: id, seller: sellerId }).select("publish popular dealOfDay productName seller");
    const product = await Product.findOneAndUpdate(
      { _id: id, seller: sellerId },
      updateData,
      { new: true, runValidators: true }
    );

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const changes = trackedDiff(previous || {}, updateData, ["publish", "popular", "dealOfDay"]);
    if (changes.length) await auditProduct({ product, ...sellerActor(req), action: "VISIBILITY_CHANGED", changes });

    return res.status(200).json({
      success: true,
      message: "Product status updated successfully",
      data: product,
    });
  }
);

/**
 * Bulk update stock for multiple products/variations
 */
export const bulkUpdateStock = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user.userId;
    const { updates } = req.body; // Array of { productId, variationId, stock }

    if (!Array.isArray(updates)) {
      return res.status(400).json({
        success: false,
        message: "Updates must be an array",
      });
    }

    const results = [];
    for (const update of updates) {
      const { productId, variationId, stock } = update;

      const product = await Product.findOne({
        _id: productId,
        seller: sellerId,
      });
      if (product) {
        const variation: any = product.variations?.find(
          (v: any) => v._id?.toString() === variationId
        );
        if (variation) {
          variation.stock = stock;
          if (stock === 0) variation.status = "Sold out";
          else if (stock > 0 && variation.status === "Sold out")
            variation.status = "In stock";

          await product.save();
          results.push({ productId, variationId, success: true });
        } else {
          results.push({
            productId,
            variationId,
            success: false,
            message: "Variation not found",
          });
        }
      } else {
        results.push({
          productId,
          variationId,
          success: false,
          message: "Product not found",
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: "Bulk stock update processed",
      data: results,
    });
  }
);

/**
 * Download the CSV template for bulk product upload.
 */
export const getBulkUploadTemplate = asyncHandler(
  async (_req: Request, res: Response) => {
    const headers = [
      "productName",
      "headerCategory",
      "category",
      "subcategory",
      "brand",
      "smallDescription",
      "variationTitle",
      "price",
      "discPrice",
      "stock",
      "isReturnable",
      "maxReturnDays",
      "mainImageUrl",
      "sku",
    ];
    const example = [
      "Aashirvaad Atta 5kg",
      "Grocery",
      "Atta Rice & Dal",
      "Chakki Atta",
      "",
      "Whole wheat atta, stone-ground",
      "5kg",
      "250",
      "220",
      "50",
      "false",
      "",
      "https://example.com/atta.jpg",
      "ATTA-5KG",
    ];
    const csvContent = `${headers.join(",")}\n${example
      .map((v) => `"${v.replace(/"/g, '""')}"`)
      .join(",")}\n`;

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=exnshop_bulk_product_template.csv"
    );
    return res.status(200).send(csvContent);
  }
);

/**
 * Bulk upload products from a CSV file. Every row goes through the exact same
 * validation and admin-approval gate as a single product add (status: "Pending"),
 * just applied 1000-rows-at-a-time instead of one at a time.
 */
export const bulkUploadProducts = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user.userId;

    if (!(req as any).file) {
      return res.status(400).json({
        success: false,
        message: "Please upload a CSV file",
      });
    }

    const seller = await Seller.findById(sellerId).select("categories storeName");
    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }
    const sellerRecord = seller;
    // Same department rules as the seller's department list (resolved once for the whole file).
    const allowedDepartmentIds = new Set(
      (await resolveSellerAllowedHeaderCategories(seller.categories)).map((d: any) => String(d._id))
    );

    const csvParser = require("csv-parser");
    const { Readable } = require("stream");

    const rows: any[] = await new Promise((resolve, reject) => {
      const parsed: any[] = [];
      Readable.from((req as any).file.buffer)
        .pipe(csvParser())
        .on("data", (row: any) => parsed.push(row))
        .on("end", () => resolve(parsed))
        .on("error", (err: Error) => reject(err));
    });

    if (rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "CSV file has no data rows",
      });
    }
    if (rows.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "A single bulk upload is limited to 1000 rows. Please split your file.",
      });
    }

    const errors: { row: number; reason: string }[] = [];
    let successCount = 0;
    let draftCount = 0;

    // Cache category/brand lookups across rows to avoid redundant queries on large files.
    const headerCategoryCache = new Map<string, any>();
    const categoryCache = new Map<string, any>();
    const subCategoryCache = new Map<string, any>();
    const brandCache = new Map<string, any>();

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2; // +1 for header row, +1 for 1-indexing
      const row = rows[i];

      try {
        const productName = (row.productName || "").trim();
        if (!productName) {
          errors.push({ row: rowNum, reason: "productName is required" });
          continue;
        }

        const price = Number(row.price);
        if (!price || isNaN(price) || price <= 0) {
          errors.push({ row: rowNum, reason: "price must be a positive number" });
          continue;
        }

        const discPrice = row.discPrice ? Number(row.discPrice) : 0;
        if (discPrice && discPrice > price) {
          errors.push({ row: rowNum, reason: "discPrice cannot be greater than price" });
          continue;
        }

        const stock = row.stock !== undefined && row.stock !== "" ? Number(row.stock) : 0;
        if (isNaN(stock) || stock < 0) {
          errors.push({ row: rowNum, reason: "stock must be a non-negative number" });
          continue;
        }

        // Header category (required, must be one the seller is allowed to sell in)
        let headerCategoryDoc: any = null;
        const headerCategoryName = (row.headerCategory || "").trim();
        if (headerCategoryName) {
          const cacheKey = headerCategoryName.toLowerCase();
          if (headerCategoryCache.has(cacheKey)) {
            headerCategoryDoc = headerCategoryCache.get(cacheKey);
          } else {
            headerCategoryDoc = await HeaderCategory.findOne({
              name: new RegExp(`^${headerCategoryName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
            });
            headerCategoryCache.set(cacheKey, headerCategoryDoc);
          }
          if (!headerCategoryDoc) {
            errors.push({ row: rowNum, reason: `Department "${headerCategoryName}" not found` });
            continue;
          }
          if (!allowedDepartmentIds.has(String(headerCategoryDoc._id))) {
            errors.push({
              row: rowNum,
              reason: `You are not authorized to add products in "${headerCategoryDoc.name}"`,
            });
            continue;
          }
        }

        // Category (optional)
        let categoryDoc: any = null;
        const categoryName = (row.category || "").trim();
        if (categoryName) {
          const cacheKey = categoryName.toLowerCase();
          if (categoryCache.has(cacheKey)) {
            categoryDoc = categoryCache.get(cacheKey);
          } else {
            categoryDoc = await Category.findOne({
              name: new RegExp(`^${categoryName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
            });
            categoryCache.set(cacheKey, categoryDoc);
          }
          if (!categoryDoc) {
            errors.push({ row: rowNum, reason: `Category "${categoryName}" not found` });
            continue;
          }
        }

        // Subcategory (optional)
        let subCategoryDoc: any = null;
        const subCategoryName = (row.subcategory || "").trim();
        if (subCategoryName) {
          const cacheKey = subCategoryName.toLowerCase();
          if (subCategoryCache.has(cacheKey)) {
            subCategoryDoc = subCategoryCache.get(cacheKey);
          } else {
            subCategoryDoc = await SubCategory.findOne({
              subcategoryName: new RegExp(`^${subCategoryName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
            });
            subCategoryCache.set(cacheKey, subCategoryDoc);
          }
          // Not found is non-fatal for subcategory — just leave it unset.
        }

        // Brand (optional)
        let brandDoc: any = null;
        const brandName = (row.brand || "").trim();
        if (brandName) {
          const cacheKey = brandName.toLowerCase();
          if (brandCache.has(cacheKey)) {
            brandDoc = brandCache.get(cacheKey);
          } else {
            const Brand = require("../../../models/Brand").default;
            brandDoc = await Brand.findOne({
              name: new RegExp(`^${brandName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
            });
            brandCache.set(cacheKey, brandDoc);
          }
          // Not found is non-fatal for brand — just leave it unset.
        }

        const isReturnable = String(row.isReturnable).toLowerCase() !== "false";
        const variationTitle = (row.variationTitle || "Default").trim();

        const doc: any = {
          seller: sellerId,
          productName,
          headerCategoryId: headerCategoryDoc?._id,
          category: categoryDoc?._id,
          subcategory: subCategoryDoc?._id,
          brand: brandDoc?._id,
          smallDescription: (row.smallDescription || "").trim() || undefined,
          mainImage: (row.mainImageUrl || "").trim() || undefined,
          galleryImages: [],
          price,
          discPrice,
          stock,
          sku: (row.sku || "").trim() || undefined,
          isReturnable,
          variations: [
            {
              name: "Variation",
              value: variationTitle,
              price,
              discPrice,
              stock,
              status: stock > 0 ? "In stock" : "Sold out",
            },
          ],
          publish: true,
          popular: false,
          dealOfDay: false,
          tags: [],
          totalAllowedQuantity: 10,
          requiresApproval: true,
          listingMethod: "bulk",
        };

        ensureSkus(sellerId, doc);
        const skuProblem = await findSkuProblem(sellerId, doc);
        if (skuProblem) {
          errors.push({ row: rowNum, reason: skuProblem });
          continue;
        }

        // Same admin-approval gate as a single product add — but only complete
        // rows are sent for review; the rest are saved as drafts to finish later.
        const missing = submissionProblems(doc);
        doc.status = missing.length ? "Draft" : "Pending";

        const created = await Product.create(doc);
        await auditProduct({ product: created, ...sellerActor(req), action: "CREATED_BULK" });
        if (missing.length) {
          draftCount++;
          errors.push({ row: rowNum, reason: `Saved as a draft (not sent for review): missing ${missing.join(", ")}` });
        } else {
          successCount++;
        }
      } catch (err: any) {
        errors.push({ row: rowNum, reason: err.message || "Unknown error" });
      }
    }

    if (successCount > 0) {
      await notifyAdminsProductsSubmitted(sellerRecord?.storeName || "A seller", successCount);
    }

    const failedCount = errors.length - draftCount;
    return res.status(200).json({
      success: true,
      message: `Processed ${rows.length} rows: ${successCount} submitted for review${draftCount ? `, ${draftCount} saved as drafts (incomplete)` : ""}, ${failedCount} failed.`,
      data: {
        totalRows: rows.length,
        successCount,
        draftCount,
        errorCount: failedCount,
        errors,
      },
    });
  }
);

/**
 * Get all active shops (for seller to select when creating shop-by-store-only products)
 */
export const getShops = asyncHandler(async (_req: Request, res: Response) => {
  const shops = await Shop.find({ isActive: true })
    .select("_id name storeId image")
    .sort({ order: 1, name: 1 })
    .lean();

  return res.status(200).json({
    success: true,
    message: "Shops fetched successfully",
    data: shops || [],
  });
});

/**
 * Get header categories that the seller is allowed to sell in
 * (based on categories selected during registration)
 */
export const getAllowedHeaderCategories = asyncHandler(
  async (req: Request, res: Response) => {
    const sellerId = (req as any).user.userId;

    const seller = await Seller.findById(sellerId).select("categories");
    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    const headerCategories = await resolveSellerAllowedHeaderCategories(seller.categories);

    // The return window is set by the admin per header category. Sellers only see it.
    const settings = await AppSettings.getSettings();
    const defaultWindow = settings?.returnConfig?.defaultReturnWindowDays ?? 7;
    const data = (headerCategories as any[]).map((h) => ({
      ...(h.toObject ? h.toObject() : h),
      effectiveReturnWindowDays: typeof h.returnWindowDays === "number" ? h.returnWindowDays : defaultWindow,
    }));

    return res.status(200).json({
      success: true,
      message: "Allowed header categories fetched successfully",
      data,
    });
  }
);

/**
 * PATCH /products/:id/stock
 * Set how many units the seller has, from the product list (no full edit, no re-review).
 * Body: { stock } for a product without variants, or { variations: [{ id, stock }] }.
 * Product stock is the sum of its variants' stock (the model syncs it on save).
 */
export const setProductStock = asyncHandler(async (req: Request, res: Response) => {
  const sellerId = (req as any).user.userId;
  const product: any = await Product.findOne({ _id: req.params.id, seller: sellerId });
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  const valid = (n: any) => Number.isInteger(Number(n)) && Number(n) >= 0 && Number(n) <= 100000;
  const hasVariants = Array.isArray(product.variations) && product.variations.length > 0;

  if (hasVariants) {
    const list: any[] = Array.isArray(req.body?.variations) ? req.body.variations : [];
    if (list.length === 0) {
      return res.status(400).json({ success: false, message: "Send the stock for each variant" });
    }
    for (const u of list) {
      const v = product.variations.find((x: any) => String(x._id) === String(u?.id));
      if (!v) return res.status(404).json({ success: false, message: "Variant not found" });
      if (!valid(u.stock)) return res.status(400).json({ success: false, message: "Stock must be a whole number from 0 to 100000" });
      v.stock = Number(u.stock);
      if (v.stock === 0) v.status = "Sold out";
      else if (v.status === "Sold out") v.status = "Available";
    }
    product.markModified("variations");
  } else {
    if (!valid(req.body?.stock)) {
      return res.status(400).json({ success: false, message: "Stock must be a whole number from 0 to 100000" });
    }
    product.stock = Number(req.body.stock);
  }

  await product.save();
  return res.status(200).json({
    success: true,
    message: "Stock updated",
    data: {
      stock: product.stock,
      variations: (product.variations || []).map((v: any) => ({ id: String(v._id), stock: v.stock, status: v.status })),
    },
  });
});
