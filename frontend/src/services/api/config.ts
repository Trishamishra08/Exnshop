import axios, { AxiosInstance, InternalAxiosRequestConfig } from "axios";

/**
 * Resolve API base URL.
 * On the live Exnshop domain, never use localhost even if the build
 * accidentally baked in local Vite env (common Hostinger misconfig).
 */
const resolveApiBaseUrl = (): string => {
  const fromEnv =
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    "";

  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    // exnshop.io and exnshop.in share the same backend (api.exnshop.in)
    // Both domains always use the same API so data is consistent
    if (host === "exnshop.io" || host === "www.exnshop.io") {
      return "https://exnshop.io/api/v1";
    }
    if (host === "exnshop.in" || host === "www.exnshop.in") {
      return "https://api.exnshop.in/api/v1";
    }
  }

  return fromEnv || "http://localhost:5000/api/v1";
};

const API_BASE_URL = resolveApiBaseUrl();

export type UserPanel = 'admin' | 'seller' | 'delivery' | 'customer';

// Socket.io base URL - extract from API_BASE_URL by removing /api/v1
// Socket connections need the base server URL without the API path
export const getSocketBaseURL = (): string => {
  const rawUrl =
    import.meta.env.VITE_SOCKET_URL ||
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    "";

  let socketUrl = rawUrl.replace(/\/api\/v\d+\/?$|\/api\/?$/, "");

  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "exnshop.io" || host === "www.exnshop.io") {
      return "https://exnshop.io";
    }
    if (host === "exnshop.in" || host === "www.exnshop.in") {
      return "https://api.exnshop.in";
    }
  }

  return socketUrl || "http://localhost:5000";
};

/**
 * Determine active panel context from explicit parameter, userType, or URL
 */
export const getPanelFromContext = (hint?: string, url?: string): UserPanel => {
  if (hint) {
    const norm = hint.toLowerCase();
    if (norm === 'admin') return 'admin';
    if (norm === 'seller') return 'seller';
    if (norm === 'delivery') return 'delivery';
    if (norm === 'customer') return 'customer';
  }

  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';

  // 1. Current browser path has highest precedence when navigating panel-specific sub-routes
  // This ensures all requests originating from within /admin/* use the admin token, /seller/* use seller token, etc.
  if (currentPath.startsWith('/admin') || currentPath.includes('/admin/')) return 'admin';
  if (currentPath.startsWith('/seller') || currentPath.includes('/seller/')) return 'seller';
  if (currentPath.startsWith('/delivery') || currentPath.includes('/delivery/')) return 'delivery';

  const requestUrl = url || '';

  // 2. Check explicit API request URL prefix (for background requests, auth requests, or specific endpoints)
  if (requestUrl.startsWith('/customer') || requestUrl.includes('/customer/')) return 'customer';
  if (
    requestUrl.startsWith('/admin') ||
    requestUrl.includes('/admin/') ||
    requestUrl.startsWith('/sellers') ||
    requestUrl.includes('/sellers/')
  ) {
    return 'admin';
  }
  if (requestUrl.startsWith('/delivery') || requestUrl.includes('/delivery/')) return 'delivery';
  if (requestUrl.startsWith('/seller/') || requestUrl === '/seller') return 'seller';

  return 'customer';
};

// Create axios instance
const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor - Add role-safe token to requests
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // 1. Skip if authorization header already explicitly attached
    if (config.headers?.Authorization) {
      return config;
    }

    // 2. Determine target panel from request URL or browser location
    const panel = getPanelFromContext(undefined, config.url);
    const token = getAuthToken(panel);

    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    if (import.meta.env.DEV) {
      console.log(`[AUTH DEBUG] Panel: ${panel} | Request: ${config.method?.toUpperCase()} ${config.url} | Token Present: ${!!token}`);
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor - Handle authentication errors cleanly
api.interceptors.response.use(
  (response) => {
    return response;
  },
  (error: any) => {
    // Only handle 401 (Unauthorized) for auto-logout
    // 403 (Forbidden) means user is authenticated but doesn't have permission - DO NOT LOGOUT
    if (error.response?.status === 401) {
      const isAuthEndpoint = error.config?.url?.includes("/auth/");

      // Previously this only redirected when a token HAD been attached and was
      // rejected (expired/invalid). That left a real gap: if a request went out
      // with NO token at all (e.g. a stale/mismatched panel read, a race on
      // first load, or any other reason auth state wasn't what the UI assumed),
      // the error silently rejected with no redirect — whatever component made
      // the call was left showing the raw backend message ("No token
      // provided...") instead of being bounced to the right login screen. Now
      // ANY 401 on a protected (non-auth) endpoint redirects, whether or not a
      // token was sent, since either way the user needs to log in again.
      if (!isAuthEndpoint) {
        const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';

        // Skip redirect if already on public auth pages (login/signup)
        if (currentPath.includes("/login") || currentPath.includes("/signup")) {
          return Promise.reject(error);
        }

        const apiUrl = error.config?.url || "";
        const panel = getPanelFromContext(undefined, apiUrl || currentPath);

        let redirectPath = "/login";
        if (panel === 'admin') redirectPath = "/admin/login";
        else if (panel === 'seller') redirectPath = "/seller/login";
        else if (panel === 'delivery') redirectPath = "/delivery/login";

        // Remove ONLY the specific panel's token
        removeAuthToken(panel);
        window.location.href = redirectPath;
      }
    }

    return Promise.reject(error);
  }
);

// Role-Safe Token Management Helpers
export const setAuthToken = (token: string, userType?: string, userData?: any) => {
  const panel = getPanelFromContext(userType);
  const tokenKey = `${panel}_authToken`;
  const userKey = `${panel}_userData`;

  localStorage.setItem(tokenKey, token);

  if (userData) {
    localStorage.setItem(userKey, typeof userData === 'string' ? userData : JSON.stringify(userData));
  }

  // Purge obsolete shared legacy keys to prevent cross-panel ambiguity
  localStorage.removeItem("authToken");
  localStorage.removeItem("userData");
};

export const getAuthToken = (panel?: UserPanel | string): string | null => {
  const activePanel = getPanelFromContext(typeof panel === 'string' ? panel : undefined);
  const panelKey = `${activePanel}_authToken`;

  const panelToken = localStorage.getItem(panelKey);
  if (panelToken) return panelToken;

  // Fallback: if customer panel and no panel-specific token, check legacy 'authToken' key
  // This handles users who logged in before the panel-isolation system was introduced
  if (activePanel === 'customer') {
    const legacyToken = localStorage.getItem('authToken');
    if (legacyToken) {
      // Migrate legacy token to panel-specific key for future requests
      localStorage.setItem(panelKey, legacyToken);
      return legacyToken;
    }
  }

  return null;
};

export const getStoredUserData = (panel?: UserPanel | string): any => {
  const activePanel = getPanelFromContext(typeof panel === 'string' ? panel : undefined);
  const userKey = `${activePanel}_userData`;

  const stored = localStorage.getItem(userKey);
  if (!stored) return null;

  try {
    return JSON.parse(stored);
  } catch (e) {
    return null;
  }
};

export const removeAuthToken = (panel?: UserPanel | string) => {
  const activePanel = getPanelFromContext(typeof panel === 'string' ? panel : undefined);
  const tokenKey = `${activePanel}_authToken`;
  const userKey = `${activePanel}_userData`;

  localStorage.removeItem(tokenKey);
  localStorage.removeItem(userKey);

  // Purge obsolete shared legacy keys
  localStorage.removeItem("authToken");
  localStorage.removeItem("userData");
};

export default api;

