import { useState, useEffect, useMemo } from "react";
import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  toggleCategoryStatus,
  bulkDeleteCategories,
  type Category,
  type CreateCategoryData,
  type UpdateCategoryData,
} from "../../../services/api/admin/adminProductService";
import { useAuth } from "../../../context/AuthContext";
import CategoryFormModal from "../components/CategoryFormModal";
import CategoryTreeView from "../components/CategoryTreeView";
import CategoryListView from "../components/CategoryListView";
import {
  buildCategoryTree,
  searchCategories,
  filterCategoriesByStatus,
} from "../../../utils/categoryUtils";
import { useToast } from "../../../context/ToastContext";
import ConfirmationModal from "../../../components/ConfirmationModal";

// Flatten tree structure for filtering (works for both tree and list view)
const flattenTree = (cats: Category[]): Category[] => {
  const result: Category[] = [];
  cats.forEach((cat) => {
    // Create a copy without children to avoid circular references, but preserve all other properties
    const { children, ...catWithoutChildren } = cat;

    // Normalize parentId - convert object to string if needed
    let normalizedParentId: string | null = null;
    if (catWithoutChildren.parentId) {
      if (typeof catWithoutChildren.parentId === "string") {
        normalizedParentId = catWithoutChildren.parentId;
      } else if (
        typeof catWithoutChildren.parentId === "object" &&
        catWithoutChildren.parentId !== null
      ) {
        // It's populated, extract the _id
        normalizedParentId =
          (catWithoutChildren.parentId as { _id?: string })._id || null;
      }
    }

    // Preserve childrenCount and other metadata
    result.push({
      ...catWithoutChildren,
      parentId: normalizedParentId,
      // Explicitly preserve childrenCount if it exists
      childrenCount:
        cat.childrenCount ||
        (children && children.length > 0 ? children.length : 0),
    } as Category);
    if (children && children.length > 0) {
      result.push(...flattenTree(children));
    }
  });
  return result;
};

export default function AdminCategory() {
  const { isAuthenticated, token } = useAuth();
  const { showToast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [viewMode, setViewMode] = useState<"tree" | "list">("tree");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "All" | "Active" | "Inactive"
  >("All");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [isModalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<
    "create" | "edit" | "create-subcategory"
  >("create");
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [parentCategory, setParentCategory] = useState<Category | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [listPage, setListPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: async () => {},
  });

  // Fetch categories
  useEffect(() => {
    if (!isAuthenticated || !token) {
      setLoading(false);
      return;
    }

    fetchCategories();
  }, [isAuthenticated, token]);

  const fetchCategories = async (preserveExpandedIds?: Set<string>) => {
    try {
      setLoading(true);
      setError(null);
      const response = await getCategories({
        includeChildren: true,
      });
      if (response.success) {
        setCategories(response.data);
        // Preserve existing expanded IDs if provided, otherwise auto-expand all
        if (preserveExpandedIds && preserveExpandedIds.size > 0) {
          setExpandedIds(preserveExpandedIds);
        } else {
          // Auto-expand all categories by default
          const allIds = new Set<string>();
          const collectIds = (cats: Category[]) => {
            cats.forEach((cat) => {
              allIds.add(cat._id);
              if (cat.children && cat.children.length > 0) {
                collectIds(cat.children);
              }
            });
          };
          collectIds(response.data);
          setExpandedIds(allIds);
        }
      }
    } catch (err: unknown) {
      console.error("Error fetching categories:", err);
      const errorMessage =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response
              ?.data?.message
          : "Failed to load categories. Please try again.";
      setError(errorMessage || "Failed to load categories. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Filter and search categories
  const filteredCategories = useMemo(() => {
    // Always flatten first to get a flat array for filtering
    const flatCategories = flattenTree(categories);
    let filtered = [...flatCategories];

    // Apply search filter
    if (searchQuery.trim()) {
      filtered = searchCategories(filtered, searchQuery);
      // If searching, also include children of matching parents (even if children don't match)
      const matchingParentIds = new Set(filtered.map((cat) => cat._id));
      const childrenOfMatches = flatCategories.filter(
        (cat) => cat.parentId && matchingParentIds.has(cat.parentId)
      );
      // Merge and deduplicate
      const allFiltered = [...filtered, ...childrenOfMatches];
      const uniqueFiltered = Array.from(
        new Map(allFiltered.map((cat) => [cat._id, cat])).values()
      );
      filtered = uniqueFiltered;
    }

    // Apply status filter
    filtered = filterCategoriesByStatus(filtered, statusFilter);

    // The tree starts from top-level categories, so a match deeper down (e.g. "Dinnerware"
    // under "Kitchen & Appliances") needs its parents too, or nothing is shown.
    if (searchQuery.trim()) {
      const byId = new Map(flatCategories.map((cat) => [String(cat._id), cat]));
      const parentOf = (cat: any) => {
        const pid = cat?.parentId;
        return pid ? String(typeof pid === "object" ? pid._id : pid) : "";
      };
      const withParents = new Map(filtered.map((cat) => [String(cat._id), cat]));
      for (const cat of filtered) {
        let pid = parentOf(cat);
        for (let depth = 0; pid && depth < 10 && !withParents.has(pid); depth++) {
          const parent = byId.get(pid);
          if (!parent) break;
          withParents.set(pid, parent);
          pid = parentOf(parent);
        }
      }
      filtered = Array.from(withParents.values());
    }

    return filtered;
  }, [categories, searchQuery, statusFilter]);

  // While searching, keep every branch open so the matches are visible.
  const treeExpandedIds = useMemo(
    () => (searchQuery.trim() ? new Set(filteredCategories.map((cat) => String(cat._id))) : expandedIds),
    [searchQuery, filteredCategories, expandedIds]
  );

  // Build tree for tree view
  const categoryTree = useMemo(() => {
    if (viewMode === "tree") {
      return buildCategoryTree(filteredCategories);
    }
    return [];
  }, [filteredCategories, viewMode]);

  // Handle create category
  const handleCreateCategory = () => {
    setModalMode("create");
    setEditingCategory(null);
    setParentCategory(null);
    setModalOpen(true);
  };

  // Handle create subcategory
  const handleCreateSubcategory = (parent: Category) => {
    setModalMode("create-subcategory");
    setEditingCategory(null);
    setParentCategory(parent);
    setModalOpen(true);
  };

  // Handle edit category
  const handleEdit = (category: Category) => {
    setModalMode("edit");
    setEditingCategory(category);
    setParentCategory(null);
    setModalOpen(true);
  };

  // Handle delete category
  const handleDelete = (category: Category) => {
    setConfirmModal({
      isOpen: true,
      title: "Delete Category",
      message: `Are you sure you want to delete "${category.name}"? This action cannot be undone.`,
      onConfirm: async () => {
        try {
          const response = await deleteCategory(category._id);
          if (response.success) {
            showToast("Category deleted successfully!", "success");
            setConfirmModal((prev) => ({ ...prev, isOpen: false }));
            fetchCategories();
          }
        } catch (error: unknown) {
          const errorMessage =
            error && typeof error === "object" && "response" in error
              ? (error as { response?: { data?: { message?: string } } }).response
                  ?.data?.message
              : "Failed to delete category. Please try again.";
          showToast(errorMessage || "Failed to delete category. Please try again.", "error");
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        }
      },
    });
  };

  // Handle bulk delete
  const handleBulkDelete = () => {
    if (selectedIds.size === 0) {
      showToast("Please select at least one category to delete.", "info");
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: "Bulk Delete Categories",
      message: `Are you sure you want to delete ${selectedIds.size} selected category(ies)? This action cannot be undone.`,
      onConfirm: async () => {
        try {
          const response = await bulkDeleteCategories(Array.from(selectedIds));
          if (response.success) {
            const deletedCount = response.data.deleted.length;
            const failedCount = response.data.failed.length;
            if (failedCount > 0) {
              showToast(
                `Deleted ${deletedCount} category(ies). ${failedCount} failed. Check console for details.`,
                "info"
              );
              console.log("Failed deletions:", response.data.failed);
            } else {
              showToast(`Successfully deleted ${deletedCount} category(ies).`, "success");
            }
            setSelectedIds(new Set());
            setConfirmModal((prev) => ({ ...prev, isOpen: false }));
            fetchCategories();
          }
        } catch (error: unknown) {
          const errorMessage =
            error && typeof error === "object" && "response" in error
              ? (error as { response?: { data?: { message?: string } } }).response
                  ?.data?.message
              : "Failed to delete categories. Please try again.";
          showToast(errorMessage || "Failed to delete categories. Please try again.", "error");
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        }
      },
    });
  };

  // Handle toggle status
  const handleToggleStatus = async (category: Category) => {
    const newStatus = category.status === "Active" ? "Inactive" : "Active";
    const hasChildren = category.childrenCount && category.childrenCount > 0;

    const performToggle = async (cascade: boolean) => {
      try {
        const response = await toggleCategoryStatus(
          category._id,
          newStatus,
          cascade
        );
        if (response.success) {
          showToast(`Category status updated to ${newStatus}`, "success");
          setConfirmModal((prev) => ({ ...prev, isOpen: false }));
          fetchCategories();
        }
      } catch (error: unknown) {
        const errorMessage =
          error && typeof error === "object" && "response" in error
            ? (error as { response?: { data?: { message?: string } } }).response
                ?.data?.message
            : "Failed to update category status. Please try again.";
        showToast(
          errorMessage || "Failed to update category status. Please try again.",
          "error"
        );
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
      }
    };

    if (hasChildren) {
      setConfirmModal({
        isOpen: true,
        title: "Toggle Subcategories Status",
        message: `This category has subcategories. Do you want to ${
          newStatus === "Inactive" ? "deactivate" : "activate"
        } all subcategories as well?`,
        onConfirm: async () => {
          await performToggle(true);
        },
      });
    } else {
      await performToggle(false);
    }
  };

  // Handle form submit
  const handleFormSubmit = async (
    data: CreateCategoryData | UpdateCategoryData
  ) => {
    if (modalMode === "edit" && editingCategory) {
      const response = await updateCategory(editingCategory._id, data);
      if (response.success) {
        showToast("Category updated successfully!", "success");
        fetchCategories();
      }
    } else {
      const response = await createCategory(data as CreateCategoryData);
      if (response.success) {
        showToast("Category created successfully!", "success");

        // If creating a subcategory, expand the parent category after refresh
        if (modalMode === "create-subcategory" && parentCategory) {
          // Preserve current expanded IDs and add parent ID
          const newExpandedIds = new Set(expandedIds);
          newExpandedIds.add(parentCategory._id);
          fetchCategories(newExpandedIds);
        } else {
          fetchCategories();
        }
      }
    }
  };

  // Handle export
  const handleExport = () => {
    // Every category with its real parent (name + id), so sub-categories don't look like roots.
    const all = flattenTree(categories);
    const byId = new Map(all.map((c) => [String(c._id), c]));
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const levelOf = (c: Category) => {
      let level = 0;
      let cur: Category | undefined = c;
      while (cur && cur.parentId && level < 10) {
        cur = byId.get(String(cur.parentId));
        level += 1;
      }
      return level;
    };
    const headerName = (c: Category) => {
      const h: any = (c as any).headerCategoryId;
      return h && typeof h === "object" ? h.name || "" : "";
    };
    const headers = ["ID", "Name", "Level", "Parent Category", "Parent ID", "Header Category", "Status", "Order", "Image", "Created At"];
    const csvContent = [
      headers.join(","),
      ...filteredCategories.map((category) => {
        const parentId = category.parentId ? String(category.parentId) : "";
        const parent = parentId ? byId.get(parentId) : undefined;
        const level = levelOf(category);
        return [
          q(category._id),
          q(category.name),
          q(level === 0 ? "Category" : level === 1 ? "Subcategory" : "Sub-subcategory"),
          q(parentId ? parent?.name || "(parent not found)" : "— (top level)"),
          q(parentId),
          q(headerName(category)),
          q(category.status),
          q(category.order || 0),
          q(category.image || ""),
          q(category.createdAt || ""),
        ].join(",");
      }),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `categories_${new Date().toISOString().split("T")[0]}.csv`
    );
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Handle select/deselect
  const handleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === filteredCategories.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredCategories.map((cat) => cat._id)));
    }
  };

  // Handle expand/collapse
  const handleToggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  };

  const handleExpandAll = () => {
    const allIds = new Set<string>();
    const collectIds = (cats: Category[]) => {
      cats.forEach((cat) => {
        allIds.add(cat._id);
        if (cat.children && cat.children.length > 0) {
          collectIds(cat.children);
        }
      });
    };
    collectIds(categoryTree);
    setExpandedIds(allIds);
  };

  const handleCollapseAll = () => {
    setExpandedIds(new Set());
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header Section */}
      <div className="bg-white border-b border-neutral-200 px-3 sm:px-4 md:px-6 py-3 sm:py-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-0">
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900">
            Manage Categories
          </h1>
          <div className="flex items-center gap-2 text-xs sm:text-sm">
            <span className="text-neutral-500">Dashboard</span>
            <span className="text-neutral-400">/</span>
            <span className="text-neutral-700">Categories</span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="px-3 sm:px-4 md:px-6">
        <div className="bg-white rounded-lg shadow-sm border border-neutral-200 overflow-hidden">
          {/* Green Banner */}
          <div className="bg-green-600 text-white px-4 sm:px-6 py-2 sm:py-3">
            <h2 className="text-base sm:text-lg font-semibold">
              Category Management
            </h2>
          </div>

          {/* Filter and Action Bar */}
          <div className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 border-b border-neutral-200 bg-neutral-50">
            <div className="flex flex-col lg:flex-row flex-wrap items-start lg:items-center gap-3 sm:gap-4">
              {/* Add Category Button */}
              <button
                onClick={handleCreateCategory}
                className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded text-sm font-medium flex items-center gap-2 transition-colors w-full sm:w-auto">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                Add Category
              </button>

              {/* View Mode Toggle */}
              <div className="flex items-center gap-2 bg-white border border-neutral-300 rounded p-1">
                <button
                  onClick={() => setViewMode("tree")}
                  className={`px-3 py-1.5 text-sm font-medium rounded transition-colors ${
                    viewMode === "tree"
                      ? "bg-teal-600 text-white"
                      : "text-neutral-700 hover:bg-neutral-100"
                  }`}>
                  Tree View
                </button>
                <button
                  onClick={() => setViewMode("list")}
                  className={`px-3 py-1.5 text-sm font-medium rounded transition-colors ${
                    viewMode === "list"
                      ? "bg-teal-600 text-white"
                      : "text-neutral-700 hover:bg-neutral-100"
                  }`}>
                  List View
                </button>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-neutral-700">
                  Status:
                </label>
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(
                      e.target.value as "All" | "Active" | "Inactive"
                    )
                  }
                  className="px-3 py-2 border border-neutral-300 rounded text-sm bg-white focus:outline-none focus:ring-1 focus:ring-teal-500">
                  <option value="All">All Status</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              {/* Search */}
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <label className="text-sm font-medium text-neutral-700">
                  Search:
                </label>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setListPage(1);
                  }}
                  placeholder="Search by name..."
                  className="flex-1 px-3 py-2 border border-neutral-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              {/* Export Button */}
              <button
                onClick={handleExport}
                className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded text-sm font-medium flex items-center gap-2 transition-colors w-full sm:w-auto">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
                Export
              </button>

              {/* Bulk Delete Button (List View) */}
              {viewMode === "list" && selectedIds.size > 0 && (
                <button
                  onClick={handleBulkDelete}
                  className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded text-sm font-medium flex items-center gap-2 transition-colors">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                  Delete Selected ({selectedIds.size})
                </button>
              )}
            </div>

            {/* Tree View Controls */}
            {viewMode === "tree" && (
              <div className="mt-3 flex items-center gap-2">
                <button
                  onClick={handleExpandAll}
                  className="px-3 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-300 rounded hover:bg-neutral-50 transition-colors">
                  Expand All
                </button>
                <button
                  onClick={handleCollapseAll}
                  className="px-3 py-1.5 text-xs font-medium text-neutral-700 bg-white border border-neutral-300 rounded hover:bg-neutral-50 transition-colors">
                  Collapse All
                </button>
              </div>
            )}
          </div>

          {/* Content Area */}
          <div className="p-4 sm:p-6">
            {loading ? (
              <div className="text-center py-8 text-neutral-500">
                Loading categories...
              </div>
            ) : error ? (
              <div className="text-center py-8 text-red-600">{error}</div>
            ) : viewMode === "tree" ? (
              <CategoryTreeView
                categories={categoryTree}
                onAddSubcategory={handleCreateSubcategory}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onToggleStatus={handleToggleStatus}
                expandedIds={treeExpandedIds}
                onToggleExpand={handleToggleExpand}
              />
            ) : (
              <CategoryListView
                categories={filteredCategories}
                selectedIds={selectedIds}
                onSelect={handleSelect}
                onSelectAll={handleSelectAll}
                onEdit={handleEdit}
                onDelete={handleDelete}
                currentPage={listPage}
                itemsPerPage={itemsPerPage}
                onPageChange={setListPage}
              />
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center py-4 text-xs sm:text-sm text-neutral-600">
        Copyright © 2025. Developed By{" "}
        <a href="#" className="text-blue-600 hover:text-blue-700">
          Exnshop
        </a>
      </div>

      {/* Category Form Modal */}
      {isModalOpen && (
        <CategoryFormModal
          isOpen={isModalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingCategory(null);
            setParentCategory(null);
          }}
          onSubmit={handleFormSubmit}
          category={editingCategory || undefined}
          parentCategory={parentCategory || undefined}
          mode={modalMode}
          allCategories={categories}
        />
      )}

      <ConfirmationModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}

