import { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useLanguage } from "../../../context/LanguageContext";
import { useAdminMode } from "../context/AdminModeContext";
import { useProductReviewCounts } from "./useProductReviewCounts";
import { useSidebarCounts } from "./useSidebarCounts";

interface SubMenuItem {
  label: string;
  path: string;
  icon: JSX.Element;
  badge?: string;
  badgeColor?: string;
}

interface MenuItem {
  label: string;
  path: string;
  hasSubmenu?: boolean;
  submenuItems?: SubMenuItem[];
  icon?: JSX.Element;
  badge?: string;
}

interface MenuSection {
  title: string;
  items: MenuItem[];
}

interface AdminSidebarProps {
  onClose?: () => void;
}

const deliveryBoyItem: MenuItem = {
  label: "Delivery Boy",
  path: "/admin/delivery-boy",
  hasSubmenu: true,
  icon: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round">
      <path d="M17 21V19C17 17.9391 16.5786 16.9217 15.8284 16.1716C15.0783 15.4214 14.0609 15 13 15H5C3.93913 15 2.92172 15.4214 2.17157 16.1716C1.42143 16.9217 1 17.9391 1 19V21"></path>
      <circle cx="9" cy="7" r="4"></circle>
      <path d="M23 21V19C22.9993 18.1137 22.7044 17.2528 22.1614 16.5523C21.6184 15.8519 20.8581 15.3516 20 15.13"></path>
      <path d="M16 3.13C16.8604 3.35031 17.623 3.85071 18.1676 4.55232C18.7122 5.25392 19.0078 6.11683 19.0078 7.005C19.0078 7.89318 18.7122 8.75608 18.1676 9.45769C17.623 10.1593 16.8604 10.6597 16 10.88"></path>
      <path d="M20 7H22M21 6V8"></path>
    </svg>
  ),
  submenuItems: [
    {
      label: "Manage Delivery Boy",
      path: "/admin/delivery-boy/manage",
      icon: (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round">
          <rect x="1" y="3" width="15" height="13"></rect>
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
          <circle cx="5.5" cy="18.5" r="2.5"></circle>
          <circle cx="18.5" cy="18.5" r="2.5"></circle>
          <path d="M14 2H6C5.46957 2 4.96086 2.21071 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8L14 2Z"></path>
          <path d="M14 2V8H20"></path>
          <path d="M8 11H16M8 15H12"></path>
        </svg>
      ),
    },
    {
      label: "Manual Assignment",
      path: "/admin/delivery-boy/manual-assign",
      icon: (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
          <circle cx="9" cy="7" r="4"></circle>
          <polyline points="16 11 18 13 22 9"></polyline>
        </svg>
      ),
    },
    {
      label: "Fund Transfer",
      path: "/admin/delivery-boy/fund-transfer",
      icon: (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <path d="M12 6V12M12 18V12"></path>
          <path d="M8 12H16"></path>
          <path d="M8 8L12 4L16 8"></path>
          <path d="M8 16L12 20L16 16"></path>
          <path d="M16 8L12 4L8 8"></path>
          <path d="M16 16L12 20L8 16"></path>
        </svg>
      ),
    },
    {
      label: "Cash Collection",
      path: "/admin/delivery-boy/cash-collection",
      icon: (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <path d="M12 6V12M12 18V12"></path>
          <path d="M8 12H16"></path>
          <path d="M12 18L10 20L12 22L14 20L12 18Z"></path>
          <path d="M10 20H14"></path>
          <path d="M12 20V22"></path>
        </svg>
      ),
    },
    {
      label: "Delivery Tracking",
      path: "/admin/delivery-tracking",
      icon: (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round">
          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
          <circle cx="12" cy="10" r="3"></circle>
        </svg>
      ),
    },
        {
        label: "Delivery Change Requests",
        path: "/admin/delivery-change-requests",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
            <circle cx="8.5" cy="7" r="4"></circle>
            <polyline points="17 11 19 13 23 9"></polyline>
          </svg>
        ),
      },
      {
        label: "Delivery Cancellations",
        path: "/admin/delivery-cancellations",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="15" y1="9" x2="9" y2="15"></line>
            <line x1="9" y1="9" x2="15" y2="15"></line>
          </svg>
        ),
      },
],
};

const shipmentsItem: MenuItem = {
  label: "Shipments",
  path: "/admin/shipments",
  icon: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round">
      <path d="M16.5 9.4L7.5 4.21"></path>
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
      <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
      <line x1="12" y1="22.08" x2="12" y2="12"></line>
    </svg>
  ),
};

const getMenuSections = (mode: "Quick" | "ECommerce"): MenuSection[] => [
  {
    title: "Product Section",
    items: [
      {
        label: "Category",
        path: "/admin/category",
        hasSubmenu: true,
        submenuItems: [
          {
            label: "Category",
            path: "/admin/category",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <rect
                  x="3"
                  y="3"
                  width="18"
                  height="18"
                  rx="2"
                  strokeDasharray="4 2"></rect>
                <path d="M8 6H21M8 12H21M8 18H21M3 6H3.01M3 12H3.01M3 18H3.01"></path>
              </svg>
            ),
          },
          {
            label: "Header Category",
            path: "/admin/category/header",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <rect
                  x="3"
                  y="3"
                  width="18"
                  height="18"
                  rx="2"
                  strokeDasharray="4 2"></rect>
                <path d="M8 6H21M8 12H21M8 18H21M3 6H3.01M3 12H3.01M3 18H3.01"></path>
              </svg>
            ),
          },
        ],
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <rect
              x="3"
              y="3"
              width="18"
              height="18"
              rx="2"
              strokeDasharray="4 2"></rect>
            <path d="M8 6H21M8 12H21M8 18H21M3 6H3.01M3 12H3.01M3 18H3.01"></path>
          </svg>
        ),
      },
      {
        label: "Brand",
        path: "/admin/brand",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M8 6H21M8 12H21M8 18H21M3 6H3.01M3 12H3.01M3 18H3.01"></path>
          </svg>
        ),
      },
      {
        label: "Product",
        path: "/admin/product",
        hasSubmenu: true,
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M20 7H4C2.89543 7 2 7.89543 2 9V19C2 20.1046 2.89543 21 4 21H20C21.1046 21 22 20.1046 22 19V9C22 7.89543 21.1046 7 20 7Z"></path>
            <path d="M16 21V5C16 4.46957 15.7893 3.96086 15.4142 3.58579C15.0391 3.21071 14.5304 3 14 3H10C9.46957 3 8.96086 3.21071 8.58579 3.58579C8.21071 3.96086 8 4.46957 8 5V21"></path>
          </svg>
        ),
        submenuItems: [
          {
            label: "Product List",
            path: "/admin/product/list",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M14 2H6C5.46957 2 4.96086 2.21071 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8L14 2Z"></path>
                <path d="M14 2V8H20"></path>
                <path d="M9 12L11 14L15 10"></path>
                <path d="M9 16L11 18L15 14"></path>
              </svg>
            ),
          },
          {
            label: "Draft Products",
            path: "/admin/product/drafts",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
            ),
          },
          {
            label: "Product Approvals",
            path: "/admin/product/approvals",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M9 12L11 14L15 10"></path>
              </svg>
            ),
          },
          {
            label: "Listing Setup",
            path: "/admin/product/listing-setup",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <line x1="4" y1="6" x2="20" y2="6"></line>
                <line x1="4" y1="12" x2="20" y2="12"></line>
                <line x1="4" y1="18" x2="14" y2="18"></line>
              </svg>
            ),
          },
          {
            label: "Taxes",
            path: "/admin/product/taxes",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <ellipse cx="12" cy="18" rx="4" ry="2"></ellipse>
                <ellipse cx="12" cy="14" rx="3.5" ry="1.8"></ellipse>
                <ellipse cx="12" cy="10" rx="3" ry="1.5"></ellipse>
                <circle cx="9" cy="9" r="1" fill="currentColor"></circle>
                <line x1="7" y1="7" x2="11" y2="11" strokeWidth="2"></line>
                <circle cx="15" cy="11" r="1" fill="currentColor"></circle>
              </svg>
            ),
          },
        ],
      },
      {
        label: "Manage Seller",
        path: "/admin/manage-seller",
        hasSubmenu: true,
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M17 21V19C17 17.9391 16.5786 16.9217 15.8284 16.1716C15.0783 15.4214 14.0609 15 13 15H5C3.93913 15 2.92172 15.4214 2.17157 16.1716C1.42143 16.9217 1 17.9391 1 19V21"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M23 21V19C22.9993 18.1137 22.7044 17.2528 22.1614 16.5523C21.6184 15.8519 20.8581 15.3516 20 15.13"></path>
            <path d="M16 3.13C16.8604 3.35031 17.623 3.85071 18.1676 4.55232C18.7122 5.25392 19.0078 6.11683 19.0078 7.005C19.0078 7.89318 18.7122 8.75608 18.1676 9.45769C17.623 10.1593 16.8604 10.6597 16 10.88"></path>
            <path d="M16 7H22M19 4V10"></path>
          </svg>
        ),
        submenuItems: [
          {
            label: "Manage Seller List",
            path: "/admin/manage-seller/list",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M17 21V19C17 17.9391 16.5786 16.9217 15.8284 16.1716C15.0783 15.4214 14.0609 15 13 15H5C3.93913 15 2.92172 15.4214 2.17157 16.1716C1.42143 16.9217 1 17.9391 1 19V21"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21V19C22.9993 18.1137 22.7044 17.2528 22.1614 16.5523C21.6184 15.8519 20.8581 15.3516 20 15.13"></path>
                <path d="M16 3.13C16.8604 3.35031 17.623 3.85071 18.1676 4.55232C18.7122 5.25392 19.0078 6.11683 19.0078 7.005C19.0078 7.89318 18.7122 8.75608 18.1676 9.45769C17.623 10.1593 16.8604 10.6597 16 10.88"></path>
                <rect x="3" y="3" width="18" height="18" rx="2"></rect>
                <path d="M8 7H16M8 11H16M8 15H12"></path>
              </svg>
            ),
          },
          {
            label: "Pending Sellers",
            path: "/admin/manage-seller/pending",
            icon: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>),
          },
          {
            label: "Draft Sellers",
            path: "/admin/manage-seller/drafts",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
            ),
          },
          {
            label: "Seller Credit & Hold",
            path: "/admin/manage-seller/credit",
            icon: (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="5" width="20" height="14" rx="2"></rect>
                <path d="M2 10h20"></path>
                <path d="M6 15h4"></path>
              </svg>
            ),
          },
          {
            label: "Seller Transaction",
            path: "/admin/manage-seller/transaction",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M12 6V12M12 18V12"></path>
                <path d="M8 12H16"></path>
                <path d="M8 8L12 4L16 8"></path>
                <path d="M8 16L12 20L16 16"></path>
                <path d="M16 8L12 4L8 8"></path>
                <path d="M16 16L12 20L8 16"></path>
              </svg>
            ),
          },
              {
        label: "Seller Change Requests",
        path: "/admin/seller-change-requests",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 11l3 3L22 4"></path>
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
          </svg>
        ),
      },
      {
        label: "Seller Shipping Methods",
        path: "/admin/shipping-method-requests",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"></path>
          </svg>
        ),
      },
      {
        label: "Seller Support",
        path: "/admin/seller-support",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
          </svg>
        ),
      },
],
      },
    ],
  },
  {
    title: "Delivery Section",
    items: [
      {
        label: "Manage Location",
        path: "/admin/manage-location",
        hasSubmenu: true,
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M21 10C21 17 12 23 12 23C12 23 3 17 3 10C3 7.61305 3.94821 5.32387 5.63604 3.63604C7.32387 1.94821 9.61305 1 12 1C14.3869 1 16.6761 1.94821 18.364 3.63604C20.0518 5.32387 21 7.61305 21 10Z"></path>
            <circle cx="12" cy="10" r="3"></circle>
          </svg>
        ),
        submenuItems: [
          {
            label: "Seller Location",
            path: "/admin/manage-location/seller-location",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M21 10C21 17 12 23 12 23C12 23 3 17 3 10C3 7.61305 3.94821 5.32387 5.63604 3.63604C7.32387 1.94821 9.61305 1 12 1C14.3869 1 16.6761 1.94821 18.364 3.63604C20.0518 5.32387 21 7.61305 21 10Z"></path>
                <circle cx="12" cy="10" r="3"></circle>
                <path d="M17 21V19C17 17.9391 16.5786 16.9217 15.8284 16.1716C15.0783 15.4214 14.0609 15 13 15H5C3.93913 15 2.92172 15.4214 2.17157 16.1716C1.42143 16.9217 1 17.9391 1 19V21"></path>
                <circle cx="9" cy="7" r="4"></circle>
              </svg>
            ),
          },
        ],
      },
      {
        label: "Coupon",
        path: "/admin/coupon",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <path d="M12 6V12M12 18V12"></path>
            <path d="M8 12H16"></path>
          </svg>
        ),
      },
      ...(mode === "ECommerce" ? [shipmentsItem, deliveryBoyItem] : [deliveryBoyItem]),
      {
        label: "Couriers",
        path: "/admin/couriers",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <rect x="1" y="3" width="15" height="13"></rect>
            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
            <circle cx="5.5" cy="18.5" r="2.5"></circle>
            <circle cx="18.5" cy="18.5" r="2.5"></circle>
          </svg>
        ),
      },
      {
        label: "Claims",
        path: "/admin/claims",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
            <line x1="12" y1="9" x2="12" y2="13"></line>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>
        ),
      },
      {
        label: "Refund Requests",
        path: "/admin/refund-requests",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="1 4 1 10 7 10"></polyline>
            <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
          </svg>
        ),
      },
      {
        label: "Shipping Rates",
        path: "/admin/shipping-rates",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="1" x2="12" y2="23"></line>
            <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
          </svg>
        ),
      },
      {
        label: "Ad Campaigns",
        path: "/admin/campaigns",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M3 11L22 2L13 21L11 13L3 11Z"></path>
          </svg>
        ),
      },
      {
        label: "RTO Events",
        path: "/admin/rto-events",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <polyline points="1 4 1 10 7 10"></polyline>
            <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>
          </svg>
        ),
      },
    ],
  },
  {
    title: "Miscellaneous",
    items: [

      {
        label: "Users",
        path: "/admin/users",
        hasSubmenu: true,
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M17 21V19C17 17.9391 16.5786 16.9217 15.8284 16.1716C15.0783 15.4214 14.0609 15 13 15H5C3.93913 15 2.92172 15.4214 2.17157 16.1716C1.42143 16.9217 1 17.9391 1 19V21"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M23 21V19C22.9993 18.1137 22.7044 17.2528 22.1614 16.5523C21.6184 15.8519 20.8581 15.3516 20 15.13"></path>
            <path d="M16 3.13C16.8604 3.35031 17.623 3.85071 18.1676 4.55232C18.7122 5.25392 19.0078 6.11683 19.0078 7.005C19.0078 7.89318 18.7122 8.75608 18.1676 9.45769C17.623 10.1593 16.8604 10.6597 16 10.88"></path>
          </svg>
        ),
        submenuItems: [
          {
            label: "All Users",
            path: "/admin/users",
            icon: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21V19a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>),
          },
          {
            label: "Bank Change Requests",
            path: "/admin/bank-requests",
            icon: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18"></path><path d="M5 21V10"></path><path d="M19 21V10"></path><path d="M9 21V10"></path><path d="M15 21V10"></path><path d="M12 3L2 9h20L12 3z"></path></svg>),
          },
      {
        label: "Customer Support",
        path: "/admin/customer-support",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
          </svg>
        ),
      },
        ],
      },
      {
        label: "Notification",
        path: "/admin/notification",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8C6 11.3137 4 14 4 17H20C20 14 18 11.3137 18 8Z"></path>
            <path d="M13.73 21C13.5542 21.3031 13.3019 21.5547 12.9982 21.7295C12.6946 21.9044 12.3504 21.9965 12 21.9965C11.6496 21.9965 11.3054 21.9044 11.0018 21.7295C10.6982 21.5547 10.4458 21.3031 10.27 21"></path>
            <circle cx="18" cy="8" r="3" fill="currentColor"></circle>
          </svg>
        ),
      },


      {
        label: "FAQ",
        path: "/admin/faq",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <rect
              x="3"
              y="3"
              width="18"
              height="18"
              rx="2"
              strokeDasharray="4 2"></rect>
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M12 9V12M12 15H12.01"></path>
          </svg>
        ),
      },
    ],
  },
  {
    title: "Order Section",
    items: [
      {
        label: "Order List",
        path: "/admin/orders",
        hasSubmenu: true,
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <circle cx="9" cy="21" r="1"></circle>
            <circle cx="20" cy="21" r="1"></circle>
            <path d="M1 1H4L6.68 14.39C6.77144 14.8504 7.02191 15.264 7.38755 15.5583C7.75318 15.8526 8.2107 16.009 8.68 16H19C19.4693 16.009 19.9268 15.8526 20.2925 15.5583C20.6581 15.264 20.9086 14.8504 21 14.39L22.54 6.62C22.6214 6.22389 22.6172 5.81177 22.528 5.41838C22.4388 5.02499 22.2672 4.66078 22.026 4.35277C21.7848 4.04476 21.4805 3.80134 21.1372 3.63988C20.794 3.47841 20.4208 3.40296 20.044 3.42H5.82M1 1L3 3M1 1V5"></path>
            <circle cx="12" cy="12" r="1"></circle>
            <path d="M12 6V12"></path>
          </svg>
        ),
        submenuItems: [
          {
            label: "All Order",
            path: "/admin/orders/all",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <circle cx="9" cy="21" r="1"></circle>
                <circle cx="20" cy="21" r="1"></circle>
                <path d="M1 1H4L6.68 14.39C6.77144 14.8504 7.02191 15.264 7.38755 15.5583C7.75318 15.8526 8.2107 16.009 8.68 16H19C19.4693 16.009 19.9268 15.8526 20.2925 15.5583C20.6581 15.264 20.9086 14.8504 21 14.39L22.54 6.62C22.6214 6.22389 22.6172 5.81177 22.528 5.41838C22.4388 5.02499 22.2672 4.66078 22.026 4.35277C21.7848 4.04476 21.4805 3.80134 21.1372 3.63988C20.794 3.47841 20.4208 3.40296 20.044 3.42H5.82M1 1L3 3M1 1V5"></path>
              </svg>
            ),
          },
          {
            label: "Pending Order",
            path: "/admin/orders/pending",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <polyline points="12 6 12 12 16 14"></polyline>
              </svg>
            ),
          },
          {
            label: "Received Order",
            path: "/admin/orders/received",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                <polyline points="22 4 12 14.01 9 11.01"></polyline>
              </svg>
            ),
          },
          {
            label: "Processed Order",
            path: "/admin/orders/processed",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10 9 9 9 8 9"></polyline>
              </svg>
            ),
          },
          {
            label: "Shipped Order",
            path: "/admin/orders/shipped",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
                <line x1="4" y1="22" x2="4" y2="15"></line>
              </svg>
            ),
          },
          {
            label: "Out For Delivery",
            path: "/admin/orders/out-for-delivery",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <rect x="1" y="3" width="15" height="13"></rect>
                <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
                <circle cx="5.5" cy="18.5" r="2.5"></circle>
                <circle cx="18.5" cy="18.5" r="2.5"></circle>
              </svg>
            ),
          },
          {
            label: "Delivered Order",
            path: "/admin/orders/delivered",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                <polyline points="22 4 12 14.01 9 11.01"></polyline>
              </svg>
            ),
          },
          {
            label: "Cancelled Order",
            path: "/admin/orders/cancelled",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="15" y1="9" x2="9" y2="15"></line>
                <line x1="9" y1="9" x2="15" y2="15"></line>
              </svg>
            ),
          },
          {
            label: "Settlement",
            path: "/admin/settlement",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <line x1="12" y1="1" x2="12" y2="23"></line>
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
              </svg>
            ),
          },
          {
            label: "Return",
            path: "/admin/return",
            icon: (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round">
                <path d="M20 7H4C2.89543 7 2 7.89543 2 9V19C2 20.1046 2.89543 21 4 21H20C21.1046 21 22 20.1046 22 19V9C22 7.89543 21.1046 7 20 7Z"></path>
                <path d="M16 21V5C16 4.46957 15.7893 3.96086 15.4142 3.58579C15.0391 3.21071 14.5304 3 14 3H10C9.46957 3 8.96086 3.21071 8.58579 3.58579C8.21071 3.96086 8 4.46957 8 5V21"></path>
                <path d="M8 12L12 8L16 12M12 8V16"></path>
              </svg>
            ),
          },
        ],
      },
    ],
  },
  {
    title: "Finance",
    items: [
      {
        label: "Reports Overview",
        path: "/admin/reports",
        icon: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="9"></rect><rect x="14" y="3" width="7" height="5"></rect><rect x="14" y="12" width="7" height="9"></rect><rect x="3" y="16" width="7" height="5"></rect></svg>),
      },
      {
        label: "Sales Report",
        path: "/admin/reports/sales",
        icon: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"></path><path d="M7 15l4-4 3 3 5-6"></path></svg>),
      },
      {
        label: "Download Reports",
        path: "/admin/reports/download",
        icon: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><polyline points="9 15 12 18 15 15"></polyline></svg>),
      },
      {
        label: "Admin Ledger",
        path: "/admin/reports/admin-ledger",
        icon: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>),
      },
      {
        label: "Ledger",
        path: "/admin/reports/ledger",
        icon: (<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h12l4 4v12H4z"></path><path d="M8 10h8M8 14h8M8 18h5"></path></svg>),
      },
      {
        label: "Wallet & Earnings",
        path: "/admin/wallet",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M20 7h-9a2 2 0 0 0-2 2v1m0 4v9a2 2 0 0 0 2 2h4" />
            <path d="M19 13h1a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-1" />
            <path d="M6 7H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h15v4H6.5" />
          </svg>
        ),
      },
    ],
  },
  {
    title: "Promotion",
    items: [
      {
        label: "Service Controls",
        path: "/admin/service-controls",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <rect x="2" y="7" width="20" height="10" rx="5"></rect>
            <circle cx="16" cy="12" r="2.5"></circle>
          </svg>
        ),
      },
      {
        label: "Home Page Content",
        path: "/admin/home-page-content",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="7" rx="1.5"></rect>
            <rect x="3" y="13" width="8" height="8" rx="1.5"></rect>
            <rect x="13" y="13" width="8" height="8" rx="1.5"></rect>
          </svg>
        ),
      },
      {
        label: "Home Section",
        path: "/admin/home-section",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M3 9L12 2L21 9V20C21 20.5304 20.7893 21.0391 20.4142 21.4142C20.0391 21.7893 19.5304 22 19 22H5C4.46957 22 3.96086 21.7893 3.58579 21.4142C3.21071 21.0391 3 20.5304 3 20V9Z"></path>
            <path d="M9 22V12H15V22"></path>
            <path d="M9 12H15"></path>
          </svg>
        ),
      },
      {
        label: "Bestseller Cards",
        path: "/admin/bestseller-cards",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z"></path>
          </svg>
        ),
      },

      {
        label: "Promo Strip",
        path: "/admin/promo-strip",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
            <path d="M3 9H21M9 3V21"></path>
          </svg>
        ),
      },
      {
        label: "Lowest Prices",
        path: "/admin/lowest-prices",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M12 2L2 7L12 12L22 7L12 2Z"></path>
            <path d="M2 17L12 22L22 17"></path>
            <path d="M2 12L12 17L22 12"></path>
          </svg>
        ),
      },

      {
        label: "Shop by Store",
        path: "/admin/shop-by-store",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M3 9L12 2L21 9V20C21 20.5304 20.7893 21.0391 20.4142 21.4142C20.0391 21.7893 19.5304 22 19 22H5C4.46957 22 3.96086 21.7893 3.58579 21.4142C3.21071 21.0391 3 20.5304 3 20V9Z"></path>
            <path d="M9 22V12H15V22"></path>
            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
            <path d="M8 7H16M8 11H16M8 15H12"></path>
          </svg>
        ),
      },
    ],
  },
  {
    title: "Setting",
    items: [
      {
        label: "Language Management",
        path: "/admin/languages",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="2" y1="12" x2="22" y2="12"></line>
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
          </svg>
        ),
      },
      {
        label: "App Settings & Logo",
        path: "/admin/app-settings",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
          </svg>
        ),
      },
      {
        label: "Billing & Charges",
        path: "/admin/billing-settings",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <rect x="2" y="5" width="20" height="14" rx="2"></rect>
            <line x1="2" y1="10" x2="22" y2="10"></line>
            <line x1="12" y1="15" x2="12" y2="15"></line>
          </svg>
        ),
      },
      {
        label: "System User",
        path: "/admin/system-user",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M17 21V19C17 17.9391 16.5786 16.9217 15.8284 16.1716C15.0783 15.4214 14.0609 15 13 15H5C3.93913 15 2.92172 15.4214 2.17157 16.1716C1.42143 16.9217 1 17.9391 1 19V21"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M23 21V19C22.9993 18.1137 22.7044 17.2528 22.1614 16.5523C21.6184 15.8519 20.8581 15.3516 20 15.13"></path>
            <path d="M16 3.13C16.8604 3.35031 17.623 3.85071 18.1676 4.55232C18.7122 5.25392 19.0078 6.11683 19.0078 7.005C19.0078 7.89318 18.7122 8.75608 18.1676 9.45769C17.623 10.1593 16.8604 10.6597 16 10.88"></path>
          </svg>
        ),
      },
      {
        label: "Customer App Policy",
        path: "/admin/customer-app-policy",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M14 2H6C5.46957 2 4.96086 2.21071 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8L14 2Z"></path>
            <path d="M14 2V8H20"></path>
            <path d="M9 15L11 17L15 13"></path>
          </svg>
        ),
      },
      {
        label: "Delivery App Policy",
        path: "/admin/delivery-app-policy",
        icon: (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <path d="M14 2H6C5.46957 2 4.96086 2.21071 4.58579 2.58579C4.21071 2.96086 4 3.46957 4 4V20C4 20.5304 4.21071 21.0391 4.58579 21.4142C4.96086 21.7893 5.46957 22 6 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V8L14 2Z"></path>
            <path d="M14 2V8H20"></path>
            <path d="M9 15L11 17L15 13"></path>
          </svg>
        ),
      },
    ],
  },
];

export default function AdminSidebar({ onClose }: AdminSidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();
  const { mode, setMode } = useAdminMode();
  // Menus the admin opened or closed by hand; anything not listed follows the current page.
  const [menuToggles, setMenuToggles] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState("");

  const menuSections = getMenuSections(mode);

  // A path matches the page itself or a page under it ("/admin/category" matches
  // "/admin/category/123", not "/admin/category-x").
  const matches = (path: string) => location.pathname === path || location.pathname.startsWith(path + "/");
  // Of several menu paths, only the most specific match is highlighted, so
  // "/admin/category/header" selects "Header Category" and not "Category" too.
  const bestMatch = (paths: string[]) =>
    paths.filter((p) => p && matches(p)).sort((a, b) => b.length - a.length)[0];
  const allMenuPaths = (() => {
    const out: string[] = [];
    getMenuSections(mode).forEach((sec: any) =>
      (sec.items || []).forEach((it: any) => {
        if (it.path) out.push(it.path);
        (it.submenuItems || []).forEach((sub: any) => sub.path && out.push(sub.path));
      })
    );
    return out;
  })();
  const activePath = bestMatch(allMenuPaths);

  const isActive = (path: string) => {
    if (path === "/admin") {
      return location.pathname === "/admin" || location.pathname === "/admin/";
    }
    return activePath === path;
  };

  const isSubmenuActive = (submenuItems?: SubMenuItem[]) => {
    if (!submenuItems) return false;
    return submenuItems.some((item) => item.path === activePath);
  };

  const reviewCounts = useProductReviewCounts();
  const sidebarCounts = useSidebarCounts();
  const badgeFor = (path: string) =>
    (sidebarCounts[path] || 0) +
    (    path === "/admin/product/drafts"
      ? reviewCounts.draft
      : path === "/admin/product/approvals"
        ? reviewCounts.pending
        : path === "/admin/manage-seller/drafts"
          ? reviewCounts.sellerDraft
          : 0);
  // A parent shows the total of its sub-pages so a collapsed group still tells the admin something is waiting.
  const badgeForItem = (item: MenuItem) =>
    item.submenuItems ? item.submenuItems.reduce((sum, sub) => sum + badgeFor(sub.path), 0) : badgeFor(item.path);
  const CountBadge = ({ n }: { n: number }) =>
    n > 0 ? (
      <span className="ml-2 flex-shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
        {n > 99 ? "99+" : n}
      </span>
    ) : null;

  const handleNavigation = (path: string) => {
    navigate(path);
    if (onClose && window.innerWidth < 1024) {
      onClose();
    }
  };

  const isExpanded = (path: string) => {
    if (path in menuToggles) return menuToggles[path];
    const menuItem = menuSections
      .flatMap((section) => section.items)
      .find((item) => item.path === path);
    return !!(menuItem?.submenuItems && isSubmenuActive(menuItem.submenuItems));
  };

  const toggleMenu = (path: string) => {
    const open = isExpanded(path);
    setMenuToggles((prev) => ({ ...prev, [path]: !open }));
  };

  // Filter menu items based on search query
  const filteredSections = menuSections
    .map((section) => ({
      ...section,
      items: (section.items || []).filter((item) =>
        String(item?.label || "").toLowerCase().includes(String(searchQuery || "").toLowerCase())
      ),
    }))
    .filter((section) => section.items && section.items.length > 0);

  const getSidebarTranslation = (label: string) => {
    const keyMap: Record<string, string> = {
      "Product Section": "admin.productSection",
      "Delivery Section": "admin.deliverySection",
      "Miscellaneous": "admin.miscellaneousSection",
      "Order Section": "admin.orderSection",
      "Finance": "admin.financeSection",
      "Promotion": "admin.promotionSection",
      "Category": "admin.manageCategories",
      "Brand": "common.brand",
      "Product": "admin.manageProducts",
      "Product List": "seller.productList",
      "Taxes": "seller.taxes",
      "Manage Seller": "admin.manageSellers",
      "Manage Seller List": "admin.manageSellers",
      "Seller Transaction": "seller.transaction",
      "Manage Location": "admin.manageLocation",
      "Seller Location": "admin.sellerLocation",
      "Coupon": "admin.coupon",
      "Delivery Boy": "admin.deliveryBoy",
      "Shipments": "admin.shipments",
      "Manage Delivery Boy": "admin.deliveryBoy",
      "Manual Assignment": "admin.manualAssign",
      "Fund Transfer": "admin.fundTransfer",
      "Cash Collection": "admin.cashCollection",
      "Delivery Tracking": "seller.deliveryTracking",
      "Users": "admin.users",
      "Notification": "common.notifications",
      "FAQ": "common.faqs",
      "Order List": "seller.orders",
      "All Order": "delivery.allOrders",
      "Pending Order": "delivery.pendingOrders",
      "Received Order": "seller.ordersReceived",
      "Processed Order": "admin.processedOrders",
      "Shipped Order": "admin.shippedOrders",
      "Out For Delivery": "delivery.outForDelivery",
      "Delivered Order": "delivery.delivered",
      "Cancelled Order": "seller.cancelledOrders",
      "Settlement": "seller.settlement",
      "Return": "seller.return",
      "Wallet & Earnings": "seller.totalEarnings",
      "Home Section": "admin.homeSection",
      "Bestseller Cards": "admin.bestsellerCards",
      "SETTING": "admin.settingSection",
      "Promo Strip": "admin.promoStrip",
      "Lowest Prices": "admin.lowestPrices",
      "Shop by Store": "admin.shopByStore",
      "Language Management": "admin.languageManagement",
      "App Settings & Logo": "admin.appSettings",
      "Billing & Charges": "admin.billingSettings",
      "System User": "admin.systemUser",
      "Customer App Policy": "admin.customerAppPolicy",
      "Delivery App Policy": "admin.deliveryAppPolicy"
    };

    if (keyMap[label]) {
      return t(keyMap[label], label);
    }
    return t(`admin.${label.replace(/\s+/g, '')}`, label);
  };

  return (
    <aside className="w-64 bg-teal-700 h-screen flex flex-col">
      {/* Close button - only show on mobile */}
      <div className="flex justify-end p-4 border-b border-teal-600 lg:hidden">
        <button
          onClick={onClose}
          className="p-2 text-teal-100 hover:text-white transition-colors"
          aria-label="Close menu">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg">
            <path
              d="M18 6L6 18M6 6L18 18"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>

      {/* Quick Commerce / E-Commerce Mode Toggle */}
      <div className="px-4 pt-4 pb-2 border-b border-teal-600">
        <div className="flex items-center bg-teal-800 rounded-full p-1 gap-0.5">
          <button
            type="button"
            onClick={() => setMode("Quick")}
            className={`flex-1 px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
              mode === "Quick"
                ? "bg-primary text-white shadow-sm"
                : "text-teal-200 hover:text-white"
            }`}
          >
            Quick
          </button>
          <button
            type="button"
            onClick={() => setMode("ECommerce")}
            className={`flex-1 px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
              mode === "ECommerce"
                ? "bg-[#c1121f] text-white shadow-sm"
                : "text-teal-200 hover:text-white"
            }`}
          >
            E-Commerce
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="p-4 border-b border-teal-600">
        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Menu Ctrl + F"
            className="w-full px-3 py-2 pl-10 bg-teal-800 border border-teal-600 rounded text-white placeholder-teal-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
          />
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="absolute left-3 top-1/2 transform -translate-y-1/2 text-teal-300">
            <circle cx="11" cy="11" r="8"></circle>
            <path d="M21 21L16.65 16.65"></path>
          </svg>
        </div>
      </div>

      {/* Dashboard Link */}
      <div className="px-4 py-2 border-b border-teal-600">
        <button
          onClick={() => handleNavigation("/admin")}
          className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors ${isActive("/admin")
            ? "bg-teal-600 text-white"
            : "text-teal-100 hover:bg-teal-600/50 hover:text-white"
            }`}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round">
            <rect x="3" y="3" width="7" height="7"></rect>
            <rect x="14" y="3" width="7" height="7"></rect>
            <rect x="14" y="14" width="7" height="7"></rect>
            <rect x="3" y="14" width="7" height="7"></rect>
            <circle cx="12" cy="12" r="1"></circle>
            <path d="M12 6V12M12 18V12M6 12H12M18 12H12"></path>
          </svg>
          <span className="text-sm font-medium">{t("admin.dashboard", "Dashboard")}</span>
        </button>
      </div>

      {/* Navigation Menu */}
      <nav
        className="flex-1 py-4 overflow-y-auto admin-sidebar-nav"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}>
        <style>{`
          .admin-sidebar-nav::-webkit-scrollbar {
            display: none;
          }
        `}</style>
        {filteredSections.map((section, sectionIndex) => (
          <div key={sectionIndex} className="mb-6">
            <h3 className="px-4 mb-2 text-xs font-bold text-teal-200 uppercase tracking-wider">
              {getSidebarTranslation(section.title)}
            </h3>
            <ul className="space-y-1 px-2">
              {section.items.map((item) => {
                const expanded = isExpanded(item.path);
                const active =
                  isActive(item.path) || isSubmenuActive(item.submenuItems);

                return (
                  <li key={item.path}>
                    <button
                      onClick={() => {
                        if (item.hasSubmenu) {
                          toggleMenu(item.path);
                        } else {
                          handleNavigation(item.path);
                        }
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${active
                        ? "bg-teal-600 text-white"
                        : "text-teal-100 hover:bg-teal-600/50 hover:text-white"
                        }`}>
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="flex-shrink-0">{item.icon}</span>
                        <span className="text-sm font-medium truncate">
                          {getSidebarTranslation(item.label)}
                        </span>
                      </div>
                      {(!item.hasSubmenu || !expanded) && <CountBadge n={badgeForItem(item)} />}
                      {item.hasSubmenu && (
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className={`transition-transform flex-shrink-0 ml-2 ${expanded ? "rotate-90" : ""
                            } ${active ? "text-white" : "text-teal-200"}`}>
                          <path
                            d="M9 18L15 12L9 6"
                            strokeLinecap="round"
                            strokeLinejoin="round"></path>
                        </svg>
                      )}
                    </button>
                    {item.hasSubmenu && expanded && (
                      <ul className="mt-1 space-y-1 ml-4">
                        {item.submenuItems &&
                          item.submenuItems.map((subItem) => {
                            const subActive = subItem.path === activePath;
                            return (
                              <li key={subItem.path}>
                                <button
                                  onClick={() => handleNavigation(subItem.path)}
                                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left transition-colors ${subActive
                                    ? "bg-teal-500 text-white"
                                    : "text-teal-100 hover:bg-teal-600/50 hover:text-white"
                                    }`}>
                                  <div className="flex items-center gap-2 flex-1 min-w-0">
                                    <span className="flex-shrink-0">
                                      {subItem.icon}
                                    </span>
                                    <span className="text-sm font-medium truncate">
                                      {getSidebarTranslation(subItem.label)}
                                    </span>
                                  </div>
                                  <CountBadge n={badgeFor(subItem.path)} />
                                </button>
                              </li>
                            );
                          })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
