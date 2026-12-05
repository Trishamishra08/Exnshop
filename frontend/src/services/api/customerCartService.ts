import api from './config';

export interface CartItem {
    _id: string;
    product: {
        _id: string;
        productName: string;
        price: number;
        mainImage: string;
        stock: number;
        pack?: string;
    };
    quantity: number;
    variation?: string;
}

export interface Cart {
    _id: string;
    items: CartItem[];
    total: number;
    estimatedDeliveryFee?: number;
    estimatedDistanceKm?: number | null;
    instantDeliveryAvailable?: boolean;
    platformFee?: number;
    freeDeliveryThreshold?: number;
    minimumOrderValue?: number;
    gstRate?: number;
    debug_config?: any;
    backendTotal?: number;
}

export interface CartResponse {
    success: boolean;
    message?: string;
    data: Cart;
}

export type CommerceChannel = 'Quick' | 'ECommerce';

export interface CartLocationParams {
    latitude?: number;
    longitude?: number;
    deliveryOption?: string;
    channel?: CommerceChannel;
}

/**
 * Get current user's cart
 */
export const getCart = async (params?: CartLocationParams): Promise<CartResponse> => {
    const response = await api.get<CartResponse>('/customer/cart', { params });
    return response.data;
};

export interface MergedCartResponse {
    success: boolean;
    message?: string;
    data: {
        quick: Cart;
        ecommerce: Cart;
        combinedTotal: number;
    };
}

/**
 * Get both channel carts together (Quick + E-commerce), for the unified
 * cart/checkout experience where a customer can shop both at once.
 */
export const getMergedCart = async (
    params?: Omit<CartLocationParams, 'channel'>
): Promise<MergedCartResponse> => {
    const response = await api.get<MergedCartResponse>('/customer/cart/merged', { params });
    return response.data;
};

/**
 * Add item to cart
 */
/** `replaceCart` empties the cart first — used after the customer agrees to switch to another shop. */
export const addToCart = async (productId: string, quantity: number = 1, variation?: string, latitude?: number, longitude?: number, deliveryOption?: string, channel?: CommerceChannel, replaceCart?: boolean): Promise<CartResponse> => {
    const params: any = {};
    if (latitude !== undefined && longitude !== undefined) {
        params.latitude = latitude;
        params.longitude = longitude;
    }
    if (deliveryOption) {
        params.deliveryOption = deliveryOption;
    }
    const response = await api.post<CartResponse>('/customer/cart/add', {
        productId,
        quantity,
        variation,
        deliveryOption,
        channel,
        ...(replaceCart ? { replaceCart: true } : {})
    }, { params });
    return response.data;
};

/**
 * Update cart item quantity
 */
export const updateCartItem = async (itemId: string, quantity: number, latitude?: number, longitude?: number, deliveryOption?: string, channel?: CommerceChannel): Promise<CartResponse> => {
    const params: any = {};
    if (latitude !== undefined && longitude !== undefined) {
        params.latitude = latitude;
        params.longitude = longitude;
    }
    if (deliveryOption) {
        params.deliveryOption = deliveryOption;
    }
    const response = await api.put<CartResponse>(`/customer/cart/item/${itemId}`, { quantity, deliveryOption, channel }, { params });
    return response.data;
};

/**
 * Remove item from cart
 */
export const removeFromCart = async (itemId: string, latitude?: number, longitude?: number, deliveryOption?: string, channel?: CommerceChannel): Promise<CartResponse> => {
    const params: any = {};
    if (latitude !== undefined && longitude !== undefined) {
        params.latitude = latitude;
        params.longitude = longitude;
    }
    if (deliveryOption) {
        params.deliveryOption = deliveryOption;
    }
    if (channel) {
        params.channel = channel;
    }
    const response = await api.delete<CartResponse>(`/customer/cart/item/${itemId}`, { params });
    return response.data;
};

/**
 * Clear cart
 */
export const clearCart = async (channel?: CommerceChannel): Promise<CartResponse> => {
    const response = await api.delete<CartResponse>('/customer/cart', { params: channel ? { channel } : undefined });
    return response.data;
};
