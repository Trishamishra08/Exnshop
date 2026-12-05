import api from "../config";

import { ApiResponse } from "./types";

export interface OrderItem {
  _id: string;
  order: string;
  product: string | { productName: string; mainImage?: string };
  seller: string | { sellerName: string; storeName: string };
  productName: string;
  productImage?: string;
  sku?: string;
  unitPrice: number;
  quantity: number;
  total: number;
  variation?: string;
  status: "Pending" | "Shipped" | "Delivered" | "Cancelled" | "Returned";
}

export interface DeliveryAddress {
  address: string;
  city: string;
  state?: string;
  pincode: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
}

export interface Order {
  _id: string;
  orderNumber: string;
  orderDate: string;
  customer: string | { name: string; email: string; phone: string };
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: DeliveryAddress;
  items: string[] | OrderItem[];
  subtotal: number;
  tax: number;
  shipping: number;
  discount: number;
  couponCode?: string;
  total: number;
  paymentMethod: string;
  paymentStatus: "Pending" | "Paid" | "Failed" | "Refunded";
  paymentId?: string;
  codPaidToAdminAt?: string | null;
  status:
  | "Received"
  | "Accepted"
  | "Pending"
  | "Processed"
  | "Shipped"
  | "Picked up"
  | "On the way"
  | "Out for Delivery"
  | "Delivered"
  | "Cancelled"
  | "Rejected"
  | "Returned"
  | "RTO";
  rtoDetails?: {
    markedAt: string;
    markedByRole: "Delivery" | "Admin";
    reasonCode: string;
    reason?: string;
    courierName?: string;
    reverseShippingCost: number;
    resolutionStatus: "Pending" | "InTransitBackToSeller" | "ReceivedBySeller" | "Lost" | "Disposed";
    resolvedAt?: string;
  };
  deliveryOption?: "Instant" | "Standard";
  deliveryPreference?: "Self" | "Admin";
  deliveryBoy?:
  | string
  | { _id: string; name: string; mobile: string; email?: string };
  deliveryBoyStatus?:
  | "Assigned"
  | "Picked Up"
  | "In Transit"
  | "Delivered"
  | "Failed";
  assignedAt?: string;
  trackingNumber?: string;
  estimatedDeliveryDate?: string;
  deliveredAt?: string;
  adminNotes?: string;
  customerNotes?: string;
  cancellationReason?: string;
  cancelledAt?: string;
  cancelledBy?: string | { firstName: string; lastName: string };
  channel?: "Quick" | "ECommerce";
  shiprocket?: {
    orderId?: string;
    shipmentId?: string;
    awbCode?: string;
    courierName?: string;
    trackingUrl?: string;
    status?: string;
    pickupScheduledAt?: string;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface GetOrdersParams {
  page?: number;
  limit?: number;
  status?: string;
  paymentStatus?: string;
  seller?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  channel?: "Quick" | "ECommerce";
}

export interface UpdateOrderStatusData {
  status: string;
  adminNotes?: string;
}

export interface AssignDeliveryBoyData {
  deliveryBoyId: string;
}

export interface ReturnRequest {
  _id: string;
  order: string | Order;
  orderItem: string | OrderItem;
  customer: string | { name: string; email: string; phone: string };
  reason: string;
  description?: string;
  status: "Pending" | "Approved" | "Rejected" | "Processing" | "Completed";
  quantity: number;
  images?: string[];
  processedBy?: string;
  processedAt?: string;
  rejectionReason?: string;
  pickupScheduled?: string;
  pickupCompleted?: string;
  refundAmount?: number;
  refundId?: string;
}

export interface ProcessReturnRequestData {
  status: "Approved" | "Rejected" | "Processing" | "Completed";
  rejectionReason?: string;
  refundAmount?: number;
}

export interface ExportOrdersParams {
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  channel?: "Quick" | "ECommerce";
}

/**
 * Get all orders
 */
export const getAllOrders = async (
  params?: GetOrdersParams,
): Promise<ApiResponse<Order[]>> => {
  const response = await api.get<ApiResponse<Order[]>>("/admin/orders", {
    params,
  });
  return response.data;
};

/**
 * Get orders by status
 */
export const getOrdersByStatus = async (
  status: string,
  params?: { page?: number; limit?: number; channel?: "Quick" | "ECommerce" },
): Promise<ApiResponse<Order[]>> => {
  const response = await api.get<ApiResponse<Order[]>>(
    `/admin/orders/status/${status}`,
    { params },
  );
  return response.data;
};

/**
 * Get order by ID
 */
export const getOrderById = async (id: string): Promise<ApiResponse<Order>> => {
  const response = await api.get<ApiResponse<Order>>(`/admin/orders/${id}`);
  return response.data;
};

/**
 * COD order breakdown (admin earning, seller earnings, delivery boy / Self Assign)
 */
export interface CODBreakdown {
  orderId: string;
  orderNumber: string;
  productCost: number;
  adminProductCommission: number;
  sellerEarningsList: { sellerId: string; amount: number }[];
  platformFee: number;
  totalDeliveryCharge: number;
  deliveryBoyCommission: number;
  adminDeliveryCommission: number;
  totalAdminEarning: number;
  totalOrderAmount: number;
  amountDeliveryBoyOwesAdmin: number;
  isSelfAssign?: boolean;
  note?: string;
}

export const getOrderCODBreakdown = async (
  id: string,
): Promise<ApiResponse<CODBreakdown>> => {
  const response = await api.get<ApiResponse<CODBreakdown>>(
    `/admin/orders/${id}/cod-breakdown`,
  );
  return response.data;
};

/** Earning breakdown for any order (COD or Online): admin, sellers, delivery split */
export interface EarningBreakdown {
  orderId: string;
  orderNumber: string;
  productCost: number;
  adminProductCommission: number;
  sellerEarningsList: { sellerId: string; amount: number; sellerName?: string }[];
  platformFee: number;
  totalDeliveryCharge: number;
  deliveryBoyCommission: number;
  adminDeliveryCommission: number;
  totalAdminEarning: number;
  totalOrderAmount: number;
  amountDeliveryBoyOwesAdmin: number;
  isSelfAssign?: boolean;
  deliveryBoyId?: string;
  deliveryDistanceKm?: number;
  note?: string;
}

export const getOrderEarningBreakdown = async (
  id: string,
): Promise<ApiResponse<EarningBreakdown>> => {
  const response = await api.get<ApiResponse<EarningBreakdown>>(
    `/admin/orders/${id}/earning-breakdown`,
  );
  return response.data;
};

/** Settlement page: list of orders with breakdown */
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
    deliveryBoy?: { name: string; mobile: string };
  };
  codBreakdown: CODBreakdown | null;
}

export const getSettlementOrders = async (params?: {
  page?: number;
  limit?: number;
  paymentMethod?: string;
  channel?: "Quick" | "ECommerce";
}): Promise<
  ApiResponse<{
    orders: SettlementOrderItem[];
    total: number;
    page: number;
    limit: number;
    pages: number;
  }>
> => {
  const response = await api.get("/admin/settlement", { params });
  return response.data;
};

/**
 * Mark COD as received from seller/delivery (order will leave seller settlement pending list)
 */
export const markOrderCODPaid = async (
  id: string,
): Promise<ApiResponse<{ orderId: string; codPaidToAdminAt: string; paymentStatus?: string }>> => {
  const response = await api.patch(
    `/admin/orders/${id}/mark-cod-paid`,
  );
  return response.data;
};

/**
 * Update order status
 */
export const updateOrderStatus = async (
  id: string,
  data: UpdateOrderStatusData,
): Promise<ApiResponse<Order>> => {
  const response = await api.patch<ApiResponse<Order>>(
    `/admin/orders/${id}/status`,
    data,
  );
  return response.data;
};

/**
 * Assign delivery boy to order
 */
export const assignDeliveryBoy = async (
  id: string,
  data: AssignDeliveryBoyData,
): Promise<ApiResponse<Order>> => {
  const response = await api.patch<ApiResponse<Order>>(
    `/admin/orders/${id}/assign-delivery`,
    data,
  );
  return response.data;
};

/**
 * Process return request
 */
export const processReturnRequest = async (
  id: string,
  data: ProcessReturnRequestData,
): Promise<ApiResponse<ReturnRequest>> => {
  const response = await api.patch<ApiResponse<ReturnRequest>>(
    `/admin/returns/${id}/process`,
    data,
  );
  return response.data;
};

/**
 * Export orders to CSV
 */
export const exportOrders = async (
  params?: ExportOrdersParams,
): Promise<Blob> => {
  const response = await api.get("/admin/orders/export/csv", {
    params,
    responseType: "blob",
  });
  return response.data;
};

export interface GetShipmentsParams {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
}

export interface UpdateShipmentData {
  courierName?: string;
  awbCode?: string;
  trackingUrl?: string;
  orderStatus?: "Processed" | "Shipped" | "Out for Delivery" | "Delivered" | "Cancelled";
}

/**
 * List E-Commerce channel orders for manual shipment management
 * (until Shiprocket is connected and automates this)
 */
export const getShipmentOrders = async (
  params?: GetShipmentsParams,
): Promise<ApiResponse<Order[]>> => {
  const response = await api.get<ApiResponse<Order[]>>("/admin/shipments", {
    params,
  });
  return response.data;
};

/**
 * Manually update shipment details (courier, AWB, tracking URL) and/or status
 */
export const updateShipment = async (
  id: string,
  data: UpdateShipmentData,
): Promise<ApiResponse<Order>> => {
  const response = await api.patch<ApiResponse<Order>>(
    `/admin/shipments/${id}`,
    data,
  );
  return response.data;
};

export interface MarkOrderRtoData {
  reasonCode: string;
  reason?: string;
  reverseShippingCost?: number;
}

/**
 * Mark an E-Commerce (courier-shipped) order as RTO (Return To Origin) —
 * the customer refused the parcel or was unreachable. Restores inventory
 * and debits the seller for the reverse-shipping cost.
 */
export const markOrderRto = async (
  id: string,
  data: MarkOrderRtoData,
): Promise<ApiResponse<{ order: Order }>> => {
  const response = await api.post<ApiResponse<{ order: Order }>>(
    `/admin/orders/${id}/mark-rto`,
    data,
  );
  return response.data;
};
