import BagIcon from "./components/BagIcon";
import {
  useParams,
  useNavigate,
  useLocation as useRouterLocation,
} from "react-router-dom";
import { useRef, useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
// import { products } from '../../data/products'; // REMOVED
// import { categories } from '../../data/categories'; // REMOVED
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { useLocation } from '../../hooks/useLocation';
import { useUnavailableSellers } from '../../hooks/useUnavailableSellers';
import { useLoading } from '../../context/LoadingContext';
import { useAppSettings } from '../../context/AppSettingsContext';
import Button from '../../components/ui/button';
import Badge from '../../components/ui/badge';
import { getProductById, getProducts } from '../../services/api/customerProductService';
import { useCommerceMode } from '../../context/CommerceModeContext';
import { useThemeContext } from '../../context/ThemeContext';
import WishlistButton from '../../components/WishlistButton';
import StarRating from '../../components/ui/StarRating';
import {
  getProductReviews,
  Review,
  ReviewStats,
} from '../../services/api/customerReviewService';
import { useTranslation } from '../../hooks/useTranslation';
import PageLoader from '../../components/PageLoader';
import ProductSpecifications from './components/ProductSpecifications';

import { calculateProductPrice } from '../../utils/priceUtils';

export default function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { setActiveCategory: setHomeTab } = useThemeContext();
  const routerLocation = useRouterLocation();
  const { t, getTranslatedField } = useTranslation();
  const { cart, addToCart, updateQuantity } = useCart();
  const { showToast } = useToast();
  const { location } = useLocation();
  const { startLoading, stopLoading } = useLoading();
  const { settings: appSettings } = useAppSettings();
  const { mode } = useCommerceMode();
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const [isProductDetailsExpanded, setIsProductDetailsExpanded] =
    useState(false);
  const [isHighlightsExpanded, setIsHighlightsExpanded] = useState(false);
  const [isInfoExpanded, setIsInfoExpanded] = useState(false);

  const [product, setProduct] = useState<any>(null);
  const [similarProducts, setSimilarProducts] = useState<any[]>([]);
  // true when the row holds general picks because this category had nothing else
  const [similarIsFallback, setSimilarIsFallback] = useState(false);
  const viewedIdRef = useRef(id);
  viewedIdRef.current = id;
  // "Added to cart" card with Continue Shopping / View Cart, shown after Add to Cart
  const [showAddedCard, setShowAddedCard] = useState(false);
  const addedCardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAvailableAtLocation, setIsAvailableAtLocation] =
    useState<boolean>(true);

  const [selectedVariantIndex, setSelectedVariantIndex] = useState<number>(0);
  const isSellerOffline = useUnavailableSellers();
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);

  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewStats, setReviewStats] = useState<ReviewStats>({
    avgRating: 0,
    totalReviews: 0,
  });
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewPages, setReviewPages] = useState(1);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  // Opening another product closes the "Added to cart" card; leaving clears its timer.
  useEffect(() => {
    setShowAddedCard(false);
    return () => {
      if (addedCardTimer.current) clearTimeout(addedCardTimer.current);
    };
  }, [id]);

  useEffect(() => {
    const fetchProduct = async () => {
      if (!id) return;
      setLoading(true);
      setError(null);
      startLoading();
      try {
        // Check if navigation came from store page
        const fromStore = (routerLocation.state as any)?.fromStore === true;

        // Fetch product details with location
        const response = await getProductById(
          id,
          location?.latitude,
          location?.longitude,
          mode === 'ECommerce' ? 'ecommerce' : 'quick'
        );
        if (response.success && response.data) {
          const productData = response.data as any;

          // Set location availability flag
          setIsAvailableAtLocation(productData.isAvailableAtLocation !== false);

          // Get all images (main + gallery)
          const allImages = [
            productData.mainImage || productData.imageUrl || "",
            ...(productData.galleryImages || productData.galleryImageUrls || []),
          ].filter(Boolean);

          setProduct({
            ...productData,
            // Ensure all critical fields have safe defaults
            id: productData._id || productData.id,
            name: productData.productName || productData.name || "Product",
            imageUrl: productData.mainImage || productData.imageUrl || "",
            allImages: allImages,
            price: productData.price || 0,
            mrp: productData.mrp || productData.price || 0,
            pack:
              productData.variations?.[0]?.title ||
              productData.variations?.[0]?.value ||
              productData.smallDescription ||
              "Standard",
            sellerId: productData.sellerId || (productData.seller && typeof productData.seller === 'object' ? productData.seller._id : productData.seller),
          });

          // Reset selected variant and image when product changes
          setSelectedVariantIndex(0);
          setSelectedImageIndex(0);
          // Cards and cart steppers key off `id`, which the API sends as `_id`.
          const normalize = (list: any[]) =>
            list.map((p: any) => ({ ...p, id: p.id || p._id, name: p.name || p.productName, imageUrl: p.imageUrl || p.mainImage }));
          const currentId = productData._id || productData.id;
          const similar = normalize(response.data.similarProducts || []);
          setSimilarProducts(similar);
          setSimilarIsFallback(false);
          // Nothing else in this category: show other products from the same channel,
          // so the shopper always has something to carry on browsing.
          if (similar.length === 0) {
            getProducts({
              limit: 12,
              mode: mode === 'ECommerce' ? 'ecommerce' : 'quick',
              ...(location?.latitude && location?.longitude ? { latitude: location.latitude, longitude: location.longitude } : {}),
            })
              .then((res) => {
                if (viewedIdRef.current !== id) return;
                const others = normalize(res?.data || []).filter((p: any) => p.id !== currentId);
                if (others.length > 0) {
                  setSimilarProducts(others);
                  setSimilarIsFallback(true);
                }
              })
              .catch(() => {});
          }

        } else {
          setProduct(null);
          setError(response.message || "Product not found");
        }
      } catch (error: any) {
        console.error("Failed to fetch product", error);
        setProduct(null);
        setError(error.message || "Something went wrong while fetching product details");
      } finally {
        setLoading(false);
        stopLoading();
      }
    };



    fetchProduct();
  }, [id, location?.latitude, location?.longitude, mode]);

  useEffect(() => {
    const fetchReviews = async () => {
      if (!id) return;
      setReviewsLoading(true);
      try {
        const response = await getProductReviews(id, 1, 5);
        if (response.success && response.data) {
          setReviews(response.data.reviews || []);
          setReviewStats(
            response.data.stats || { avgRating: 0, totalReviews: 0 }
          );
          setReviewPage(response.data.pagination?.page || 1);
          setReviewPages(response.data.pagination?.pages || 1);
        }
      } catch (err) {
        console.error('Failed to fetch reviews', err);
      } finally {
        setReviewsLoading(false);
      }
    };

    fetchReviews();
  }, [id]);

  const loadMoreReviews = async () => {
    if (!id || reviewPage >= reviewPages || reviewsLoading) return;
    const nextPage = reviewPage + 1;
    setReviewsLoading(true);
    try {
      const response = await getProductReviews(id, nextPage, 5);
      if (response.success && response.data) {
        setReviews((prev) => [...prev, ...(response.data.reviews || [])]);
        setReviewPage(response.data.pagination?.page || nextPage);
        setReviewPages(response.data.pagination?.pages || reviewPages);
      }
    } catch (err) {
      console.error('Failed to load more reviews', err);
    } finally {
      setReviewsLoading(false);
    }
  };

  // Get selected variant
  const selectedVariant = product?.variations?.[selectedVariantIndex] || null;
  const { displayPrice: variantPrice, mrp: variantMrp, discount, hasDiscount } = calculateProductPrice(product, selectedVariantIndex);

  const variantStock = selectedVariant?.stock !== undefined ? selectedVariant.stock : (product?.stock || 0);
  const variantTitle = selectedVariant?.title || selectedVariant?.value || product?.pack || "Standard";
  const isVariantAvailable = selectedVariant
    ? selectedVariant.status !== "Sold out" && (selectedVariant.stock === 0 || selectedVariant.stock === undefined || selectedVariant.stock === null || selectedVariant.stock > 0)
    : product?.status !== "Sold out" && (product?.stock === 0 || product?.stock === undefined || product?.stock === null || product?.stock > 0);

  // Products that vary by several option types (e.g. RAM/Storage + Color) get
  // one picker per type; each combination is still one entry in `variations`.
  const variantAxes: { name: string; values: string[] }[] =
    Array.isArray(product?.variantAxes) && product.variantAxes.length > 0 ? product.variantAxes : [];
  const optionOf = (variant: any, axisName: string): string | undefined =>
    (variant?.options || []).find((o: any) => o.name === axisName)?.value;
  const isVariantSoldOut = (variant: any) =>
    variant.status === "Sold out" || (variant.stock !== undefined && variant.stock !== null && variant.stock < 0);
  // The combination matching the current picks with one option changed; if that exact
  // combination isn't sold, the first one that has the newly picked value.
  const variantIndexFor = (axisName: string, value: string): number => {
    const variations: any[] = product?.variations || [];
    const wanted = variantAxes.map((a) => (a.name === axisName ? value : optionOf(selectedVariant, a.name)));
    const exact = variations.findIndex((v) => variantAxes.every((a, i) => optionOf(v, a.name) === wanted[i]));
    return exact >= 0 ? exact : variations.findIndex((v) => optionOf(v, axisName) === value);
  };
  // Option types the seller chose to show together as one choice (e.g. RAM + Storage).
  const combinedNames: string[] = (Array.isArray(product?.combinedAxes) ? product.combinedAxes : []).filter((n: string) =>
    variantAxes.some((a) => a.name === n)
  );
  const hasCombined = combinedNames.length >= 2;
  const combinedAxesList = variantAxes.filter((a) => combinedNames.includes(a.name));
  const separateAxes = hasCombined ? variantAxes.filter((a) => !combinedNames.includes(a.name)) : variantAxes;
  // Every combination of those types that is actually sold, in the order the seller listed them.
  const combinedChoices: { label: string; values: string[] }[] = [];
  if (hasCombined) {
    const seen = new Set<string>();
    ((product?.variations as any[]) || []).forEach((v) => {
      const values = combinedAxesList.map((a) => optionOf(v, a.name) || "");
      if (values.some((x) => !x)) return;
      const key = values.join("\u0000");
      if (seen.has(key)) return;
      seen.add(key);
      combinedChoices.push({ label: values.join(" + "), values });
    });
  }
  // The variant for a combined choice, keeping the other (separate) option types as they are when possible.
  const variantIndexForCombo = (values: string[]): number => {
    const variations: any[] = product?.variations || [];
    const isCombo = (v: any) => combinedAxesList.every((a, i) => optionOf(v, a.name) === values[i]);
    const exact = variations.findIndex((v) => isCombo(v) && separateAxes.every((a) => optionOf(v, a.name) === optionOf(selectedVariant, a.name)));
    return exact >= 0 ? exact : variations.findIndex(isCombo);
  };
  const pickOption = (axisName: string, value: string) => {
    const index = variantIndexFor(axisName, value);
    if (index >= 0) {
      setSelectedVariantIndex(index);
      // A different option may have different photos; start from its first one.
      setSelectedImageIndex(0);
    }
  };

  // Get all images for gallery
  // The selected option's own photos (e.g. the Red phone) replace the product photos while it is selected.
  const productImages: string[] = product?.allImages || [product?.imageUrl || ""].filter(Boolean);
  const variantImages: string[] = ((selectedVariant as any)?.images || []).filter(Boolean);
  const allImages = variantImages.length ? variantImages : productImages;
  const currentImage = allImages[selectedImageIndex] || product?.imageUrl || "";

  // Minimum swipe distance (in pixels)
  const minSwipeDistance = 50;

  // Handle touch start
  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };

  // Handle touch move
  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };

  // Handle touch end - perform swipe
  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;

    const distance = touchStart - touchEnd;
    const isLeftSwipe = distance > minSwipeDistance;
    const isRightSwipe = distance < -minSwipeDistance;

    if (isLeftSwipe && selectedImageIndex < allImages.length - 1) {
      setIsTransitioning(true);
      setSelectedImageIndex(selectedImageIndex + 1);
      setTimeout(() => setIsTransitioning(false), 300);
    }

    if (isRightSwipe && selectedImageIndex > 0) {
      setIsTransitioning(true);
      setSelectedImageIndex(selectedImageIndex - 1);
      setTimeout(() => setIsTransitioning(false), 300);
    }
  };

  // Get quantity in cart - check by product ID and variant if available
  const cartItem = product
    ? cart.items.find(
      (item) => {
        if (!item?.product) return false;
        const itemProductId = String(item.product.id || item.product._id);
        const productId = String(product.id || product._id);

        if (itemProductId !== productId) return false;

        // Normalize titles for comparison (remove whitespace, lowercase)
        const normalize = (s: any) => String(s || "").toLowerCase().trim().replace(/\s+/g, "");
        const currentVariantTitle = normalize(variantTitle);

        // If variant exists in current view, match by variant
        if (selectedVariant) {
          const itemVariantId = (item.product as any).variantId || (item.product as any).selectedVariant?._id;
          const itemVariantTitle = normalize((item.product as any).variantTitle || (item.product as any).pack || item.variant);

          const selectedVariantId = String(selectedVariant._id || "");

          // Match by ID if available
          if (itemVariantId && selectedVariantId && String(itemVariantId) === selectedVariantId) {
            return true;
          }

          // Fallback to Title match
          return itemVariantTitle === currentVariantTitle;
        }

        // If no variant in current view, match items that also have no variant info
        const itemVariantId = (item.product as any).variantId || (item.product as any).selectedVariant?._id;
        const itemVariantTitle = (item.product as any).variantTitle;

        // If the item in cart HAS a variant but we don't have variants here, it's still the same product
        // and we might want to show it as "In Cart" (at least in summary).
        // For ProductDetail, if there's ONLY one type of item for this product, match it.
        return !itemVariantId && !itemVariantTitle;
      }
    )
    : null;
  const inCartQty = cartItem?.quantity || 0;

  if (loading && !product) {
    return <PageLoader />;
  }

  if (error && !product) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center bg-white">
        <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center mb-4">
          <svg className="w-10 h-10 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h3 className="text-lg font-semibold text-gray-900 mb-2">Oops! Something went wrong</h3>
        <p className="text-gray-600 mb-6 max-w-xs">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-6 py-2 bg-green-600 text-white rounded-full font-medium hover:bg-green-700 transition-colors"
        >
          Try Refreshing
        </button>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white px-4 md:px-6 lg:px-8">
        <div className="text-center">
          <p className="text-lg md:text-xl font-semibold text-neutral-900 mb-4">
            Product not found
          </p>
          <Button onClick={() => navigate(-1)}>Go Back</Button>
        </div>
      </div>
    );
  }

  // Get category info - safe access
  const category =
    product.category && product.category.name
      ? { name: product.category.name, id: product.category._id }
      : null;

  const isSellerUnavailable = isSellerOffline(product);

  const continueShopping = () => {
    setShowAddedCard(false);
    navigate("/");
  };

  const handleAddToCart = async () => {
    if (!isAvailableAtLocation) {
      showToast("This service is not available in your location yet.", "info");
      return;
    }
    if (isSellerUnavailable) {
      showToast("This seller is not available right now.", "info");
      return;
    }
    if (!isVariantAvailable) {
      showToast("This variant is currently out of stock.", "info");
      return;
    }
    // Create product with selected variant info
    const productWithVariant = {
      ...product,
      imageUrl: variantImages[0] || product.imageUrl,
      price: variantPrice,
      mrp: variantMrp,
      pack: variantTitle,
      selectedVariant: selectedVariant,
      variantId: selectedVariant?._id,
      variantTitle: variantTitle,
    };
    if (!(await addToCart(productWithVariant, addButtonRef.current))) return;
    // Offer the next step: keep shopping or open the cart (hides itself after a few seconds)
    setShowAddedCard(true);
    if (addedCardTimer.current) clearTimeout(addedCardTimer.current);
    addedCardTimer.current = setTimeout(() => setShowAddedCard(false), 7000);
  };

  const handleBuyNow = async () => {
    if (!isAvailableAtLocation) {
      showToast("This service is not available in your location yet.", "info");
      return;
    }
    if (isSellerUnavailable) {
      showToast("This seller is not available right now.", "info");
      return;
    }
    if (!isVariantAvailable) {
      showToast("This variant is currently out of stock.", "info");
      return;
    }
    const productWithVariant = {
      ...product,
      imageUrl: variantImages[0] || product.imageUrl,
      price: variantPrice,
      mrp: variantMrp,
      pack: variantTitle,
      selectedVariant: selectedVariant,
      variantId: selectedVariant?._id,
      variantTitle: variantTitle,
    };
    // Stay on the page if the add was refused (e.g. the cart holds another shop's items).
    if (inCartQty === 0 && !(await addToCart(productWithVariant, addButtonRef.current))) return;
    navigate('/checkout');
  };

  return (
    <div className="min-h-screen bg-white pb-24">
      {/* Header with back button and action icons */}
      {/* Phones/tablets: floats over the photo. Desktop: a normal row under the site nav. */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-transparent lg:static lg:z-auto">
        <div className="flex items-center justify-between px-4 md:px-6 lg:px-8 py-3 md:py-4 lg:max-w-6xl lg:mx-auto lg:pt-5 lg:pb-0">
          {/* Back button - top left */}
          <button
            onClick={() => navigate(-1)}
            className="w-10 h-10 flex items-center justify-center bg-white rounded-full shadow-sm hover:bg-neutral-50 transition-colors"
            aria-label="Go back">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              className="lg:rotate-90"
              xmlns="http://www.w3.org/2000/svg">
              <path
                d="M6 9l6 6 6-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          {/* Action icons - top right: share + like */}
          <div className="flex items-center gap-2 lg:relative">
            {product?.id && (
              <button
                type="button"
                aria-label="Share product"
                title="Share"
                onClick={async () => {
                  const url = `${window.location.origin}/product/${product.id}`;
                  const title = (product as any).name || (product as any).productName || "Exnshop";
                  try {
                    if (navigator.share) {
                      await navigator.share({ title, text: `${title} on Exnshop`, url });
                      return;
                    }
                    await navigator.clipboard.writeText(url);
                    showToast("Product link copied", "success");
                  } catch (err: any) {
                    // Closing the share sheet isn't an error worth showing.
                    if (err?.name !== "AbortError") showToast("Could not share. Please try again.", "error");
                  }
                }}
                className="w-9 h-9 flex items-center justify-center bg-white rounded-full shadow-sm text-neutral-800 hover:bg-neutral-50 active:scale-95 transition-transform"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
              </button>
            )}
            {/* Heart icon: in the row next to Share (not pinned to the corner, or it covers Share) */}
            {product?.id && (
              <WishlistButton
                productId={product.id}
                size="md"
                position="relative"
                className="bg-white rounded-full shadow-sm"
              />
            )}
          </div>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="pt-16 lg:pt-0">
        {/* Seller offline banner (Quick seller has switched their shop off) */}
        {isSellerUnavailable && (
          <div className="bg-neutral-100 border-l-4 border-neutral-500 px-4 py-3 mx-4 mt-4 rounded-r-lg">
            <p className="text-sm font-semibold text-neutral-900">Seller not available</p>
            <p className="text-xs text-neutral-600 mt-0.5">This seller is offline right now. You can order once they are back.</p>
          </div>
        )}

        {/* Location Availability Banner */}
        {!isAvailableAtLocation && (
          <div className="bg-amber-50 border-l-4 border-amber-500 px-4 py-3 mx-4 mt-4 rounded-r-lg">
            <div className="flex items-start gap-2">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                className="flex-shrink-0 mt-0.5">
                <path d="M12 2L2 7l10 5 10-5-10-5z" fill="#f59e0b" />
                <path
                  d="M2 17l10 5 10-5M2 12l10 5 10-5"
                  stroke="#f59e0b"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="flex-1">
                <p className="text-sm font-semibold text-amber-900">
                  Service not available at your location
                </p>
                <p className="text-xs text-amber-800 mt-1">
                  This service is not available in your location yet. You can browse all details and save items to your wishlist.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Large screens: photos on the left (sticky while scrolling), details on the right */}
        <div className="lg:grid lg:grid-cols-2 lg:gap-10 lg:max-w-6xl lg:mx-auto lg:px-8 lg:pt-4 lg:items-start">
        {/* Product Image Gallery */}
        <div className="relative w-full bg-gradient-to-br from-neutral-100 to-neutral-200 overflow-hidden lg:sticky lg:top-20 lg:rounded-2xl lg:border lg:border-neutral-200">
          {/* Main Product Image - Swipeable on mobile */}
          <div
            className="w-full aspect-square md:aspect-auto md:h-[min(65vh,520px)] lg:aspect-square lg:h-auto relative overflow-hidden"
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            style={{
              touchAction: allImages.length > 1 ? 'pan-x' : 'pan-y pinch-zoom',
              cursor: allImages.length > 1 ? 'grab' : 'default',
            }}
          >
            {/* Image Container with swipe animation - Mobile swipe carousel */}
            <div
              className="w-full h-full flex transition-transform duration-300 ease-out md:hidden"
              style={{
                transform: `translateX(-${selectedImageIndex * 100}%)`,
              }}
            >
              {allImages.map((image: string, index: number) => (
                <div
                  key={index}
                  className="w-full h-full flex-shrink-0 flex items-center justify-center relative"
                  style={{ minWidth: '100%' }}
                >
                  {image ? (
                    <img
                      src={image}
                      alt={`${product.name} - Image ${index + 1}`}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                      draggable={false}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-neutral-400 text-6xl">
                      {(product.name || product.productName || "?")
                        .charAt(0)
                        .toUpperCase()}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop: Single image display */}
            <div className="hidden md:flex w-full h-full items-center justify-center">
              {currentImage ? (
                <img
                  src={currentImage}
                  alt={product.name}
                  className="w-full h-full object-contain p-4"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-neutral-400 text-6xl">
                  {(product.name || product.productName || "?")
                    .charAt(0)
                    .toUpperCase()}
                </div>
              )}
            </div>

            {/* Image Gallery Navigation - Only show if multiple images */}
            {allImages.length > 1 && (
              <>
                {/* Previous Image Button - Desktop only */}
                {selectedImageIndex > 0 && (
                  <button
                    onClick={() => {
                      setIsTransitioning(true);
                      setSelectedImageIndex(selectedImageIndex - 1);
                      setTimeout(() => setIsTransitioning(false), 300);
                    }}
                    className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 backdrop-blur-sm rounded-full items-center justify-center shadow-md hover:bg-white transition-colors z-10"
                    aria-label="Previous image">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M15 18l-6-6 6-6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                )}

                {/* Next Image Button - Desktop only */}
                {selectedImageIndex < allImages.length - 1 && (
                  <button
                    onClick={() => {
                      setIsTransitioning(true);
                      setSelectedImageIndex(selectedImageIndex + 1);
                      setTimeout(() => setIsTransitioning(false), 300);
                    }}
                    className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/90 backdrop-blur-sm rounded-full items-center justify-center shadow-md hover:bg-white transition-colors z-10"
                    aria-label="Next image">
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M9 18l6-6-6-6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                )}

                {/* Image Indicators - Show on both mobile and desktop */}
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2 z-10">
                  {allImages.map((_: string, index: number) => (
                    <button
                      key={index}
                      onClick={() => {
                        setIsTransitioning(true);
                        setSelectedImageIndex(index);
                        setTimeout(() => setIsTransitioning(false), 300);
                      }}
                      className={`w-2 h-2 rounded-full transition-all ${index === selectedImageIndex
                        ? "bg-white w-6"
                        : "bg-white/50 hover:bg-white/75"
                        }`}
                      aria-label={`Go to image ${index + 1}`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Thumbnail Gallery - Show below main image if multiple images */}
          {allImages.length > 1 && (
            <div className="px-4 py-2 bg-white/50 backdrop-blur-sm mb-4">
              {/* Mobile swipe hint */}
              <div className="md:hidden flex items-center justify-center gap-1 mb-2">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-neutral-500">
                  <path d="M7 12l5-5M17 12l-5-5M12 7l-5 5M12 17l5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="text-xs text-neutral-500">Swipe to view more</span>
              </div>
              <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-2 scroll-smooth">
                {allImages.map((image: string, index: number) => (
                  <button
                    key={index}
                    onClick={() => {
                      setIsTransitioning(true);
                      setSelectedImageIndex(index);
                      setTimeout(() => setIsTransitioning(false), 300);
                    }}
                    className={`flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition-all ${index === selectedImageIndex
                      ? "border-green-600 ring-2 ring-green-200"
                      : "border-neutral-200 hover:border-neutral-300"
                      }`}>
                    <img
                      src={image}
                      alt={`${product.name} - Image ${index + 1}`}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right column on large screens: details, options and the expandable info */}
        <div className="lg:min-w-0">
        {/* Product Details Card - White section */}
        <div className="bg-white rounded-t-3xl -mt-6 lg:mt-0 lg:rounded-none relative z-10 px-4 md:px-6 lg:px-0 pt-2.5 md:pt-4 pb-2 md:pb-4">
          {/* Where this product sits: Header › Category › Sub-category (each one opens that listing) */}
          {(() => {
            const p: any = product;
            const header = p?.headerCategoryId && typeof p.headerCategoryId === 'object' ? p.headerCategoryId : null;
            const cat = p?.category && typeof p.category === 'object' ? p.category : null;
            const sub = p?.subcategory && typeof p.subcategory === 'object' ? p.subcategory : null;
            const subSub = p?.subSubCategory && typeof p.subSubCategory === 'object' ? p.subSubCategory : null;
            const crumbs: { label: string; go: () => void }[] = [];
            if (header?.name) {
              crumbs.push({
                label: header.name,
                go: () => {
                  if (header.slug) setHomeTab(header.slug);
                  navigate('/');
                },
              });
            }
            if (cat?.name && cat?._id) crumbs.push({ label: cat.name, go: () => navigate(`/category/${cat._id}`) });
            if (sub?.name && sub?._id && cat?._id) {
              crumbs.push({ label: sub.name, go: () => navigate(`/category/${cat._id}?subcategory=${sub._id}`) });
            }
            if (subSub?.name && subSub?._id && cat?._id) {
              crumbs.push({ label: subSub.name, go: () => navigate(`/category/${cat._id}?subcategory=${sub?._id || subSub._id}`) });
            }
            if (crumbs.length === 0) return null;
            return (
              <nav aria-label="Product category" className="mb-1.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] sm:text-xs text-neutral-500">
                {crumbs.map((c, i) => (
                  <span key={`${c.label}-${i}`} className="inline-flex items-center gap-1">
                    {i > 0 && <span aria-hidden="true">›</span>}
                    <button type="button" onClick={c.go} className="text-teal-700 hover:underline font-medium">
                      {c.label}
                    </button>
                  </span>
                ))}
              </nav>
            );
          })()}
          {/* Delivery time */}
          <div className="flex items-center gap-0.5 mb-1">
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg">
              <circle
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M12 6v6l4 2"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span className="text-sm text-neutral-700 font-medium">
              17 MINS
            </span>
          </div>

          {/* Product name */}
          <h2 className="text-lg md:text-2xl font-bold text-neutral-900 mb-0 leading-tight">
            {getTranslatedField(product, "name")}
          </h2>
          {/* SKU of the chosen option, so support / admin can find this exact product */}
          {(((selectedVariant as any)?.sku || (product as any)?.sku) as string) && (
            <p className="mt-0.5 text-[11px] sm:text-xs text-neutral-500">
              SKU: <span className="font-mono text-neutral-700 select-all">{(selectedVariant as any)?.sku || (product as any)?.sku}</span>
            </p>
          )}

          {/* Aggregate rating */}
          <div className="mt-1.5 mb-1">
            <StarRating
              rating={
                reviewStats.avgRating ||
                product.rating ||
                0
              }
              reviewCount={
                reviewStats.totalReviews ||
                product.reviewsCount ||
                product.reviews ||
                0
              }
              size="md"
            />
          </div>

          {/* Variant Selection - one picker per option type (RAM/Storage, Color, …) */}
          {variantAxes.length > 0 && product.variations && product.variations.length > 1 && (
            <div className="mb-2 space-y-2.5">
              {hasCombined && (
                <div>
                  <label className="block text-xs md:text-sm font-medium text-neutral-700 mb-1.5">
                    {combinedNames.join(" + ")}:{" "}
                    <span className="font-semibold text-neutral-900">
                      {combinedAxesList.map((a) => optionOf(selectedVariant, a.name) || "—").join(" + ")}
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {combinedChoices.map((choice) => {
                      const index = variantIndexForCombo(choice.values);
                      const target = (product.variations as any[])[index];
                      const isSelected = combinedAxesList.every((a, i) => optionOf(selectedVariant, a.name) === choice.values[i]);
                      const unavailable = !target || isVariantSoldOut(target);
                      const price = target ? (Number(target.discPrice) > 0 ? target.discPrice : target.price) : null;
                      return (
                        <button
                          key={choice.label}
                          onClick={() => {
                            if (index >= 0) {
                              setSelectedVariantIndex(index);
                              setSelectedImageIndex(0);
                            }
                          }}
                          disabled={!target}
                          className={
                            isSelected
                              ? "px-3 py-1.5 rounded-lg text-sm font-medium transition-all border-2 border-green-600 bg-green-50 text-green-700 text-left"
                              : unavailable
                                ? "px-3 py-1.5 rounded-lg text-sm font-medium transition-all border-2 border-neutral-200 bg-neutral-100 text-neutral-400 line-through text-left"
                                : "px-3 py-1.5 rounded-lg text-sm font-medium transition-all border-2 border-neutral-300 bg-white text-neutral-700 hover:border-green-500 hover:bg-green-50 text-left"
                          }>
                          {choice.label}
                          {price ? <span className="block text-[11px] font-normal text-neutral-500 no-underline">₹{price}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {separateAxes.map((axis) => (
                <div key={axis.name}>
                  <label className="block text-xs md:text-sm font-medium text-neutral-700 mb-1.5">
                    {axis.name}: <span className="font-semibold text-neutral-900">{optionOf(selectedVariant, axis.name) || "—"}</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {axis.values.map((value) => {
                      const isSelected = optionOf(selectedVariant, axis.name) === value;
                      const target = product.variations[variantIndexFor(axis.name, value)];
                      // Exists with the other current picks? Otherwise picking it switches them too.
                      const matchesOthers =
                        target && variantAxes.every((a) => a.name === axis.name || optionOf(target, a.name) === optionOf(selectedVariant, a.name));
                      const unavailable = !target || isVariantSoldOut(target);
                      return (
                        <button
                          key={value}
                          onClick={() => pickOption(axis.name, value)}
                          disabled={!target}
                          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border-2 ${isSelected
                            ? "border-green-600 bg-green-50 text-green-700"
                            : unavailable
                              ? "border-neutral-200 bg-neutral-100 text-neutral-400 line-through"
                              : matchesOthers
                                ? "border-neutral-300 bg-white text-neutral-700 hover:border-green-500 hover:bg-green-50"
                                : "border-dashed border-neutral-300 bg-white text-neutral-500 hover:border-green-500"
                            }`}>
                          {value}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Single option type (legacy products) */}
          {variantAxes.length === 0 && product.variations && product.variations.length > 1 && (
            <div className="mb-2">
              <label className="block text-xs md:text-sm font-medium text-neutral-700 mb-1.5">
                Select {product.variationType || "Variant"}:
              </label>
              <div className="flex flex-wrap gap-2">
                {product.variations.map((variant: any, index: number) => {
                  const variantTitle = variant.title || variant.value || `Variant ${index + 1}`;
                  const isOutOfStock = variant.status === "Sold out" || (variant.stock !== undefined && variant.stock !== null && variant.stock < 0);
                  const isSelected = index === selectedVariantIndex;

                  return (
                    <button
                      key={index}
                      onClick={() => {
                        setSelectedVariantIndex(index);
                        // A different option may have different photos; start from its first one.
                        setSelectedImageIndex(0);
                      }}
                      disabled={isOutOfStock}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border-2 ${isSelected
                        ? "border-green-600 bg-green-50 text-green-700"
                        : isOutOfStock
                          ? "border-neutral-200 bg-neutral-100 text-neutral-400 cursor-not-allowed"
                          : "border-neutral-300 bg-white text-neutral-700 hover:border-green-500 hover:bg-green-50"
                        }`}>
                      {variantTitle}
                      {isOutOfStock && (
                        <span className="ml-1 text-xs">(Out of Stock)</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity/Pack */}
          <p className="text-sm md:text-base text-neutral-600 mb-1">
            {variantTitle}
          </p>

          {/* Price section */}
          <div className="flex items-center gap-1.5 mb-1.5">
            <span className="text-xl font-bold text-neutral-900">
              ₹{variantPrice.toLocaleString('en-IN')}
            </span>
            {hasDiscount && (
              <>
                <span className="text-sm text-neutral-500 line-through">
                  ₹{variantMrp.toLocaleString('en-IN')}
                </span>
                {discount > 0 && (
                  <Badge className="!bg-blue-500 !text-white !border-blue-500 text-xs px-1.5 py-0.5 rounded-full font-semibold">
                    {discount}% OFF
                  </Badge>
                )}
              </>
            )}
          </div>

          {/* Stock Status */}
          {variantStock !== 0 && variantStock !== undefined && variantStock !== null && (
            <p className="text-sm text-neutral-600 mb-1">
              {variantStock > 0 ? `${variantStock} in stock` : "Out of stock"}
            </p>
          )}
          {variantStock === 0 && (
            <p className="text-sm text-green-600 mb-1 font-medium">
              In Stock
            </p>
          )}

          {/* Divider line */}
          <div className="border-t border-neutral-200 mb-1.5"></div>

          {/* View product details link */}
          <button
            onClick={() =>
              setIsProductDetailsExpanded(!isProductDetailsExpanded)
            }
            className="flex items-center gap-0.5 text-sm text-green-600 font-medium">
            View product details
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className={`transition-transform ${isProductDetailsExpanded ? "rotate-180" : ""
                }`}>
              <path
                d="M6 9l6 6 6-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>

        {/* Expanded Product Details Section */}
        {isProductDetailsExpanded && (
          <div className="mt-1.5">
            {/* Highlights Section */}
            <div className="bg-neutral-100 rounded-lg mb-2 overflow-hidden">
              <button
                onClick={() => setIsHighlightsExpanded(!isHighlightsExpanded)}
                className="w-full px-2 py-2.5 flex items-center justify-between bg-neutral-100">
                <span className="text-sm font-semibold text-neutral-700">
                  Highlights
                </span>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className={`transition-transform ${isHighlightsExpanded ? "rotate-180" : ""
                    }`}>
                  <path
                    d="M6 9l6 6 6-6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              {isHighlightsExpanded && (
                <div className="bg-white px-2 py-2">
                  <div className="space-y-1.5">
                    {product.tags && product.tags.length > 0 && (
                      <div className="flex items-start">
                        <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                          Key Features:
                        </span>
                        <span className="text-xs text-neutral-600">
                          {product.tags.map((tag: string, index: number) => (
                            <span key={tag}>
                              {tag
                                .replace(/-/g, " ")
                                .split(" ")
                                .map(
                                  (word: string) =>
                                    word.charAt(0).toUpperCase() + word.slice(1)
                                )
                                .join(" ")}
                              {index < (product.tags?.length || 0) - 1
                                ? ", "
                                : ""}
                            </span>
                          ))}
                        </span>
                      </div>
                    )}
                    <div className="flex items-start">
                      <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                        Source:
                      </span>
                      <span className="text-xs text-neutral-600">
                        {product.madeIn || "From India"}
                      </span>
                    </div>
                    {category && (
                      <div className="flex items-start">
                        <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                          Category:
                        </span>
                        <span className="text-xs text-neutral-600">
                          {category.name}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Info Section */}
            <div className="bg-neutral-100 rounded-lg overflow-hidden">
              <button
                onClick={() => setIsInfoExpanded(!isInfoExpanded)}
                className="w-full px-2 py-2.5 flex items-center justify-between bg-neutral-100">
                <span className="text-sm font-semibold text-neutral-700">
                  Info
                </span>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className={`transition-transform ${isInfoExpanded ? "rotate-180" : ""
                    }`}>
                  <path
                    d="M6 9l6 6 6-6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              {isInfoExpanded && (
                <div className="bg-white px-2 py-2">
                  <div className="space-y-1.5">
                    {product.description && (
                      <div className="flex items-start">
                        <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                          {t("common.description", "Description:")}
                        </span>
                        <span className="text-xs text-neutral-600 leading-relaxed flex-1">
                          {getTranslatedField(product, "description")}
                        </span>
                      </div>
                    )}
                    <div className="flex items-start">
                      <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                        {product.variationType || "Unit"}:
                      </span>
                      <span className="text-xs text-neutral-600">
                        {variantTitle}
                      </span>
                    </div>
                    {product.fssaiLicNo && (
                      <div className="flex items-start">
                        <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                          FSSAI License:
                        </span>
                        <span className="text-xs text-neutral-600">
                          {product.fssaiLicNo}
                        </span>
                      </div>
                    )}
                    <div className="flex items-start">
                      <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                        Shelf Life:
                      </span>
                      <span className="text-xs text-neutral-600">
                        Refer to package
                      </span>
                    </div>
                    <div className="flex items-start">
                      <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                        Disclaimer:
                      </span>
                      <span className="text-xs text-neutral-600 leading-relaxed flex-1">
                        Every effort is made to maintain accuracy of all
                        Information. However, actual product packaging and
                        materials may contain more and/or different information.
                        It is recommended not to solely rely on the information
                        presented.
                      </span>
                    </div>
                    <div className="flex items-start">
                      <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                        Customer Care Details:
                      </span>
                      <span className="text-xs text-neutral-600">
                        Email: {appSettings?.supportEmail || appSettings?.contactEmail || 'support@exnshop.com'} | Phone: +91 {appSettings?.supportPhone || appSettings?.contactPhone || '9601715367'}
                      </span>
                    </div>
                    {(product as any).condition && (product as any).condition !== "New" && (
                      <div className="flex items-start">
                        <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                          Condition:
                        </span>
                        <span className="text-xs text-neutral-600 flex-1">{(product as any).condition}</span>
                      </div>
                    )}
                    {(product as any).modelNumber && (
                      <div className="flex items-start">
                        <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                          Model:
                        </span>
                        <span className="text-xs text-neutral-600 flex-1">{(product as any).modelNumber}</span>
                      </div>
                    )}
                    <div className="flex items-start">
                      <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                        Country of Origin:
                      </span>
                      <span className="text-xs text-neutral-600">
                        {product.madeIn || "India"}
                      </span>
                    </div>
                    {product.manufacturer && (
                      <div className="flex items-start">
                        <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                          Manufacturer:
                        </span>
                        <span className="text-xs text-neutral-600 leading-relaxed flex-1">
                          {product.manufacturer}
                        </span>
                      </div>
                    )}
                    {/* Marketer same as manufacturer if not present, or hidden */}

                    <div className="flex items-start">
                      <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                        Return Policy:
                      </span>
                      <span className="text-xs text-neutral-600 leading-relaxed flex-1">
                        {product.isReturnable
                          ? `This product is returnable within ${product.maxReturnDays || 2
                          } days.`
                          : "This product is non-returnable."}
                      </span>
                    </div>
                    {product.showSellerDetails !== false && (product.seller || product.sellerId) && (typeof product.seller !== 'object' || (product.seller as any).viewCustomerDetails !== false) && (
                      <>
                        <div className="flex items-start">
                          <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                            Seller:
                          </span>
                          <span className="text-xs text-neutral-600 leading-relaxed flex-1">
                            {product.seller && typeof product.seller === 'object' ? (
                              product.seller.sellerName || product.seller.storeName
                            ) : (
                              `Exnshop Partner (${String(product.sellerId || product.seller || '').slice(-6).toUpperCase()})`
                            )}
                          </span>
                        </div>
                        {product.seller && typeof product.seller === 'object' && product.seller.city && (
                          <div className="flex items-start">
                            <span className="text-xs font-semibold text-neutral-800 w-[180px] flex-shrink-0">
                              Seller Location:
                            </span>
                            <span className="text-xs text-neutral-600 leading-relaxed flex-1">
                              {product.seller.city}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
          </div>
        </div>

        {/* Below the fold: kept to a readable width on large screens */}
        <div className="lg:max-w-6xl lg:mx-auto">
        {/* Key specs summary and the full specification sheet, from the product's grouped attributes */}
        <ProductSpecifications groups={(product as any).specGroups || []} productName={product.productName} />

        {/* Customer Reviews */}
        <div className="mt-4 mb-4 px-4 md:px-6 lg:px-8">
          <div className="bg-white rounded-xl border border-neutral-200 p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base md:text-lg font-semibold text-neutral-900">
                {t("product.ratingsAndReviews", "Ratings & Reviews")}
              </h3>
              {(reviewStats.totalReviews > 0 || product.rating > 0) && (
                <StarRating
                  rating={reviewStats.avgRating || product.rating || 0}
                  reviewCount={
                    reviewStats.totalReviews ||
                    product.reviewsCount ||
                    product.reviews ||
                    0
                  }
                  size="sm"
                />
              )}
            </div>

            {reviewsLoading && reviews.length === 0 ? (
              <p className="text-sm text-neutral-500 py-4 text-center">
                {t("product.loadingReviews", "Loading reviews...")}
              </p>
            ) : reviews.length === 0 ? (
              <p className="text-sm text-neutral-500 py-4 text-center">
                {t("product.noReviewsYet", "No reviews yet. Be the first to review after your order is delivered.")}
              </p>
            ) : (
              <div className="space-y-4">
                {reviews.map((review) => (
                  <div
                    key={review._id}
                    className="border-b border-neutral-100 last:border-0 pb-3 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <p className="text-sm font-medium text-neutral-900">
                        {review.customer?.name || 'Customer'}
                      </p>
                      <span className="text-[11px] text-neutral-400">
                        {new Date(review.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <StarRating
                      rating={review.rating}
                      showCount={false}
                      size="sm"
                      className="mb-1"
                    />
                    {review.title && (
                      <p className="text-sm font-semibold text-neutral-800">
                        {review.title}
                      </p>
                    )}
                    {review.comment && (
                      <p className="text-sm text-neutral-600 mt-0.5">
                        {review.comment}
                      </p>
                    )}
                    {Array.isArray((review as any).images) && (review as any).images.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {((review as any).images as string[]).map((src) => (
                          <a key={src} href={src} target="_blank" rel="noopener noreferrer" className="block w-16 h-16 rounded-lg overflow-hidden border border-neutral-200">
                            <img src={src} alt="Customer photo" loading="lazy" className="w-full h-full object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {reviewPage < reviewPages && (
                  <button
                    type="button"
                    onClick={loadMoreReviews}
                    disabled={reviewsLoading}
                    className="w-full text-sm font-medium text-green-700 py-2 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {reviewsLoading ? 'Loading...' : 'Load more reviews'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Top products in this category */}
        {similarProducts.length > 0 && (
          <div className="mt-6 lg:px-8">
            <div className="bg-neutral-100/50 border-t border-b border-neutral-200/50 py-4 px-3 lg:border lg:rounded-2xl lg:p-5">
              <div className="flex items-center justify-between gap-3 mb-4 px-1">
                <h3 className="min-w-0 truncate text-base sm:text-lg font-semibold text-neutral-900">
                  {similarIsFallback
                    ? t("product.youMayAlsoLike", "You may also like")
                    : t("product.topInCategory", "Top products in this category")}
                </h3>
                <button
                  type="button"
                  onClick={continueShopping}
                  className="flex-shrink-0 flex items-center gap-0.5 text-xs sm:text-sm font-semibold text-green-700 hover:underline">
                  {t("customer.continueShopping", "Continue Shopping")}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M9 6l6 6-6 6" /></svg>
                </button>
              </div>
              {/* Phones/tablets: a swipeable row. Desktop: a grid, since a mouse can't swipe sideways. */}
              <div className="flex gap-4 overflow-x-auto scrollbar-hide scroll-smooth pb-2 px-1 lg:grid lg:grid-cols-5 xl:grid-cols-6 lg:overflow-visible lg:pb-0">
                {similarProducts.map((similarProduct) => {
                  const similarCartItem = cart.items.find(
                    (item) =>
                      item?.product &&
                      (item.product.id === similarProduct.id ||
                        item.product.id === similarProduct._id)
                  );
                  const similarInCartQty = similarCartItem?.quantity || 0;

                  return (
                    <div
                      key={similarProduct.id}
                      className="flex-shrink-0 w-40 lg:w-auto bg-white rounded-xl shadow-sm border border-neutral-200 overflow-hidden relative hover:shadow-md transition-shadow">
                      {/* Heart icon - top right */}
                      <WishlistButton
                        productId={similarProduct.id || similarProduct._id}
                        size="sm"
                        className="absolute top-2 right-2 shadow-md"
                      />

                      {/* Image */}
                      <div
                        onClick={() =>
                          navigate(
                            `/product/${similarProduct.id || similarProduct._id
                            }`,
                            { state: { fromStore: true } }
                          )
                        }
                        className="w-full h-32 lg:h-auto lg:aspect-square bg-neutral-100 flex items-center justify-center overflow-hidden cursor-pointer">
                        {similarProduct.imageUrl || similarProduct.mainImage ? (
                          <img
                            src={
                              similarProduct.imageUrl ||
                              similarProduct.mainImage
                            }
                            alt={
                              similarProduct.name || similarProduct.productName
                            }
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-neutral-100 text-neutral-400 text-2xl">
                            {(
                              similarProduct.name ||
                              similarProduct.productName ||
                              "P"
                            )
                              .charAt(0)
                              .toUpperCase()}
                          </div>
                        )}
                      </div>

                      {/* Info */}
                      <div className="p-3">
                        <h4 className="text-sm font-semibold text-neutral-900 mb-1 line-clamp-2 min-h-[2.5rem]">
                          {similarProduct.name || similarProduct.productName}
                        </h4>
                        {/* Minutes-style delivery time only applies to Quick; Shop All ships by courier */}
                        {mode !== "ECommerce" && (
                          <p className="text-[10px] text-neutral-600 flex items-center gap-1">
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
                              <path d="M12 6v6l4 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                            </svg>
                            <span>{similarProduct.deliveryTime || 15} MINS</span>
                          </p>
                        )}


                        {/* Price display for similar products */}
                        <div className="mb-2">
                          {(() => {
                            const { displayPrice, mrp, discount: sDiscount, hasDiscount: sHasDiscount } = calculateProductPrice(similarProduct);
                            return (
                              <div className="flex flex-col">
                                {sHasDiscount && (
                                  <Badge className="!bg-blue-500 !text-white !border-blue-500 text-[10px] px-1.5 py-0.5 rounded-full font-semibold mb-1 w-fit">
                                    {sDiscount}% OFF
                                  </Badge>
                                )}
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm font-bold text-neutral-900">
                                    ₹{displayPrice.toLocaleString('en-IN')}
                                  </span>
                                  {sHasDiscount && (
                                    <span className="text-[10px] text-neutral-500 line-through">
                                      ₹{mrp.toLocaleString('en-IN')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* ADD button or Quantity stepper */}
                        <AnimatePresence mode="wait">
                          {similarInCartQty === 0 ? (
                            <motion.div
                              key="add-button"
                              initial={{ opacity: 0, scale: 0.8 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.8 }}
                              transition={{ duration: 0.2 }}
                              className="flex justify-center w-full">
                              <Button
                                variant="outline"
                                size="default"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  addToCart(similarProduct);
                                }}
                                className="w-full border-2 border-green-600 text-green-600 bg-transparent hover:bg-green-50 rounded-full font-semibold text-sm h-9">
                                ADD
                              </Button>
                            </motion.div>
                          ) : (
                            <motion.div
                              key="stepper"
                              initial={{ opacity: 0, scale: 0.8 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.8 }}
                              transition={{ duration: 0.2 }}
                              className="flex items-center justify-center gap-2 bg-white border-2 border-green-600 rounded-full px-2 py-1.5 w-full">
                              <motion.div whileTap={{ scale: 0.9 }}>
                                <Button
                                  variant="default"
                                  size="icon"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateQuantity(
                                      similarProduct.id,
                                      similarInCartQty - 1
                                    );
                                  }}
                                  className="w-7 h-7 p-0"
                                  aria-label="Decrease quantity">
                                  −
                                </Button>
                              </motion.div>
                              <motion.span
                                key={similarInCartQty}
                                initial={{ scale: 1.2, y: -4 }}
                                animate={{ scale: 1, y: 0 }}
                                transition={{
                                  type: "spring",
                                  stiffness: 500,
                                  damping: 15,
                                }}
                                className="text-sm font-bold text-green-600 min-w-[1.5rem] text-center">
                                {similarInCartQty}
                              </motion.span>
                              <motion.div whileTap={{ scale: 0.9 }}>
                                <Button
                                  variant="default"
                                  size="icon"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateQuantity(
                                      similarProduct.id,
                                      similarInCartQty + 1
                                    );
                                  }}
                                  className="w-7 h-7 p-0"
                                  aria-label="Increase quantity">
                                  +
                                </Button>
                              </motion.div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Service promises, driven by this product's own return policy, the browsing mode and the store settings */}
        <div className="mt-6 mb-24 px-4 md:px-6 lg:px-8 lg:mb-6">
          <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="flex flex-col items-center">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="mb-1 text-neutral-700">
                  <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3M20.49 15a9 9 0 0 1-14.85 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="text-sm font-bold text-neutral-900">
                  {product.isReturnable ? `${product.maxReturnDays || 2} day${(product.maxReturnDays || 2) === 1 ? "" : "s"}` : "No returns"}
                </span>
                <span className="text-xs text-neutral-600">{product.isReturnable ? "Return & replacement" : "Non-returnable"}</span>
              </div>
              <div className="flex flex-col items-center min-w-0">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="mb-1 text-neutral-700">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M13 8H7M17 12H7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <span className="text-xs sm:text-sm font-bold text-neutral-900 break-all">
                  {appSettings?.supportPhone || appSettings?.contactPhone ? `+91 ${appSettings?.supportPhone || appSettings?.contactPhone}` : "Help"}
                </span>
                <span className="text-xs text-neutral-600">Customer support</span>
              </div>
              <div className="flex flex-col items-center">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="mb-1 text-neutral-700">
                  <path d="M5 17H2l1-7h18l1 7h-3M5 17l-1-5h20l-1 5M5 17v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5M9 22h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {mode === "ECommerce" ? (
                  <>
                    <span className="text-sm font-bold text-neutral-900">
                      {product.handlingTimeDays !== undefined && product.handlingTimeDays !== null
                        ? `${product.handlingTimeDays} day${product.handlingTimeDays === 1 ? "" : "s"}`
                        : "Courier"}
                    </span>
                    <span className="text-xs text-neutral-600">{product.handlingTimeDays !== undefined && product.handlingTimeDays !== null ? "To dispatch, then courier" : "Delivery"}</span>
                  </>
                ) : (
                  <>
                    <span className="text-sm font-bold text-neutral-900">{appSettings?.estimatedDeliveryTime || "Fast"}</span>
                    <span className="text-xs text-neutral-600">Delivery</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* "Added to cart" card: sits just above the sticky footer (right-aligned on wider screens) */}
      <AnimatePresence>
        {showAddedCard && inCartQty > 0 && (
          <motion.div
            key="added-card"
            role="status"
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="fixed z-[60] left-3 right-3 bottom-[88px] sm:left-auto sm:right-4 sm:w-[360px] lg:bottom-[84px] lg:right-[max(1rem,calc((100vw-72rem)/2+2rem))]">
            <div className="bg-white rounded-2xl shadow-2xl border border-neutral-200 p-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-neutral-100 overflow-hidden flex-shrink-0">
                  {(variantImages[0] || product.imageUrl) && (
                    <img src={variantImages[0] || product.imageUrl} alt="" className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="flex items-center gap-1 text-xs font-semibold text-green-700">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
                    {t("customer.addedToCart", "Added to cart")}
                  </p>
                  <p className="text-sm font-medium text-neutral-900 truncate">{product.name}</p>
                  <p className="text-[11px] text-neutral-500">
                    {cart.itemCount || 0} {(cart.itemCount || 0) === 1 ? "item" : "items"} · ₹{(cart.total || 0).toLocaleString("en-IN")}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setShowAddedCard(false)}
                  className="self-start w-7 h-7 flex items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button
                  type="button"
                  onClick={continueShopping}
                  className="h-10 rounded-lg border-2 border-green-600 text-green-700 text-sm font-semibold hover:bg-green-50 transition-colors">
                  {t("customer.continueShopping", "Continue Shopping")}
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/cart")}
                  className="h-10 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 transition-colors">
                  {t("customer.viewCart", "View Cart")}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sticky Footer */}
      <div className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-neutral-200 shadow-lg safe-bottom-pad">
        {/* Desktop: lined up with the page content instead of stretching edge to edge */}
        <div className="px-3 sm:px-4 py-2.5 flex items-center justify-between lg:max-w-6xl lg:mx-auto lg:px-8 lg:py-3">
          {/* Left side - Product details (shrinks so the buttons always fit on screen) */}
          <div className="flex-1 min-w-0">
            {/* First line - Pack size */}
            <div className="truncate">
              <span className="text-sm text-neutral-900 font-medium">
                {variantTitle}
              </span>
            </div>
            {/* Second line - Price, MRP, and OFF */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="text-base font-bold text-neutral-900 whitespace-nowrap">
                ₹{variantPrice.toLocaleString('en-IN')}
              </span>
              {hasDiscount && (
                <>
                  <span className="text-xs text-neutral-500 line-through whitespace-nowrap">
                    MRP ₹{variantMrp.toLocaleString('en-IN')}
                  </span>
                  {discount > 0 && (
                    <Badge className="!bg-blue-500 !text-white !border-blue-500 text-[10px] px-1.5 py-0.5 rounded-full font-semibold">
                      {discount}% OFF
                    </Badge>
                  )}
                </>
              )}
            </div>
            {/* Third line - Inclusive of all taxes */}
            <p className="text-[11px] text-neutral-500 leading-none">
              {t("customer.inclusiveOfAllTaxes", "Inclusive of all taxes")}
            </p>
          </div>

          {/* Right side - Action Buttons (Add to Cart / Stepper AND Buy Now) */}
          <div className="ml-2 sm:ml-3 flex flex-shrink-0 items-center gap-1.5 sm:gap-2">
            {isSellerUnavailable ? (
              <Button
                disabled
                className="px-5 py-2 text-sm font-semibold h-[38px] bg-neutral-100 text-neutral-500 border border-neutral-300 rounded-lg cursor-not-allowed">
                Seller not available
              </Button>
            ) : !isVariantAvailable ? (
              <Button
                disabled
                className="px-5 py-2 text-sm font-semibold h-[38px] bg-neutral-100 text-neutral-400 border border-neutral-300 rounded-lg cursor-not-allowed">
                {t("customer.outOfStock", "Out of Stock")}
              </Button>
            ) : (
              <>
                {/* Once it's in the cart, a way back to browsing (tablet/desktop; phones get the card and the row below) */}
                {inCartQty > 0 && (
                  <button
                    type="button"
                    onClick={continueShopping}
                    className="hidden md:inline-flex items-center h-[38px] lg:h-11 px-3 lg:px-4 text-sm lg:text-base font-semibold text-green-700 hover:bg-green-50 rounded-lg transition-colors whitespace-nowrap">
                    {t("customer.continueShopping", "Continue Shopping")}
                  </button>
                )}
                <AnimatePresence mode="wait">
                  {inCartQty === 0 ? (
                    <motion.div
                      key="add-button"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.2 }}
                      className="flex items-center">
                      <Button
                        ref={addButtonRef}
                        variant="outline"
                        size="default"
                        onClick={handleAddToCart}
                        className="px-3 sm:px-4 py-2 text-sm font-semibold h-[38px] lg:h-11 lg:px-8 lg:text-base border-2 border-green-600 text-green-600 hover:bg-green-50 rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5">
                        <BagIcon className="w-4 h-4 lg:w-5 lg:h-5" />
                        {t("customer.addToCart", "Add to Cart")}
                      </Button>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="stepper"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.2 }}
                      className="flex items-center gap-2 bg-white border-2 border-green-600 rounded-lg px-2 py-1 h-[38px] lg:h-11 lg:px-3">
                      <motion.button
                        whileTap={{ scale: 0.9 }}
                        onClick={() => {
                          const productId = product.id || product._id;
                          const variantId = selectedVariant?._id;
                          updateQuantity(productId, inCartQty - 1, variantId, variantTitle);
                        }}
                        className="w-6 h-6 flex items-center justify-center text-green-600 font-bold hover:bg-green-50 rounded-full transition-colors border border-green-600 p-0 leading-none text-base"
                        style={{ lineHeight: 1 }}>
                        <span className="relative top-[-1px]">−</span>
                      </motion.button>
                      <motion.span
                        key={inCartQty}
                        initial={{ scale: 1.2, y: -2 }}
                        animate={{ scale: 1, y: 0 }}
                        transition={{ type: "spring", stiffness: 500, damping: 15 }}
                        className="text-sm font-bold text-green-600 min-w-[1.5rem] text-center">
                        {inCartQty}
                      </motion.span>
                      <motion.button
                        whileTap={{ scale: 0.9 }}
                        onClick={() => {
                          const productId = product.id || product._id;
                          const variantId = selectedVariant?._id;
                          updateQuantity(productId, inCartQty + 1, variantId, variantTitle);
                        }}
                        className="w-6 h-6 flex items-center justify-center text-green-600 font-bold hover:bg-green-50 rounded-full transition-colors border border-green-600 p-0 leading-none text-base"
                        style={{ lineHeight: 1 }}>
                        <span className="relative top-[-1px]">+</span>
                      </motion.button>
                    </motion.div>
                  )}
                </AnimatePresence>

                <Button
                  onClick={handleBuyNow}
                  className="px-3 sm:px-5 py-2 text-sm font-semibold h-[38px] lg:h-11 lg:px-10 lg:text-base bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors shadow-sm whitespace-nowrap">
                  {t("customer.buyNow", "Buy Now")}
                </Button>
              </>
            )}
          </div>

        </div>
      </div>
    </div>
  );

}

