import { createContext, useContext, useState, ReactNode, useMemo, useEffect, useRef, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { useLocation } from '../hooks/useLocation';
import { useUnavailableSellers } from '../hooks/useUnavailableSellers';
import { useCommerceMode } from './CommerceModeContext';
import { Cart, CartItem } from '../types/cart';
import { Product } from '../types/domain';
import {
  getCart,
  getMergedCart,
  addToCart as apiAddToCart,
  updateCartItem as apiUpdateCartItem,
  removeFromCart as apiRemoveFromCart,
  clearCart as apiClearCart
} from '../services/api/customerCartService';
import { calculateProductPrice } from '../utils/priceUtils';
import ConfirmationModal from '../components/ConfirmationModal';

// Mirrors the backend's channel-resolution rule in addToCart (customerCartController.ts):
// a product belongs to its seller's channel; a seller enabled for both defaults to Quick.
const resolveProductChannel = (product: Product): 'Quick' | 'ECommerce' => {
  const seller = (product as any).seller;
  const channels: string[] = seller && typeof seller === 'object' && Array.isArray(seller.channels)
    ? seller.channels
    : [];
  if (channels.length === 0) return 'Quick';
  return channels.includes('Quick') ? 'Quick' : 'ECommerce';
};

const getCartStorageKey = (mode: 'Quick' | 'ECommerce') =>
  mode === 'ECommerce' ? 'saved_cart_ecommerce' : 'saved_cart_quick';

interface AddToCartEvent {
  product: Product;
  sourcePosition?: { x: number; y: number };
}

interface CartContextType {
  cart: Cart;
  /** Resolves true once the item is in the cart (false if refused, e.g. another shop's cart). */
  addToCart: (product: Product, sourceElement?: HTMLElement | null) => Promise<boolean>;
  removeFromCart: (productId: string) => Promise<void>;
  updateQuantity: (productId: string, quantity: number, variantId?: string, variantTitle?: string) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: (
    latitude?: number,
    longitude?: number,
    deliveryOption?: string,
    options?: { preserveItems?: boolean },
  ) => Promise<void>;
  lastAddEvent: AddToCartEvent | null;
  loading: boolean;
  /** Both channels' carts together — null until first fetched via refreshMergedCart. */
  cartGroups: { quick: Cart; ecommerce: Cart } | null;
  refreshMergedCart: (latitude?: number, longitude?: number, deliveryOption?: string) => Promise<void>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

// Extended interface to include Cart Item ID
interface ExtendedCartItem extends CartItem {
  id?: string;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { mode } = useCommerceMode();
  const modeRef = useRef(mode);

  // Initialize state from localStorage for persistence on refresh (scoped to the active commerce mode)
  const [items, setItems] = useState<ExtendedCartItem[]>(() => {
    const saved = localStorage.getItem(getCartStorageKey(mode));
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Filter out items with null/undefined products (corrupted localStorage data)
        return Array.isArray(parsed) ? parsed.filter((item: any) => item?.product) : [];
      } catch (e) {
        console.error("Failed to parse saved cart", e);
      }
    }
    return [];
  });
  const [lastAddEvent, setLastAddEvent] = useState<AddToCartEvent | null>(null);
  // Set when an add is refused because the cart holds another shop's items (one shop per order).
  const [shopConflict, setShopConflict] = useState<{ message: string; replace: () => Promise<void> } | null>(null);
  const [replacingCart, setReplacingCart] = useState(false);
  const [loading, setLoading] = useState(true);
  const pendingOperationsRef = useRef<Set<string>>(new Set());
  const hasSyncedRef = useRef(false);
  const saveCartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { isAuthenticated, user } = useAuth();
  const { location } = useLocation();
  const { showToast } = useToast();
  const isSellerOffline = useUnavailableSellers();

  // Helper to map API cart items to internal CartItem structure
  const mapApiItemsToState = useCallback((apiItems: any[]): ExtendedCartItem[] => {
    return apiItems
      .filter((item: any) => item.product) // Safety filter
      .map((item: any) => ({
        id: item._id, // Store CartItem ID
        product: {
          id: item.product._id, // Map _id to id
          name: item.product.productName || item.product.name,
          price: item.product.price,
          mrp: item.product.mrp,
          discPrice: item.product.discPrice,
          variations: item.product.variations,
          // Show the chosen option's own photo (e.g. the Red one) when it has one.
          imageUrl:
            (item.product.variations || []).find(
              (v: any) => item.variation && (String(v._id) === String(item.variation) || v.value === item.variation || v.title === item.variation)
            )?.images?.[0] ||
            item.product.mainImage ||
            item.product.imageUrl,
          pack: item.product.pack || '1 unit',
          categoryId: item.product.category || '',
          description: item.product.description,
          sellerId: item.product.sellerId,
          storeName: item.product.storeName,
          variantId: item.variation // Preserving variation ID/value
        },
        quantity: item.quantity,
        variant: item.variation // Also preserve it here for order placement
      }));
  }, []);

  // Sync to localStorage whenever items change (Debounced to improve UI responsiveness)
  useEffect(() => {
    if (saveCartTimeoutRef.current) {
      clearTimeout(saveCartTimeoutRef.current);
    }
    saveCartTimeoutRef.current = setTimeout(() => {
      localStorage.setItem(getCartStorageKey(mode), JSON.stringify(items));
    }, 500); // 500ms debounce

    return () => {
      if (saveCartTimeoutRef.current) {
        clearTimeout(saveCartTimeoutRef.current);
      }
    };
  }, [items, mode]);

  // Helper to sync cart from API
  const fetchCart = useCallback(async (
    lat?: number,
    lng?: number,
    deliveryOption?: string,
    options?: { preserveItems?: boolean },
  ) => {
    if (!isAuthenticated || user?.userType !== 'Customer') {
      // If we cleared it above but had things in localStorage, we keep them for guests?
      // For now, if logged out, we clear if it was an authenticated session.
      // But if guest, we might want to keep it.
      // Let's only clear if we are transition from logged in to logged out.
      setLoading(false);
      return;
    }

    try {
      // Use provided coordinates or fallback to current location
      const queryLat = lat !== undefined ? lat : location?.latitude;
      const queryLng = lng !== undefined ? lng : location?.longitude;

      const response = await getCart({
        latitude: queryLat,
        longitude: queryLng,
        deliveryOption: deliveryOption,
        channel: mode
      });
      if (response && response.data && response.data.items) {
        const newItems = mapApiItemsToState(response.data.items);
        // Attach debug info to the new items array
        (newItems as any).debug_config = response.data.debug_config;
        (newItems as any).backendTotal = response.data.backendTotal;

        if (!options?.preserveItems) {
          setItems(newItems);
        }
        setEstimatedFee(response.data.estimatedDeliveryFee);
        setEstimatedDistanceKm(response.data.estimatedDistanceKm ?? null);
        setInstantDeliveryAvailable(response.data.instantDeliveryAvailable !== false);
        setPlatformFee(response.data.platformFee);
        setFreeDeliveryThreshold(response.data.freeDeliveryThreshold);
        setMinimumOrderValue(response.data.minimumOrderValue);
        setGstRate(response.data.gstRate);
      } else if (!options?.preserveItems) {
        setItems([]);
        setEstimatedFee(undefined);
        setPlatformFee(undefined);
        setFreeDeliveryThreshold(undefined);
        setMinimumOrderValue(undefined);
        setGstRate(undefined);
      } else {
        setEstimatedFee(undefined);
        setPlatformFee(undefined);
        setFreeDeliveryThreshold(undefined);
        setMinimumOrderValue(undefined);
        setGstRate(undefined);
      }
    } catch (error) {
      console.error("Failed to fetch cart:", error);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, user?.userType, mode]);

  // Load cart on auth change
  useEffect(() => {
    if (isAuthenticated && user?.userType === 'Customer') {
      fetchCart();
    } else {
      // Guest cart is already in 'items' from localStorage if it existed
      setLoading(false);
    }
  }, [isAuthenticated, user?.userType, fetchCart]);

  // When the active commerce mode changes, switch to that mode's own cart
  // (separate cart per mode — never merges Quick and E-Commerce items)
  useEffect(() => {
    if (modeRef.current === mode) return;
    modeRef.current = mode;

    if (isAuthenticated && user?.userType === 'Customer') {
      fetchCart();
    } else {
      const saved = localStorage.getItem(getCartStorageKey(mode));
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setItems(Array.isArray(parsed) ? parsed.filter((item: any) => item?.product) : []);
        } catch {
          setItems([]);
        }
      } else {
        setItems([]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Sync localStorage items to backend on mount (one-time sync).
  // localStorage also mirrors the server cart of a logged-in customer, so only
  // items the server doesn't have yet (added while logged out) are pushed —
  // re-adding the rest would add their quantity again on every app start.
  useEffect(() => {
    const syncLocalCartToBackend = async () => {
      if (isAuthenticated && user?.userType === 'Customer' && !hasSyncedRef.current) {
        const localItems = items.filter(item => item?.product);

        if (localItems.length > 0) {
          try {
            const serverCart = await getCart({ latitude: location?.latitude, longitude: location?.longitude, channel: mode });
            const serverProductIds = new Set(
              (serverCart?.data?.items || []).map((it: any) => String(it.product?._id || it.product))
            );
            for (const item of localItems) {
              const productId = item.product.id || item.product._id;
              if (!productId || serverProductIds.has(String(productId))) continue;

              const variation = (item.product as any).variantId || 
                               (item.product as any).selectedVariant?._id || 
                               (item.product as any).variantTitle ||
                               item.variant ||
                               item.product.pack;
              
              try {
                await apiAddToCart(
                  productId,
                  item.quantity,
                  variation,
                  location?.latitude,
                  location?.longitude,
                  undefined,
                  mode
                );
              } catch (itemErr) {
                // Silently skip stale/unserviceable local items during initial auth sync
                console.warn(`[CartSync] Skipped unserviceable item ${productId}`);
              }
            }
            hasSyncedRef.current = true;
            // Refresh cart to get updated data from backend
            await fetchCart();
          } catch (error) {
            console.warn("Local cart sync completed with warnings:", error);
          }
        } else {
          hasSyncedRef.current = true;
        }
      }
    };
    
    syncLocalCartToBackend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount

  // State for estimate delivery fee
  const [estimatedFee, setEstimatedFee] = useState<number | undefined>(undefined);
  const [estimatedDistanceKm, setEstimatedDistanceKm] = useState<number | null | undefined>(undefined);
  const [instantDeliveryAvailable, setInstantDeliveryAvailable] = useState<boolean>(true);
  const [platformFee, setPlatformFee] = useState<number | undefined>(undefined);
  const [freeDeliveryThreshold, setFreeDeliveryThreshold] = useState<number | undefined>(undefined);
  const [minimumOrderValue, setMinimumOrderValue] = useState<number | undefined>(undefined);
  const [gstRate, setGstRate] = useState<number | undefined>(undefined);

  // Both channels' carts together, for the unified cart/checkout UI — populated
  // independently of the single active-`mode` cart above (which existing
  // single-channel screens keep using unchanged).
  const [cartGroups, setCartGroups] = useState<{ quick: Cart; ecommerce: Cart } | null>(null);

  const refreshMergedCart = useCallback(async (latitude?: number, longitude?: number, deliveryOption?: string) => {
    if (!isAuthenticated || user?.userType !== 'Customer') return;
    try {
      const queryLat = latitude !== undefined ? latitude : location?.latitude;
      const queryLng = longitude !== undefined ? longitude : location?.longitude;
      const response = await getMergedCart({ latitude: queryLat, longitude: queryLng, deliveryOption });
      if (response?.success && response.data) {
        const toGroupCart = (raw: any): Cart => ({
          items: mapApiItemsToState(raw?.items || []),
          total: raw?.total || 0,
          itemCount: (raw?.items || []).reduce((n: number, it: any) => n + (it.quantity || 0), 0),
          estimatedDeliveryFee: raw?.estimatedDeliveryFee,
          estimatedDistanceKm: raw?.estimatedDistanceKm ?? null,
          instantDeliveryAvailable: raw?.instantDeliveryAvailable !== false,
          platformFee: raw?.platformFee,
          freeDeliveryThreshold: raw?.freeDeliveryThreshold,
          minimumOrderValue: raw?.minimumOrderValue,
          gstRate: raw?.gstRate,
        });
        setCartGroups({
          quick: toGroupCart(response.data.quick),
          ecommerce: toGroupCart(response.data.ecommerce),
        });
      }
    } catch (error) {
      console.error('Failed to fetch merged cart:', error);
    }
  }, [isAuthenticated, user?.userType, location?.latitude, location?.longitude, mapApiItemsToState]);

  const cart: Cart = useMemo(() => {
    // Filter out any items with null products before computing totals
    const validItems = items.filter(item => item?.product);
    
    // Compute total and item count in a single pass for performance
    const { total, itemCount } = validItems.reduce((acc, item) => {
      const { displayPrice } = calculateProductPrice(item.product, item.variant);
      acc.total += displayPrice * (item.quantity || 0);
      acc.itemCount += (item.quantity || 0);
      return acc;
    }, { total: 0, itemCount: 0 });

    return {
      items: validItems,
      total,
      itemCount,
      estimatedDeliveryFee: estimatedFee,
      estimatedDistanceKm,
      instantDeliveryAvailable,
      platformFee,
      freeDeliveryThreshold,
      minimumOrderValue,
      gstRate,
      debug_config: (items as any).debug_config,
      backendTotal: (items as any).backendTotal
    };
  }, [items, estimatedFee, estimatedDistanceKm, instantDeliveryAvailable, platformFee, freeDeliveryThreshold, minimumOrderValue, gstRate]);

  const addToCart = async (product: Product, sourceElement?: HTMLElement | null): Promise<boolean> => {
    if (!isAuthenticated) {
      showToast("Please login first to add items to cart", "info");
      window.location.href = "/login";
      return false;
    }
    // Every add-to-cart button goes through here, so an offline Quick seller is
    // refused on every page (the server refuses it as well).
    if (isSellerOffline(product)) {
      showToast("This seller is not available right now.", "info");
      return false;
    }

    // Get consistent product ID - MongoDB returns _id, frontend expects id
    const productId = product._id || product.id;

    // Prevent concurrent operations on the same product
    if (pendingOperationsRef.current.has(productId)) {
      return false;
    }
    pendingOperationsRef.current.add(productId);
    let added = false;

    // Which channel's cart this product actually belongs to (mirrors the
    // backend's own resolution) — may differ from the currently active `mode`
    // now that both channels' products are browsed together (see Phase 1).
    // Only touch the currently-displayed single-mode `items` list when they
    // match; otherwise this add is invisible to `items` (correctly — it
    // doesn't belong in the cart currently on screen) and only the merged
    // cart view (cartGroups) picks it up.
    const targetChannel = resolveProductChannel(product);
    const affectsCurrentModeCart = targetChannel === mode;

    // Normalize product to always have 'id' property for consistency
    const normalizedProduct: Product = {
      ...product,
      id: productId,
      name: product.name || product.productName || 'Product',
      imageUrl: product.imageUrl || product.mainImage,
    };

    // Optimistic Update
    // Get source position if element is provided
    let sourcePosition: { x: number; y: number } | undefined;
    if (sourceElement) {
      const rect = sourceElement.getBoundingClientRect();
      sourcePosition = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
    setLastAddEvent({ product: normalizedProduct, sourcePosition });
    setTimeout(() => setLastAddEvent(null), 800);

    // Optimistically update state (only when this product belongs in the
    // currently-displayed mode's cart — see targetChannel/affectsCurrentModeCart above)
    const previousItems = [...items];
    if (affectsCurrentModeCart) {
    setItems((prevItems) => {
      // Filter out null products and find existing item
      const validItems = prevItems.filter(item => item?.product);

      // Check for variant ID or variant title if product has variations
      let variantId = (product as any).variantId || (product as any).selectedVariant?._id;
      let variantTitle = (product as any).variantTitle || (product as any).pack;

      // If no explicit variant info but variations exist, default to first variation
      if (!variantId && product.variations && product.variations.length > 0) {
        const firstVar = product.variations[0];
        variantId = (firstVar as any)._id || (firstVar as any).id;
        variantTitle = (firstVar as any).title || (firstVar as any).value || variantTitle;
      }

      // Find existing item - match by product ID and variant (if variant exists)
      const existingItem = validItems.find((item) => {
        const itemProductId = item.product.id || item.product._id;
        const itemVariantId = (item.product as any).variantId || (item.product as any).selectedVariant?._id;
        const itemVariantTitle = (item.product as any).variantTitle || (item.product as any).pack;

        // If both have variants, match by variant ID or title
        if (variantId || (itemVariantId && itemVariantId !== itemProductId)) {
          // Match by ID if both have it
          if (variantId && itemVariantId) {
            return itemProductId === productId && (itemVariantId === variantId || itemVariantTitle === variantTitle);
          }
          // Fallback to title
          return itemProductId === productId && itemVariantTitle === variantTitle;
        }
        // If no variant, match by product ID only
        return itemProductId === productId && !itemVariantId && !itemVariantTitle;
      });

      if (existingItem) {
        return validItems.map((item) => {
          const itemProductId = item.product.id || item.product._id;
          const itemVariantId = (item.product as any).variantId || (item.product as any).selectedVariant?._id;
          const itemVariantTitle = (item.product as any).variantTitle || (item.product as any).pack;

          // Match by product ID and variant
          const isMatch = (variantId || (itemVariantId && itemVariantId !== itemProductId))
            ? itemProductId === productId && (itemVariantId === variantId || itemVariantTitle === variantTitle)
            : itemProductId === productId && !itemVariantId && !itemVariantTitle;

          return isMatch
            ? { ...item, quantity: item.quantity + 1 }
            : item;
        });
      }
      return [...validItems, { product: normalizedProduct, quantity: 1 }];
    });
    }

    // Only sync to API if user is authenticated
    if (isAuthenticated && user?.userType === 'Customer') {
      try {
        // Pass variation info to API if available
        // If product has variations but no variantId/selectedVariant is provided (e.g. from Home page),
        // use the ID of the first variation to ensure consistency with ProductDetail page
        let variation = (product as any).variantId || (product as any).selectedVariant?._id || (product as any).variantTitle;

        if (!variation && product.variations && product.variations.length > 0) {
          const firstVar = product.variations[0];
          variation = (firstVar as any)._id || (firstVar as any).id || (firstVar as any).title || (firstVar as any).value;
        }

        // Final fallback to pack
        if (!variation) {
          variation = product.pack;
        }

        const applyResponse = (response: any) => {
          if (response && response.data && response.data.items) {
            const responseChannel = (response.data as any).channel;
            // Only overwrite the currently-displayed single-mode `items` list if
            // the item actually landed in that channel's cart — if it landed in
            // the other channel (product added while browsing the other mode),
            // leave `items` untouched and just refresh the merged cart view.
            if (!responseChannel || responseChannel === mode) {
              const mappedItems = mapApiItemsToState(response.data.items);
              setItems(mappedItems);
              setEstimatedFee(response.data.estimatedDeliveryFee);
              setEstimatedDistanceKm(response.data.estimatedDistanceKm ?? null);
              setInstantDeliveryAvailable(response.data.instantDeliveryAvailable !== false);
              setPlatformFee(response.data.platformFee);
              setFreeDeliveryThreshold(response.data.freeDeliveryThreshold);
              setMinimumOrderValue(response.data.minimumOrderValue);
              setGstRate(response.data.gstRate);
            } else {
              refreshMergedCart().catch(() => {});
            }
          } else {
            console.warn('Response missing data or items:', response);
          }
        };

        const addRequest = (replaceCart?: boolean) =>
          apiAddToCart(productId, 1, variation, location?.latitude, location?.longitude, undefined, mode, replaceCart);

        try {
          applyResponse(await addRequest());
          added = true;
        } catch (error: any) {
          // The cart holds another shop's items: ask before replacing them.
          if (error.response?.status === 409 && error.response?.data?.code === 'CART_HAS_OTHER_SHOP') {
            if (affectsCurrentModeCart) setItems(previousItems);
            const { currentShop, newShop } = error.response.data.data || {};
            setShopConflict({
              message: `Your cart has items from ${currentShop || 'another shop'}. You can order from one shop at a time — clear the cart and add this item${newShop ? ` from ${newShop}` : ''}?`,
              replace: async () => {
                applyResponse(await addRequest(true));
                showToast('Cart replaced', 'success');
              },
            });
            return false;
          }
          throw error;
        }
      } catch (error: any) {
        console.error("Add to cart failed", error);
        // Show error toast
        showToast(error.response?.data?.message || "Failed to add to cart", 'error');
        // Revert on error (only meaningful if we touched `items` optimistically)
        if (affectsCurrentModeCart) {
          setItems(previousItems);
        }
      } finally {
        // Remove from pending operations
        pendingOperationsRef.current.delete(productId);
      }
    } else {
      // For unregistered users, the optimistic update is already saved to localStorage
      // Remove from pending operations immediately
      pendingOperationsRef.current.delete(productId);
      added = true;
    }
    return added;
  };

  const removeFromCart = async (productId: string) => {
    // Prevent concurrent operations on the same product
    if (pendingOperationsRef.current.has(productId)) {
      return;
    }
    pendingOperationsRef.current.add(productId);

    // Find item matching either id or _id
    const itemToRemove = items.find(item => item?.product && (item.product.id === productId || item.product._id === productId));

    const previousItems = [...items];
    setItems((prevItems) => prevItems.filter((item) => item?.product && item.product.id !== productId && item.product._id !== productId));

    // Only sync to API if user is authenticated and item has CartItemID
    if (isAuthenticated && user?.userType === 'Customer' && itemToRemove?.id) {
      try {
        const response = await apiRemoveFromCart(
          itemToRemove.id as string,
          location?.latitude,
          location?.longitude,
          undefined,
          mode
        );
        if (response && response.data && response.data.items) {
          setItems(mapApiItemsToState(response.data.items));
          setEstimatedFee(response.data.estimatedDeliveryFee);
          setEstimatedDistanceKm(response.data.estimatedDistanceKm ?? null);
          setInstantDeliveryAvailable(response.data.instantDeliveryAvailable !== false);
          setPlatformFee(response.data.platformFee);
          setFreeDeliveryThreshold(response.data.freeDeliveryThreshold);
          setMinimumOrderValue(response.data.minimumOrderValue);
          setGstRate(response.data.gstRate);
        }
      } catch (error) {
        console.error("Remove from cart failed", error);
        setItems(previousItems);
      } finally {
        // Remove from pending operations
        pendingOperationsRef.current.delete(productId);
      }
    } else {
      // For unregistered users, remove from pending operations immediately
      pendingOperationsRef.current.delete(productId);
    }
  };

  const updateQuantity = async (productId: string, quantity: number, variantId?: string, variantTitle?: string) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }

    if (!isAuthenticated) {
      showToast("Please login first to add items to cart", "info");
      window.location.href = "/login";
      return;
    }

    // Create a unique operation key for this product/variant combination
    const operationKey = variantId ? `${productId}-${variantId}` : (variantTitle ? `${productId}-${variantTitle}` : productId);

    // Prevent concurrent operations on the same product
    if (pendingOperationsRef.current.has(operationKey)) {
      return;
    }
    pendingOperationsRef.current.add(operationKey);

    // Find item matching product ID and variant (if variant info provided)
    const itemToUpdate = items.find(item => {
      if (!item?.product) return false;
      const itemProductId = item.product.id || item.product._id;
      if (itemProductId !== productId) return false;

      // If variant info provided, match by variant
      if (variantId || variantTitle) {
        const itemVariantId = (item.product as any).variantId || (item.product as any).selectedVariant?._id;
        const itemVariantTitle = (item.product as any).variantTitle || (item.product as any).pack;
        return itemVariantId === variantId || itemVariantTitle === variantTitle;
      }

      // If no variant info, match items without variants
      const itemVariantId = (item.product as any).variantId || (item.product as any).selectedVariant?._id;
      const itemVariantTitle = (item.product as any).variantTitle;
      return !itemVariantId && !itemVariantTitle;
    });

    const previousItems = [...items];
    setItems((prevItems) =>
      prevItems.filter(item => item?.product).map((item) => {
        const itemProductId = item.product.id || item.product._id;
        if (itemProductId !== productId) return item;

        // If variant info provided, match by variant
        if (variantId || variantTitle) {
          const itemVariantId = (item.product as any).variantId || (item.product as any).selectedVariant?._id;
          const itemVariantTitle = (item.product as any).variantTitle || (item.product as any).pack;
          if (itemVariantId === variantId || itemVariantTitle === variantTitle) {
            return { ...item, quantity };
          }
        } else {
          // If no variant info, match items without variants
          const itemVariantId = (item.product as any).variantId || (item.product as any).selectedVariant?._id;
          const itemVariantTitle = (item.product as any).variantTitle;
          if (!itemVariantId && !itemVariantTitle) {
            return { ...item, quantity };
          }
        }
        return item;
      })
    );

    // Only sync to API if user is authenticated and item has CartItemID
    if (isAuthenticated && user?.userType === 'Customer' && itemToUpdate?.id) {
      try {
        const response = await apiUpdateCartItem(
          itemToUpdate.id as string,
          quantity,
          location?.latitude,
          location?.longitude,
          undefined,
          mode
        );
        if (response && response.data && response.data.items) {
          setItems(mapApiItemsToState(response.data.items));
          setEstimatedFee(response.data.estimatedDeliveryFee);
          setEstimatedDistanceKm(response.data.estimatedDistanceKm ?? null);
          setInstantDeliveryAvailable(response.data.instantDeliveryAvailable !== false);
          setPlatformFee(response.data.platformFee);
          setFreeDeliveryThreshold(response.data.freeDeliveryThreshold);
          setMinimumOrderValue(response.data.minimumOrderValue);
          setGstRate(response.data.gstRate);
        }
      } catch (error) {
        console.error("Update quantity failed", error);
        setItems(previousItems);
      } finally {
        // Remove from pending operations
        pendingOperationsRef.current.delete(operationKey);
      }
    } else {
      // For unregistered users, remove from pending operations immediately
      pendingOperationsRef.current.delete(operationKey);
    }
  };


  const clearCart = async () => {
    setItems([]);
    try {
      await apiClearCart(mode);
    } catch (error) {
      console.error("Clear cart failed", error);
      await fetchCart();
    }
  };

  const refreshCart = useCallback(async (
    latitude?: number,
    longitude?: number,
    deliveryOption?: string,
    options?: { preserveItems?: boolean },
  ) => {
    await fetchCart(latitude, longitude, deliveryOption, options);
  }, [fetchCart]);

  return (
    <CartContext.Provider
      value={{ cart, addToCart, removeFromCart, updateQuantity, clearCart, refreshCart, lastAddEvent, loading, cartGroups, refreshMergedCart }}
    >
      {children}
      <ConfirmationModal
        isOpen={Boolean(shopConflict)}
        title="Replace cart items?"
        message={shopConflict?.message || ''}
        confirmText="Replace cart"
        cancelText="Cancel"
        isLoading={replacingCart}
        onCancel={() => setShopConflict(null)}
        onConfirm={async () => {
          if (!shopConflict) return;
          setReplacingCart(true);
          try {
            await shopConflict.replace();
          } catch (error: any) {
            showToast(error.response?.data?.message || 'Could not replace the cart', 'error');
          } finally {
            setReplacingCart(false);
            setShopConflict(null);
          }
        }}
      />
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}


