import { Request, Response } from "express";
import Product from "../../../models/Product";
import Category from "../../../models/Category";
import SubCategory from "../../../models/SubCategory";
import Shop from "../../../models/Shop";
import HeaderCategory from "../../../models/HeaderCategory";
import HomeSection from "../../../models/HomeSection";
import BestsellerCard from "../../../models/BestsellerCard";
import LowestPricesProduct from "../../../models/LowestPricesProduct";
import PromoStrip from "../../../models/PromoStrip";
import HomePageContent, { HOME_PAGE_CONTENT_CACHE_KEY } from "../../../models/HomePageContent";
import Seller from "../../../models/Seller";
import { parseChannelQueryParam, sellerIdsForLocation } from "../../../utils/commerceChannelHelper";
import mongoose from "mongoose";
import { cache } from "../../../utils/cache";
import { findSellersWithinRange } from "../../../utils/locationHelper";

// Helper function to fetch data for a home section based on its configuration
async function fetchSectionData(
  section: any,
  nearbySellerIds?: mongoose.Types.ObjectId[],
  hasUserLocation?: boolean,
  shouldRestrictToNearby?: boolean
): Promise<any[]> {
  try {
    const { categories, subCategories, displayType, limit } = section;

    // If displayType is "subcategories", fetch subcategories
    if (displayType === "subcategories") {
      let subcategoryQuery: any = {};
      let specificIds: string[] = [];
      let results: any[] = [];
      let parentCategoryIds: string[] = [];

      // If specific subcategories are selected, use them
      if (subCategories && subCategories.length > 0) {
        specificIds = subCategories
          .map((sub: any) => (sub ? (sub._id ? sub._id.toString() : (typeof sub === 'string' ? sub : null)) : null))
          .filter(Boolean);

        if (specificIds.length > 0) {
          subcategoryQuery._id = { $in: specificIds };
        }
      }

      // If no specific subcategories selected, fallback to fetching by parent categories
      if (specificIds.length === 0 && categories && categories.length > 0) {
        parentCategoryIds = categories
          .map((cat: any) => (cat ? (cat._id ? cat._id.toString() : (typeof cat === 'string' ? cat : null)) : null))
          .filter(Boolean);

        if (parentCategoryIds.length > 0) {
          subcategoryQuery.category = { $in: parentCategoryIds };
        }
      }

      // 1. Fetch from SubCategory collection
      if (Object.keys(subcategoryQuery).length > 0) {
        const subcategories = await SubCategory.find(subcategoryQuery)
          .select("name image order category translations")
          .sort({ order: 1 })
          .limit(limit || 10)
          .lean();

        const mappedSubs = subcategories.map((sub: any) => ({
          id: sub._id ? sub._id.toString() : "",
          subcategoryId: sub._id ? sub._id.toString() : "",
          categoryId: sub.category ? (typeof sub.category === 'object' && sub.category !== null ? sub.category._id?.toString() || "" : sub.category.toString()) : "",
          name: sub.name || "",
          image: sub.image || "",
          slug: sub.name ? sub.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") : (sub._id ? sub._id.toString() : ""),
          type: "subcategory",
          translations: sub.translations || {},
        }));

        results.push(...mappedSubs);
      }

      // 2. Fallback or Specific ID check in Category Collection
      // Case A: Specific IDs were provided but not found in SubCategory
      if (specificIds.length > 0) {
        const foundSubIds = results.map((r) => r.id);
        const missingIds = specificIds.filter(
          (id) => !foundSubIds.includes(id)
        );

        if (missingIds.length > 0) {
          const foundCategories = await Category.find({
            _id: { $in: missingIds },
            status: "Active",
          })
            .select("name image slug parentId translations")
            .lean();

          const mappedCats = foundCategories.map((c: any) => {
            const hasParent = c.parentId != null;
            return {
              id: c._id ? c._id.toString() : "",
              subcategoryId: hasParent ? (c._id ? c._id.toString() : "") : undefined,
              categoryId: hasParent
                ? (c.parentId ? (typeof c.parentId === 'object' ? c.parentId._id?.toString() : c.parentId.toString()) : "")
                : c.slug || (c._id ? c._id.toString() : ""),
              name: c.name || "",
              image: c.image || "",
              slug: c.slug || "",
              type: hasParent ? "subcategory" : "category",
              translations: c.translations || {},
            };
          });

          results.push(...mappedCats);
        }
      }
      // Case B: No specific IDs, so we relied on parentCategoryIds.
      // We found SubCategories (maybe), but we ALSO need to check for child Categories (self-referenced).
      else if (parentCategoryIds.length > 0) {
        // Search Category collection where parentId matches
        const childCategories = await Category.find({
          parentId: { $in: parentCategoryIds },
          status: "Active",
        })
          .select("name image slug parentId translations")
          .sort({ order: 1 })
          .limit(limit || 10)
          .lean();

        const mappedChildCats = childCategories.map((c: any) => ({
          id: c._id ? c._id.toString() : "",
          subcategoryId: c._id ? c._id.toString() : "",
          categoryId: c.parentId ? (typeof c.parentId === 'object' ? c.parentId._id?.toString() : c.parentId.toString()) : (c.slug || (c._id ? c._id.toString() : "")),
          name: c.name || "",
          image: c.image || "",
          slug: c.slug || "",
          type: "subcategory",
          translations: c.translations || {},
        }));

        results.push(...mappedChildCats);
      }

      return results;
    }

    // If displayType is "products", fetch products
    if (displayType === "products") {
      const query: any = {
        status: "Active",
        publish: true,
        // Exclude shop-by-store-only products from home sections
        $or: [
          { isShopByStoreOnly: { $ne: true } },
          { isShopByStoreOnly: { $exists: false } },
        ],
      };

      // If a location or channel restriction was requested, honor it even down to
      // zero matching sellers — never silently show every seller's products.
      if (shouldRestrictToNearby) {
        query.seller = { $in: nearbySellerIds || [] };
      }

      // Only filter by category if categories are explicitly selected
      if (categories && categories.length > 0) {
        const categoryIds = categories
          .map((cat: any) => (cat ? cat._id || cat : null))
          .filter(Boolean);

        if (categoryIds.length > 0) {
          query.category = { $in: categoryIds };
        }
      }

      // Only filter by subcategory if subcategories are explicitly selected
      if (subCategories && subCategories.length > 0) {
        const subCategoryIds = subCategories
          .map((sub: any) => (sub ? sub._id || sub : null))
          .filter(Boolean);

        if (subCategoryIds.length > 0) {
          query.subcategory = { $in: subCategoryIds };
        }
      }

      const products = await Product.find(query)
        .sort({ createdAt: -1 }) // Show newest items first
        .limit(limit || 8)
        .select("productName mainImage price discPrice compareAtPrice mrp discount rating reviewsCount pack seller variations shopId translations")
        .populate("seller", "storeName sellerName viewCustomerDetails channels")
        .populate("shopId", "name")
        .lean();

      return products.map((p: any) => {
        const sellerIdStr = p.seller ? (typeof p.seller === 'object' && p.seller !== null ? p.seller._id?.toString() : p.seller.toString()) : null;
        const isAvailable = nearbySellerIds && nearbySellerIds.length > 0 && sellerIdStr
          ? nearbySellerIds.some(id => id && id.toString() === sellerIdStr)
          : false;

        const sellerObj = typeof p.seller === 'object' && p.seller !== null ? p.seller : null;
        const shopObj = typeof p.shopId === 'object' && p.shopId !== null ? p.shopId : null;
        const isSellerVisible = sellerObj ? sellerObj.viewCustomerDetails !== false : true;
        const storeName = isSellerVisible ? (sellerObj?.storeName || sellerObj?.sellerName || null) : null;
        const shopName = shopObj?.name || storeName || null;

        return {
          id: p._id ? p._id.toString() : "",
          productId: p._id ? p._id.toString() : "",
          name: p.productName || "",
          productName: p.productName || "",
          image: p.mainImage || "",
          mainImage: p.mainImage || "",
          price: p.price,
          discPrice: p.discPrice || 0,
          compareAtPrice: p.compareAtPrice || 0,
          mrp: p.compareAtPrice || p.mrp || p.price || 0,
          variations: p.variations || [],
          discount:
            p.discount ||
            ((p.compareAtPrice || p.mrp) && p.price
              ? Math.round((((p.compareAtPrice || p.mrp) - p.price) / (p.compareAtPrice || p.mrp)) * 100)
              : 0),
          productImages: p.mainImage ? [p.mainImage] : [],
          rating: p.rating || 0,
          reviewsCount: p.reviewsCount || 0,
          reviews: p.reviewsCount || 0,
          pack: p.pack || "",
          type: "product",
          isAvailable,
          seller: p.seller,
          storeName,
          shopName,
          translations: p.translations || {},
        };
      });

    }

    // If displayType is "categories", fetch the selected categories themselves
    if (displayType === "categories") {
      // If categories are specified, fetch those specific categories
      if (categories && categories.length > 0) {
        const categoryIds = categories.map((cat: any) => (cat ? (cat._id || cat) : null)).filter(Boolean);

        const fetchedCategories = await Category.find({
          _id: { $in: categoryIds },
          status: "Active",
        })
          .select("name image slug translations")
          .sort({ order: 1 })
          .limit(limit || 8)
          .lean();

        return fetchedCategories.map((c: any) => ({
          id: c._id ? c._id.toString() : "",
          categoryId: c.slug || (c._id ? c._id.toString() : ""), // Use slug for SEO-friendly URLs, fallback to _id
          name: c.name || "",
          image: c.image || "",
          slug: c.slug || "",
          type: "category",
          translations: c.translations || {},
        }));
      } else {
        // If no categories specified, return empty array
        return [];
      }
    }

    return [];
  } catch (error) {
    console.error("Error fetching section data:", error);
    return [];
  }
}

// Get Home Page Content
export const getHomeContent = async (req: Request, res: Response) => {
  const { headerCategorySlug, latitude, longitude, mode } = req.query; // Get header category slug, location and browsing channel from query params

  try {
    // Find sellers within user's location range
    const userLat = latitude ? parseFloat(latitude as string) : null;
    const userLng = longitude ? parseFloat(longitude as string) : null;

    const hasUserLocation =
      userLat !== null &&
      userLng !== null &&
      !isNaN(userLat) &&
      !isNaN(userLng);

    // Quick and E-commerce are separate catalogs to the customer — a seller
    // registered only for Quick must never show up while the customer is
    // browsing in "Shop All" (ECommerce) mode, and vice versa.
    const channel = parseChannelQueryParam(mode);
    let nearbySellerIds: mongoose.Types.ObjectId[] = [];
    if (hasUserLocation) {
      nearbySellerIds = await sellerIdsForLocation(userLat, userLng, channel);
    } else if (channel) {
      nearbySellerIds = await Seller.find({ channels: channel, status: "Approved" }).distinct("_id");
    }
    // Whether a location or channel restriction was actually requested. When true,
    // sections below must filter to `nearbySellerIds` even if it's empty (i.e. show
    // nothing for that section) — NOT fall back to showing every seller's products,
    // which would leak a Quick-only seller's items into "Shop All"/ECommerce browsing
    // (or vice versa) whenever no sellers happened to match the requested channel.
    const shouldRestrictToNearby = hasUserLocation || !!channel;

    // The sections below are independent of each other (they only need
    // nearbySellerIds), so each runs as its own promise and they are awaited
    // together — one round of database latency instead of a dozen in a row.

    // 1. Featured / Bestsellers - Get bestseller cards from admin configuration
    const bestsellersP = (async () => {
    const bestsellerCards = await BestsellerCard.find({
      isActive: true,
    })
      .populate("category", "name slug image translations")
      .sort({ order: 1 })
      .limit(6)
      .lean();

    // For each bestseller card, get 4 products from the associated category
    const bestsellers = await Promise.all(
      bestsellerCards
        .filter((card: any) => card && card.category)
        .map(async (card: any) => {
          const categoryId = card.category?._id || card.category;
          if (!categoryId) return null;

          // Get category and any child subcategories
          const childCats = await Category.find({ parentId: categoryId }).select("_id").lean();
          const allCategoryIds = [categoryId, ...childCats.map((c: any) => c._id)];

          // Build product query for images
          const productQuery: any = {
            $or: [
              { category: { $in: allCategoryIds } },
              { subcategory: { $in: allCategoryIds } }
            ],
            status: "Active",
            publish: true,
          };

          // When a location or channel restriction was requested, honor it even if
          // it yields zero matching sellers.
          if (shouldRestrictToNearby) {
            productQuery.seller = { $in: nearbySellerIds };
          }

          // Fetch 4 active products from the category for preview images
          const categoryProducts = await Product.find(productQuery)
            .select("productName mainImage galleryImages translations")
            .sort({ createdAt: -1 })
            .limit(4)
            .lean();

          // Extract exactly 4 product images (prefer mainImage, fallback to galleryImages[0])
          const productImages: string[] = [];
          categoryProducts.forEach((product: any) => {
            if (productImages.length < 4 && product.mainImage) {
              productImages.push(product.mainImage);
            }
          });

          // If we have less than 4 products, try to use gallery images
          if (productImages.length < 4) {
            categoryProducts.forEach((product: any) => {
              if (
                productImages.length < 4 &&
                product.galleryImages &&
                product.galleryImages.length > 0
              ) {
                productImages.push(product.galleryImages[0]);
              }
            });
          }

          // Ensure we have exactly 4 images (pad with first image if needed)
          while (productImages.length < 4 && productImages[0]) {
            productImages.push(productImages[0]);
          }

          return {
            id: card._id ? card._id.toString() : "",
            categoryId: categoryId ? (typeof categoryId === 'object' && categoryId !== null ? categoryId._id?.toString() || "" : categoryId.toString()) : "",
            name: card.name || "",
            productImages: productImages.slice(0, 4),
            productCount: categoryProducts.length,
            translations: card.translations || {},
          };
        })
    );

    return bestsellers.filter(Boolean);
    })();

    // 2. Lowest Prices Products - Get admin-selected products
    // We fetch these irrespective of location radius to show preview on home page
    const lowestPricesP = (async () => {
    const lowestPricesProductsQuery: any = {
      isActive: true,
    };

    const lowestPricesProducts = await LowestPricesProduct.find(
      lowestPricesProductsQuery
    )
      .populate({
        path: "product",
        select:
          "productName mainImage price discPrice compareAtPrice mrp discount status publish category subcategory seller variations shopId translations",
        populate: [
          { path: "seller", select: "storeName sellerName channels" },
          { path: "shopId", select: "name" },
        ],
        match: {
          status: "Active",
          publish: true,
        },
      })
      .sort({ order: 1 })
      .lean();

    // Filter out any products that were null (due to match condition or deletion)
    return lowestPricesProducts
      .filter((item: any) => item && item.product)
      .map((item: any) => {
        const product = item.product;
        const sellerIdStr = product.seller ? (typeof product.seller === 'object' && product.seller !== null ? product.seller._id?.toString() : product.seller.toString()) : null;
        // Check if the product's seller is within range
        const isAvailable = nearbySellerIds && nearbySellerIds.length > 0 && sellerIdStr
          ? nearbySellerIds.some(id => id && id.toString() === sellerIdStr)
          : false;

        const sellerObj = typeof product.seller === 'object' && product.seller !== null ? product.seller : null;
        const shopObj = typeof product.shopId === 'object' && product.shopId !== null ? product.shopId : null;
        const storeName = sellerObj?.storeName || sellerObj?.sellerName || null;
        const shopName = shopObj?.name || storeName || null;

        return {
          id: product._id ? product._id.toString() : "",
          _id: product._id ? product._id.toString() : "",
          productName: product.productName || "",
          name: product.productName || "",
          mainImage: product.mainImage || "",
          imageUrl: product.mainImage || "",
          price: product.price,
          discPrice: product.discPrice || 0,
          compareAtPrice: product.compareAtPrice || product.mrp || product.price,
          mrp: product.mrp || product.compareAtPrice || product.price,
          discount: product.discount || (product.mrp && product.price ? Math.round(((product.mrp - product.price) / product.mrp) * 100) : 0),
          variations: product.variations || [],
          categoryId: product.category ? (typeof product.category === 'object' && product.category !== null ? product.category._id?.toString() || "" : product.category.toString()) : "",
          subcategory: product.subcategory ? (typeof product.subcategory === 'object' && product.subcategory !== null ? product.subcategory._id?.toString() || "" : product.subcategory.toString()) : "",
          status: product.status,
          publish: product.publish,
          isAvailable,
          seller: product.seller,
          storeName,
          shopName,
          translations: product.translations || {},
        };
      })
      // Restrict to in-range/in-channel products whenever a location or channel was
      // requested — including down to zero results, never a silent fallback to
      // showing every seller's products regardless of channel.
      .filter((p: any) => {
        if (shouldRestrictToNearby) {
          return p.isAvailable === true;
        }
        return true;
      });
    })();

    // 3. Categories for Tiles (Grocery, Snacks, etc)
    const categoriesP = Category.find({
      status: "Active",
    })
      .select("name image icon color slug translations")
      .sort({ order: 1 });

    // 4. Shop By Store - Fetch from database
    const shopsP = (async () => {
    const shopDocuments = await Shop.find({ isActive: true })
      .populate("category", "name slug translations")
      .sort({ order: 1, createdAt: -1 })
      .lean();

    // Transform shop data to match frontend expected format and include preview images
    const shops = await Promise.all(
      shopDocuments.map(async (shop: any) => {
        let productImages: string[] = [];

        if (shop.products && shop.products.length > 0) {
          const validProdIds = shop.products.filter(Boolean);
          const shopProducts = await Product.find({
            _id: { $in: validProdIds.slice(0, 4) },
            status: "Active",
            publish: true,
            ...(shouldRestrictToNearby ? { seller: { $in: nearbySellerIds } } : {}),
          })
            .select("mainImage")
            .lean();

          productImages = shopProducts.map((p: any) => p.mainImage).filter(Boolean);
        }

        return {
          id: shop.storeId || (shop._id ? shop._id.toString() : ""),
          name: shop.name || "",
          image: shop.image || "",
          productImages, // Include preview images irrespective of location
          slug: shop.storeId || (shop._id ? shop._id.toString() : ""),
          category: shop.category,
          productIds: (shop.products || []).filter(Boolean).map((p: any) => (typeof p === 'object' && p !== null && p._id ? p._id.toString() : p ? p.toString() : "")),
          bgColor: shop.bgColor || "bg-neutral-50",
          translations: shop.translations || {},
        };
      })
    );

    // When a location or channel restriction was requested, only show shops that have
    // in-range/in-channel products.
    return shouldRestrictToNearby
      ? shops.filter((s: any) => Array.isArray(s.productImages) && s.productImages.length > 0)
      : shops;
    })();

    // 5. Trending Items (Fetch some popular categories or products)
    const trendingP = (async () => {
    const trendingCategories = await Category.find({
      status: "Active",
    })
      .limit(5)
      .select("name image slug translations");

    return trendingCategories.map((c: any) => ({
      id: c._id ? c._id.toString() : "",
      name: c.name || "",
      image: c.image || `/assets/categories/${c.slug}.jpg`,
      type: "category",
      translations: c.translations || {},
    }));
    })();

    // 6. Personal Care Subcategories - Now handled by dynamic sections

    // 7. Cooking Ideas (Fetch some products from 'Food' or 'Grocery' categories)
    // We fetch these irrespective of location radius to show preview images
    const cookingIdeasP = (async () => {
    const foodProductsQuery: any = {
      status: "Active",
      publish: true,
    };

    // When a location or channel restriction was requested, honor it even if it
    // yields zero matching sellers.
    if (shouldRestrictToNearby) {
      foodProductsQuery.seller = { $in: nearbySellerIds };
    }

    const foodProducts = await Product.find(foodProductsQuery)
      .limit(3)
      .select("productName mainImage translations");

    return foodProducts.map((p: any) => ({
      id: p._id ? p._id.toString() : "",
      title: p.productName || "",
      image: p.mainImage || "",
      productId: p._id ? p._id.toString() : "",
      translations: p.translations || {},
    }));
    })();

    // 8. Promo Cards (Dynamic - Categories with headerCategoryId)
    const promoCardsP = (async () => {
    // Fetch root categories (parentId: null) that have a headerCategoryId assigned and are Active
    // If headerCategorySlug is provided, filter by that specific header category
    // Include their child categories (subcategories) with images

    // Build query for categories
    const categoryQuery: any = {
      headerCategoryId: { $exists: true, $ne: null },
      status: "Active",
      parentId: null, // Only root categories (not subcategories themselves)
    };

    // If headerCategorySlug is provided, find the header category and filter by it
    if (headerCategorySlug && headerCategorySlug !== "all") {
      const headerCategory = await HeaderCategory.findOne({
        slug: headerCategorySlug,
        status: "Published",
      }).lean();

      if (headerCategory) {
        categoryQuery.headerCategoryId = headerCategory._id;
      }
    }

    const categoriesWithHeaderCategory = await Category.find(categoryQuery)
      .populate("headerCategoryId", "name status translations")
      .sort({ order: 1 })
      .limit(4) // Limit to 4 promo cards
      .lean();

    const promoCards = await Promise.all(
      categoriesWithHeaderCategory.map(async (category: any) => {
        // 1. Get child categories (subcategories) for this category
        const childCategories = await Category.find({
          parentId: category._id,
          status: "Active",
        })
          .select("name image _id translations")
          .sort({ order: 1 })
          .limit(4)
          .lean();

        let subcategoryImages = childCategories
          .map((child: any) => child.image)
          .filter((img: string) => img && img.trim() !== "");

        // 2. Fallback to SubCategory collection
        if (subcategoryImages.length === 0) {
          const legacySubs = await SubCategory.find({ category: category._id })
            .select("image subcategoryImage")
            .limit(4)
            .lean();
          subcategoryImages = legacySubs
            .map((s: any) => s.subcategoryImage || s.image)
            .filter((img: any) => img && typeof img === "string" && img.trim() !== "");
        }

        // 3. Fallback: Fetch actual product images belonging to this category
        if (subcategoryImages.length === 0) {
          const categoryProducts = await Product.find({
            category: category._id,
            status: "Active",
            publish: true,
            mainImage: { $exists: true, $ne: null, $nin: ["", "/placeholder.png"] },
          })
            .select("mainImage")
            .limit(4)
            .lean();

          subcategoryImages = categoryProducts
            .map((p: any) => p.mainImage)
            .filter((img: any) => img && typeof img === "string" && img.trim() !== "");
        }

        // 4. Fallback: Category's own image if available
        if (subcategoryImages.length === 0 && category.image && category.image.trim() !== "") {
          subcategoryImages = [category.image];
        }

        // Badge = the real best discount among this category's live products
        // (respecting the same channel/location restriction); none if no discount.
        const bestDeal: any = await Product.findOne({
          $or: [{ category: category._id }, { subcategory: category._id }],
          status: "Active",
          publish: true,
          discount: { $gt: 0 },
          ...(shouldRestrictToNearby ? { seller: { $in: nearbySellerIds } } : {}),
        })
          .sort({ discount: -1 })
          .select("discount")
          .lean();

        return {
          id: category._id ? category._id.toString() : "",
          badge: bestDeal?.discount ? `Up to ${bestDeal.discount}% OFF` : "",
          title: category.name || "",
          categoryId: category._id ? category._id.toString() : "",
          slug: category.slug || (category._id ? category._id.toString() : ""),
          bgColor: "bg-yellow-50",
          subcategoryImages: subcategoryImages.slice(0, 4),
          translations: category.translations || {},
        };
      })
    );

    // No invented fallback cards: only real categories are promoted.
    return promoCards;
    })();

    // 9. Dynamic Home Sections - Fetch from database
    const homeSectionsP = (async () => {
    let homeSectionQuery: any = { isActive: true };

    if (headerCategorySlug && headerCategorySlug !== "all") {
      const headerCategoryForSection = await HeaderCategory.findOne({
        slug: headerCategorySlug,
        status: "Published",
      }).select("_id");

      if (headerCategoryForSection) {
        homeSectionQuery.pageLocation = "Header Category Page";
        homeSectionQuery.targetHeaderCategory = headerCategoryForSection._id;
      } else {
        // If header category not found, return empty sections
        homeSectionQuery = { _id: { $exists: false } };
      }
    } else {
      homeSectionQuery.$or = [
        { pageLocation: "Home Page" },
        { pageLocation: { $exists: false } },
      ];
    }

    const homeSections = await HomeSection.find(homeSectionQuery)
      .populate("categories", "name slug image translations")
      .sort({ order: 1 })
      .lean();

    // Fetch data for each section
    return Promise.all(
      homeSections.map(async (section: any) => {
        const sectionData = await fetchSectionData(
          section,
          nearbySellerIds,
          hasUserLocation,
          shouldRestrictToNearby
        );
        
        return {
          id: section._id ? section._id.toString() : "",
          title: section.title || "",
          slug: section.slug || "",
          displayType: section.displayType,
          columns: section.columns,
          data: sectionData || [],
          translations: section.translations || {},
        };
      })
    );
    })();

    // 10. Fetch PromoStrip for the current header category (with caching)
    const promoStripP = (async () => {
    const currentHeaderCategorySlug = (headerCategorySlug as string) || "all";
    const promoStripCacheKey = `rawPromoStrip-${currentHeaderCategorySlug.toLowerCase()}`;

    // Try to get raw un-mutated doc from cache first
    // Wrapped as { v } so "not cached" (null from cache.get) differs from "no promo strip" (v: null)
    const cachedPromoStrip = cache.get<{ v: any }>(promoStripCacheKey);
    let rawPromoStrip = cachedPromoStrip ? cachedPromoStrip.v : undefined;

    if (rawPromoStrip === undefined) {
      const now = new Date();
      const promoStripDoc = await PromoStrip.findOne({
        headerCategorySlug: currentHeaderCategorySlug.toLowerCase(),
        isActive: true,
        startDate: { $lte: now },
        endDate: { $gte: now },
      })
        .populate("categoryCards.categoryId", "name slug image translations")
        .populate("featuredProducts", "productName mainImage mainImageUrl galleryImageUrls galleryImages price discPrice mrp compareAtPrice discount rating reviewsCount seller variations translations")
        .sort({ order: 1 })
        .lean();

      rawPromoStrip = promoStripDoc || null;
      // Cache raw doc for 3 minutes
      cache.set(promoStripCacheKey, { v: rawPromoStrip }, 3 * 60 * 1000);
    }

    let promoStrip = null;
    if (rawPromoStrip) {
      // Clone to avoid mutating cached object across different user locations
      promoStrip = JSON.parse(JSON.stringify(rawPromoStrip));

      if (promoStrip.featuredProducts && Array.isArray(promoStrip.featuredProducts)) {
        promoStrip.featuredProducts = promoStrip.featuredProducts
          .filter((p: any) => p && typeof p === 'object')
          .map((p: any) => {
            const sellerIdStr = p.seller
              ? (typeof p.seller === 'object' && p.seller !== null ? p.seller._id?.toString() : p.seller.toString())
              : null;
            const isAvailable =
              nearbySellerIds && nearbySellerIds.length > 0 && sellerIdStr
                ? nearbySellerIds.some(id => id && id.toString() === sellerIdStr)
                : false;
            return { ...p, isAvailable };
          })
          // Restrict to in-range/in-channel products whenever a location or channel
          // was requested — including down to zero results.
          .filter((p: any) => {
            if (shouldRestrictToNearby) {
              return p.isAvailable === true;
            }
            return true;
          });
      }
    }
    return promoStrip;
    })();

    // 11. Admin-managed page content (banners, trust strip, offer cards, section titles)
    const pageContentP = (async () => {
      const cachedContent = cache.get<{ v: any }>(HOME_PAGE_CONTENT_CACHE_KEY);
      let content = cachedContent ? cachedContent.v : undefined;
      if (content === undefined) {
        content = (await HomePageContent.findOne({ key: "default" }).lean()) || null;
        cache.set(HOME_PAGE_CONTENT_CACHE_KEY, { v: content }, 5 * 60 * 1000);
      }
      if (!content) return null;
      const modeName = channel === "ECommerce" ? "ECommerce" : channel === "Quick" ? "Quick" : null;
      const forMode = (x: any) => x.isActive !== false && (!x.mode || x.mode === "All" || !modeName || x.mode === modeName);
      const byOrder = (a: any, b: any) => (a.order || 0) - (b.order || 0);
      return {
        banners: (content.banners || []).filter(forMode).sort(byOrder),
        fallbackHeadline: content.fallbackHeadline || "",
        searchPlaceholder: content.searchPlaceholder || "",
        trustItems: (content.trustItems || []).filter((x: any) => x.isActive !== false).sort(byOrder),
        offerCards: (content.offerCards || []).filter(forMode).sort(byOrder),
        productSections: (content.productSections || []).filter((x: any) => x.isActive !== false).sort(byOrder),
        shopByCategory: content.shopByCategory || null,
        translations: content.translations || {},
      };
    })();

    const [
      visibleBestsellers,
      validLowestPricesProducts,
      categories,
      visibleShops,
      trending,
      cookingIdeas,
      finalPromoCards,
      dynamicSections,
      promoStrip,
      pageContent,
    ] = await Promise.all([
      bestsellersP,
      lowestPricesP,
      categoriesP,
      shopsP,
      trendingP,
      cookingIdeasP,
      promoCardsP,
      homeSectionsP,
      promoStripP,
      pageContentP,
    ]);

    res.status(200).json({
      success: true,
      data: {
        bestsellers: visibleBestsellers,
        lowestPrices: validLowestPricesProducts, // Admin-selected products for LowestPricesEver section
        categories,
        // Dynamic sections created by admin
        homeSections: dynamicSections,
        shops: visibleShops,
        trending,
        cookingIdeas,
        promoCards: finalPromoCards, // Real categories, badge = their best live discount
        promoStrip: promoStrip || null, // PromoStrip data for the current header category
        pageContent, // Admin › Home Page Content (null until configured)
      },
    });
  } catch (error: any) {
    console.error("Error in getHomeContent:", error);
    res.status(500).json({
      success: false,
      message: "Error fetching home content",
      error: error.message,
    });
  }
};

// Get Products for a specific "Store" (Campaign/Collection)
// Fetch products based on store configuration from database
export const getStoreProducts = async (req: Request, res: Response) => {
  try {
    const { storeId } = req.params;
    const { latitude, longitude, mode } = req.query; // User location for filtering
    const storeChannel = parseChannelQueryParam(mode);
    let query: any = {
      status: "Active",
      publish: true,
    };

    console.log(`[getStoreProducts] Looking for shop with storeId: ${storeId}`);

    // Build shop query - only include _id if storeId is a valid ObjectId
    const shopQuery: any = { isActive: true };
    if (mongoose.Types.ObjectId.isValid(storeId)) {
      shopQuery.$or = [
        { storeId: storeId.toLowerCase() },
        { _id: new mongoose.Types.ObjectId(storeId) }
      ];
    } else {
      shopQuery.storeId = storeId.toLowerCase();
    }

    // Find the shop by storeId or _id
    const shop = await Shop.findOne(shopQuery)
      .populate("category", "_id name slug image")
      .populate("subCategory", "_id name")
      .lean();

    console.log(`[getStoreProducts] Shop found:`, shop ? { name: shop.name, productsCount: shop.products?.length || 0, category: shop.category, image: shop.image } : 'NOT FOUND');

    let shopData: any = null;

    if (shop) {
      shopData = {
        name: shop.name,
        image: shop.image,
        description: shop.description || '',
        category: shop.category,
      };

      // Convert products array to ObjectIds if needed
      // When using .lean(), products array contains ObjectIds directly
      let productIds: mongoose.Types.ObjectId[] = [];
      if (shop.products && shop.products.length > 0) {
        productIds = shop.products.map((p: any) => {
          // Handle different formats: ObjectId, string, or object with _id
          if (mongoose.Types.ObjectId.isValid(p)) {
            return typeof p === 'string' ? new mongoose.Types.ObjectId(p) : p;
          }
          return p._id ? (typeof p._id === 'string' ? new mongoose.Types.ObjectId(p._id) : p._id) : p;
        }).filter(Boolean);
      }

      console.log(`[getStoreProducts] Shop has ${productIds.length} products assigned`);

      // Get shop ID for filtering
      const shopId = (shop as any)._id;

      // Find matching seller by store name / storeId
      const matchingSeller = await Seller.findOne({
        $or: [
          { storeName: new RegExp(`^${(shop.name || "").trim()}$`, "i") },
          { storeName: new RegExp(`^${storeId.replace(/-/g, " ").trim()}$`, "i") },
          { storeName: new RegExp((shop.name || "").trim().replace(/\s+/g, ".*"), "i") },
        ]
      }).select("_id");

      if (matchingSeller) {
        console.log(`[getStoreProducts] Matching seller found: ${matchingSeller._id}`);
        if (productIds.length > 0) {
          query.$or = [
            { _id: { $in: productIds } },
            { seller: matchingSeller._id }
          ];
        } else {
          query.seller = matchingSeller._id;
        }
      } else if (productIds.length > 0) {
        query._id = { $in: productIds };
        console.log(`[getStoreProducts] Filtering by assigned product IDs: ${productIds.length} products`);
      } else {
        const orConditions: any[] = [
          { shopId: shopId },
          { isShopByStoreOnly: true }
        ];

        if (shop.category) {
          const categoryId = (shop.category as any)._id || (shop.category as any);
          orConditions.push({ category: categoryId });

          if (shop.subCategory) {
            const subCategoryId = (shop.subCategory as any)._id || (shop.subCategory as any);
            orConditions.push({ subcategory: subCategoryId });
          }
        }
        query.$or = orConditions;
        console.log(`[getStoreProducts] Filtering by shop fallback conditions`);
      }
    } else {

      // Fallback: try to match by category name (legacy support)
      const categoryId = await getCategoryIdByName(storeId);
      if (categoryId) {
        query.category = categoryId;
        // Try to get category details for shop data
        const category = await Category.findById(categoryId).select("name slug image").lean();
        if (category) {
          shopData = {
            name: category.name,
            image: category.image || '',
            description: '',
            category: category,
          };
        }
      } else {
        // No matching shop or category found
        return res.status(200).json({
          success: true,
          data: [],
          shop: null,
          message: "Store not found"
        });
      }
    }

    // Location-based filtering: Only show products from sellers within user's range
    const userLat = latitude ? parseFloat(latitude as string) : null;
    const userLng = longitude ? parseFloat(longitude as string) : null;

    console.log(`[getStoreProducts] User location: lat=${userLat}, lng=${userLng}`);

    let nearbySellerIds: mongoose.Types.ObjectId[] = [];
    if (userLat && userLng && !isNaN(userLat) && !isNaN(userLng)) {
      // Quick: sellers whose delivery radius covers the customer. E-commerce: every
      // approved E-commerce seller (courier ships anywhere, no radius).
      nearbySellerIds = await sellerIdsForLocation(userLat, userLng, storeChannel);
      console.log(`[getStoreProducts] Found ${nearbySellerIds.length} sellers for this location`);
    }

    if (nearbySellerIds.length > 0) {
      // Filter products by sellers within range
      query.seller = { $in: nearbySellerIds };
      console.log(`[getStoreProducts] Added seller filter to query`);
    }

    console.log(`[getStoreProducts] Final query:`, JSON.stringify(query, null, 2));

    const products = await Product.find(query)
      .populate("category", "name icon image")
      .populate("subcategory", "name")
      .populate("brand", "name")
      .populate("seller", "storeName channels")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean({ virtuals: true });

    const total = await Product.countDocuments(query);

    console.log(`[getStoreProducts] Found ${total} products matching query, returning ${products.length}`);

    return res.status(200).json({
      success: true,
      data: products.map((p: any) => {
        const seller = p.seller;
        const sellerIdStr = seller ? (typeof seller === 'object' && seller !== null ? seller._id?.toString() : String(seller)) : null;
        const isAvailable = nearbySellerIds && nearbySellerIds.length > 0 && sellerIdStr
          ? nearbySellerIds.some((id: any) => id && id.toString() === sellerIdStr)
          : false;
        return { ...p, isAvailable };
      }),
      shop: shopData,
      pagination: {
        page: 1,
        limit: 50,
        total,
        pages: Math.ceil(total / 50),
      },
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: "Error fetching store products",
      error: error.message,
    });
  }
};

// Helper
async function getCategoryIdByName(name: string) {
  try {
    const category = await Category.findOne({
      name: { $regex: new RegExp(name, "i") },
      status: "Active"
    }).select("_id");
    return category ? category._id : null;
  } catch (error) {
    console.error("Error finding category by name:", error);
    return null;
  }
}

/**
 * Check if service is available at the given location
 */
export const checkServiceability = async (req: Request, res: Response) => {
  try {
    const { latitude, longitude } = req.query;

    if (!latitude || !longitude) {
      return res.status(400).json({
        success: false,
        message: "Latitude and longitude are required",
        isServiceAvailable: false
      });
    }

    const userLat = parseFloat(latitude as string);
    const userLng = parseFloat(longitude as string);

    if (isNaN(userLat) || isNaN(userLng)) {
      return res.status(400).json({
        success: false,
        message: "Invalid coordinates",
        isServiceAvailable: false
      });
    }

    const nearbySellerIds = await findSellersWithinRange(userLat, userLng);

    return res.status(200).json({
      success: true,
      isServiceAvailable: nearbySellerIds.length > 0,
      nearbySellersCount: nearbySellerIds.length
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: "Error checking serviceability",
      error: error.message,
      isServiceAvailable: false
    });
  }
};
