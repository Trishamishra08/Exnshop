import api from "./config";
import { apiCache } from "../../utils/apiCache";

export interface HomeContentResponse {
  success: boolean;
  data: {
    categories: any[];
    shops: any[];
    trending: any[];
    cookingIdeas: any[];
    promoCards?: any[];
    promoStrip?: any; // PromoStrip data from backend
    lowestPrices?: any[];
    homeSections?: any[];
    bestsellers?: any[];
    /** Admin › Home Page Content for the requested mode (banners, trust strip, offer cards, section titles) */
    pageContent?: any;
  };
}

/**
 * Get home page content with caching
 * @param headerCategorySlug - Optional header category slug to filter categories (e.g., 'winter', 'wedding')
 * @param useCache - Whether to use cache (default: true)
 * @param cacheTTL - Cache TTL in milliseconds (default: 5 minutes)
 */
export const getHomeContent = async (
  headerCategorySlug?: string,
  latitude?: number,
  longitude?: number,
  useCache: boolean = true,
  cacheTTL: number = 5 * 60 * 1000, // 5 minutes
  skipLoader: boolean = false,
  mode: 'Quick' | 'ECommerce' = 'Quick'
): Promise<HomeContentResponse> => {
  const modeParam = mode === 'ECommerce' ? 'ecommerce' : 'quick';
  const cacheKey = `home-content-${headerCategorySlug || 'all'}-${latitude || 0}-${longitude || 0}-${modeParam}`;

  const fetchFn = async () => {
    const params: any = headerCategorySlug ? { headerCategorySlug } : {};
    if (latitude !== undefined && longitude !== undefined) {
      params.latitude = latitude;
      params.longitude = longitude;
    }
    params.mode = modeParam;
    const response = await api.get<HomeContentResponse>("/customer/home", {
      params,
      skipLoader
    } as any);
    return response.data;
  };

  if (useCache) {
    return apiCache.getOrFetch(cacheKey, fetchFn, cacheTTL);
  }

  return fetchFn();
};

/**
 * Get products for a specific "shop" (e.g. Spiritual Store)
 */
export const getStoreProducts = async (
  storeId: string,
  latitude?: number,
  longitude?: number,
  mode: 'Quick' | 'ECommerce' = 'Quick'
): Promise<any> => {
  const params: any = { mode: mode === 'ECommerce' ? 'ecommerce' : 'quick' };
  if (latitude !== undefined && longitude !== undefined) {
    params.latitude = latitude;
    params.longitude = longitude;
  }
  const response = await api.get(`/customer/home/store/${storeId}`, { params });
  return response.data;
};
/**
 * Check if service is available at the given location
 */
export const checkServiceability = async (
  latitude: number,
  longitude: number
): Promise<{ success: boolean; isServiceAvailable: boolean }> => {
  const response = await api.get<{ success: boolean; isServiceAvailable: boolean }>(
    "/customer/home/serviceability",
    {
      params: { latitude, longitude }
    }
  );
  return response.data;
};
