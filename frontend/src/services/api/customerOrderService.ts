import api from './config';

export interface OrderItem {
    product: {
        id: string;
        name: string;
        image: string;
        price: number;
    };
    quantity: number;
    total: number;
}

export interface CreateOrderData {
    items: {
        product: {
            id: string;
            name?: string;
        };
        quantity: number;
        variant?: string;
    }[];
    address: {
        addressLine?: string;
        city: string;
        state?: string;
        pincode: string;
        latitude: number;
        longitude: number;
        [key: string]: any;
    };
    paymentMethod: string;
    fees?: {
        deliveryFee: number;
        platformFee: number;
    };
    deliveryOption?: 'Instant' | 'Standard';
    channel?: 'Quick' | 'ECommerce';
}

export interface OrderResponse {
    success: boolean;
    message?: string;
    data: any;
}

export interface MyOrdersParams {
    page?: number;
    limit?: number;
    status?: string;
}

/**
 * Create a new order
 */
export const createOrder = async (data: CreateOrderData): Promise<OrderResponse> => {
    const response = await api.post<OrderResponse>('/customer/orders', data);
    return response.data;
};

/**
 * Get my orders
 */
export const getMyOrders = async (params?: MyOrdersParams): Promise<any> => {
    const response = await api.get('/customer/orders', { params });
    return response.data;
};

/**
 * Get order by ID
 */
export const getOrderById = async (id: string): Promise<any> => {
    const response = await api.get(`/customer/orders/${id}`);
    return response.data;
};

/**
 * Get seller locations for an order
 */
export const getSellerLocationsForOrder = async (id: string): Promise<any> => {
    const response = await api.get(`/customer/orders/${id}/seller-locations`);
    return response.data;
};

/**
 * Refresh delivery OTP for an order
 */
export const refreshDeliveryOtp = async (id: string): Promise<OrderResponse> => {
    const response = await api.post<OrderResponse>(`/customer/orders/${id}/refresh-otp`);
    return response.data;
};

/**
 * Cancel an order
 */
export const cancelOrder = async (id: string, reason: string): Promise<OrderResponse> => {
    const response = await api.post<OrderResponse>(`/customer/orders/${id}/cancel`, { reason });
    return response.data;
};

/**
 * Update order notes (instructions/special requests)
 */
export const updateOrderNotes = async (id: string, data: { deliveryInstructions?: string; specialRequests?: string }): Promise<OrderResponse> => {
    const response = await api.patch<OrderResponse>(`/customer/orders/${id}/notes`, data);
    return response.data;
};

/**
 * Submit Item-Specific Return or Exchange Request
 */
export const requestCustomerReturn = async (
    orderId: string,
    data: { orderItemId: string; reason: string; description?: string; quantity?: number; requestType?: 'RETURN' | 'EXCHANGE'; images?: string[]; videos?: string[]; condition?: 'Unused' | 'Defective' | 'Used'; requestedVariationId?: string; codRefundTo?: 'WALLET' | 'BANK' }
): Promise<OrderResponse> => {
    const response = await api.post<OrderResponse>(`/customer/orders/${orderId}/return`, data);
    return response.data;
};

export interface ExchangeOptions {
    current: string | null;
    canChooseVariant: boolean;
    options: { id: string; label: string; stock: number }[];
    shipping?: { payer: 'Customer' | 'Seller'; amount: number };
}

export const getExchangeOptions = async (orderId: string, itemId: string, reason?: string): Promise<ExchangeOptions> => {
    const response = await api.get<{ success: boolean; data: ExchangeOptions }>(`/customer/orders/${orderId}/items/${itemId}/exchange-options`, { params: { reason } });
    return response.data.data;
};

/** Photos for a return/exchange request; returns their https links. */
export const uploadReturnImages = async (files: File[]): Promise<string[]> => {
    const form = new FormData();
    files.forEach((f) => form.append('images', f));
    const response = await api.post<{ success: boolean; data: { secureUrl: string }[] }>('/upload/return-images', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data.data.map((r) => r.secureUrl);
};

/** Videos for a return/exchange request (e.g. open-box proof); returns their https links. */
export const uploadReturnVideos = async (files: File[]): Promise<string[]> => {
    const form = new FormData();
    files.forEach((f) => form.append('videos', f));
    const response = await api.post<{ success: boolean; data: { secureUrl: string }[] }>('/upload/return-videos', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 5 * 60 * 1000, // videos are large
    });
    return response.data.data.map((r) => r.secureUrl);
};

/** After a replacement turned out to be out of stock: ask for a refund, or keep waiting. */
export const chooseExchangeOutcome = async (returnId: string, choice: 'refund' | 'wait'): Promise<{ success: boolean; message: string }> => {
    const response = await api.post<{ success: boolean; message: string }>(`/customer/returns/${returnId}/exchange-choice`, { choice });
    return response.data;
};
