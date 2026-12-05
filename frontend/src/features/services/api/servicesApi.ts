import apiClient from "../../../shared/api/apiClient";
import type { ApiResponse } from "../../../shared/types/api.types";
import type {
  BookingStatus,
  CategoryPayload,
  ItemPayload,
  LiveActivity,
  OrderStatus,
  Paginated,
  ServiceCategory,
  ServiceDomain,
  ServiceItem,
  ServiceKpis,
} from "../types/services.types";

const BASE = "/services";

/** Chaque domaine de réservation a son propre endpoint de statut côté backend. */
const bookingStatusPath = (domain: ServiceDomain, id: number): string => {
  if (domain === "RESTAURANT") return `${BASE}/restaurant/bookings/${id}/status`;
  if (domain === "SPA") return `${BASE}/spa/bookings/${id}/status`;
  return `${BASE}/bookings/${id}/status`;
};

export const servicesApi = {
  /* ------------------------------ Dashboard ------------------------------ */

  getKpis: async (): Promise<ServiceKpis> => {
    const res = await apiClient.get<ApiResponse<ServiceKpis>>(`${BASE}/dashboard/kpis`);
    return res.data.data;
  },

  getLive: async (): Promise<LiveActivity> => {
    const res = await apiClient.get<ApiResponse<LiveActivity>>(`${BASE}/dashboard/live`);
    return res.data.data;
  },

  /* ----------------------------- Commandes ------------------------------ */

  updateOrderStatus: async (
    id: number,
    status: OrderStatus,
    cancelReason?: string,
  ): Promise<void> => {
    await apiClient.patch(`${BASE}/room-service/orders/${id}/status`, {
      status,
      ...(cancelReason ? { cancelReason } : {}),
    });
  },

  markOrderPaid: async (id: number): Promise<void> => {
    await apiClient.patch(`${BASE}/room-service/orders/${id}/paid`);
  },

  /* ---------------------------- Réservations ---------------------------- */

  updateBookingStatus: async (
    domain: ServiceDomain,
    id: number,
    status: BookingStatus,
    cancelReason?: string,
  ): Promise<void> => {
    await apiClient.patch(bookingStatusPath(domain, id), {
      status,
      ...(cancelReason ? { cancelReason } : {}),
    });
  },

  /* ----------------------------- Catégories ----------------------------- */

  listCategories: async (): Promise<ServiceCategory[]> => {
    const res = await apiClient.get<ApiResponse<ServiceCategory[]>>(`${BASE}/categories`, {
      params: { includeInactive: "true" },
    });
    return res.data.data ?? [];
  },

  createCategory: async (payload: CategoryPayload): Promise<ServiceCategory> => {
    const res = await apiClient.post<ApiResponse<ServiceCategory>>(`${BASE}/categories`, payload);
    return res.data.data;
  },

  updateCategory: async (id: number, payload: Partial<CategoryPayload>): Promise<ServiceCategory> => {
    const res = await apiClient.put<ApiResponse<ServiceCategory>>(`${BASE}/categories/${id}`, payload);
    return res.data.data;
  },

  /** Désactivation (soft delete) : l'historique des commandes reste intact. */
  deactivateCategory: async (id: number): Promise<void> => {
    await apiClient.delete(`${BASE}/categories/${id}`);
  },

  restoreCategory: async (id: number): Promise<void> => {
    await apiClient.patch(`${BASE}/categories/${id}/restore`);
  },

  /* ------------------------------ Articles ------------------------------ */

  listItems: async (params: {
    page?: number;
    limit?: number;
    categoryId?: number;
    domain?: ServiceDomain;
    search?: string;
  }): Promise<Paginated<ServiceItem>> => {
    const res = await apiClient.get<ApiResponse<Paginated<ServiceItem>>>(`${BASE}/items`, {
      params: {
        includeInactive: "true",
        page: params.page ?? 1,
        limit: params.limit ?? 20,
        ...(params.categoryId ? { categoryId: params.categoryId } : {}),
        ...(params.domain ? { domain: params.domain } : {}),
        ...(params.search?.trim() ? { search: params.search.trim() } : {}),
      },
    });
    return res.data.data;
  },

  createItem: async (payload: ItemPayload): Promise<ServiceItem> => {
    const res = await apiClient.post<ApiResponse<ServiceItem>>(`${BASE}/items`, payload);
    return res.data.data;
  },

  updateItem: async (id: number, payload: Partial<ItemPayload>): Promise<ServiceItem> => {
    const res = await apiClient.put<ApiResponse<ServiceItem>>(`${BASE}/items/${id}`, payload);
    return res.data.data;
  },

  deactivateItem: async (id: number): Promise<void> => {
    await apiClient.delete(`${BASE}/items/${id}`);
  },

  /** Ajoute une photo (JPEG, PNG, WebP, HEIC ; 10 Mo max ; 10 photos max). */
  uploadItemPhoto: async (id: number, file: File): Promise<string[]> => {
    const form = new FormData();
    form.append("photo", file);
    const res = await apiClient.post<ApiResponse<{ photos: string[] }>>(`${BASE}/items/${id}/photos`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data.data.photos;
  },

  removeItemPhoto: async (id: number, url: string): Promise<string[]> => {
    const res = await apiClient.delete<ApiResponse<{ photos: string[] }>>(`${BASE}/items/${id}/photos`, {
      data: { url },
    });
    return res.data.data.photos;
  },
};

/** URL affichable d'une photo stockée par le serveur (« /uploads/… »). */
export const resolvePhotoUrl = (path: string): string => {
  if (/^https?:\/\//i.test(path)) return path;
  const origin = (apiClient.defaults.baseURL ?? "").replace(/\/api\/?$/, "");
  return `${origin}${path.startsWith("/") ? "" : "/"}${path}`;
};

type ApiError = { response?: { data?: { message?: string; errors?: { field?: string; message?: string }[] } } };

/** Message lisible : message du backend + première erreur de champ (422 Zod). */
export const getApiErrorMessage = (error: unknown, fallback: string): string => {
  const data = (error as ApiError).response?.data;
  const firstField = data?.errors?.[0];
  if (data?.message && firstField?.message) {
    return `${data.message} — ${firstField.field ? `${firstField.field} : ` : ""}${firstField.message}`;
  }
  return data?.message || fallback;
};
