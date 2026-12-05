import api from "../config";


import { ApiResponse } from "./types";

export interface User {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  registrationDate: string;
  status: "Active" | "Inactive";
  refCode?: string;
  walletAmount: number;
  totalOrders: number;
  totalSpent: number;
  lastLogin?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MiscReturnRequest {
  _id: string;
  requestType?: "RETURN" | "EXCHANGE";
  exchangeState?: "OutOfStock" | "QCFailed" | "RefundInitiated";
  doorstepSwap?: boolean;
  exchangeShipping?: { amount: number; payer: "Customer" | "Seller" };
  requestedVariation?: { id: string; label: string };
  condition?: string;
  photos?: string[];
  videos?: string[];
  description?: string;
  /** Photos / videos the seller recorded of the item when it reached them. */
  sellerProof?: { images: string[]; videos: string[]; at?: string };
  /** A defective / wrong item the seller reported after receiving it. */
  sellerIssue?: { note: string; images: string[]; videos: string[]; at?: string; status: 'Open' | 'Resolved' };
  qc?: { result: "Passed" | "Failed"; note?: string };
  flags?: string[];
  orderId: string;
  orderItemId: string;
  userId: string;
  userName: string;
  sellerId: string;
  sellerName: string;
  productId: string;
  productName: string;
  variant?: string;
  price: number;
  discountedPrice?: number;
  quantity: number;
  total: number;
  reason: string;
  status:
    | "Pending"
    | "Approved"
    | "Rejected"
    | "Pickup Pending"
    | "Delivery Partner Assigned"
    | "Picked Up"
    | "In Transit"
    | "Handed To Seller"
    | "Completed";
  requestedAt: string;
  processedAt?: string;
  refundAmount?: number;
  adminNotes?: string;
  // Delivery partner assignment
  deliveryBoy?: { _id: string; name: string; phone?: string } | null;
  assignedAt?: string;
}

export interface HeaderCategory {
  _id: string;
  name: string;
  image?: string;
  order: number;
  isActive: boolean;
  categoryId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MiscHomeSection {
  _id: string;
  title: string;
  type: "banner" | "featured_products" | "categories" | "deals";
  content: any; // Flexible content based on type
  order: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShopByStore {
  _id: string;
  storeId: string;
  name: string;
  image: string;
  description?: string;
  headerCategoryId?: string | { _id: string; name: string };
  category?: string | string[] | { _id: string; name: string } | { _id: string; name: string }[];
  subCategory?: string | string[] | { _id: string; subcategoryName: string } | { _id: string; subcategoryName: string }[];
  products?: string[];
  isActive: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateReturnRequestData {
  orderId: string;
  orderItemId: string;
  userId: string;
  reason: string;
  status?: "Pending" | "Approved" | "Rejected" | "Refunded";
}

export interface UpdateReturnRequestData {
  status?: "Pending" | "Approved" | "Rejected" | "Refunded";
  refundAmount?: number;
  adminNotes?: string;
}

export interface CreateHeaderCategoryData {
  name: string;
  image?: string;
  order?: number;
  isActive?: boolean;
  categoryId: string;
}

export interface UpdateHeaderCategoryData {
  name?: string;
  image?: string;
  order?: number;
  isActive?: boolean;
  categoryId?: string;
}

export interface CreateHomeSectionData {
  title: string;
  type: "banner" | "featured_products" | "categories" | "deals";
  content: any;
  order?: number;
  isActive?: boolean;
}

export interface UpdateHomeSectionData {
  title?: string;
  type?: "banner" | "featured_products" | "categories" | "deals";
  content?: any;
  order?: number;
  isActive?: boolean;
}

export interface GetMiscParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  type?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

/**
 * User Management APIs
 */
export const getUsers = async (
  params?: GetMiscParams
): Promise<ApiResponse<User[]>> => {
  const response = await api.get<ApiResponse<User[]>>("/admin/customers", {
    params,
  });
  return response.data;
};

export const getUserById = async (id: string): Promise<ApiResponse<User>> => {
  const response = await api.get<ApiResponse<User>>(`/admin/customers/${id}`);
  return response.data;
};

export const updateUserStatus = async (
  id: string,
  status: "Active" | "Inactive"
): Promise<ApiResponse<User>> => {
  const response = await api.patch<ApiResponse<User>>(
    `/admin/customers/${id}/status`,
    { status }
  );
  return response.data;
};

export const updateUser = async (
  id: string,
  data: Partial<User>
): Promise<ApiResponse<User>> => {
  const response = await api.put<ApiResponse<User>>(`/admin/customers/${id}`, data);
  return response.data;
};

/**
 * Return Request APIs
 */
export const getReturnRequests = async (
  params?: GetMiscParams
): Promise<ApiResponse<MiscReturnRequest[]>> => {
  const response = await api.get<ApiResponse<MiscReturnRequest[]>>(
    "/admin/return-requests",
    { params }
  );
  return response.data;
};

export const decideExchangeAfterQc = async (
  id: string,
  decision: "Replace" | "Refund" | "Reject",
  note?: string
): Promise<ApiResponse<unknown>> => {
  const response = await api.post<ApiResponse<unknown>>(`/admin/returns/${id}/exchange-decision`, { decision, note });
  return response.data;
};

export const getReturnRequestById = async (
  id: string
): Promise<ApiResponse<MiscReturnRequest>> => {
  const response = await api.get<ApiResponse<MiscReturnRequest>>(
    `/admin/return-requests/${id}`
  );
  return response.data;
};

export const updateReturnRequest = async (
  id: string,
  data: UpdateReturnRequestData
): Promise<ApiResponse<MiscReturnRequest>> => {
  const response = await api.put<ApiResponse<MiscReturnRequest>>(
    `/admin/return-requests/${id}`,
    data
  );
  return response.data;
};

/**
 * Assign a delivery partner to pick up a return item from the customer.
 * Transitions the return from "Pickup Pending" → "Delivery Partner Assigned".
 */
export const assignDeliveryPartnerToReturn = async (
  returnId: string,
  deliveryBoyId: string
): Promise<ApiResponse<MiscReturnRequest>> => {
  const response = await api.post<ApiResponse<MiscReturnRequest>>(
    `/admin/return-requests/${returnId}/assign-delivery`,
    { deliveryBoyId }
  );
  return response.data;
};

/**
 * Get active delivery partners available for return pickup assignment.
 */
export const getAvailableDeliveryPartnersForReturn = async (
  city?: string
): Promise<ApiResponse<Array<{ _id: string; name: string; phone: string; isOnline: boolean }>>> => {
  const response = await api.get(`/admin/delivery/available-for-return`, {
    params: city ? { city } : undefined,
  });
  return response.data;
};

/**
 * Header Category APIs
 */
export const getHeaderCategories = async (
  params?: GetMiscParams
): Promise<ApiResponse<HeaderCategory[]>> => {
  const response = await api.get<ApiResponse<HeaderCategory[]>>(
    "/admin/header-categories",
    { params }
  );
  return response.data;
};

export const createHeaderCategory = async (
  data: CreateHeaderCategoryData
): Promise<ApiResponse<HeaderCategory>> => {
  const response = await api.post<ApiResponse<HeaderCategory>>(
    "/admin/header-categories",
    data
  );
  return response.data;
};

export const updateHeaderCategory = async (
  id: string,
  data: UpdateHeaderCategoryData
): Promise<ApiResponse<HeaderCategory>> => {
  const response = await api.put<ApiResponse<HeaderCategory>>(
    `/admin/header-categories/${id}`,
    data
  );
  return response.data;
};

export const deleteHeaderCategory = async (
  id: string
): Promise<ApiResponse<void>> => {
  const response = await api.delete<ApiResponse<void>>(
    `/admin/header-categories/${id}`
  );
  return response.data;
};

export const updateHeaderCategoryOrder = async (
  categories: Array<{ id: string; order: number }>
): Promise<ApiResponse<void>> => {
  const response = await api.put<ApiResponse<void>>(
    "/admin/header-categories/order",
    { categories }
  );
  return response.data;
};

/**
 * Home Section APIs
 */
export const getHomeSections = async (): Promise<ApiResponse<MiscHomeSection[]>> => {
  const response = await api.get('/admin/cms/home-sections');
  return response.data;
};

export const updateHomeSections = async (sections: MiscHomeSection[]): Promise<ApiResponse<MiscHomeSection[]>> => {
  const response = await api.put('/admin/cms/home-sections', { sections });
  return response.data;
};

export const updateHomeSection = async (
  id: string,
  data: UpdateHomeSectionData
): Promise<ApiResponse<MiscHomeSection>> => {
  const response = await api.put<ApiResponse<MiscHomeSection>>(
    `/admin/home-sections/${id}`,
    data
  );
  return response.data;
};

export const deleteHomeSection = async (
  id: string
): Promise<ApiResponse<void>> => {
  const response = await api.delete<ApiResponse<void>>(
    `/admin/home-sections/${id}`
  );
  return response.data;
};

export const updateHomeSectionOrder = async (
  sections: Array<{ id: string; order: number }>
): Promise<ApiResponse<void>> => {
  const response = await api.put<ApiResponse<void>>(
    "/admin/home-sections/order",
    { sections }
  );
  return response.data;
};

/**
 * Shop by Store APIs
 */
export const getShopByStores = async (
  params?: GetMiscParams
): Promise<ApiResponse<ShopByStore[]>> => {
  const response = await api.get<ApiResponse<ShopByStore[]>>(
    "/admin/shop-by-stores",
    { params }
  );
  return response.data;
};

export const createShopByStore = async (
  data: {
    name: string;
    image: string;
    description?: string;
    category?: string;
    subCategory?: string;
    products?: string[];
    order?: number;
    isActive?: boolean;
  }
): Promise<ApiResponse<ShopByStore>> => {
  const response = await api.post<ApiResponse<ShopByStore>>(
    "/admin/shop-by-stores",
    data
  );
  return response.data;
};

export const updateShopByStore = async (
  id: string,
  data: {
    name?: string;
    storeId?: string;
    image?: string;
    description?: string;
    category?: string;
    subCategory?: string;
    products?: string[];
    order?: number;
    isActive?: boolean;
  }
): Promise<ApiResponse<ShopByStore>> => {
  const response = await api.put<ApiResponse<ShopByStore>>(
    `/admin/shop-by-stores/${id}`,
    data
  );
  return response.data;
};

export const deleteShopByStore = async (
  id: string
): Promise<ApiResponse<void>> => {
  const response = await api.delete<ApiResponse<void>>(
    `/admin/shop-by-stores/${id}`
  );
  return response.data;
};
