import { useMemo, useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useCart } from "../../context/CartContext";
import { useOrders } from "../../hooks/useOrders";
import { useLocation as useLocationContext } from "../../hooks/useLocation";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { useAppSettings } from "../../context/AppSettingsContext";
import { useCommerceMode } from "../../context/CommerceModeContext";
import { useHomeTheme } from "./components/home/homeTheme";

// import { products } from '../../data/products'; // Removed
import { OrderAddress, Order } from "../../types/order";
import PartyPopper from "./components/PartyPopper";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetClose,
} from "../../components/ui/sheet";
import { useWishlistContext } from "../../context/WishlistContext";

import {
  getCoupons,
  validateCoupon,
  Coupon as ApiCoupon,
} from "../../services/api/customerCouponService";
import { appConfig } from "../../services/configService";
import {
  getAddresses,
  updateAddress,
} from "../../services/api/customerAddressService";
import GoogleMapsLocationPicker from "../../components/GoogleMapsLocationPicker";
import { addToWishlist } from "../../services/api/customerWishlistService";
import { updateProfile } from "../../services/api/customerService";
import { calculateProductPrice } from "../../utils/priceUtils";
import { isSamePlace } from "../../utils/addressUtils";
import { goBackOr } from "../../utils/navigation";
import RazorpayCheckout from "../../components/RazorpayCheckout";
import CashfreeCheckout from "../../components/CashfreeCheckout";
import api from "../../services/api/config";
import { sellerIdOf } from "../../hooks/useUnavailableSellers";
import { getCustomerWalletBalance } from "../../services/api/customerWalletService";

// const STORAGE_KEY = 'saved_address'; // Removed

// Similar products helper removed - using API

export default function Checkout() {
  const {
    cart,
    updateQuantity,
    clearCart,
    removeFromCart,
    refreshCart,
    loading: cartLoading,
  } = useCart();
  const { addOrder } = useOrders();
  const { location: userLocation } = useLocationContext();
  const { showToast: showGlobalToast } = useToast();
  const { addWishlistProduct } = useWishlistContext();
  const { user, updateUser } = useAuth();
  const { settings: appSettings } = useAppSettings();
  const navigate = useNavigate();
  const [tipAmount, setTipAmount] = useState<number | null>(null);
  const [customTipAmount, setCustomTipAmount] = useState<number>(0);
  const [showCustomTipInput, setShowCustomTipInput] = useState(false);
  const [savedAddress, setSavedAddress] = useState<OrderAddress | null>(null);
  const [selectedAddress, setSelectedAddress] = useState<OrderAddress | null>(
    null,
  );
  const [showCouponSheet, setShowCouponSheet] = useState(false);
  const [selectedCoupon, setSelectedCoupon] = useState<ApiCoupon | null>(null);
  const [showPartyPopper, setShowPartyPopper] = useState(false);
  const [hasAppliedCouponBefore, setHasAppliedCouponBefore] = useState(false);
  const [showOrderSuccess, setShowOrderSuccess] = useState(false);

  // Wallet State
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [useWallet, setUseWallet] = useState<boolean>(false);

  const { mode } = useCommerceMode();
  // Quick = blue, Shop All = pink (theme-shopall recolours the page, see styles/modeTheme.css)
  const modeTheme = useHomeTheme();

  // Delivery Option State
  const [deliveryOption, setDeliveryOption] = useState<"Instant" | "Standard">(
    "Standard",
  );
  const hasSkippedInitialCartRefreshRef = useRef(false);

  // E-Commerce orders always ship "Standard" (via Shiprocket) — there's no instant/local rider option
  useEffect(() => {
    if (mode === "ECommerce" && deliveryOption !== "Standard") {
      setDeliveryOption("Standard");
    }
  }, [mode, deliveryOption]);

  // Fall back to Standard if the seller(s) in the cart don't offer Instant delivery
  // (admin-controlled per seller — see Seller.supportsInstantDelivery).
  useEffect(() => {
    if (cart.instantDeliveryAvailable === false && deliveryOption === "Instant") {
      setDeliveryOption("Standard");
    }
  }, [cart.instantDeliveryAvailable, deliveryOption]);

  // Refresh cart delivery fee when selected address or delivery option changes
  useEffect(() => {
    if (selectedAddress?.latitude && selectedAddress?.longitude) {
      if (!hasSkippedInitialCartRefreshRef.current) {
        hasSkippedInitialCartRefreshRef.current = true;
        return;
      }

      refreshCart(
        selectedAddress.latitude,
        selectedAddress.longitude,
        deliveryOption,
        { preserveItems: true },
      );
    }
  }, [selectedAddress, deliveryOption, refreshCart]);

  const [placedOrderId, setPlacedOrderId] = useState<string | null>(null);
  const [availableCoupons, setAvailableCoupons] = useState<ApiCoupon[]>([]);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [validatedDiscount, setValidatedDiscount] = useState<number>(0);

  const [showCancellationPolicy, setShowCancellationPolicy] = useState(false);
  const [giftPackaging, setGiftPackaging] = useState<boolean>(false);

  // Profile completion modal state
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileFormData, setProfileFormData] = useState({
    name: "",
    email: "",
  });
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Map Picker State
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [mapLocation, setMapLocation] = useState<{
    lat: number;
    lng: number;
    address?: any;
  } | null>(null);
  const [isUpdatingLocation, setIsUpdatingLocation] = useState(false);
  const [isMapSelected, setIsMapSelected] = useState(false);

  // Payment Method State
  const [paymentMethod, setPaymentMethod] = useState<"Online" | "COD">(
    "Online",
  );

  // Order Processing State
  const [isProcessingOrder, setIsProcessingOrder] = useState(false);

  // Razorpay Payment State
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  // Every order of the checkout (one per shop) that the single online payment covers.
  const [pendingOrderIds, setPendingOrderIds] = useState<string[]>([]);
  const [placedOrderCount, setPlacedOrderCount] = useState(1);
  const [showRazorpayCheckout, setShowRazorpayCheckout] = useState(false);

  // Which online gateway the customer picked — only relevant when paymentMethod === "Online"
  const [selectedGateway, setSelectedGateway] = useState<"razorpay" | "cashfree">("razorpay");

  // Admin switches: online gateways on/off, and Cash on Delivery off for some self-delivery sellers.
  const gatewaySwitch = (appSettings as any)?.onlineGateways || { razorpay: true, cashfree: true };
  const enabledGateways = (["razorpay", "cashfree"] as const).filter((g) => gatewaySwitch[g] !== false);
  const onlineAvailable = enabledGateways.length > 0;
  const [codOffSellers, setCodOffSellers] = useState<Set<string>>(new Set());
  useEffect(() => {
    api
      .get("/customer/products/cod-off-sellers", { skipLoader: true } as any)
      .then((res) => setCodOffSellers(new Set(res.data?.data || [])))
      .catch(() => {});
  }, []);
  const codBlocked = cart.items.some((i: any) => codOffSellers.has(sellerIdOf(i.product)));
  useEffect(() => {
    if (codBlocked && paymentMethod === "COD" && onlineAvailable) setPaymentMethod("Online");
    else if (!onlineAvailable && paymentMethod === "Online") setPaymentMethod("COD");
    if (onlineAvailable && !enabledGateways.includes(selectedGateway)) setSelectedGateway(enabledGateways[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codBlocked, onlineAvailable, gatewaySwitch.razorpay, gatewaySwitch.cashfree]);
  const codNote = codBlocked
    ? "Cash on Delivery isn't available for some items in your cart. Please pay online."
    : "";

  // Check if user has placeholder data (needs profile completion)
  const isPlaceholderUser =
    user?.name === "User" || user?.email?.endsWith("@olovely.temp");

  // Redirect logic removed to prevent auto-redirect on refresh issues
  // Instead we will show an Empty Cart UI
  /*
  useEffect(() => {
    if (!cartLoading && cart.items.length === 0 && !showOrderSuccess) {
      navigate("/");
    }
  }, [cart.items.length, cartLoading, navigate, showOrderSuccess]);
  */

  // Load addresses and coupons
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [addressResponse, couponResponse] = await Promise.all([
          getAddresses(),
          getCoupons(),
        ]);

        if (
          addressResponse.success &&
          Array.isArray(addressResponse.data) &&
          addressResponse.data.length > 0
        ) {
          const defaultAddr =
            addressResponse.data.find((a: any) => a.isDefault) ||
            addressResponse.data[0];

          // The saved address is what the customer typed or confirmed, so it is shown as it is.
          // The one exception is an address that was auto-created from raw coordinates (its text is
          // just "lat, lng") — that one can take the header's named location, but only when the
          // header location is the same place. Swapping in the header text for any other address
          // mixed two places together (e.g. "Noida" text with an Indore city and pincode) and the
          // result was saved back over what the customer had entered.
          let bestAddressText = defaultAddr.address;
          const savedText = (defaultAddr.address || '').trim();
          const isCoordinateText = !savedText || /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(savedText);

          if (isCoordinateText && userLocation?.address && userLocation.address.trim() && isSamePlace(defaultAddr, userLocation)) {
            bestAddressText = userLocation.address;

            // Also update the backend address record so future loads show the correct address
            try {
              if (defaultAddr._id) {
                await updateAddress(defaultAddr._id, { address: userLocation.address });
              }
            } catch (e) {
              // Non-critical: don't block checkout if this fails
              console.warn('[Checkout] Could not sync header location to saved address:', e);
            }
          }

          const mappedAddress: OrderAddress = {
            name: defaultAddr.fullName,
            phone: defaultAddr.phone,
            flat: "",
            street: bestAddressText,
            city: defaultAddr.city,
            state: defaultAddr.state,
            pincode: defaultAddr.pincode,
            landmark: defaultAddr.landmark || "",
            latitude: defaultAddr.latitude,
            longitude: defaultAddr.longitude,
            id: defaultAddr._id,
            _id: defaultAddr._id,
          };
          setSavedAddress(mappedAddress);
          setSelectedAddress(mappedAddress);

          // If address already has location, mark as precise location selected
          if (defaultAddr.latitude && defaultAddr.longitude) {
            setIsMapSelected(true);
          }
        } else if (isPlaceholderUser && userLocation?.latitude && userLocation?.longitude) {
          // NEW USER: Auto-create default address from app's initial location
          console.log('[Checkout] New user detected, creating default address from initial location');
          try {
            const { addAddress } = await import('../../services/api/customerAddressService');
            
            // Use user's name and phone from auth context
            const userName = user?.name || 'User';
            const userPhone = user?.phone || '';
            
            const addressPayload = {
              fullName: userName,
              phone: userPhone,
              flat: '',
              street: userLocation.address || `${userLocation.latitude.toFixed(6)}, ${userLocation.longitude.toFixed(6)}`,
              city: userLocation.city || '',
              state: userLocation.state || '',
              pincode: userLocation.pincode || '',
              landmark: '',
              type: 'Home' as const,
              isDefault: true,
              address: userLocation.address || `${userLocation.latitude.toFixed(6)}, ${userLocation.longitude.toFixed(6)}`,
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
            };

            const createResponse = await addAddress(addressPayload);
            
            if (createResponse.success && createResponse.data) {
              const newAddr = createResponse.data as any;
              const mappedAddress: OrderAddress = {
                name: newAddr.fullName,
                phone: newAddr.phone,
                flat: '',
                street: newAddr.address,
                city: newAddr.city,
                state: newAddr.state,
                pincode: newAddr.pincode,
                landmark: newAddr.landmark || '',
                latitude: newAddr.latitude,
                longitude: newAddr.longitude,
                id: newAddr._id,
                _id: newAddr._id,
              };
              setSavedAddress(mappedAddress);
              setSelectedAddress(mappedAddress);
              setIsMapSelected(true);
              console.log('[Checkout] Default address created successfully:', newAddr._id);
            }
          } catch (err) {
            console.error('[Checkout] Failed to create default address for new user:', err);
          }
        }

        if (couponResponse.success) {
          setAvailableCoupons(couponResponse.data);
        }
      } catch (error) {
        console.error("Error loading checkout data:", error);
      }
    };

    const fetchWallet = async () => {
      try {
        const res = await getCustomerWalletBalance();
        if (res.success) {
          setWalletBalance(res.data.balance || 0);
        }
      } catch (err) {
        console.error("Failed to load wallet balance", err);
      }
    };

    fetchInitialData();
    fetchWallet();
  }, []);

  if (cartLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="flex flex-col items-center">
          <div className="w-12 h-12 border-4 border-green-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-sm font-medium text-neutral-600">
            Loading checkout...
          </p>
        </div>
      </div>
    );
  }

  // Show Empty Cart UI if no items and not successful order
  if (cart.items.length === 0 && !showOrderSuccess) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white px-4 relative">
        {/* Back: the previous page, or Home when checkout was the first page opened */}
        <button
          onClick={() => goBackOr(navigate, "/")}
          aria-label="Go back"
          className="absolute top-3 left-3 w-10 h-10 rounded-full flex items-center justify-center text-neutral-800 hover:bg-neutral-100">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="w-24 h-24 bg-neutral-100 rounded-full flex items-center justify-center mb-6">
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="text-neutral-400">
            <path
              d="M5 8V6C5 4.34315 6.34315 3 8 3H16C17.6569 3 19 4.34315 19 6V8H21C21.5523 8 22 8.44772 22 9V20C22 20.5523 21.5523 21 21 21H3C2.44772 21 2 20.5523 2 20V9C2 8.44772 2.44772 8 3 8H5Z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M7 8V6C7 5.44772 7.44772 5 8 5H16C16.5523 5 17 5.44772 17 6V8"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <h2 className="text-xl font-bold text-neutral-900 mb-2">
          Your cart is empty
        </h2>
        <p className="text-neutral-500 text-center mb-8 max-w-xs">
          Looks like you haven't added anything to your cart yet.
        </p>
        <button
          onClick={() => navigate("/", { replace: true })}
          className="bg-green-600 text-white font-semibold py-3 px-8 rounded-lg hover:bg-green-700 transition-colors">
          Start Shopping
        </button>
      </div>
    );
  }

  const displayItems = (cart?.items || []).filter(
    (item) => item && item.product,
  );
  const displayCart = {
    ...cart,
    items: displayItems,
    itemCount: displayItems.reduce(
      (sum, item) => sum + (item.quantity || 0),
      0,
    ),
    total: displayItems.reduce((sum, item) => {
      const { displayPrice } = calculateProductPrice(
        item.product,
        item.variant,
      );
      return sum + displayPrice * (item.quantity || 0);
    }, 0),
  };

  const freeDeliveryThreshold =
    cart.freeDeliveryThreshold ?? appConfig.freeDeliveryThreshold;
  const amountNeededForFreeDelivery = Math.max(
    0,
    freeDeliveryThreshold - (displayCart.total || 0),
  );
  const minimumOrderValue = cart.minimumOrderValue ?? 0;
  const meetsMinimumOrder =
    minimumOrderValue <= 0 || (displayCart.total || 0) >= minimumOrderValue;
  const amountNeededForMinimumOrder = Math.max(
    0,
    minimumOrderValue - (displayCart.total || 0),
  );
  const cartItem = displayItems[0];

  /* DEBUG: Display Backend Configuration */
  const dbgConfig = (cart as any).debug_config;

  const itemsTotal = displayItems.reduce((sum, item) => {
    if (!item?.product) return sum;
    const { mrp } = calculateProductPrice(item.product, item.variant);
    return sum + mrp * (item.quantity || 0);
  }, 0);

  const discountedTotal = displayCart.total;
  const savedAmount = itemsTotal - discountedTotal;
  const handlingCharge = cart.platformFee ?? appConfig.platformFee;
  const deliveryCharge = cart.estimatedDeliveryFee ??
    (displayCart.total >= freeDeliveryThreshold ? 0 : appConfig.deliveryFee);

  // Recalculate or use validated discount
  // If we have a selected coupon, we should re-validate if cart total changes,
  // but for simplicity, we'll re-calculate locally if possible or trust the previous validation if acceptable (better to re-validate)
  // BUSINESS RULE: Coupon applies strictly to PRODUCT SUBTOTAL (discountedTotal)
  // Delivery fee, handling/platform fee, tip, and gift packaging fees are NOT eligible for coupon discount.
  const productSubtotalForCoupon = discountedTotal;

  // Local calculation for immediate feedback, relying on backend validation on Apply
  let currentCouponDiscount = 0;
  if (selectedCoupon) {
    // Logic mirrors backend for UI update purposes
    if (
      selectedCoupon.minOrderValue &&
      productSubtotalForCoupon < selectedCoupon.minOrderValue
    ) {
      // Invalid now
    } else {
      if (selectedCoupon.discountType === "percentage") {
        currentCouponDiscount = Math.round(
          (productSubtotalForCoupon * selectedCoupon.discountValue) / 100,
        );
        if (
          selectedCoupon.maxDiscountAmount &&
          currentCouponDiscount > selectedCoupon.maxDiscountAmount
        ) {
          currentCouponDiscount = selectedCoupon.maxDiscountAmount;
        }
      } else {
        currentCouponDiscount = Math.min(
          selectedCoupon.discountValue,
          productSubtotalForCoupon,
        );
      }
    }
  }

  // Calculate tip amount (use custom tip if custom tip input is shown, otherwise use selected tip)
  const finalTipAmount = showCustomTipInput ? customTipAmount : tipAmount || 0;
  const packagingFeeRate = appSettings.packagingFee ?? 30;
  const giftPackagingFee = giftPackaging ? packagingFeeRate : 0;

  // GST is category-driven: each product is taxed at its own category's rate
  // (set by admin on the category), not one flat marketplace-wide rate. The
  // cart API returns a blended rate for this cart's current item mix as a
  // preview — the authoritative per-item charge is computed server-side at
  // order creation (see backend taxService.computeItemGst). Delivery fee,
  // handling fee, tip, and gift packaging are not taxed.
  const gstRate = appSettings.gstEnabled ? Number(cart?.gstRate) || 0 : 0;
  const gstAmount = Number(
    (
      (Math.max(0, discountedTotal - currentCouponDiscount) * gstRate) /
      100
    ).toFixed(2),
  );

  const grandTotal = Math.max(
    0,
    discountedTotal -
      currentCouponDiscount +
      gstAmount +
      handlingCharge +
      deliveryCharge +
      finalTipAmount +
      giftPackagingFee,
  );
  const walletDeduction = useWallet ? Math.min(walletBalance, grandTotal) : 0;
  const finalPayable = Math.max(0, grandTotal - walletDeduction);

  const handleApplyCoupon = async (coupon: ApiCoupon) => {
    setIsValidatingCoupon(true);
    setCouponError(null);
    try {
      const result = await validateCoupon(coupon.code, productSubtotalForCoupon);
      if (result.success && result.data?.isValid) {
        const isFirstTime = !hasAppliedCouponBefore;
        setSelectedCoupon(coupon);
        setValidatedDiscount(result.data.discountAmount);
        setShowCouponSheet(false);
        if (isFirstTime) {
          setHasAppliedCouponBefore(true);
          setShowPartyPopper(true);
        }
      } else {
        setCouponError(result.message || "Invalid coupon");
      }
    } catch (err: any) {
      setCouponError(err.response?.data?.message || "Failed to apply coupon");
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setSelectedCoupon(null);
    setValidatedDiscount(0);
    setCouponError(null);
  };

  const handleMoveToWishlist = async (product: any) => {
    if (!product?.id && !product?._id) return;

    const productId = product.id || product._id;

    try {
      if (!userLocation?.latitude || !userLocation?.longitude) {
        showGlobalToast(
          "Location is required to move items to wishlist",
          "error",
        );
        return;
      }

      // Add to wishlist via context for synchronized state
      await addWishlistProduct(productId);
      // Remove from cart
      await removeFromCart(productId);
      // Show success message
      showGlobalToast("Item moved to wishlist");
    } catch (error: any) {
      console.error("Failed to move to wishlist:", error);
      const msg =
        error.response?.data?.message || "Failed to move item to wishlist";
      showGlobalToast(msg, "error");
    }
  };

  const handlePlaceOrder = async (arg?: any) => {
    // Only bypass if explicitly passed true (handles event objects from onClick)
    const bypassProfileCheck = arg === true;

    if (!selectedAddress || cart.items.length === 0) {
      return;
    }

    if (!meetsMinimumOrder) {
      showGlobalToast(
        `Minimum order value is ₹${minimumOrderValue}. Please add ₹${amountNeededForMinimumOrder.toLocaleString("en-IN")} more.`,
        "error",
      );
      return;
    }

    // Check if user needs to complete their profile first
    if (!bypassProfileCheck && isPlaceholderUser) {
      setProfileFormData({
        name: user?.name === "User" ? "" : user?.name || "",
        email: user?.email?.endsWith("@olovely.temp")
          ? ""
          : user?.email || "",
      });
      setShowProfileModal(true);
      return;
    }

    // Validate required address fields
    if (!selectedAddress.city || !selectedAddress.pincode) {
      console.error("Address is missing required fields (city or pincode)");
      showGlobalToast("Please ensure your address has city and pincode.", "error");
      return;
    }

    // Use user's current location as fallback if address doesn't have coordinates
    const finalLatitude = selectedAddress.latitude ?? userLocation?.latitude;
    const finalLongitude = selectedAddress.longitude ?? userLocation?.longitude;

    // Validate that we have location data (either from address or user's current location)
    if (finalLatitude == null || finalLongitude == null) {
      console.error(
        "Address is missing location data (latitude/longitude) and user location is not available",
      );
      showGlobalToast(
        "Location is required for delivery. Please ensure your address has location data or enable location access.",
        "error"
      );
      return;
    }

    // Create address object with location data (use fallback if needed)
    const addressWithLocation: OrderAddress = {
      ...selectedAddress,
      latitude: finalLatitude,
      longitude: finalLongitude,
    };

    const orderId = `ORD-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    const order: Order = {
      id: orderId,
      items: cart.items,
      totalItems: cart.itemCount || 0,
      subtotal: discountedTotal,
      fees: {
        platformFee: handlingCharge,
        deliveryFee: deliveryCharge,
      },
      totalAmount: grandTotal,
      address: addressWithLocation,
      paymentMethod: walletDeduction === grandTotal ? "Wallet" : paymentMethod,
      status: (paymentMethod === "COD" || walletDeduction === grandTotal) ? "Received" : "Pending",
      createdAt: new Date().toISOString(),
      tipAmount: finalTipAmount,

      couponCode: selectedCoupon?.code || undefined,
      giftPackaging: giftPackaging,
      deliveryOption: deliveryOption,
      useWallet: useWallet && walletDeduction > 0,
      walletAmountUsed: walletDeduction,
    };

    setIsProcessingOrder(true);
    try {
      // Create the order
      const placed = await addOrder(order);
      if (placed) {
        const placedId = placed.id;
        setPlacedOrderCount(placed.orderIds.length);
        // Fully wallet-paid orders need no gateway; the rest go to one payment.
        const walletOnly = walletDeduction === grandTotal;
        if (paymentMethod === "COD" || walletOnly) {
          // For COD, proceed directly to success
          setPlacedOrderId(placedId);
          clearCart();
          setShowOrderSuccess(true);
          showGlobalToast("Order placed successfully!", "success");
        } else {
          // For Online, trigger Razorpay payment
          setPendingOrderId(placedId);
          setPendingOrderIds(placed.orderIds);
          setShowRazorpayCheckout(true);
        }
        // Note: For Online payment, the cart will be cleared and success shown only after successful payment
        // See the RazorpayCheckout onSuccess handler (lines 1840-1846)
      }
    } catch (error: any) {
      console.error("Order placement failed", error);
      // Show user-friendly error message
      const errorMessage =
        error.message ||
        error.response?.data?.message ||
        "Failed to place order. Please try again.";
      showGlobalToast(errorMessage, "error");
    } finally {
      setIsProcessingOrder(false);
    }
  };

  const handleGoToOrders = () => {
    if (placedOrderId && placedOrderCount <= 1) {
      navigate(`/orders/${placedOrderId}`);
    } else {
      navigate("/orders");
    }
  };

  const handleUpdateLocation = async () => {
    if (!mapLocation) return;
    
    setIsUpdatingLocation(true);
    try {
      // Prepare update payload
      const updatePayload: any = {
        latitude: mapLocation.lat,
        longitude: mapLocation.lng,
      };

      // If address details are available from map, update them too
      if (mapLocation.address) {
        // Prefer full formattedAddress over just street component
        const bestAddress = (mapLocation.address as any).formattedAddress || mapLocation.address.street;
        if (bestAddress) updatePayload.address = bestAddress;
        if (mapLocation.address.city) updatePayload.city = mapLocation.address.city;
        if (mapLocation.address.state) updatePayload.state = mapLocation.address.state;
        if (mapLocation.address.pincode) updatePayload.pincode = mapLocation.address.pincode;
        if (mapLocation.address.landmark) updatePayload.landmark = mapLocation.address.landmark;
      }

      // If user has an existing address, update it
      if (selectedAddress?.id) {
        await updateAddress(selectedAddress.id, updatePayload);

        // Update local state
        const bestAddrText = (mapLocation.address as any)?.formattedAddress || mapLocation.address?.street || selectedAddress.street;
        const updated = {
          ...selectedAddress,
          latitude: mapLocation.lat,
          longitude: mapLocation.lng,
          street: bestAddrText,
          city: mapLocation.address?.city || selectedAddress.city,
          state: mapLocation.address?.state || selectedAddress.state,
          pincode: mapLocation.address?.pincode || selectedAddress.pincode,
          landmark: mapLocation.address?.landmark || selectedAddress.landmark,
        };
        setSelectedAddress(updated);
        setSavedAddress(updated); // Sync
      } else {
        // NEW USER: Create a new address with the selected location
        console.log('[Checkout] No existing address, creating new one with selected location');
        const { addAddress } = await import('../../services/api/customerAddressService');
        
        const userName = user?.name || 'User';
        const userPhone = user?.phone || '';
        
        const bestAddress = (mapLocation.address as any)?.formattedAddress || mapLocation.address?.street || `${mapLocation.lat.toFixed(6)}, ${mapLocation.lng.toFixed(6)}`;
        const newAddressPayload = {
          fullName: userName,
          phone: userPhone,
          flat: '',
          street: bestAddress,
          city: mapLocation.address?.city || '',
          state: mapLocation.address?.state || '',
          pincode: mapLocation.address?.pincode || '',
          landmark: mapLocation.address?.landmark || '',
          type: 'Home' as const,
          isDefault: true,
          address: bestAddress,
          latitude: mapLocation.lat,
          longitude: mapLocation.lng,
        };

        const createResponse = await addAddress(newAddressPayload);
        
        if (createResponse.success && createResponse.data) {
          const newAddr = createResponse.data as any;
          const newAddress: OrderAddress = {
            name: newAddr.fullName,
            phone: newAddr.phone,
            flat: '',
            street: newAddr.address,
            city: newAddr.city,
            state: newAddr.state,
            pincode: newAddr.pincode,
            landmark: newAddr.landmark || '',
            latitude: newAddr.latitude,
            longitude: newAddr.longitude,
            id: newAddr._id,
            _id: newAddr._id,
          };
          setSelectedAddress(newAddress);
          setSavedAddress(newAddress);
          console.log('[Checkout] New address created with location:', newAddr._id);
        }
      }
      
      setShowMapPicker(false);
      setIsMapSelected(true); // Mark map as selected
      showGlobalToast("Location and address updated successfully!");
    } catch (err: any) {
      console.error(err);
      showGlobalToast(
        err.response?.data?.message || "Failed to update location",
        "error",
      );
    } finally {
      setIsUpdatingLocation(false);
    }
  };

  // Handle profile completion submission
  const handleProfileSubmit = async () => {
    if (!profileFormData.name.trim() || !profileFormData.email.trim()) {
      setProfileError("Please enter both name and email");
      return;
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(profileFormData.email)) {
      setProfileError("Please enter a valid email address");
      return;
    }

    setIsUpdatingProfile(true);
    setProfileError(null);

    try {
      const response = await updateProfile({
        name: profileFormData.name.trim(),
        email: profileFormData.email.trim(),
      });

      if (response.success) {
        // Update local user data
        updateUser({
          ...user,
          id: user?.id || "",
          name: response.data.name,
          email: response.data.email,
        });

        setShowProfileModal(false);
        showGlobalToast("Profile updated successfully!");

        // Directly trigger order placement, bypassing the profile check
        handlePlaceOrder(true);
      }
    } catch (error: any) {
      setProfileError(
        error.response?.data?.message ||
          "Failed to update profile. Please try again.",
      );
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  // Open the map to pin the exact delivery spot (used by the mobile and desktop layouts).
  const openMapPicker = () => {
    // Prioritize saved address if available, then current GPS location (matches homepage header)
    const hasOwnPin = Boolean(selectedAddress?.latitude && selectedAddress?.longitude);
    if (!hasOwnPin && userLocation?.latitude && userLocation?.longitude) {
      // The typed address has no pin of its own, so the map will open on this
      // device's live GPS instead — tell the customer so they know to drag the
      // pin to match the address they typed, instead of confirming it as-is.
      showGlobalToast(
        "Your typed address isn't pinned on the map yet, so it opened on your current location. Drag the pin to your actual address, then tap Update Location.",
        'info'
      );
    }
    setMapLocation({
      lat: selectedAddress?.latitude || userLocation?.latitude || 0,
      lng: selectedAddress?.longitude || userLocation?.longitude || 0,
    });
    setShowMapPicker(true);
  };

  // ── Desktop (lg+) layout: stepper, two columns, Order Summary card ──
  const deskAccent = modeTheme.quick ? modeTheme.brandDark : "#7B1E3E";
  const deskTint = modeTheme.quick ? modeTheme.tint : "#FCF1F4";
  const deskTintBorder = modeTheme.quick ? modeTheme.tintBorder : "#EFD3DC";
  const checkoutStep = isProcessingOrder ? 3 : selectedAddress ? 2 : 1;
  const coveredByWallet = useWallet && walletDeduction === grandTotal;
  const canPlaceOrder = cart.items.length > 0 && !isProcessingOrder && meetsMinimumOrder;
  const addressLine = selectedAddress
    ? [selectedAddress.flat, selectedAddress.street, selectedAddress.city, selectedAddress.state, selectedAddress.pincode]
        .filter(Boolean)
        .join(", ")
    : "";
  const changeItemQuantity = (item: any, quantity: number) => {
    const variantId = item.product?.variantId || item.product?.selectedVariant?._id;
    const variantTitle = item.product?.variantTitle || item.product?.pack;
    updateQuantity(item.product?.id, quantity, variantId, variantTitle);
  };
  const deskCard = "bg-white border border-neutral-200 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.04)]";

  return (
    <div className={`min-h-screen flex flex-col ${modeTheme.quick ? "" : "theme-shopall"}`} style={{ background: modeTheme.pageBg }}>
      {/* Party Popper Animation */}
      <PartyPopper
        show={showPartyPopper}
        onComplete={() => setShowPartyPopper(false)}
      />

      {/* Profile Completion Modal */}
      <AnimatePresence>
        {showProfileModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4"
            onClick={() => setShowProfileModal(false)}>
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-xl p-6 w-full max-w-md shadow-xl"
              onClick={(e) => e.stopPropagation()}>
              <h2 className="text-lg font-bold text-neutral-900 mb-2">
                Complete Your Profile
              </h2>
              <p className="text-sm text-neutral-600 mb-4">
                Please provide your name and email to continue with your order.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={profileFormData.name}
                    onChange={(e) =>
                      setProfileFormData((prev) => ({
                        ...prev,
                        name: e.target.value,
                      }))
                    }
                    placeholder="Enter your full name"
                    className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-green-500 transition-colors"
                    disabled={isUpdatingProfile}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={profileFormData.email}
                    onChange={(e) =>
                      setProfileFormData((prev) => ({
                        ...prev,
                        email: e.target.value,
                      }))
                    }
                    placeholder="Enter your email"
                    className="w-full px-3 py-2.5 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:border-green-500 transition-colors"
                    disabled={isUpdatingProfile}
                  />
                </div>

                {profileError && (
                  <p className="text-xs text-red-600 bg-red-50 p-2 rounded">
                    {profileError}
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setShowProfileModal(false)}
                    className="flex-1 py-2.5 text-sm font-medium text-neutral-700 bg-neutral-100 rounded-lg hover:bg-neutral-200 transition-colors"
                    disabled={isUpdatingProfile}>
                    Cancel
                  </button>
                  <button
                    onClick={handleProfileSubmit}
                    disabled={
                      isUpdatingProfile ||
                      !profileFormData.name.trim() ||
                      !profileFormData.email.trim()
                    }
                    className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-colors ${
                      isUpdatingProfile ||
                      !profileFormData.name.trim() ||
                      !profileFormData.email.trim()
                        ? "bg-neutral-300 text-neutral-500 cursor-not-allowed"
                        : "bg-green-600 text-white hover:bg-green-700"
                    }`}>
                    {isUpdatingProfile ? "Saving..." : "Save & Continue"}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Map Picker Modal */}
      <AnimatePresence>
        {showMapPicker && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-black/50 flex flex-col sm:items-center sm:justify-center sm:p-4"
            onClick={() => setShowMapPicker(false)}>
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white overflow-hidden w-full h-full sm:h-auto sm:max-h-[85vh] sm:rounded-xl sm:max-w-lg shadow-xl flex flex-col"
              onClick={(e) => e.stopPropagation()}>
              <div className="p-4 border-b flex justify-between items-center shrink-0">
                <h3 className="font-bold text-neutral-900">
                  Pin Delivery Location
                </h3>
                <button onClick={() => setShowMapPicker(false)}>
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="flex-1 min-h-0 sm:flex-none sm:h-[300px]">
                <GoogleMapsLocationPicker
                  initialLat={
                    mapLocation?.lat ||
                    userLocation?.latitude ||
                    selectedAddress?.latitude ||
                    0
                  }
                  initialLng={
                    mapLocation?.lng ||
                    userLocation?.longitude ||
                    selectedAddress?.longitude ||
                    0
                  }
                  onLocationSelect={(lat, lng, address) =>
                    setMapLocation({ lat, lng, address })
                  }
                  height="100%"
                />
              </div>

              <div
                className="p-4 bg-white border-t shrink-0"
                style={{ paddingBottom: 'calc(1rem + var(--safe-bottom))' }}
              >
                <p className="text-xs text-neutral-500 mb-3 text-center">
                  Move the map to set your exact delivery location
                </p>
                <button
                  onClick={handleUpdateLocation}
                  disabled={isUpdatingLocation}
                  className="w-full py-3 bg-neutral-900 text-white font-bold rounded-lg hover:bg-neutral-800 transition-colors disabled:opacity-70 flex justify-center items-center gap-2">
                  {isUpdatingLocation ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Updating...
                    </>
                  ) : (
                    "Confirm Location"
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Order Success Celebration Page */}
      {showOrderSuccess && (
        <div
          className="fixed inset-0 z-[70] bg-white flex flex-col items-center justify-center h-screen w-screen overflow-hidden"
          style={{ animation: "fadeIn 0.3s ease-out" }}>
          {/* Confetti Background */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            {/* Animated confetti pieces */}
            {[...Array(50)].map((_, i) => (
              <div
                key={i}
                className="absolute w-3 h-3 rounded-sm"
                style={{
                  left: `${Math.random() * 100}%`,
                  top: `-10%`,
                  backgroundColor: [
                    "#22c55e",
                    "#3b82f6",
                    "#f59e0b",
                    "#ef4444",
                    "#8b5cf6",
                    "#ec4899",
                  ][Math.floor(Math.random() * 6)],
                  animation: `confettiFall ${2 + Math.random() * 2}s linear ${Math.random() * 2}s infinite`,
                  transform: `rotate(${Math.random() * 360}deg)`,
                }}
              />
            ))}
          </div>

          {/* Success Content */}
          <div className="relative z-10 flex flex-col items-center px-6">
            {/* Success Tick Circle */}
            <div
              className="relative mb-8"
              style={{
                animation:
                  "scaleIn 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) 0.2s both",
              }}>
              {/* Outer ring animation */}
              <div
                className="absolute inset-0 w-32 h-32 rounded-full border-4 border-green-500"
                style={{
                  animation: "ringPulse 1.5s ease-out infinite",
                  opacity: 0.3,
                }}
              />
              {/* Main circle */}
              <div className="w-32 h-32 bg-gradient-to-br from-green-500 to-green-600 rounded-full flex items-center justify-center shadow-2xl">
                <svg
                  className="w-16 h-16 text-white"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ animation: "checkDraw 0.5s ease-out 0.5s both" }}>
                  <path d="M5 12l5 5L19 7" className="check-path" />
                </svg>
              </div>
              {/* Sparkles */}
              {[...Array(6)].map((_, i) => (
                <div
                  key={i}
                  className="absolute w-2 h-2 bg-yellow-400 rounded-full"
                  style={{
                    top: "50%",
                    left: "50%",
                    animation: `sparkle 0.6s ease-out ${0.3 + i * 0.1}s both`,
                    transform: `rotate(${i * 60}deg) translateY(-80px)`,
                  }}
                />
              ))}
            </div>

            {/* Location Info */}
            <div
              className="text-center"
              style={{ animation: "slideUp 0.5s ease-out 0.6s both" }}>
              <div className="flex items-center justify-center gap-2 mb-2">
                <div className="w-5 h-5 text-red-500">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
                  </svg>
                </div>
                <h2 className="text-2xl font-bold text-gray-900">
                  {selectedAddress?.city || "Your Location"}
                </h2>
              </div>
              <p className="text-gray-500 text-base">
                {selectedAddress
                  ? `${selectedAddress.street}, ${selectedAddress.city}`
                  : "Delivery Address"}
              </p>
            </div>

            {/* Order Placed Message */}
            <div
              className="mt-12 text-center"
              style={{ animation: "slideUp 0.5s ease-out 0.8s both" }}>
              <h3 className="text-3xl font-bold text-green-600 mb-2">
                Order Placed!
              </h3>
              <p className="text-gray-600">
                {mode === "ECommerce"
                  ? "Your order will be shipped by courier"
                  : "Your order is on the way"}
              </p>
            </div>

            {/* Action Button */}
            <button
              onClick={handleGoToOrders}
              className="mt-10 bg-green-600 hover:bg-green-700 text-white font-semibold py-4 px-12 rounded-xl shadow-lg transition-all hover:shadow-xl hover:scale-105"
              style={{ animation: "slideUp 0.5s ease-out 1s both" }}>
              Track Your Order
            </button>
          </div>
        </div>
      )}
      {/* Header */}
      <div className="sticky top-0 z-50 bg-white border-b border-neutral-200 lg:hidden">
        <div className="px-4 md:px-6 lg:px-8 py-2 md:py-3 flex items-center justify-between">
          {/* Back Arrow */}
          <button
            onClick={() => goBackOr(navigate, "/")}
            className="w-7 h-7 flex items-center justify-center text-neutral-700 hover:bg-neutral-100 rounded-full transition-colors"
            aria-label="Go back">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg">
              <path
                d="M15 18L9 12L15 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          {/* Title */}
          <h1 className="text-base font-bold text-neutral-900">Checkout</h1>

          {/* Spacer to maintain layout */}
          <div className="w-7 h-7"></div>
        </div>
      </div>

      {/* Desktop header: title + Delivery › Payment › Place Order stepper */}
      <div className="hidden lg:flex items-center gap-10 max-w-[1240px] mx-auto w-full px-8 xl:px-12 pt-5 pb-4">
        <div className="flex items-center gap-2 w-[240px] shrink-0">
          <button
            onClick={() => goBackOr(navigate, "/")}
            className="w-9 h-9 flex items-center justify-center text-neutral-700 hover:bg-black/5 rounded-full transition-colors"
            aria-label="Go back">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18L9 12L15 6" />
            </svg>
          </button>
          <h1 className="text-[26px] leading-none font-bold text-neutral-900 tracking-tight">Checkout</h1>
        </div>
        <ol className="flex-1 flex items-start max-w-[720px]">
          {["Delivery", "Payment", "Place Order"].map((label, i) => {
            const n = i + 1;
            const done = n < checkoutStep;
            const active = n === checkoutStep;
            return (
              <li key={label} className={`flex items-start ${i < 2 ? "flex-1" : ""}`}>
                <div className="relative z-10 flex flex-col items-center w-28">
                  <span
                    className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold border"
                    style={
                      active || done
                        ? { background: deskAccent, borderColor: deskAccent, color: "#fff", boxShadow: active ? `0 0 0 4px ${deskTint}` : undefined }
                        : { background: "#fff", borderColor: "#D4D4D4", color: "#404040" }
                    }>
                    {done ? (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      n
                    )}
                  </span>
                  <span className="mt-1.5 text-sm whitespace-nowrap" style={{ color: active ? deskAccent : "#404040", fontWeight: active ? 600 : 400 }}>
                    {label}
                  </span>
                </div>
                {i < 2 && (
                  <div
                    className="flex-1 h-[2px] mt-4 -mx-10 rounded-full"
                    style={{
                      background: done ? deskAccent : active ? `linear-gradient(90deg, ${deskAccent}, ${deskTintBorder})` : "#E5E5E5",
                    }}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {/* Desktop: two columns (details | Order Summary). On phones these wrappers add nothing. */}
      <div className="lg:max-w-[1240px] lg:mx-auto lg:w-full lg:px-8 xl:px-12 lg:pb-12 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] lg:gap-5 lg:items-start">
      <div className="min-w-0 lg:space-y-3">

      {/* Saved Address Section */}
      <div className="px-4 md:px-6 lg:px-8 py-2 md:py-3 border-b border-neutral-200 lg:hidden">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-neutral-900 mb-0.5">
              Delivery Address
            </h3>
            <p className="text-[10px] text-neutral-600">
              Set precise location for faster delivery
            </p>
          </div>
          {selectedAddress && (
            <button
              onClick={() =>
                navigate("/checkout/address", {
                  state: { editAddress: selectedAddress },
                })
              }
              className="shrink-0 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline"
            >
              Change
            </button>
          )}
        </div>

        {/* Selected Address Details */}
        {selectedAddress ? (
          <div className="mb-2.5 bg-neutral-50 border border-neutral-200 rounded-xl p-3">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="text-xs font-bold text-neutral-900">
                {selectedAddress.name || user?.name || "You"}
              </span>
              {selectedAddress.phone && (
                <span className="text-[11px] text-neutral-500">
                  {selectedAddress.phone}
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-700 leading-relaxed">
              {[
                selectedAddress.flat,
                selectedAddress.street,
                selectedAddress.city,
                selectedAddress.state,
                selectedAddress.pincode,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          </div>
        ) : (
          <button
            onClick={() => navigate("/checkout/address")}
            className="w-full mb-2.5 flex items-center justify-center gap-2 text-sm font-bold px-4 py-3.5 rounded-xl border-2 border-dashed border-neutral-300 text-neutral-600 hover:border-green-400 hover:text-green-700 hover:bg-green-50/50 transition-colors"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add Delivery Address
          </button>
        )}

        {/* Set Location on Map Button */}
        <div className="mt-2.5">
          <button
            onClick={openMapPicker}
            className={`flex items-center gap-3 text-base font-bold px-5 py-4 rounded-xl w-full justify-center transition-colors ${
              isMapSelected
                ? "text-green-700 bg-green-100 border-2 border-green-500 ring-2 ring-green-600"
                : "text-green-600 hover:text-green-700 bg-green-50 border-2 border-green-300 hover:bg-green-100 hover:border-green-400"
            }`}>
            {isMapSelected ? (
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            ) : (
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle
                  cx="12"
                  cy="10"
                  r="3"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            {isMapSelected
              ? "Precise Location Selected"
              : selectedAddress?.latitude
                ? "Update Precise Location on Map"
                : "Set Exact Location on Map"}
          </button>
        </div>
      </div>

      {/* Delivery Address — desktop */}
      <section className={`hidden lg:block p-5 ${deskCard}`}>
        <div className="flex items-start gap-2.5 mb-3">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={deskAccent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
          <div>
            <h2 className="text-lg font-bold leading-tight" style={{ color: deskAccent }}>Delivery Address</h2>
            <p className="text-sm text-neutral-600 mt-0.5">Set precise location for faster delivery</p>
          </div>
        </div>

        {selectedAddress ? (
          <div className="flex items-center justify-between gap-4 border border-neutral-200 rounded-xl px-4 py-3">
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-3 text-[15px] text-neutral-900">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span className="font-semibold">{selectedAddress.name || user?.name || "You"}</span>
                {selectedAddress.phone && <span>{selectedAddress.phone}</span>}
              </div>
              <div className="flex items-start gap-3 text-[15px] text-neutral-800">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span className="leading-snug">{addressLine}</span>
              </div>
            </div>
            <button
              onClick={() => navigate("/checkout/address", { state: { editAddress: selectedAddress } })}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border bg-white text-sm font-semibold hover:bg-neutral-50 transition-colors"
              style={{ borderColor: deskAccent, color: deskAccent }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
              Change
            </button>
          </div>
        ) : (
          <button
            onClick={() => navigate("/checkout/address")}
            className="w-full flex items-center justify-center gap-2 text-sm font-semibold px-4 py-3 rounded-xl border-2 border-dashed border-neutral-300 text-neutral-600 hover:bg-neutral-50 transition-colors">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add Delivery Address
          </button>
        )}

        <button
          onClick={openMapPicker}
          className="mt-3 w-full flex items-center justify-center gap-2.5 rounded-xl py-2.5 text-base font-semibold transition-colors"
          style={
            isMapSelected
              ? { background: "#E4F2E0", color: "#1F2937", border: "1px solid #D3E9CD" }
              : { background: deskTint, color: deskAccent, border: `1px dashed ${deskTintBorder}` }
          }>
          {isMapSelected ? (
            <span className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: "#2E9D49" }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
          )}
          {isMapSelected
            ? "Precise Location Selected"
            : selectedAddress?.latitude
              ? "Update Precise Location on Map"
              : "Set Exact Location on Map"}
        </button>
      </section>

      {/* Shipment — desktop */}
      <section className={`hidden lg:block overflow-hidden ${deskCard}`}>
        <div className="flex items-center gap-4 px-5 pt-4 pb-3 border-b border-neutral-100">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={deskAccent} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
            <path d="M1 3h15v13H1zM16 8h4l3 3v5h-7V8z" />
            <circle cx="5.5" cy="18.5" r="2" />
            <circle cx="18.5" cy="18.5" r="2" />
          </svg>
          <div>
            <h2 className="text-lg font-bold text-neutral-900 leading-tight">Delivery in {appConfig.estimatedDeliveryTime}</h2>
            <p className="text-sm text-neutral-600 mt-0.5">
              Shipment of {displayCart.itemCount || 0} {(displayCart.itemCount || 0) === 1 ? "item" : "items"}
            </p>
          </div>
        </div>
        <div className="divide-y divide-neutral-100">
          {displayItems
            .filter((item) => item.product)
            .map((item) => {
              const { displayPrice, mrp, hasDiscount } = calculateProductPrice(item.product, item.variant);
              return (
                <div key={item.product?.id || Math.random()} className="flex items-center gap-4 px-5 py-3">
                  <div className="w-[72px] h-[72px] rounded-lg bg-neutral-50 overflow-hidden flex-shrink-0">
                    {item.product?.imageUrl ? (
                      <img src={item.product?.imageUrl} alt={item.product?.name} className="w-full h-full object-contain" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-2xl text-neutral-400">
                        {(item.product?.name || "").charAt(0)}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-[15px] font-semibold text-neutral-900 line-clamp-2">{item.product?.name}</h3>
                    <p className="text-sm text-neutral-600 mt-0.5">
                      {item.quantity} × {item.product?.pack}
                    </p>
                    <div className="flex items-center gap-6 mt-1.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveToWishlist(item.product);
                        }}
                        className="inline-flex items-center gap-1 text-sm font-medium underline underline-offset-2 hover:opacity-80"
                        style={{ color: deskAccent }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                        </svg>
                        Move to wishlist
                      </button>
                      <div className="inline-flex items-center rounded-full border" style={{ borderColor: deskAccent }}>
                        <button
                          onClick={() => changeItemQuantity(item, item.quantity - 1)}
                          aria-label="Decrease quantity"
                          className="w-8 h-7 flex items-center justify-center text-lg text-neutral-800 hover:bg-black/5 rounded-l-full">
                          −
                        </button>
                        <span className="min-w-[2rem] text-center text-sm font-semibold text-neutral-900">{item.quantity}</span>
                        <button
                          onClick={() => changeItemQuantity(item, item.quantity + 1)}
                          aria-label="Increase quantity"
                          className="w-8 h-7 flex items-center justify-center text-lg text-neutral-800 hover:bg-black/5 rounded-r-full">
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {hasDiscount && <div className="text-sm text-neutral-400 line-through">₹{mrp}</div>}
                    <div className="text-base font-bold text-neutral-900">₹{displayPrice}</div>
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      {/* Main Product Card */}
      <div className="px-4 md:px-6 lg:px-8 py-2 md:py-3 bg-white border-b border-neutral-200 lg:hidden">
        <div className="bg-white rounded-lg border border-neutral-200 p-2.5">
          {/* Delivery info */}
          <div className="flex items-center gap-1.5 mb-2">
            <div className="w-5 h-5 rounded-full bg-green-600 flex items-center justify-center flex-shrink-0">
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="2" />
                <path
                  d="M12 6v6l4 2"
                  stroke="white"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </div>
            <span className="text-xs font-semibold text-neutral-900">
              Delivery in {appConfig.estimatedDeliveryTime}
            </span>
          </div>

          <p className="text-[10px] text-neutral-600 mb-2.5">
            Shipment of {displayCart.itemCount || 0}{" "}
            {(displayCart.itemCount || 0) === 1 ? "item" : "items"}
          </p>

          {/* Cart Items */}
          <div className="space-y-2.5">
            {displayItems
              .filter((item) => item.product)
              .map((item) => (
                <div
                  key={item.product?.id || Math.random()}
                  className="flex gap-2">
                  {/* Product Image */}
                  <div className="w-12 h-12 bg-neutral-100 rounded-lg flex-shrink-0 overflow-hidden">
                    {item.product?.imageUrl ? (
                      <img
                        src={item.product?.imageUrl}
                        alt={item.product?.name}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-400">
                        {(item.product?.name || "").charAt(0)}
                      </div>
                    )}
                  </div>

                  {/* Product Info */}
                  <div className="flex-1 min-w-0">
                    <h3 className="text-xs font-semibold text-neutral-900 mb-0.5 line-clamp-2">
                      {item.product?.name}
                    </h3>
                    <p className="text-[10px] text-neutral-600 mb-0.5">
                      {item.quantity} × {item.product?.pack}
                    </p>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveToWishlist(item.product);
                      }}
                      className="text-[10px] text-green-600 font-medium mb-1.5 hover:text-green-700 transition-colors">
                      Move to wishlist
                    </button>

                    {/* Quantity Selector */}
                    <div className="flex items-center justify-between mt-1.5">
                      <div className="flex items-center gap-1.5 bg-white border-2 border-green-600 rounded-full px-1.5 py-0.5">
                        <button
                          onClick={() => {
                            const variantId = (item.product as any)?.variantId || (item.product as any)?.selectedVariant?._id;
                            const variantTitle = (item.product as any)?.variantTitle || (item.product as any)?.pack;
                            updateQuantity(item.product?.id, item.quantity - 1, variantId, variantTitle);
                          }}
                          className="w-5 h-5 flex items-center justify-center text-green-600 font-bold hover:bg-green-50 rounded-full transition-colors text-xs">
                          −
                        </button>
                        <span className="text-xs font-bold text-green-600 min-w-[1.25rem] text-center">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => {
                            const variantId = (item.product as any)?.variantId || (item.product as any)?.selectedVariant?._id;
                            const variantTitle = (item.product as any)?.variantTitle || (item.product as any)?.pack;
                            updateQuantity(item.product?.id, item.quantity + 1, variantId, variantTitle);
                          }}
                          className="w-5 h-5 flex items-center justify-center text-green-600 font-bold hover:bg-green-50 rounded-full transition-colors text-xs">
                          +
                        </button>
                      </div>

                      {/* Price */}
                      {(() => {
                        const { displayPrice, mrp, hasDiscount } =
                          calculateProductPrice(item.product, item.variant);
                        return (
                          <div className="flex items-center gap-1.5">
                            {hasDiscount && (
                              <span className="text-[10px] text-neutral-500 line-through">
                                ₹{mrp}
                              </span>
                            )}
                            <span className="text-sm font-bold text-neutral-900">
                              ₹{displayPrice}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* Get FREE delivery banner */}
      {deliveryCharge > 0 && (
        <div className="px-4 py-2 bg-blue-50 border-b border-blue-100 lg:border lg:rounded-2xl lg:px-5 lg:py-3">
          <div className="flex items-center gap-2 mb-1.5">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg">
              <path
                d="M5 13h14M5 13l4-4m-4 4l4 4"
                stroke="#3b82f6" className="mode-brand-stroke"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="18" cy="5" r="2" fill="#3b82f6" className="mode-brand-fill" />
            </svg>
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-blue-700">
                  Get FREE delivery
                </span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M9 18l6-6-6-6"
                    stroke="#3b82f6" className="mode-brand-stroke"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <p className="text-[10px] text-blue-600 mt-0.5">
                Add products worth ₹{amountNeededForFreeDelivery} more
              </p>
            </div>
          </div>
          {/* Progress bar */}
          <div className="w-full h-1 bg-blue-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{
                width: `${Math.min(100, ((199 - amountNeededForFreeDelivery) / 199) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Coupon Section */}
      {selectedCoupon ? (
        <div className="px-4 py-1.5 border-b border-neutral-200 lg:bg-white lg:border lg:rounded-2xl lg:shadow-[0_1px_3px_rgba(0,0,0,0.04)] lg:px-5 lg:py-3">
          <div className="flex items-center justify-between bg-green-50 rounded-lg p-2 border border-green-200 lg:p-3">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="w-6 h-6 rounded-full bg-green-600 flex items-center justify-center flex-shrink-0">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M20 6L9 17l-5-5"
                    stroke="white"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-green-700 truncate">
                  {selectedCoupon.code}
                </p>
                <p className="text-[10px] text-green-600 truncate">
                  {selectedCoupon.title}
                </p>
              </div>
            </div>
            <button
              onClick={handleRemoveCoupon}
              className="text-xs text-green-600 font-medium ml-2 flex-shrink-0">
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div className="px-4 py-1.5 flex justify-end border-b border-neutral-200 lg:bg-white lg:border lg:rounded-2xl lg:shadow-[0_1px_3px_rgba(0,0,0,0.04)] lg:px-5 lg:py-3 lg:justify-between lg:items-center">
          <span className="hidden lg:inline-flex items-center gap-2.5 text-base font-bold text-neutral-900">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={deskAccent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
              <line x1="7" y1="7" x2="7.01" y2="7" />
            </svg>
            Coupons &amp; Offers
          </span>
          <button
            onClick={() => setShowCouponSheet(true)}
            className="text-xs text-neutral-600 flex items-center gap-1 lg:text-sm lg:font-semibold lg:text-neutral-800 lg:hover:underline">
            See all coupons
            <svg
              width="12"
              height="12"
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
        </div>
      )}

      {/* Delivery Option Selection — Quick Commerce only (E-Commerce always ships Standard via Shiprocket) */}
      {mode === "Quick" && (
      <div className="px-4 md:px-6 py-3 border-b border-neutral-200 lg:bg-white lg:border lg:rounded-2xl lg:shadow-[0_1px_3px_rgba(0,0,0,0.04)] lg:px-5 lg:py-4">
        <h2 className="text-sm font-bold text-neutral-900 mb-3 lg:text-lg lg:mb-3">
          Select Delivery Option
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => setDeliveryOption("Standard")}
            className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all ${
              deliveryOption === "Standard"
                ? "border-green-600 bg-green-50 text-green-700"
                : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
            }`}>
            <div
              className={`w-8 h-8 rounded-full mb-2 flex items-center justify-center ${deliveryOption === "Standard" ? "bg-green-600" : "bg-neutral-100"}`}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke={
                  deliveryOption === "Standard" ? "white" : "currentColor"
                }
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M1 3h15v13H1zM16 8h4l3 3v5h-7V8z" />
                <circle cx="5.5" cy="18.5" r="1.5" />
                <circle cx="18.5" cy="18.5" r="1.5" />
              </svg>
            </div>
            <span className="text-xs font-bold">Standard Delivery</span>
            <p className="text-[8px] mt-0.5 opacity-70">
              (Expected in 2-4 days)
            </p>
          </button>

          <button
            onClick={() => cart.instantDeliveryAvailable !== false && setDeliveryOption("Instant")}
            disabled={cart.instantDeliveryAvailable === false}
            className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all ${
              cart.instantDeliveryAvailable === false
                ? "border-neutral-200 bg-neutral-50 text-neutral-400 cursor-not-allowed"
                : deliveryOption === "Instant"
                  ? "border-green-600 bg-green-50 text-green-700"
                  : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
            }`}>
            <div
              className={`w-8 h-8 rounded-full mb-2 flex items-center justify-center ${
                cart.instantDeliveryAvailable !== false && deliveryOption === "Instant" ? "bg-green-600" : "bg-neutral-100"
              }`}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke={cart.instantDeliveryAvailable !== false && deliveryOption === "Instant" ? "white" : "currentColor"}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
              </svg>
            </div>
            <span className="text-xs font-bold">Instant Delivery</span>
            <p className="text-[8px] mt-0.5 opacity-70">
              {cart.instantDeliveryAvailable === false
                ? "Not offered by this seller"
                : "(Expected in 10-15 mins)"}
            </p>
          </button>
        </div>
      </div>
      )}

      {/* Wallet — desktop */}
      <label className={`hidden lg:flex items-center gap-4 px-5 py-3.5 ${walletBalance > 0 ? "cursor-pointer" : "cursor-default"} ${deskCard}`}>
        <input
          type="checkbox"
          checked={useWallet}
          onChange={(e) => setUseWallet(e.target.checked)}
          disabled={walletBalance <= 0}
          className="w-5 h-5 rounded cursor-pointer disabled:cursor-not-allowed"
          style={{ accentColor: deskAccent }}
        />
        <div>
          <div className="flex items-center gap-3">
            <span className="text-base font-bold text-neutral-900">Use Wallet Balance</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full" style={{ background: deskTint, color: deskAccent }}>
              ₹{walletBalance.toFixed(2)}
            </span>
          </div>
          <p className="text-sm text-neutral-600 mt-0.5">
            {walletBalance > 0
              ? useWallet
                ? `₹${walletDeduction.toFixed(2)} applied from wallet balance`
                : "Use wallet balance to pay for this order"
              : "Available wallet balance is ₹0.00"}
          </p>
        </div>
      </label>

      {/* Payment Method — desktop */}
      <section className={`hidden lg:block p-5 ${deskCard}`}>
        <div className="flex items-center gap-2.5 mb-4">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={deskAccent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 7H5a2 2 0 0 1 0-4h13v4" />
            <path d="M3 5v14a2 2 0 0 0 2 2h15V7" />
            <path d="M16 14h.01" />
          </svg>
          <h2 className="text-lg font-bold text-neutral-900">Select Payment Method</h2>
        </div>
        {coveredByWallet ? (
          <div className="rounded-xl p-3 text-center font-semibold text-sm text-white" style={{ background: deskAccent }}>
            ✓ Order 100% covered by wallet — no additional payment needed
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {([
                { key: "Online", title: "Online Payment", sub: "(Card, UPI, Net Banking)", icon: (
                  <>
                    <rect x="2" y="5" width="20" height="14" rx="2" />
                    <line x1="2" y1="10" x2="22" y2="10" />
                  </>
                ) },
                { key: "COD", title: "Cash on Delivery", sub: "Pay when you receive", icon: (
                  <>
                    <rect x="2" y="6" width="20" height="12" rx="2" />
                    <circle cx="12" cy="12" r="2.5" />
                    <path d="M6 12h.01M18 12h.01" />
                  </>
                ) },
              ] as const).filter((m) => (m.key === "COD" ? !codBlocked : onlineAvailable)).map((m) => {
                const selected = paymentMethod === m.key;
                return (
                  <button
                    key={m.key}
                    onClick={() => setPaymentMethod(m.key)}
                    className="relative flex flex-col items-center justify-center gap-0.5 rounded-xl border px-4 py-3 transition-colors"
                    style={selected ? { borderColor: deskAccent, borderWidth: 2, background: deskTint } : { borderColor: "#D4D4D4", background: "#fff" }}>
                    {selected && (
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 flex items-center justify-center" style={{ borderColor: deskAccent }}>
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: deskAccent }} />
                      </span>
                    )}
                    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={selected ? deskAccent : "#404040"} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      {m.icon}
                    </svg>
                    <span className="text-[15px] font-bold" style={{ color: selected ? deskAccent : "#171717" }}>{m.title}</span>
                    <span className="text-xs text-neutral-600">{m.sub}</span>
                  </button>
                );
              })}
            </div>

            {codNote && <p className="mt-2 text-xs font-medium text-amber-700">{codNote}</p>}
            {!onlineAvailable && codBlocked && (
              <p className="mt-2 text-xs font-medium text-red-700">No payment option is available for these items right now. Please remove them or try again later.</p>
            )}
            {paymentMethod === "Online" && onlineAvailable && (
              <div className="mt-3.5">
                <p className="text-xs font-semibold text-neutral-700 mb-2">Pay using</p>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    { key: "razorpay", title: "Razorpay" },
                    { key: "cashfree", title: "Cashfree" },
                  ] as const).filter((g) => enabledGateways.includes(g.key)).map((g) => {
                    const selected = selectedGateway === g.key;
                    return (
                      <button
                        key={g.key}
                        onClick={() => setSelectedGateway(g.key)}
                        className="flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-left transition-colors"
                        style={selected ? { borderColor: deskAccent, borderWidth: 2, background: deskTint } : { borderColor: "#D4D4D4", background: "#fff" }}>
                        <span className="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0" style={{ borderColor: selected ? deskAccent : "#A3A3A3" }}>
                          {selected && <span className="w-2.5 h-2.5 rounded-full" style={{ background: deskAccent }} />}
                        </span>
                        <span>
                          <span className="block text-sm font-bold text-neutral-900">{g.title}</span>
                          <span className="block text-xs text-neutral-600">UPI, Cards &amp; More</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Wallet Balance Usage Toggle */}
      <div className="px-4 md:px-6 lg:px-8 py-3 border-b border-neutral-200 bg-emerald-50/40 lg:hidden">
        <label className="flex items-center justify-between cursor-pointer">
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={useWallet}
              onChange={(e) => setUseWallet(e.target.checked)}
              disabled={walletBalance <= 0}
              className="w-5 h-5 accent-emerald-600 rounded cursor-pointer"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-neutral-900">Use Wallet Balance</span>
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200">
                  ₹{walletBalance.toFixed(2)}
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                {walletBalance > 0
                  ? useWallet
                    ? `₹${walletDeduction.toFixed(2)} applied from wallet balance`
                    : "Use wallet balance to pay for this order"
                  : "Available wallet balance is ₹0.00"}
              </p>
            </div>
          </div>
        </label>
      </div>

      {/* Payment Method Selection */}
      <div className="px-4 md:px-6 lg:px-8 py-3 border-b border-neutral-200 lg:hidden">
        <h2 className="text-sm font-bold text-neutral-900 mb-3">
          Select Payment Method
        </h2>
        {useWallet && walletDeduction === grandTotal ? (
          <div className="bg-emerald-600 text-white rounded-xl p-4 text-center font-bold text-sm shadow-md">
            ✓ Order 100% Covered by Wallet (No additional payment needed)
          </div>
        ) : (
          <>
          <div className={`grid ${onlineAvailable && !codBlocked ? "grid-cols-2" : "grid-cols-1"} gap-3`}>
            {onlineAvailable && (
            <button
              onClick={() => setPaymentMethod("Online")}
              className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all ${
                paymentMethod === "Online"
                  ? "border-green-600 bg-green-50 text-green-700"
                  : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
              }`}>
              <div
                className={`w-8 h-8 rounded-full mb-2 flex items-center justify-center ${paymentMethod === "Online" ? "bg-green-600" : "bg-neutral-100"}`}>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={paymentMethod === "Online" ? "white" : "currentColor"}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round">
                  <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
                  <line x1="1" y1="10" x2="23" y2="10" />
                </svg>
              </div>
              <span className="text-xs font-bold">Online Payment</span>
              <p className="text-[8px] mt-0.5 opacity-70">
                (Cards, UPI, NetBanking)
              </p>
            </button>
            )}

            {!codBlocked && (
            <button
              onClick={() => setPaymentMethod("COD")}
              className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all ${
                paymentMethod === "COD"
                  ? "border-green-600 bg-green-50 text-green-700"
                  : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
              }`}>
              <div
                className={`w-8 h-8 rounded-full mb-2 flex items-center justify-center ${paymentMethod === "COD" ? "bg-green-600" : "bg-neutral-100"}`}>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={paymentMethod === "COD" ? "white" : "currentColor"}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round">
                  <path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
              </div>
              <span className="text-xs font-bold">Cash on Delivery</span>
              <p className="text-[8px] mt-0.5 opacity-70">
                (Pay when you receive)
              </p>
            </button>
            )}
          </div>
          {codNote && <p className="mt-2 text-[11px] font-medium text-amber-700">{codNote}</p>}
          {!onlineAvailable && codBlocked && (
            <p className="mt-2 text-[11px] font-medium text-red-700">No payment option is available for these items right now. Please remove them or try again later.</p>
          )}
          </>
        )}

        {!(walletDeduction === grandTotal) && paymentMethod === "Online" && onlineAvailable && (
          <div className={`grid ${enabledGateways.length > 1 ? "grid-cols-2" : "grid-cols-1"} gap-2 mt-3`}>
            {enabledGateways.includes("razorpay") && (
            <button
              onClick={() => setSelectedGateway("razorpay")}
              className={`py-2 rounded-lg border text-xs font-semibold transition-all ${
                selectedGateway === "razorpay"
                  ? "border-green-600 bg-green-50 text-green-700"
                  : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
              }`}>
              Razorpay
            </button>
            )}
            {enabledGateways.includes("cashfree") && (
            <button
              onClick={() => setSelectedGateway("cashfree")}
              className={`py-2 rounded-lg border text-xs font-semibold transition-all ${
                selectedGateway === "cashfree"
                  ? "border-green-600 bg-green-50 text-green-700"
                  : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
              }`}>
              Cashfree
            </button>
            )}
          </div>
        )}
      </div>

      {/* Bill details (phones; desktop shows the Order Summary card) */}
      <div className="px-4 md:px-6 lg:px-8 py-2.5 md:py-3 border-b border-neutral-200 lg:hidden">
        <h2 className="text-base font-bold text-neutral-900 mb-2.5">
          Bill details
        </h2>

        <div className="space-y-2">
          {/* Items total */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-neutral-700">Items total</span>
              {savedAmount > 0 && (
                <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full font-medium">
                  Saved ₹{savedAmount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {itemsTotal > discountedTotal && (
                <span className="text-xs text-neutral-500 line-through">
                  ₹{itemsTotal}
                </span>
              )}
              <span className="text-xs font-medium text-neutral-900">
                ₹{discountedTotal}
              </span>
            </div>
          </div>

          {/* Handling charge */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M20 7h-4V4c0-1.1-.9-2-2-2h-4c-1.1 0-2 .9-2 2v3H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2z"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
              </svg>
              <span className="text-xs text-neutral-700">Handling charge</span>
            </div>
            <span className="text-xs font-medium text-neutral-900">
              ₹{handlingCharge}
            </span>
          </div>

          {/* Delivery charge */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M1 3h15v13H1zM16 8h4l3 3v5h-7V8z"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
                <circle cx="5.5" cy="18.5" r="1.5" fill="currentColor" />
                <circle cx="18.5" cy="18.5" r="1.5" fill="currentColor" />
              </svg>
              <span className="text-xs text-neutral-700">
                Delivery charge
                {deliveryOption === "Instant" && cart.estimatedDistanceKm != null && (
                  <span className="text-neutral-400"> | {cart.estimatedDistanceKm} kms</span>
                )}
              </span>
            </div>
            <div className="flex flex-col items-end">
              <span
                className={`text-xs font-medium ${deliveryCharge === 0 ? "text-green-600" : "text-neutral-900"}`}>
                {deliveryCharge === 0 ? "FREE" : `₹${deliveryCharge}`}
              </span>
            </div>
          </div>

          {/* Coupon discount */}
          {selectedCoupon && currentCouponDiscount > 0 && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-xs text-neutral-700">
                  Coupon discount
                </span>
                <span className="text-[10px] bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full font-medium">
                  {selectedCoupon.code}
                </span>
              </div>
              <span className="text-xs font-medium text-green-600">
                -₹{currentCouponDiscount.toLocaleString("en-IN")}
              </span>
            </div>
          )}

          {/* GST */}
          {gstAmount > 0 && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M9 14l2 2 4-4M7 3h10a2 2 0 0 1 2 2v14l-3-2-2 2-2-2-2 2-2-2-3 2V5a2 2 0 0 1 2-2z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </svg>
                <span className="text-xs text-neutral-700">
                  GST ({gstRate}%)
                </span>
              </div>
              <span className="text-xs font-medium text-neutral-900">
                ₹{gstAmount.toFixed(2)}
              </span>
            </div>
          )}

          {/* Tip amount */}
          {finalTipAmount > 0 && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-xs text-neutral-700">
                  Tip to delivery partner
                </span>
              </div>
              <span className="text-xs font-medium text-neutral-900">
                ₹{finalTipAmount}
              </span>
            </div>
          )}

          {/* Gift Packaging */}
          {giftPackaging && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M20 7h-4V4c0-1.1-.9-2-2-2h-4c-1.1 0-2 .9-2 2v3H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2z"
                    stroke="currentColor"
                    strokeWidth="2"
                    fill="none"
                  />
                </svg>
                <span className="text-xs text-neutral-700">Gift Packaging</span>
              </div>
              <span className="text-xs font-medium text-neutral-900">
                ₹{giftPackagingFee}
              </span>
            </div>
          )}

          {/* Grand total */}
          <div className="pt-2 border-t border-neutral-200 flex items-center justify-between">
            <span className="text-sm font-bold text-neutral-900">
              Order Total
            </span>
            <span className="text-sm font-bold text-neutral-900">
              ₹{Math.max(0, grandTotal).toFixed(2)}
            </span>
          </div>

          {/* Wallet deduction */}
          {useWallet && walletDeduction > 0 && (
            <div className="flex items-center justify-between text-emerald-600 font-medium">
              <span className="text-xs">Wallet Balance Applied</span>
              <span className="text-xs font-bold">-₹{walletDeduction.toFixed(2)}</span>
            </div>
          )}

          {/* Final Payable total */}
          <div className="pt-2 border-t border-neutral-300 flex items-center justify-between">
            <span className="text-sm font-extrabold text-neutral-900">
              To Pay
            </span>
            <span className="text-sm font-extrabold text-emerald-600">
              ₹{finalPayable.toFixed(2)}
            </span>
          </div>
        </div>
      </div>



      {/* Tip your delivery partner */}
      <div className="px-4 py-2 border-b border-neutral-200 lg:bg-white lg:border lg:rounded-2xl lg:shadow-[0_1px_3px_rgba(0,0,0,0.04)] lg:px-5 lg:py-4">
        <h3 className="text-sm font-bold text-neutral-900 mb-0.5 lg:text-lg lg:mb-1">
          Tip your delivery partner
        </h3>
        <p className="text-xs text-neutral-600 mb-2 lg:text-sm lg:mb-3">
          Your kindness means a lot! 100% of your tip will go directly to your
          delivery partner.
        </p>

        <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-1.5">
          <button
            onClick={() => {
              setTipAmount(20);
              setShowCustomTipInput(false);
            }}
            className={`flex-shrink-0 px-3 py-1.5 rounded-lg border-2 font-medium text-xs lg:px-4 lg:py-2 lg:text-sm ${
              tipAmount === 20 && !showCustomTipInput
                ? "border-green-600 bg-green-50 text-green-700"
                : "border-neutral-300 bg-white text-neutral-700"
            }`}>
            😊 ₹20
          </button>
          <button
            onClick={() => {
              setTipAmount(30);
              setShowCustomTipInput(false);
            }}
            className={`flex-shrink-0 px-3 py-1.5 rounded-lg border-2 font-medium text-xs lg:px-4 lg:py-2 lg:text-sm ${
              tipAmount === 30 && !showCustomTipInput
                ? "border-green-600 bg-green-50 text-green-700"
                : "border-neutral-300 bg-white text-neutral-700"
            }`}>
            🤩 ₹30
          </button>
          <button
            onClick={() => {
              setTipAmount(50);
              setShowCustomTipInput(false);
            }}
            className={`flex-shrink-0 px-3 py-1.5 rounded-lg border-2 font-medium text-xs lg:px-4 lg:py-2 lg:text-sm ${
              tipAmount === 50 && !showCustomTipInput
                ? "border-green-600 bg-green-50 text-green-700"
                : "border-neutral-300 bg-white text-neutral-700"
            }`}>
            😍 ₹50
          </button>
          <button
            onClick={() => {
              setShowCustomTipInput(true);
              setTipAmount(null);
            }}
            className={`flex-shrink-0 px-3 py-1.5 rounded-lg border-2 font-medium text-xs lg:px-4 lg:py-2 lg:text-sm ${
              showCustomTipInput
                ? "border-green-600 bg-green-50 text-green-700"
                : "border-neutral-300 bg-white text-neutral-700"
            }`}>
            🎁 Custom
          </button>
        </div>

        {/* Custom Tip Input */}
        {showCustomTipInput && (
          <div className="mt-2 flex items-center gap-2">
            <input
              type="number"
              value={customTipAmount || ""}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val >= 0) {
                  setCustomTipAmount(val);
                }
              }}
              onBlur={(e) => {
                const val = Number(e.target.value);
                if (val < 0) {
                  setCustomTipAmount(0);
                }
              }}
              placeholder="Enter custom tip amount"
              className="flex-1 px-3 py-1.5 bg-white border-2 border-green-600 rounded-lg text-xs text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-1 focus:ring-green-500"
              min="0"
              step="1"
            />
            <button
              onClick={() => {
                setShowCustomTipInput(false);
                setCustomTipAmount(0);
                setTipAmount(null);
              }}
              className="px-3 py-1.5 text-xs font-medium text-neutral-700 hover:text-neutral-900">
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Gift Packaging */}
      <div className="px-4 py-2 border-b border-neutral-200 lg:bg-white lg:border lg:rounded-2xl lg:shadow-[0_1px_3px_rgba(0,0,0,0.04)] lg:px-5 lg:py-3">
        <button
          onClick={() => setGiftPackaging(!giftPackaging)}
          className={`w-full flex items-center justify-between rounded-lg p-2 transition-colors ${
            giftPackaging
              ? "bg-green-50 border-2 border-green-600"
              : "bg-neutral-50 border-2 border-transparent hover:bg-neutral-100"
          }`}>
          <div className="flex items-center gap-2">
            <div
              className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                giftPackaging
                  ? "border-green-600 bg-green-600"
                  : "border-neutral-400 bg-white"
              }`}>
              {giftPackaging && (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M20 6L9 17l-5-5"
                    stroke="white"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg">
              <path
                d="M20 7h-4V4c0-1.1-.9-2-2-2h-4c-1.1 0-2 .9-2 2v3H4c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2z"
                stroke="currentColor"
                strokeWidth="2"
                fill="none"
              />
            </svg>
            <div className="text-left">
              <p
                className={`text-xs font-semibold ${giftPackaging ? "text-green-700" : "text-neutral-900"}`}>
                Gift Packaging
              </p>
              <p className="text-[10px] text-neutral-600">
                {giftPackaging
                  ? `Add ₹${packagingFeeRate} for gift packaging`
                  : `Add ₹${packagingFeeRate} for elegant gift packaging`}
              </p>
            </div>
          </div>
          {giftPackaging && (
            <span className="text-xs font-semibold text-green-600">₹{packagingFeeRate}</span>
          )}
        </button>
      </div>

      {/* Cancellation Policy */}
      <div className="px-4 py-2">
        <button
          onClick={() => setShowCancellationPolicy(true)}
          className="text-xs text-neutral-700 hover:text-neutral-900 transition-colors">
          Cancellation Policy
        </button>
      </div>

      {/* Made with love by Exnshop */}
      <div className="px-4 py-2">
        <div className="w-full flex flex-col items-center justify-center">
          <div className="flex items-center gap-1.5 text-neutral-500">
            <span className="text-[10px] font-medium">Made with</span>
            <motion.span
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ duration: 1.5, repeat: Infinity, repeatDelay: 1 }}
              className="text-red-500 text-sm">
              ❤️
            </motion.span>
            <span className="text-[10px] font-medium">by</span>
            <span className="text-[10px] font-semibold text-green-600">
              Exnshop
            </span>
          </div>
        </div>
      </div>
      </div>

      {/* Order Summary — desktop right column */}
      <aside className="hidden lg:block sticky top-4">
        <div className={`overflow-hidden ${deskCard}`}>
          <div className="flex items-center gap-2.5 px-5 py-3.5 bg-[#FAF7F5] border-b border-neutral-100">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={deskAccent} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            <h2 className="text-lg font-bold" style={{ color: deskAccent }}>Order Summary</h2>
          </div>

          <div className="px-5 pt-4 pb-5">
            <div className="space-y-2.5 text-sm text-neutral-800">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  Items total
                  {savedAmount > 0 && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: deskTint, color: deskAccent }}>
                      Saved ₹{savedAmount}
                    </span>
                  )}
                </span>
                <span className="flex items-baseline gap-2">
                  {itemsTotal > discountedTotal && <span className="text-sm text-neutral-400 line-through">₹{itemsTotal}</span>}
                  <span className="font-semibold text-neutral-900">₹{discountedTotal}</span>
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  Handling charge
                  <span title="Charge for packing and handling your order" className="inline-flex text-neutral-500 cursor-help">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="16" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12.01" y2="8" />
                    </svg>
                  </span>
                </span>
                <span className="font-semibold text-neutral-900">₹{handlingCharge}</span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#525252" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 3h15v13H1zM16 8h4l3 3v5h-7V8z" />
                    <circle cx="5.5" cy="18.5" r="1.5" />
                    <circle cx="18.5" cy="18.5" r="1.5" />
                  </svg>
                  Delivery charge
                  {deliveryOption === "Instant" && cart.estimatedDistanceKm != null && (
                    <span className="text-sm text-neutral-400">| {cart.estimatedDistanceKm} kms</span>
                  )}
                </span>
                {deliveryCharge === 0 ? (
                  <span className="font-bold" style={{ color: "#2E9D49" }}>FREE</span>
                ) : (
                  <span className="font-semibold text-neutral-900">₹{deliveryCharge}</span>
                )}
              </div>

              {selectedCoupon && currentCouponDiscount > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    Coupon discount
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: deskTint, color: deskAccent }}>
                      {selectedCoupon.code}
                    </span>
                  </span>
                  <span className="font-semibold" style={{ color: "#2E9D49" }}>-₹{currentCouponDiscount.toLocaleString("en-IN")}</span>
                </div>
              )}

              {gstAmount > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <span>GST ({gstRate}%)</span>
                  <span className="font-semibold text-neutral-900">₹{gstAmount.toFixed(2)}</span>
                </div>
              )}

              {finalTipAmount > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <span>Tip to delivery partner</span>
                  <span className="font-semibold text-neutral-900">₹{finalTipAmount}</span>
                </div>
              )}

              {giftPackaging && (
                <div className="flex items-center justify-between gap-3">
                  <span>Gift Packaging</span>
                  <span className="font-semibold text-neutral-900">₹{giftPackagingFee}</span>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3.5 border-t border-neutral-200 flex items-center justify-between">
              <span className="text-base font-bold" style={{ color: deskAccent }}>Order Total</span>
              <span className="text-[22px] font-bold text-neutral-900">₹{Math.max(0, grandTotal).toFixed(2)}</span>
            </div>

            {useWallet && walletDeduction > 0 && (
              <>
                <div className="mt-2.5 flex items-center justify-between text-sm font-medium" style={{ color: "#2E9D49" }}>
                  <span>Wallet Balance Applied</span>
                  <span className="font-bold">-₹{walletDeduction.toFixed(2)}</span>
                </div>
                <div className="mt-3 pt-3 border-t border-dashed border-neutral-300 flex items-center justify-between">
                  <span className="text-base font-bold text-neutral-900">To Pay</span>
                  <span className="text-xl font-bold" style={{ color: deskAccent }}>₹{finalPayable.toFixed(2)}</span>
                </div>
              </>
            )}

            {!meetsMinimumOrder && (
              <div className="mt-3 px-3 py-2 rounded-lg text-xs text-amber-800 bg-amber-50 border border-amber-100">
                Minimum order ₹{minimumOrderValue.toLocaleString("en-IN")}. Add ₹
                {amountNeededForMinimumOrder.toLocaleString("en-IN")} more to place order.
              </div>
            )}

            {selectedAddress ? (
              <button
                onClick={handlePlaceOrder}
                disabled={!canPlaceOrder}
                className="mt-4 w-full h-11 rounded-xl flex items-center justify-center gap-2 text-[15px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-100"
                style={{ background: canPlaceOrder ? deskAccent : "#D4D4D4", color: canPlaceOrder ? "#fff" : "#737373" }}>
                {isProcessingOrder
                  ? "Processing..."
                  : !meetsMinimumOrder
                    ? `Add ₹${amountNeededForMinimumOrder.toLocaleString("en-IN")} more`
                    : "Place Order"}
                {canPlaceOrder && (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                )}
              </button>
            ) : (
              <button
                onClick={() => navigate("/checkout/address")}
                className="mt-4 w-full h-11 rounded-xl text-[15px] font-semibold text-white transition-opacity hover:opacity-90"
                style={{ background: deskAccent }}>
                Add delivery address to proceed
              </button>
            )}

            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-neutral-600">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              Secure &amp; Encrypted Payment
            </p>
          </div>
        </div>
      </aside>
      </div>



      {/* Cancellation Policy Sheet Modal */}
      <Sheet
        open={showCancellationPolicy}
        onOpenChange={setShowCancellationPolicy}>
        <SheetContent side="bottom" className="max-h-[85vh]">
          <SheetHeader className="text-left">
            <div className="flex items-center justify-between mb-2">
              <SheetTitle className="text-base font-bold text-neutral-900">
                Cancellation Policy
              </SheetTitle>
              <SheetClose onClick={() => setShowCancellationPolicy(false)}>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M18 6L6 18M6 6l12 12"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </SheetClose>
            </div>
          </SheetHeader>

          <div className="px-4 pb-4 overflow-y-auto max-h-[calc(85vh-80px)]">
            <div className="space-y-4 mt-4 text-sm text-neutral-700">
              <div>
                <h3 className="font-bold text-neutral-900 mb-2">
                  Order Cancellation
                </h3>
                <p className="mb-2">
                  You can cancel your order before it is confirmed by the
                  seller. Once confirmed, cancellation may not be possible.
                </p>
              </div>

              <div>
                <h3 className="font-bold text-neutral-900 mb-2">
                  Refund & Cancellation Policy
                </h3>
                <p className="mb-2">
                  Refunds are processed through Razorpay to the original payment instrument.
                  Full details are in our{' '}
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = '/refund-policy';
                    }}
                    className="text-primary underline"
                  >
                    Refund Policy
                  </button>
                  .
                </p>
                <ul className="list-disc list-inside space-y-1 ml-2">
                  <li>Cancel before dispatch for a full refund</li>
                  <li>After dispatch, raise a return within 7 days of delivery</li>
                  <li>UPI/Wallets: 3–5 business days | Cards: 5–7 business days | COD: 7–10 business days</li>
                  <li>Seller error/defect returns: seller bears return shipping</li>
                </ul>
              </div>

              <div>
                <h3 className="font-bold text-neutral-900 mb-2">
                  Partial Cancellation
                </h3>
                <p>
                  Partial cancellation of items in an order is not allowed. You
                  can cancel the entire order or contact customer support for
                  assistance.
                </p>
              </div>

              <div>
                <h3 className="font-bold text-neutral-900 mb-2">
                  Contact Support
                </h3>
                <p>
                  For any cancellation requests or queries, please contact our
                  customer support team at {appSettings?.supportEmail || appSettings?.contactEmail || 'support@exnshop.in'} or call
                  +91 {appSettings?.supportPhone || appSettings?.contactPhone || '6399376602'}
                </p>
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Coupon Sheet Modal */}
      <Sheet open={showCouponSheet} onOpenChange={setShowCouponSheet}>
        <SheetContent side="bottom" className="max-h-[85vh]">
          <SheetHeader className="text-left">
            <div className="flex items-center justify-between mb-2">
              <SheetTitle className="text-base font-bold text-neutral-900">
                Available Coupons
              </SheetTitle>
              <SheetClose onClick={() => setShowCouponSheet(false)}>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M18 6L6 18M6 6l12 12"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </SheetClose>
            </div>
          </SheetHeader>

          <div className="px-4 pb-4 overflow-y-auto max-h-[calc(85vh-80px)]">
            {couponError && (
              <div className="mt-2 p-2 bg-red-50 border border-red-100 rounded text-xs text-red-600">
                {couponError}
              </div>
            )}
            <div className="space-y-2.5 mt-2">
              {availableCoupons.length === 0 ? (
                <div className="text-center py-8 text-neutral-500">
                  <p>No coupons available at the moment.</p>
                </div>
              ) : (
                availableCoupons.map((coupon, index) => {
                  const subtotalForCoupon = discountedTotal;
                  const meetsMinOrder =
                    !coupon.minOrderValue ||
                    subtotalForCoupon >= coupon.minOrderValue;
                  const isApplied = selectedCoupon?.code === coupon.code;

                  return (
                    <div
                      key={coupon._id || index}
                      onClick={() =>
                        meetsMinOrder && !isValidatingCoupon && handleApplyCoupon(coupon)
                      }
                      className={`p-3 rounded-lg border transition-all cursor-pointer hover:shadow-sm ${
                        isApplied
                          ? "border-green-500 bg-green-50/30"
                          : meetsMinOrder
                          ? "border-neutral-200 bg-white"
                          : "border-neutral-200 bg-neutral-50 opacity-60 cursor-not-allowed"
                      }`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-bold text-green-600">
                              {coupon.code}
                            </span>
                            {coupon.title && coupon.title !== coupon.code && (
                              <span className="text-xs font-semibold text-neutral-900">
                                {coupon.title}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-neutral-600 mb-1">
                            {coupon.description}
                          </p>
                          {coupon.minOrderValue && (
                            <p className="text-[10px] text-neutral-500">
                              Min. order: ₹{coupon.minOrderValue}
                            </p>
                          )}
                        </div>
                        {isApplied ? (
                          <div className="flex items-center gap-1 text-green-600">
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              xmlns="http://www.w3.org/2000/svg">
                              <path
                                d="M20 6L9 17l-5-5"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className="text-xs font-medium">Applied</span>
                          </div>
                        ) : (
                          <button
                            onClick={() =>
                              meetsMinOrder && handleApplyCoupon(coupon)
                            }
                            disabled={!meetsMinOrder || isValidatingCoupon}
                            className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                              meetsMinOrder
                                ? "bg-green-600 text-white hover:bg-green-700"
                                : "bg-neutral-300 text-neutral-500 cursor-not-allowed"
                            }`}>
                            {isValidatingCoupon ? "..." : "Apply"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Bottom Sticky Button */}
      <div
        className="fixed bottom-0 left-0 right-0 bg-white border-t border-neutral-200 z-[60] shadow-lg lg:hidden"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 10px)' }}
      >
        {!meetsMinimumOrder && (
          <div className="px-4 py-2 text-xs text-center text-amber-800 bg-amber-50 border-b border-amber-100">
            Minimum order ₹{minimumOrderValue.toLocaleString("en-IN")}. Add ₹
            {amountNeededForMinimumOrder.toLocaleString("en-IN")} more to place
            order.
          </div>
        )}
        {selectedAddress ? (
          <button
            onClick={handlePlaceOrder}
            disabled={
              cart.items.length === 0 || isProcessingOrder || !meetsMinimumOrder
            }
            className={`w-full py-3 px-4 font-bold text-sm uppercase tracking-wide transition-colors ${
              cart.items.length > 0 && !isProcessingOrder && meetsMinimumOrder
                ? "bg-green-600 text-white hover:bg-green-700"
                : "bg-neutral-300 text-neutral-500 cursor-not-allowed"
            }`}>
            {isProcessingOrder
              ? "Processing..."
              : !meetsMinimumOrder
                ? `Add ₹${amountNeededForMinimumOrder.toLocaleString("en-IN")} more`
                : "Place Order"}
          </button>
        ) : (
          <button
            onClick={() => navigate("/checkout/address")}
            className="w-full bg-green-600 text-white py-3 px-4 font-bold text-sm uppercase tracking-wide hover:bg-green-700 transition-colors">
            Add delivery address to proceed
          </button>
        )}
      </div>

      {/* Animation Styles */}
      <style>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }

        @keyframes scaleIn {
          from {
            transform: scale(0);
            opacity: 0;
          }
          to {
            transform: scale(1);
            opacity: 1;
          }
        }

        @keyframes checkDraw {
          0% {
            stroke-dasharray: 100;
            stroke-dashoffset: 100;
          }
          100% {
            stroke-dasharray: 100;
            stroke-dashoffset: 0;
          }
        }

        @keyframes ringPulse {
          0% {
            transform: scale(1);
            opacity: 0.3;
          }
          50% {
            transform: scale(1.3);
            opacity: 0;
          }
          100% {
            transform: scale(1);
            opacity: 0;
          }
        }

        @keyframes sparkle {
          0% {
            transform: rotate(var(--rotation, 0deg)) translateY(0) scale(0);
            opacity: 1;
          }
          100% {
            transform: rotate(var(--rotation, 0deg)) translateY(-80px) scale(1);
            opacity: 0;
          }
        }

        @keyframes slideUp {
          from {
            transform: translateY(30px);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }

        @keyframes confettiFall {
          0% {
            transform: translateY(-10vh) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(110vh) rotate(720deg);
            opacity: 0;
          }
        }

        .check-path {
          stroke-dasharray: 100;
          stroke-dashoffset: 0;
        }
      `}</style>

      {/* Online Payment Checkout Modal — Razorpay or Cashfree, per selectedGateway */}
      {showRazorpayCheckout && pendingOrderId && user && (
        selectedGateway === "cashfree" ? (
          <CashfreeCheckout
            orderId={pendingOrderId}
            orderIds={pendingOrderIds}
            amount={grandTotal}
            customerDetails={{
              name: user.name || "Customer",
              email: user.email || "",
              phone: user.phone || "",
            }}
            onSuccess={(paymentId) => {
              setShowRazorpayCheckout(false);
              setPlacedOrderId(pendingOrderId);
              setPendingOrderId(null);
              setPendingOrderIds([]);
              clearCart();
              setShowOrderSuccess(true);
              showGlobalToast("Payment successful!", "success");
            }}
            onFailure={(error) => {
              setShowRazorpayCheckout(false);
              setPendingOrderId(null);
              setPendingOrderIds([]);
              showGlobalToast(
                error || "Payment failed. Please try again.",
                "error",
              );
            }}
          />
        ) : (
          <RazorpayCheckout
            orderId={pendingOrderId}
            orderIds={pendingOrderIds}
            amount={grandTotal}
            customerDetails={{
              name: user.name || "Customer",
              email: user.email || "",
              phone: user.phone || "",
            }}
            onSuccess={(paymentId) => {
              setShowRazorpayCheckout(false);
              setPlacedOrderId(pendingOrderId);
              setPendingOrderId(null);
              setPendingOrderIds([]);
              clearCart();
              setShowOrderSuccess(true);
              showGlobalToast("Payment successful!", "success");
            }}
            onFailure={(error) => {
              setShowRazorpayCheckout(false);
              setPendingOrderId(null);
              setPendingOrderIds([]);
              showGlobalToast(
                error || "Payment failed. Please try again.",
                "error",
              );
            }}
          />
        )
      )}
    </div>
  );
}
