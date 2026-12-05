import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { getProducts } from '../../../services/api/customerProductService';
import { useTranslation } from '../../../hooks/useTranslation';
import { useCommerceMode } from '../../../context/CommerceModeContext';

interface FeaturedCard {
  id: string;
  type: 'newly-launched' | 'price-drop' | 'plum-cakes' | 'featured';
  title?: string;
  categoryId?: string;
  bgColor: string;
  borderColor: string;
}

const featuredCards: FeaturedCard[] = [
  {
    id: 'newly-launched',
    type: 'newly-launched',
    bgColor: 'bg-yellow-50',
    borderColor: 'border-yellow-200',
  },
  {
    id: 'fresh-arrivals',
    type: 'featured',
    title: 'Fresh Arrivals',
    categoryId: 'fruits-veg',
    bgColor: 'bg-green-600',
    borderColor: 'border-green-400',
  },
];

/** The product photo, whichever field the API used for it. */
const productImage = (product: any): string =>
  product?.imageUrl || product?.mainImage || product?.image || product?.images?.[0] || "";

export default function FeaturedThisWeek() {
  const { t, getTranslatedField } = useTranslation();
  const { mode } = useCommerceMode();
  const [currentProductIndex, setCurrentProductIndex] = useState(0);
  const [newlyLaunchedProducts, setNewlyLaunchedProducts] = useState<any[]>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const res = await getProducts({ limit: 6, mode: mode === 'ECommerce' ? 'ecommerce' : 'quick' });
        if (res.success && res.data) {
          setNewlyLaunchedProducts(res.data);
        }
      } catch (e) {
        console.error(e);
        const fruitList = [
          { id: '1', name: 'Papaya', emoji: '🥭' },
          { id: '2', name: 'Apple', emoji: '🍎' },
          { id: '3', name: 'Banana', emoji: '🍌' },
          { id: '4', name: 'Mango', emoji: '🥭' },
          { id: '5', name: 'Orange', emoji: '🍊' },
          { id: '6', name: 'Guava', emoji: '🍈' },
        ];
        setNewlyLaunchedProducts(fruitList);
      }
    };
    fetchProducts();
  }, [mode]);

  useEffect(() => {
    if (newlyLaunchedProducts.length > 1) {
      intervalRef.current = setInterval(() => {
        setCurrentProductIndex((prev) => (prev + 1) % newlyLaunchedProducts.length);
      }, 3000);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [newlyLaunchedProducts.length]);

  return (
    <div className="mb-6 mt-6 md:mb-8 md:mt-8">
      <h2 className="text-lg md:text-2xl font-semibold text-neutral-900 mb-3 md:mb-4 px-4 md:px-6 lg:px-8 tracking-tight">
        {t("home.featuredThisWeek", "Featured this week")}
      </h2>
      <div className="px-4 md:px-6 lg:px-8">
        <div className="flex gap-2.5 md:gap-4 overflow-x-auto scrollbar-hide scroll-smooth pb-1">
          <div className="flex-shrink-0 w-[110px] md:w-[150px] lg:w-[170px]">
            <div className="bg-gradient-to-br from-yellow-50 via-yellow-100 to-yellow-50 border-2 border-yellow-300 rounded-2xl overflow-hidden relative h-48 md:h-60 shadow-lg hover:shadow-xl transition-shadow">
              <div className="absolute top-0 left-0 right-0 z-20">
                <div className="bg-gradient-to-r from-red-600 via-orange-500 to-red-600 rounded-b-3xl px-3 py-2 text-center shadow-lg relative overflow-hidden">
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-shimmer"></div>
                  <div className="text-white text-[9px] font-black uppercase leading-tight tracking-wider relative z-10">
                    <div>{t("home.newly", "NEWLY")}</div>
                    <div>{t("home.launched", "LAUNCHED")}</div>
                  </div>
                </div>
              </div>
              <div className="absolute top-12 right-2 w-8 h-8 bg-yellow-200/30 rounded-full blur-sm"></div>
              <div className="absolute bottom-16 left-2 w-6 h-6 bg-orange-200/30 rounded-full blur-sm"></div>
              <div className="relative h-32 md:h-44 mt-10 overflow-hidden bg-yellow-50">
                {newlyLaunchedProducts.length === 0 && (
                  <div className="absolute inset-0 flex items-center justify-center text-5xl opacity-80" aria-hidden="true">🛍️</div>
                )}
                {newlyLaunchedProducts.map((product, idx) => (
                  <div
                    key={`${product.id || idx}-${product.imageUrl || product.name}`}
                    className={`absolute inset-0 flex items-center justify-center transition-opacity duration-500 ${idx === currentProductIndex ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      }`}
                  >
                    {productImage(product) ? (
                      <img
                        src={productImage(product)}
                        alt={getTranslatedField(product, "name") || product.name || 'Product'}
                        className="w-full h-full object-contain p-2 drop-shadow-lg"
                        loading="lazy"
                      />
                    ) : (
                      <div className="text-5xl drop-shadow-md">
                        {('emoji' in product && product.emoji) || '🍎'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20">
                <div className="bg-gradient-to-r from-amber-700 via-amber-800 to-amber-700 px-3 py-1 rounded-full flex items-center gap-1 shadow-lg border border-amber-900/30">
                  <div className="w-1 h-1 bg-white rounded-sm rotate-45 shadow-sm"></div>
                  <span className="text-white text-[8px] font-black tracking-wide">{t("home.forYou", "For You")}</span>
                  <div className="w-1 h-1 bg-white rounded-sm rotate-45 shadow-sm"></div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex-shrink-0 w-[110px] md:w-[150px] lg:w-[170px]">
            <Link
              to="/category/fruits-veg"
              className="block bg-gradient-to-br from-green-600 via-green-500 to-green-600 border-2 border-green-400 rounded-2xl overflow-hidden relative h-48 md:h-60 shadow-lg hover:shadow-xl transition-shadow group"
            >
              <div className="absolute inset-0 opacity-10">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,_white_2px,_transparent_2px)] bg-[length:30px_30px]"></div>
              </div>
              <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20">
                <div className="bg-gradient-to-r from-green-700 to-green-600 px-3 py-1 rounded-full shadow-lg border border-green-400/50">
                  <span className="text-white text-[9px] font-black tracking-wide">{t("home.featured", "Featured")}</span>
                </div>
              </div>
              <div className="absolute top-8 left-0 right-0 z-20 text-center px-2">
                <h3 className="text-white text-sm font-black tracking-wide drop-shadow-lg" style={{ textShadow: '2px 2px 4px rgba(0,0,0,0.5)' }}>
                  {t("home.freshArrivals", "Fresh Arrivals")}
                </h3>
              </div>
              <div className="absolute top-14 right-2 w-8 h-8 bg-white/20 rounded-full blur-md"></div>
              <div className="absolute bottom-10 left-2 w-6 h-6 bg-yellow-300/30 rounded-full blur-md"></div>
              <div className="flex items-center justify-center h-full pt-12 relative z-10 gap-1 md:gap-2 px-1">
                <div className="text-2xl md:text-3xl transform group-hover:scale-110 transition-transform">🍎</div>
                <div className="text-2xl md:text-3xl transform group-hover:scale-110 transition-transform">🍌</div>
                <div className="text-2xl md:text-3xl transform group-hover:scale-110 transition-transform">🍊</div>
              </div>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
