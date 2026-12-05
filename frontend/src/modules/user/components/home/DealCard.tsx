import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "../../../../context/CartContext";
import { useWishlist } from "../../../../hooks/useWishlist";
import { useTranslation } from "../../../../hooks/useTranslation";
import { calculateProductPrice } from "../../../../utils/priceUtils";
import type { HomeTheme } from "./homeTheme";
import BagIcon from "../BagIcon";

/**
 * Compact "Crazy Deals" product card (4 across on a phone, like the mockup):
 * discount badge, wishlist heart, rating, name, price + MRP, Add to Cart.
 * Uses the same cart / wishlist / price helpers as ProductCard — only the look differs.
 */
function DealCard({ product, theme }: { product: any; theme: HomeTheme }) {
  const navigate = useNavigate();
  const [imgFailed, setImgFailed] = useState(false);
  const { getTranslatedField, t } = useTranslation();
  const { cart, addToCart, updateQuantity } = useCart();
  const btnRef = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);

  const productId = String(product.id || product._id);
  const { isWishlisted, toggleWishlist } = useWishlist(productId);
  const { displayPrice, mrp, discount } = useMemo(() => calculateProductPrice(product), [product]);
  const name = getTranslatedField(product, "name") || getTranslatedField(product, "productName") || product.name || product.productName || "";
  const image = product.imageUrl || product.mainImage || product.image || product.galleryImages?.[0];
  const rating = Number(product.rating || 0);
  const reviews = Number(product.reviewsCount ?? product.reviews ?? 0);

  const qty = useMemo(() => {
    const item = cart.items.find((i: any) => i?.product && String(i.product.id || i.product._id) === productId);
    return item?.quantity || 0;
  }, [cart.items, productId]);

  const run = useCallback(async (fn: () => Promise<any>) => {
    if (pending.current) return;
    pending.current = true;
    try {
      await fn();
    } finally {
      pending.current = false;
    }
  }, []);

  const stop = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };

  const fmt = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
  const fmtCount = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n));

  return (
    <div
      onClick={() => {
        if (product.isSponsored) {
          // Same fire-and-forget ad-click tracking as ProductCard
          import("../../../../services/api/config").then(({ default: api }) => {
            api.post(`/customer/products/${productId}/ad-click`).catch(() => {});
          });
        }
        navigate(`/product/${productId}`);
      }}
      className="bg-white rounded-xl border border-neutral-100 shadow-[0_1px_6px_rgba(0,0,0,0.05)] overflow-hidden flex flex-col cursor-pointer h-full"
    >
      <div className="relative aspect-[4/5] bg-white">
        {image && !imgFailed ? (
          <img src={image} alt={name} loading="lazy" onError={() => setImgFailed(true)} className="absolute inset-0 w-full h-full object-contain p-1" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-2xl">🛍️</div>
        )}
        {discount > 0 && (
          <span
            className="absolute top-1 left-1 text-white text-[8px] sm:text-[10px] font-bold px-1 py-px rounded"
            style={{ background: theme.brand }}
          >
            {discount}% OFF
          </span>
        )}
        <button
          type="button"
          aria-label={isWishlisted ? t("common.removeFromWishlist", "Remove from wishlist") : t("common.addToWishlist", "Add to wishlist")}
          onClick={(e) => {
            stop(e);
            toggleWishlist(e);
          }}
          className="absolute top-1 right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white shadow flex items-center justify-center"
        >
          <svg className="w-3 h-3 sm:w-3.5 sm:h-3.5" viewBox="0 0 24 24" fill={isWishlisted ? theme.brand : "none"} stroke={isWishlisted ? theme.brand : "#1f2937"} strokeWidth="2.2">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </button>
      </div>

      <div className="px-1.5 pt-1 pb-1.5 sm:p-2 flex flex-col flex-1">
        {/* Sponsored: a small label in the text area, so it never covers the photo or gets cut off */}
        {product.isSponsored && (
          <span className="self-start mb-0.5 rounded bg-amber-100 text-amber-800 px-1 py-px text-[7.5px] min-[400px]:text-[8.5px] sm:text-[10px] font-bold uppercase tracking-wide leading-none">
            {t("common.sponsored", "Sponsored")}
          </span>
        )}
        {(rating > 0 || reviews > 0) && (
          <div className="flex items-center gap-0.5 text-[8.5px] sm:text-[11px] text-neutral-500 leading-none">
            <span className="text-amber-400">★</span>
            <span className="font-semibold text-neutral-800">{rating.toFixed(1)}</span>
            {reviews > 0 && <span>({fmtCount(reviews)})</span>}
          </div>
        )}
        <p className="text-[9.5px] min-[400px]:text-[10.5px] sm:text-[13px] font-semibold text-neutral-900 leading-tight tracking-tight line-clamp-2 min-h-[2.5em] mt-0.5">{name}</p>
        <div className="mt-auto pt-1 flex items-end justify-between gap-1">
          <div className="min-w-0">
            <span className="block text-[11px] min-[400px]:text-[12.5px] sm:text-base font-bold text-neutral-900 leading-none">{fmt(displayPrice)}</span>
            {mrp && mrp > displayPrice && <span className="block mt-0.5 text-[8px] min-[400px]:text-[9px] sm:text-[11px] text-neutral-400 line-through leading-none">{fmt(mrp)}</span>}
          </div>
          {qty === 0 && (
            <button
              ref={btnRef}
              type="button"
              aria-label={t("common.addToCart", "Add to Cart")}
              title={t("common.addToCart", "Add to Cart")}
              onClick={(e) => {
                stop(e);
                run(() => addToCart(product, btnRef.current));
              }}
              className="flex-shrink-0 w-7 h-7 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-white shadow-sm active:scale-95 transition-transform"
              style={{ background: theme.brand }}
            >
              <BagIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          )}
        </div>

        {qty > 0 && (
          <div
            onClick={stop}
            className="mt-1.5 flex items-center justify-between rounded-full h-6 sm:h-8 px-0.5 text-white text-[11px] sm:text-sm"
            style={{ background: theme.brand }}
          >
            <button type="button" aria-label="Remove one" className="w-5 h-5 font-bold" onClick={(e) => { stop(e); run(() => updateQuantity(productId, qty - 1)); }}>−</button>
            <span className="font-bold">{qty}</span>
            <button type="button" aria-label="Add one" className="w-5 h-5 font-bold" onClick={(e) => { stop(e); run(() => updateQuantity(productId, qty + 1)); }}>+</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(DealCard);
