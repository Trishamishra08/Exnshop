import api from './config';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface Order {
  id: string;
  orderId: string;
  deliveryDate: string;
  orderDate: string;
  status: string;
  amount: number;
  customerName?: string;
  customerPhone?: string;
  deliveryBoyName?: string;
  deliveryBoyPhone?: string;
  paymentMethod?: string;
  /** Live payment state from the order (shown through the shared payment badge). */
  paymentStatus?: string;
  onlineAmountPaid?: number;
  walletAmountUsed?: number;
  channel?: 'Quick' | 'ECommerce';
  /** E-commerce orders only: India dates (YYYY-MM-DD) from the seller's handling settings. */
  shipByDate?: string;
  deliverByDate?: string;
  shipState?: 'late' | 'today' | 'tomorrow' | 'ok' | null;
}

export interface OrderItem {
  srNo: string;
  product: string;
  image?: string;
  sku?: string;
  soldBy: string;
  unit: string;
  price: number;
  tax: number;
  taxPercent: number;
  /** GST snapshot (shown on the E-commerce order screen). */
  gst?: number;
  gstPercent?: number;
  qty: number;
  subtotal: number;
}

export interface DeliveryAddress {
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude?: number;
  longitude?: number;
}

export interface OrderDetail {
  id: string;
  orderNumber?: string;
  /** Quick = rider/seller delivers; ECommerce = shipped by courier. */
  channel?: 'Quick' | 'ECommerce';
  shippingMethod?: 'Self' | 'Company';
  exchangeInfo?: { note: string; payer: 'Customer' | 'Seller'; deliveryCharge: number; collectOldItem: boolean; originalOrderNumber?: string } | null;
  shipDates?: { shipByDate: string; deliverByDate: string; shipState: 'late' | 'today' | 'tomorrow' | 'ok' | null } | null;
  shipment?: {
    awbCode: string;
    courierName: string;
    /** Surface / Air: the courier service Exnshop booked on Shiprocket. */
    courierMode?: 'Surface' | 'Air' | '';
    /** What Shiprocket charged for this parcel, once the courier is booked. */
    courierCharge?: number | null;
    trackingUrl: string;
    status: string;
    provider?: 'Shiprocket' | 'Self';
  } | null;
  deliveryPreference?: 'Self' | 'Admin';
  invoiceNumber: string;
  orderDate: string;
  deliveryDate: string;
  timeSlot: string;
  status: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryBoyName: string;
  deliveryBoyPhone: string;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  grandTotal: number;
  paymentMethod: string;
  paymentStatus: string;
  /** COD only: "Seller" when this seller delivers/ships it and takes the cash, "Admin" otherwise. */
  codSettledBy?: 'Seller' | 'Admin' | null;
  /** True when this seller can mark the COD cash as received (Paid) or not yet (Pending). */
  canUpdatePaymentStatus?: boolean;
  deliveryAddress: DeliveryAddress;
  deliveryOption?: 'Instant' | 'Standard';
}

export interface AvailableDeliveryPartner {
  _id: string;
  name: string;
  mobile: string;
  email?: string;
  vehicleNumber?: string;
  vehicleType?: string;
  profileImage?: string;
  isOnline: boolean;
  available: string;
  status: string;
  distanceKm?: number | null;
  isBusy?: boolean;
  activeOrdersCount?: number;
}

export interface UpdateOrderStatusData {
  status: 'Accepted' | 'Processed' | 'Shipped' | 'On the way' | 'Delivered' | 'Cancelled' | 'Rejected';
  deliveryPreference?: 'Self' | 'Admin';
  deliveryBoyId?: string;
}

export interface GetOrdersParams {
  dateFrom?: string;
  dateTo?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  /** Only Quick or only E-commerce orders; omitted = both. */
  channel?: 'Quick' | 'ECommerce';
  /** Only parcels that still need shipping: due today, due tomorrow, or already late. */
  shipFilter?: 'today' | 'tomorrow' | 'late';
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

/**
 * Get orders with filters
 */
export const getOrders = async (params?: GetOrdersParams): Promise<ApiResponse<Order[]>> => {
  const response = await api.get<ApiResponse<Order[]>>('/orders', { params });
  return response.data;
};

/**
 * Get pending order alerts that require seller action (persists across refresh).
 */
export const getPendingOrderAlerts = async (): Promise<ApiResponse<any[]>> => {
  const response = await api.get('/orders/pending-alerts');
  return response.data;
};

/**
 * Get order by ID
 */
export const getOrderById = async (id: string): Promise<ApiResponse<OrderDetail>> => {
  const response = await api.get<ApiResponse<OrderDetail>>(`/orders/${id}`);
  return response.data;
};

/**
 * Update order status
 */
export const updateOrderStatus = async (id: string, data: UpdateOrderStatusData): Promise<ApiResponse<{ id: string; status: string }>> => {
  const response = await api.patch<ApiResponse<{ id: string; status: string }>>(`/orders/${id}/status`, data);
  return response.data;
};

/**
 * COD the seller collected themselves (self delivery / self shipping): mark the cash as
 * received ("Paid") or not received yet ("Pending").
 */
export const updateCodPaymentStatus = async (id: string, paymentStatus: 'Paid' | 'Pending'): Promise<ApiResponse<{ paymentStatus: string }>> => {
  const response = await api.patch<ApiResponse<{ paymentStatus: string }>>(`/orders/${id}/payment-status`, { paymentStatus });
  return response.data;
};

/**
 * Get available delivery partners for an order (Seller Assignment)
 */
export const getAvailableDeliveryPartners = async (orderId: string): Promise<ApiResponse<AvailableDeliveryPartner[]>> => {
  const response = await api.get<ApiResponse<AvailableDeliveryPartner[]>>(`/orders/${orderId}/available-delivery-partners`);
  return response.data;
};

/**
 * Assign delivery partner to order by Seller (Manual Assignment)
 */
/** Ring the nearby live delivery partners again (nobody accepted, or a partner cancelled). */
export const ringDeliveryAgain = async (orderId: string): Promise<ApiResponse<any>> => {
  const response = await api.post<ApiResponse<any>>(`/orders/${orderId}/ring-delivery-again`);
  return response.data;
};

export const assignDeliveryBoySeller = async (orderId: string, deliveryBoyId: string): Promise<ApiResponse<any>> => {
  const response = await api.patch<ApiResponse<any>>(`/orders/${orderId}/assign-delivery`, { deliveryBoyId });
  return response.data;
};

/**
 * COD breakdown for seller (admin share to pay, your earning, Self Assign note)
 */
export interface SellerCODBreakdown {
  orderId: string;
  orderNumber: string;
  adminProductCommission: number;
  platformFee: number;
  totalDeliveryCharge: number;
  deliveryBoyCommission: number;
  isSelfAssign?: boolean;
  totalAdminEarning: number;
  yourEarning: number;
  note?: string;
}

export const getOrderCODBreakdown = async (id: string): Promise<ApiResponse<SellerCODBreakdown>> => {
  const response = await api.get<ApiResponse<SellerCODBreakdown>>(`/orders/${id}/cod-breakdown`);
  return response.data;
};

/** Earning breakdown for any order (COD or Online): your earning, admin commission, delivery (Self = you get delivery) */
export interface SellerEarningBreakdown {
  orderId: string;
  orderNumber: string;
  adminProductCommission: number;
  platformFee: number;
  totalDeliveryCharge: number;
  deliveryBoyCommission: number;
  isSelfAssign?: boolean;
  totalAdminEarning: number;
  yourEarning: number;
  note?: string;
  /** E-commerce orders: item price − commission − courier charge. */
  ecommerce?: boolean;
  shippingMethod?: 'Self' | 'Company';
  itemTotal?: number;
  commission?: number;
  courierCharge?: number;
  /** True until the courier is booked: the figure is Shiprocket's current price (or the rate card if Shiprocket gave none). */
  courierEstimated?: boolean;
  courierName?: string;
  courierMode?: 'Surface' | 'Air' | '';
  /** The order is cancelled: no earning and no courier charge. */
  cancelled?: boolean;
}

export const getOrderEarningBreakdown = async (id: string): Promise<ApiResponse<SellerEarningBreakdown>> => {
  const response = await api.get<ApiResponse<SellerEarningBreakdown>>(`/orders/${id}/earning-breakdown`);
  return response.data;
};

/** Settlement page: list of seller's orders with breakdown */
export interface SettlementOrderItem {
  order: {
    _id: string;
    orderNumber: string;
    orderDate: string;
    paymentMethod: string;
    total: number;
    shipping?: number;
    deliveryPreference?: string;
    status: string;
  };
  codBreakdown: SellerCODBreakdown | null;
}

export const getSettlementOrders = async (params?: {
  page?: number;
  limit?: number;
  paymentMethod?: string;
  settlementStatus?: 'pending' | 'settled' | 'all';
}): Promise<
  ApiResponse<{
    orders: SettlementOrderItem[];
    total: number;
    page: number;
    limit: number;
    pages: number;
  }>
> => {
  const response = await api.get("/orders/settlement", { params });
  return response.data;
};

// Note: sellers cannot mark COD orders as paid to admin — that reconciliation is
// admin/delivery-agent driven only (see admin cash collection flow). This page is
// read-only status for sellers.
