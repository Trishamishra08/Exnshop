import HeaderCategory from "../models/HeaderCategory";
import AppSettings from "../models/AppSettings";

/**
 * Resolve the list of HeaderCategory documents a seller is allowed to sell in.
 *
 * `Seller.categories` stores the category *names* the seller picked at signup
 * (a historical choice — not an ObjectId reference), so an admin renaming a
 * HeaderCategory afterwards breaks a naive exact `$in` match and silently
 * empties out the seller's category list. This helper matches case- and
 * whitespace-insensitively, and — if a seller has categories configured but
 * none of them resolve to a currently Published HeaderCategory (e.g. the
 * category was renamed or unpublished) — falls back to all Published
 * categories rather than leaving the seller with nothing to pick from.
 *
 * Admin can also flip `AppSettings.sellerCategoryVisibility` to "all", which
 * bypasses the per-seller restriction entirely and shows every seller every
 * currently Published category — no per-seller assignment needed at all.
 */
export const resolveSellerAllowedHeaderCategories = async (
  sellerCategoryNames: string[] | undefined | null
) => {
  const allPublished = () => HeaderCategory.find({ status: "Published" }).sort({ order: 1, name: 1 }).lean();

  const settings = await AppSettings.findOne().select("sellerCategoryVisibility").lean();
  if (settings?.sellerCategoryVisibility === "all") {
    return allPublished();
  }

  if (!sellerCategoryNames || sellerCategoryNames.length === 0) {
    return allPublished();
  }

  const patterns = sellerCategoryNames
    .filter((name) => typeof name === "string" && name.trim())
    .map((name) => new RegExp(`^${name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"));

  if (patterns.length === 0) {
    return allPublished();
  }

  const matched = await HeaderCategory.find({
    status: "Published",
    name: { $in: patterns },
  })
    .sort({ order: 1, name: 1 })
    .lean();

  if (matched.length > 0) {
    return matched;
  }

  // Nothing matched (likely renamed/unpublished since the seller registered) —
  // don't leave the seller stuck with an empty category picker.
  return allPublished();
};

/**
 * Whether a seller may list products in a department (header category). Uses the
 * exact same rules as the department list the seller is shown, so what a seller
 * can pick and what the server accepts never disagree. Returns an error message,
 * or null when allowed.
 */
export const sellerDepartmentError = async (
  sellerCategoryNames: string[] | undefined | null,
  headerCategoryId: string | undefined | null
): Promise<string | null> => {
  if (!headerCategoryId) return null;
  const department = await HeaderCategory.findById(headerCategoryId).select("name status").lean();
  if (!department) return "Department not found";
  if (department.status !== "Published") return `The "${department.name}" department isn't open for listings right now`;
  const allowed = await resolveSellerAllowedHeaderCategories(sellerCategoryNames);
  if (allowed.some((d: any) => String(d._id) === String(headerCategoryId))) return null;
  return `You are not authorized to add products in the "${department.name}" department. Your departments are: ${allowed.map((d: any) => d.name).join(", ")}`;
};
