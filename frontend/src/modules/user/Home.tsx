import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import HomeHero from "./components/HomeHero";
import PromoStrip from "./components/PromoStrip";
import ShopByCategory from "./components/home/ShopByCategory";
import { useHomeTheme, resolvePageContent } from "./components/home/homeTheme";
import CategoryTileSection from "./components/CategoryTileSection";
import BestsellerSection from "./components/BestsellerSection";
import ProductRail, { prefetchRails } from "./components/home/ProductRail";
import ProductCard from "./components/ProductCard";
import { getHomeContent } from "../../services/api/customerHomeService";
import { getProducts } from "../../services/api/customerProductService";
import { useLocation } from "../../hooks/useLocation";
import PageLoader from "../../components/PageLoader";
import { useThemeContext } from "../../context/ThemeContext";
import { useTranslation } from "../../hooks/useTranslation";
import { useCommerceMode } from "../../context/CommerceModeContext";

const SPONSORED_SECTION = {
  _id: "sponsored",
  title: "Sponsored",
  subtitle: "Promoted by sellers",
  emoji: "📣",
  sort: "sponsored" as const,
  limit: 8,
  tinted: false,
};

export default function Home() {
  const navigate = useNavigate();
  const { location } = useLocation();
  const { mode } = useCommerceMode();
  const homeTheme = useHomeTheme();
  const { activeCategory, setActiveCategory } = useThemeContext();
  const { t, getTranslatedField } = useTranslation();
  const activeTab = activeCategory; // mapping for existing code compatibility
  const setActiveTab = setActiveCategory;
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollHandledRef = useRef(false);
  const SCROLL_POSITION_KEY = 'home-scroll-position';

  // State for dynamic data
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const hasLoadedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [homeData, setHomeData] = useState<any>({
    categories: [],
    homeSections: [], // Dynamic sections created by admin
    shops: [],
    promoBanners: [],
    trending: [],
    cookingIdeas: [],
  });
  // Admin › Home Page Content from the server, or the defaults if it sent none
  const pageContent = resolvePageContent(homeData.pageContent, homeTheme.quick);

  const [products, setProducts] = useState<any[]>([]);
  // Products of the header category tab the customer picked (e.g. "Women Western").
  const [tabLoading, setTabLoading] = useState(false);
  const [tabTitle, setTabTitle] = useState("");

  // Function to save scroll position before navigation
  const saveScrollPosition = () => {
    const mainElement = document.querySelector('main');
    const scrollPos = Math.max(
      mainElement ? mainElement.scrollTop : 0,
      window.scrollY || 0,
      document.documentElement.scrollTop || 0
    );
    if (scrollPos > 0) {
      sessionStorage.setItem(SCROLL_POSITION_KEY, scrollPos.toString());
    }
  };

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      try {
        setLoading(true);
        setError(null);
        // Pass the activeTab as slug (if it's not "all")
        // This ensures backend filters sections based on the category
        const slug = activeTab === "all" ? undefined : activeTab;

        const response = await getHomeContent(
          slug,
          location?.latitude,
          location?.longitude,
          true,
          5 * 60 * 1000,
          // Only the very first load shows the full-screen loader; switching
          // Quick ⇄ Shop All (or tabs) keeps the page and refreshes in place.
          hasLoadedRef.current,
          mode
        );
        if (cancelled) return;
        if (response.success && response.data) {
          setHomeData(response.data);
          hasLoadedRef.current = true;
          setHasLoaded(true);
        } else {
          setError("Failed to load content. Please try again.");
        }
      } catch (error) {
        if (cancelled) return;
        console.error("Failed to fetch home content", error);
        setError("Network error. Please check your connection.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [location?.latitude, location?.longitude, activeTab, mode]);

  // Once the page is up, quietly load the other mode too, so the first
  // Quick ⇄ Shop All switch is instant (served from the in-memory caches).
  useEffect(() => {
    if (!hasLoaded) return;
    const other = mode === "Quick" ? "ECommerce" : "Quick";
    const timer = setTimeout(() => {
      const slug = activeTab === "all" ? undefined : activeTab;
      getHomeContent(slug, location?.latitude, location?.longitude, true, 5 * 60 * 1000, true, other)
        .then((res) => {
          const sections = resolvePageContent(res?.data?.pageContent, other === "Quick").productSections;
          if (activeTab === "all") prefetchRails(sections, other, location?.latitude, location?.longitude);
        })
        .catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [hasLoaded, mode, activeTab, location?.latitude, location?.longitude]);

  // Restore scroll position when returning to this page
  useEffect(() => {
    // Only restore scroll after data has loaded
    if (!loading && homeData.shops) {
      // Use a ref to ensure we only handle initial scroll once per mount
      if (scrollHandledRef.current) return;
      scrollHandledRef.current = true;

      const savedScrollPosition = sessionStorage.getItem(SCROLL_POSITION_KEY);
      if (savedScrollPosition) {
        const scrollY = parseInt(savedScrollPosition, 10);

        const performScroll = () => {
          const mainElement = document.querySelector('main');
          if (mainElement) {
            mainElement.scrollTop = scrollY;
          }
          window.scrollTo(0, scrollY);
        };

        // Try multiple times to ensure scroll is applied even if content is still rendering
        requestAnimationFrame(() => {
          performScroll();
          requestAnimationFrame(() => {
            performScroll();
            // Final fallback after a small delay for any late-rendering content
            setTimeout(performScroll, 100);
            setTimeout(performScroll, 300);
          });
        });

        // Clear the saved position after some time to ensure AppLayout can also see it if needed
        // but Home.tsx is the primary restorer now.
        setTimeout(() => {
          sessionStorage.removeItem(SCROLL_POSITION_KEY);
        }, 1000);
      } else {
        // No saved position, ensure we start at the top
        const performReset = () => {
          const mainElement = document.querySelector('main');
          if (mainElement) {
            mainElement.scrollTop = 0;
          }
          window.scrollTo(0, 0);
        };
        requestAnimationFrame(performReset);
        setTimeout(performReset, 100);
      }
    }
  }, [loading, homeData.shops]);

  // Global click/touch listener to save scroll position before any navigation
  useEffect(() => {
    const handleNavigationEvent = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement;
      // If clicking a link, button, or any element with cursor-pointer (like product cards/store tiles)
      if (target.closest('a') || target.closest('button') || target.closest('[role="button"]') || target.closest('.cursor-pointer')) {
        saveScrollPosition();
      }
    };

    window.addEventListener('click', handleNavigationEvent, { capture: true });
    window.addEventListener('touchstart', handleNavigationEvent, { capture: true, passive: true });
    return () => {
      window.removeEventListener('click', handleNavigationEvent, { capture: true });
      window.removeEventListener('touchstart', handleNavigationEvent, { capture: true });
    };
  }, []);

  // Load the picked header category's products (same location / mode rules as the category pages).
  useEffect(() => {
    if (activeTab === "all") {
      setProducts([]);
      setTabTitle("");
      return;
    }
    let cancelled = false;
    setTabLoading(true);
    getProducts({
      headerCategory: activeTab,
      mode: mode === "ECommerce" ? "ecommerce" : "quick",
      limit: 40,
      ...(location?.latitude && location?.longitude ? { latitude: location.latitude, longitude: location.longitude } : {}),
    })
      .then((res: any) => {
        if (cancelled) return;
        setProducts(res?.success ? res.data || [] : []);
        setTabTitle(res?.headerCategory?.name || "");
      })
      .catch(() => {
        if (!cancelled) setProducts([]);
      })
      .finally(() => {
        if (!cancelled) setTabLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, mode, location?.latitude, location?.longitude]);

  const filteredProducts = useMemo(() => (activeTab === "all" ? [] : products), [activeTab, products]);

  // Full-page loader only before the first content arrives — never on refreshes.
  if (!hasLoaded && loading) {
    return <PageLoader />; // Let the global IconLoader handle the initial loading state
  }

  if (error && !loading && !hasLoaded) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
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

  return (
    <div className="min-h-screen pb-8 antialiased" ref={contentRef} style={{ background: homeTheme.pageBg, fontFamily: "\"Poppins\", system-ui, sans-serif" }}>
      {/* Hero Header with location, search and category circles */}
      <HomeHero activeTab={activeTab} onTabChange={setActiveTab} searchPlaceholder={pageContent.searchPlaceholder} />

      {/* While a mode/tab switch refreshes, keep the current content on screen (slightly dimmed) */}
      {/* Content width is capped on large screens so banners and cards don't blow up on wide monitors */}
      <div className="transition-opacity duration-200 w-full max-w-[1400px] mx-auto" style={{ opacity: loading && hasLoaded ? 0.6 : 1 }}>
      {/* Banner, trust strip, offers, Crazy Deals and category promo banners — all from homeData */}
      <PromoStrip homeData={homeData} loading={loading} />

      {/* Sellers' running ads for this location and mode, highest bid first; hidden when there are none */}
      <ProductRail section={SPONSORED_SECTION} theme={homeTheme} />

      {/* Shop by Category tiles */}
      {activeTab === "all" && <ShopByCategory theme={homeTheme} config={pageContent.shopByCategory} />}

      {/* Main content */}
      <div
        className="pt-1 space-y-5 md:space-y-8 md:pt-4">


        {/* Bestseller Cards Section - Render modern Bestseller Cards */}
        {activeTab === "all" && (
          <BestsellerSection
            title={t("customer.bestSellers", "Bestsellers")}
            tiles={homeData.bestsellers}
            loading={loading}
          />
        )}

        {/* Dynamic Home Sections - Render sections created by admin */}
        {homeData.homeSections && homeData.homeSections.length > 0 && (
          <>
            {homeData.homeSections.map((section: any) => {
              const columnCount = Number(section.columns) || 4;
              const sectionTitle = getTranslatedField(section, "title") || section.title;

              if (section.displayType === "products" && section.data && section.data.length > 0) {
                // The admin's column count applies from tablet width up; phones get
                // 2 (3 on wider phones) so a product card has room for its name,
                // delivery tag and price instead of clipping them.
                const gridClass = {
                  2: "grid-cols-2",
                  3: "grid-cols-2 sm:grid-cols-3",
                  4: "grid-cols-2 sm:grid-cols-3 md:grid-cols-4",
                  6: "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6",
                  8: "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8"
                }[columnCount] || "grid-cols-2 sm:grid-cols-3 md:grid-cols-4";

                // Compact cards only where 6+ columns actually show (large screens)
                const isCompact = columnCount >= 6;
                const gapClass = "gap-3 md:gap-4";

                return (
                  <div key={section.id} className="mt-6 mb-6 md:mt-8 md:mb-8">
                    {sectionTitle && (
                      <h2 className="text-lg md:text-2xl font-semibold text-neutral-900 mb-3 md:mb-6 px-4 md:px-6 lg:px-8 tracking-tight capitalize">
                        {sectionTitle}
                      </h2>
                    )}
                    <div className="px-4 md:px-6 lg:px-8">
                      <div className={`grid ${gridClass} ${gapClass}`}>
                        {section.data.map((product: any) => (
                          <ProductCard
                            key={product.id || product._id}
                            product={product}
                            categoryStyle={true}
                            showBadge={true}
                            showPackBadge={false}
                            showStockInfo={false}
                            compact={isCompact}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <CategoryTileSection
                  key={section.id}
                  title={sectionTitle}
                  tiles={section.data || []}
                  columns={columnCount as 2 | 3 | 4 | 6 | 8}
                  showProductCount={false}
                />
              );
            })}
          </>
        )}

        {/* Products of the picked header category, in their own section */}
        {activeTab !== "all" && (
          <section data-products-section className="mx-3 min-[400px]:mx-4 md:mx-6 lg:mx-8 mt-4 mb-6 rounded-2xl bg-white border border-neutral-200 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-neutral-100">
              <div className="min-w-0">
                <h2 className="text-base md:text-xl font-bold text-neutral-900 tracking-tight truncate capitalize">
                  {tabTitle || activeTab.replace(/-/g, " ")}
                </h2>
                <p className="text-[11px] sm:text-xs text-neutral-500">
                  {tabLoading ? t("common.loading", "Loading…") : `${filteredProducts.length} ${filteredProducts.length === 1 ? "product" : "products"}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/categories")}
                className="flex-shrink-0 text-xs sm:text-sm font-semibold text-[#0056FF]"
              >
                {t("common.viewAll", "View All")} ›
              </button>
            </div>
            <div className="p-2.5 sm:p-4">
              {tabLoading && filteredProducts.length === 0 ? (
                <div className="grid grid-cols-2 min-[400px]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 md:gap-4">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4.4] rounded-xl bg-neutral-100 animate-pulse" />
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-semibold text-neutral-700">{t("home.noProductsHere", "No products here yet")}</p>
                  <p className="text-xs text-neutral-500 mt-1">
                    {t("home.noProductsHint", "Nothing from this category delivers to your location right now. Try another category or change the location.")}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 min-[400px]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 md:gap-4">
                  {filteredProducts.map((product: any) => (
                    <ProductCard
                      key={product._id || product.id}
                      product={product}
                      categoryStyle={true}
                      showBadge={true}
                      showPackBadge={false}
                      showStockInfo={true}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === "all" && (
          <>
            {/* Product sections from Admin › Home Page Content (each hides itself when empty) */}
            <div className="!mt-0">
              {pageContent.productSections.map((section: any) => (
                <ProductRail key={section._id} section={section} theme={homeTheme} onViewAll={() => navigate("/categories")} />
              ))}
            </div>

            {/* Shop by Store Section (hidden until there is at least one store) */}
            {(homeData.shops || []).length > 0 && (
            <div className="mb-6 mt-6 md:mb-8 md:mt-8">
              <h2 className="text-lg md:text-2xl font-semibold text-neutral-900 mb-3 md:mb-6 px-4 md:px-6 lg:px-8 tracking-tight">
                {t("home.shopByStore", "Shop by Store")}
              </h2>
              <div className="px-4 md:px-6 lg:px-8">
                <div className="grid grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2 md:gap-4">
                  {(homeData.shops || []).map((tile: any) => {
                    const hasImages =
                      tile.image ||
                      (tile.productImages &&
                        tile.productImages.filter(Boolean).length > 0);
                    const storeName = getTranslatedField(tile, "name") || tile.name;

                    return (
                      <div key={tile.id} className="flex flex-col">
                        <div
                          onClick={() => {
                            const storeSlug =
                              tile.slug || tile.id.replace("-store", "");
                            saveScrollPosition();
                            navigate(`/store/${storeSlug}`);
                          }}
                          className="block bg-white rounded-xl shadow-sm border border-neutral-200 hover:shadow-md transition-shadow cursor-pointer overflow-hidden">
                          {hasImages ? (
                            <img
                              src={
                                tile.image ||
                                (tile.productImages
                                  ? tile.productImages[0]
                                  : "")
                              }
                              alt={storeName}
                              className="w-full aspect-[4/3] object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <div
                              className={`w-full aspect-[4/3] flex items-center justify-center text-3xl text-neutral-300 ${tile.bgColor || "bg-neutral-50"
                                }`}>
                              {storeName.charAt(0)}
                            </div>
                          )}
                        </div>

                        {/* Tile name - outside card */}
                        <div className="mt-1.5 text-center">
                          <span className="text-xs font-semibold text-neutral-900 line-clamp-2 leading-tight">
                            {storeName}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            )}
          </>
        )}
      </div>
      </div>
    </div>
  );
}
