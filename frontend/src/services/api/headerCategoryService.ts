import api from './config';

export interface HeaderCategory {
    _id: string; // MongoDB ID
    id?: string; // For backward compatibility if needed
    name: string;
    iconLibrary: string; // 'IonIcons' | 'MaterialIcons' | 'FontAwesome' | 'Feather'
    iconName: string;
    /** Optional picture for the customer app tab (otherwise the icon is shown). */
    image?: string;
    slug: string; // Maps to theme key
    relatedCategory?: string;
    status: 'Published' | 'Unpublished';
    /** Days after delivery customers can return/exchange products of this header category. Blank = default. */
    returnWindowDays?: number;
    /** Seller side: the real window in days (the category's own value, or the marketplace default). */
    effectiveReturnWindowDays?: number;
    order?: number;
    /** GST slab for its categories that have none of their own (id, or the populated tax). */
    taxId?: string | { _id: string; name?: string; percentage?: number } | null;
}

export const getHeaderCategoriesPublic = async (skipLoader = false): Promise<HeaderCategory[]> => {
    const response = await api.get<HeaderCategory[]>('/header-categories', {
        skipLoader
    } as any);
    return response.data;
};

export const getHeaderCategoriesAdmin = async (): Promise<HeaderCategory[]> => {
    const response = await api.get<HeaderCategory[]>('/header-categories/admin');
    return response.data;
};

export const createHeaderCategory = async (data: Partial<HeaderCategory>): Promise<HeaderCategory> => {
    const response = await api.post<HeaderCategory>('/header-categories', data);
    return response.data;
};

export const updateHeaderCategory = async (id: string, data: Partial<HeaderCategory>): Promise<HeaderCategory> => {
    const response = await api.put<HeaderCategory>(`/header-categories/${id}`, data);
    return response.data;
};

export const deleteHeaderCategory = async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/header-categories/${id}`);
    return response.data;
};
