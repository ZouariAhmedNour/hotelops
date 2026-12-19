import apiClient from "../../../shared/api/apiClient";
import type { ApiResponse } from "../../../shared/types/api.types";
import type {
  AuditEvent,
  ItemPayload,
  Paginated,
  StockCategory,
  StockItemDetail,
  StockItemSummary,
  StockMeta,
  Supplier,
  Warehouse,
  ItemLot,
  ItemStock,
  ReceiptLinePayload,
  StockMovement,
  AssetCostRow,
  StockEquivalent,
  StockReservation,
  TicketParts,
  Borrower,
  ToolInspection,
  ToolLoan,
  ToolOverview,
  PurchaseOrderDetail,
  PurchaseOrderLinePayload,
  PurchaseOrderSummary,
  PurchaseReceiptLinePayload,
  PurchaseRequest,
  PurchaseSuggestion,
  StockCount,
  StockCountDetail,
  StockCountLine,
  StockDashboard,
  StockReportResult,
  StockReportType,
} from "../types/stock.types";

const BASE = "/stock";

const data = <T>(promise: Promise<{ data: ApiResponse<T> }>) => promise.then((res) => res.data.data);

export interface ItemFilters {
  page?: number;
  limit?: number;
  search?: string;
  type?: string;
  categoryId?: number;
  status?: string;
  criticality?: string;
  warehouseId?: number;
  supplierId?: number;
  includeArchived?: boolean;
  lowStock?: boolean;
  sortBy?: "name" | "sku" | "createdAt" | "updatedAt" | "criticality";
  sortOrder?: "asc" | "desc";
}

export type MovementKind = "issue" | "return" | "transfer" | "adjust" | "quarantine" | "release" | "scrap";

export interface MovementFilters {
  page?: number;
  limit?: number;
  itemId?: number;
  warehouseId?: number;
  type?: string;
  batchId?: string;
  from?: string;
  to?: string;
}
/** Retire les valeurs vides : une chaîne vide ferait échouer la validation du serveur. */
const clean = (params: object) =>
  Object.fromEntries(
    Object.entries(params)
      .filter(([, value]) => value !== undefined && value !== null && value !== "")
      .map(([key, value]) => [key, typeof value === "boolean" ? String(value) : value]),
  );

export const stockApi = {
  meta: () => data<StockMeta>(apiClient.get(`${BASE}/meta`)),

  /* Articles */
  listItems: (filters: ItemFilters) =>
    data<Paginated<StockItemSummary>>(apiClient.get(`${BASE}/items`, { params: clean(filters) })),
  getItem: (id: number) => data<StockItemDetail>(apiClient.get(`${BASE}/items/${id}`)),
  createItem: (payload: ItemPayload) => data<StockItemDetail>(apiClient.post(`${BASE}/items`, payload)),
  updateItem: (id: number, payload: Partial<ItemPayload> & { version: number }) =>
    data<StockItemDetail>(apiClient.put(`${BASE}/items/${id}`, payload)),
  archiveItem: (id: number) => data<StockItemDetail>(apiClient.post(`${BASE}/items/${id}/archive`)),
  restoreItem: (id: number) => data<StockItemDetail>(apiClient.post(`${BASE}/items/${id}/restore`)),

  upsertItemSupplier: (
    id: number,
    payload: {
      supplierId: number;
      supplierRef?: string | null;
      price?: number | null;
      minOrderQty?: number | null;
      leadTimeDays?: number | null;
      isPreferred?: boolean;
      notes?: string | null;
    },
  ) => data<StockItemDetail>(apiClient.put(`${BASE}/items/${id}/suppliers`, payload)),
  removeItemSupplier: (id: number, supplierId: number) =>
    data<StockItemDetail>(apiClient.delete(`${BASE}/items/${id}/suppliers/${supplierId}`)),

  addCompatibleAsset: (id: number, assetId: number, notes?: string) =>
    data<StockItemDetail>(apiClient.post(`${BASE}/items/${id}/assets`, { assetId, ...(notes ? { notes } : {}) })),
  removeCompatibleAsset: (id: number, assetId: number) =>
    data<StockItemDetail>(apiClient.delete(`${BASE}/items/${id}/assets/${assetId}`)),

  addPhoto: (id: number, file: File) => {
    const form = new FormData();
    form.append("photo", file);
    return data<StockItemDetail>(
      apiClient.post(`${BASE}/items/${id}/photos`, form, { headers: { "Content-Type": "multipart/form-data" } }),
    );
  },
  removePhoto: (id: number, url: string) =>
    data<StockItemDetail>(apiClient.delete(`${BASE}/items/${id}/photos`, { data: { url } })),

  addDocument: (id: number, file: File, type: string) => {
    const form = new FormData();
    form.append("type", type);
    form.append("file", file);
    return data<StockItemDetail>(
      apiClient.post(`${BASE}/items/${id}/documents`, form, { headers: { "Content-Type": "multipart/form-data" } }),
    );
  },
  removeDocument: (id: number, documentId: number) =>
    data<StockItemDetail>(apiClient.delete(`${BASE}/items/${id}/documents/${documentId}`)),

  /* Référentiels */
  listCategories: (includeInactive = false) =>
    data<StockCategory[]>(apiClient.get(`${BASE}/categories`, { params: includeInactive ? { includeInactive: "true" } : {} })),
  createCategory: (payload: { name: string; code: string; parentId?: number | null; sortOrder?: number }) =>
    data<StockCategory>(apiClient.post(`${BASE}/categories`, payload)),
  updateCategory: (id: number, payload: Partial<{ name: string; code: string; parentId: number | null; sortOrder: number; isActive: boolean }>) =>
    data<StockCategory>(apiClient.put(`${BASE}/categories/${id}`, payload)),

  listSuppliers: (params: { search?: string; includeInactive?: boolean } = {}) =>
    data<Supplier[]>(apiClient.get(`${BASE}/suppliers`, { params: clean(params) })),
  createSupplier: (payload: Partial<Supplier>) => data<Supplier>(apiClient.post(`${BASE}/suppliers`, payload)),
  updateSupplier: (id: number, payload: Partial<Supplier>) => data<Supplier>(apiClient.put(`${BASE}/suppliers/${id}`, payload)),

  listWarehouses: (includeInactive = false) =>
    data<Warehouse[]>(apiClient.get(`${BASE}/warehouses`, { params: includeInactive ? { includeInactive: "true" } : {} })),
  createWarehouse: (payload: { name: string; code: string; type?: string; locationId?: number | null; description?: string | null }) =>
    data<Warehouse>(apiClient.post(`${BASE}/warehouses`, payload)),
  updateWarehouse: (id: number, payload: Partial<{ name: string; code: string; type: string; locationId: number | null; description: string | null; isActive: boolean }>) =>
    data<Warehouse>(apiClient.put(`${BASE}/warehouses/${id}`, payload)),
  createBin: (warehouseId: number, payload: { code: string; zone?: string | null; rack?: string | null; shelf?: string | null; bin?: string | null; description?: string | null }) =>
    data(apiClient.post(`${BASE}/warehouses/${warehouseId}/bins`, payload)),
  updateBin: (binId: number, payload: Partial<{ code: string; zone: string | null; rack: string | null; shelf: string | null; bin: string | null; description: string | null; isActive: boolean }>) =>
    data(apiClient.put(`${BASE}/bins/${binId}`, payload)),
  
  /* Quantités et mouvements */
  itemStock: (id: number) => data<ItemStock>(apiClient.get(`${BASE}/items/${id}/stock`)),
  itemLots: (id: number) => data<ItemLot[]>(apiClient.get(`${BASE}/items/${id}/lots`)),
  listMovements: (filters: MovementFilters) =>
    data<Paginated<StockMovement>>(apiClient.get(`${BASE}/movements`, { params: clean(filters) })),
  receive: (payload: { supplierId?: number | null; reference?: string | null; notes?: string | null; lines: ReceiptLinePayload[] }) =>
    data<{ batchId: string; movements: StockMovement[] }>(apiClient.post(`${BASE}/movements/receipt`, payload)),
  move: (kind: MovementKind, payload: Record<string, unknown>) =>
    data<StockMovement>(apiClient.post(`${BASE}/movements/${kind}`, payload)),
  reverse: (id: number, notes: string) => data<StockMovement>(apiClient.post(`${BASE}/movements/${id}/reverse`, { notes })),
  
  /* Pièces des ordres de travail */
  lookupTicket: (number: string) =>
    data<{ id: number; ticketNumber: string; title: string }>(apiClient.get(`${BASE}/tickets/lookup`, { params: { number } })),
  ticketParts: (ticketId: number) => data<TicketParts>(apiClient.get(`${BASE}/tickets/${ticketId}/parts`)),
  closeTicketParts: (ticketId: number) =>
    data<{ released: number; parts: TicketParts }>(apiClient.post(`${BASE}/tickets/${ticketId}/parts/close`)),
  listReservations: (filters: { status?: string; itemId?: number; ticketId?: number; page?: number; limit?: number }) =>
    data<Paginated<StockReservation>>(apiClient.get(`${BASE}/reservations`, { params: clean(filters) })),
  createReservation: (payload: {
    ticketId: number;
    itemId: number;
    quantity: number;
    assetId?: number | null;
    neededBy?: string | null;
    notes?: string | null;
  }) => data<StockReservation>(apiClient.post(`${BASE}/reservations`, payload)),
  cancelReservation: (id: number, reason: string) =>
    data<StockReservation>(apiClient.post(`${BASE}/reservations/${id}/cancel`, { reason })),
  listEquivalents: (itemId: number) => data<StockEquivalent[]>(apiClient.get(`${BASE}/items/${itemId}/equivalents`)),
  addEquivalent: (itemId: number, equivalentId: number, notes?: string) =>
    data<StockEquivalent[]>(apiClient.post(`${BASE}/items/${itemId}/equivalents`, { equivalentId, ...(notes ? { notes } : {}) })),
  removeEquivalent: (itemId: number, equivalentId: number) =>
    data<StockEquivalent[]>(apiClient.delete(`${BASE}/items/${itemId}/equivalents/${equivalentId}`)),
  assetCosts: (params: { from?: string; to?: string }) =>
    data<AssetCostRow[]>(apiClient.get(`${BASE}/reports/asset-costs`, { params: clean(params) })),

  /* Outillage */
  listTools: () => data<ToolOverview[]>(apiClient.get(`${BASE}/tools`)),
  dueInspections: () => data<ToolInspection[]>(apiClient.get(`${BASE}/tools/inspections/due`)),
  listBorrowers: () => data<Borrower[]>(apiClient.get(`${BASE}/tools/borrowers`)),
  listLoans: (filters: { status?: string; itemId?: number; mine?: boolean; page?: number; limit?: number }) =>
    data<Paginated<ToolLoan>>(apiClient.get(`${BASE}/tool-loans`, { params: clean(filters) })),
  lendTool: (payload: {
    itemId: number;
    binId: number;
    lotId?: number | null;
    quantity: number;
    borrowerId: number;
    dueAt: string;
    ticketNumber?: string | null;
    notes?: string | null;
  }) => data<ToolLoan>(apiClient.post(`${BASE}/tool-loans`, payload)),
  returnTool: (id: number, payload: { binId: number; condition: "GOOD" | "DAMAGED"; notes?: string | null }) =>
    data<ToolLoan>(apiClient.post(`${BASE}/tool-loans/${id}/return`, payload)),
  declareToolLost: (id: number, notes: string) => data<ToolLoan>(apiClient.post(`${BASE}/tool-loans/${id}/lost`, { notes })),
  extendLoan: (id: number, dueAt: string) => data<ToolLoan>(apiClient.post(`${BASE}/tool-loans/${id}/extend`, { dueAt })),
  listInspections: (itemId: number) => data<ToolInspection[]>(apiClient.get(`${BASE}/items/${itemId}/inspections`)),
  createInspection: (
    itemId: number,
    payload: {
      lotId?: number | null;
      type: string;
      performedAt: string;
      result: "PASS" | "FAIL";
      nextDueAt?: string | null;
      provider?: string | null;
      certificateRef?: string | null;
      notes?: string | null;
    },
  ) => data<ToolInspection[]>(apiClient.post(`${BASE}/items/${itemId}/inspections`, payload)),

  /* Réapprovisionnement et achats */
  purchaseSuggestions: () => data<PurchaseSuggestion[]>(apiClient.get(`${BASE}/purchasing/suggestions`)),
  listPurchaseRequests: (filters: { status?: string; itemId?: number; mine?: boolean; page?: number; limit?: number }) =>
    data<Paginated<PurchaseRequest>>(apiClient.get(`${BASE}/purchase-requests`, { params: clean(filters) })),
  createPurchaseRequest: (payload: {
    itemId: number;
    quantity: number;
    neededBy?: string | null;
    reason?: "REORDER" | "WORK_ORDER" | "OTHER";
    ticketNumber?: string | null;
    supplierId?: number | null;
    notes?: string | null;
  }) => data<PurchaseRequest>(apiClient.post(`${BASE}/purchase-requests`, payload)),
  requestsFromSuggestions: (lines: { itemId: number; quantity: number; supplierId?: number | null }[]) =>
    data<PurchaseRequest[]>(apiClient.post(`${BASE}/purchase-requests/from-suggestions`, { lines })),
  decidePurchaseRequest: (id: number, decision: "APPROVE" | "REJECT", note?: string) =>
    data<PurchaseRequest>(apiClient.post(`${BASE}/purchase-requests/${id}/decide`, { decision, ...(note ? { note } : {}) })),
  cancelPurchaseRequest: (id: number, note: string) =>
    data<PurchaseRequest>(apiClient.post(`${BASE}/purchase-requests/${id}/cancel`, { note })),
  listPurchaseOrders: (filters: { status?: string; supplierId?: number; open?: boolean; page?: number; limit?: number }) =>
    data<Paginated<PurchaseOrderSummary>>(apiClient.get(`${BASE}/purchase-orders`, { params: clean(filters) })),
  getPurchaseOrder: (id: number) => data<PurchaseOrderDetail>(apiClient.get(`${BASE}/purchase-orders/${id}`)),
  createPurchaseOrder: (payload: { supplierId: number; expectedAt?: string | null; notes?: string | null; lines: PurchaseOrderLinePayload[] }) =>
    data<PurchaseOrderDetail>(apiClient.post(`${BASE}/purchase-orders`, payload)),
  updatePurchaseOrder: (id: number, payload: { version: number; expectedAt?: string | null; notes?: string | null; lines: PurchaseOrderLinePayload[] }) =>
    data<PurchaseOrderDetail>(apiClient.put(`${BASE}/purchase-orders/${id}`, payload)),
  orderFromRequests: (payload: { supplierId: number; requestIds: number[]; expectedAt?: string | null; notes?: string | null }) =>
    data<PurchaseOrderDetail>(apiClient.post(`${BASE}/purchase-orders/from-requests`, payload)),
  approvePurchaseOrder: (id: number, version: number) =>
    data<PurchaseOrderDetail>(apiClient.post(`${BASE}/purchase-orders/${id}/approve`, { version })),
  markPurchaseOrderSent: (id: number, payload: { supplierRef?: string | null; expectedAt?: string | null }) =>
    data<PurchaseOrderDetail>(apiClient.post(`${BASE}/purchase-orders/${id}/send`, payload)),
  cancelPurchaseOrder: (id: number, reason: string) =>
    data<PurchaseOrderDetail>(apiClient.post(`${BASE}/purchase-orders/${id}/cancel`, { reason })),
  closePurchaseOrder: (id: number, reason: string) =>
    data<PurchaseOrderDetail>(apiClient.post(`${BASE}/purchase-orders/${id}/close`, { reason })),
  receivePurchaseOrder: (id: number, payload: { reference?: string | null; notes?: string | null; lines: PurchaseReceiptLinePayload[] }) =>
    data<{ batchId: string; order: PurchaseOrderDetail }>(apiClient.post(`${BASE}/purchase-orders/${id}/receive`, payload)),

  /* Inventaires */
  listCounts: (filters: { status?: string; warehouseId?: number; assignedToId?: number; page?: number; limit?: number }) =>
    data<Paginated<StockCount>>(apiClient.get(`${BASE}/counts`, { params: clean(filters) })),
  createCount: (payload: {
    title: string;
    warehouseId: number;
    binId?: number | null;
    categoryId?: number | null;
    criticality?: string | null;
    onlyDue?: boolean;
    isBlind?: boolean;
    notes?: string | null;
    /** Agent qui fera le comptage depuis l'application mobile */
    assignedToId: number;
  }) => data<StockCountDetail>(apiClient.post(`${BASE}/counts`, payload)),
  countAssignees: () => data<{ id: number; firstName: string; lastName: string }[]>(apiClient.get(`${BASE}/counts/assignees`)),
  assignCount: (id: number, version: number, assignedToId: number) =>
    data<StockCountDetail>(apiClient.post(`${BASE}/counts/${id}/assign`, { version, assignedToId })),
  getCount: (id: number) => data<StockCountDetail>(apiClient.get(`${BASE}/counts/${id}`)),
  countLines: (id: number, filters: { binId?: number; search?: string; pending?: boolean } = {}) =>
    data<StockCountLine[]>(apiClient.get(`${BASE}/counts/${id}/lines`, { params: clean(filters) })),
  enterCount: (id: number, lineId: number, countedQty: number, notes?: string | null) =>
    data<{ lineId: number; countedQty: number }>(apiClient.put(`${BASE}/counts/${id}/lines/${lineId}`, { countedQty, ...(notes ? { notes } : {}) })),
  addCountLine: (id: number, payload: { itemId: number; binId: number; lotId?: number | null; countedQty: number; notes?: string | null }) =>
    data<{ lineId: number }>(apiClient.post(`${BASE}/counts/${id}/lines`, payload)),
  submitCount: (id: number, version: number) => data<StockCountDetail>(apiClient.post(`${BASE}/counts/${id}/submit`, { version })),
  reopenCount: (id: number, version: number) => data<StockCountDetail>(apiClient.post(`${BASE}/counts/${id}/reopen`, { version })),
  postCount: (id: number, version: number) =>
    data<{ adjustments: number; lines: number; count: StockCountDetail }>(apiClient.post(`${BASE}/counts/${id}/post`, { version })),
  cancelCount: (id: number, version: number, reason: string) =>
    data<StockCountDetail>(apiClient.post(`${BASE}/counts/${id}/cancel`, { version, reason })),

  /* Tableau de bord et rapports */
  dashboard: () => data<StockDashboard>(apiClient.get(`${BASE}/dashboard`)),
  report: (type: StockReportType, filters: { from?: string; to?: string; warehouseId?: number; categoryId?: number; days?: number }) =>
    data<StockReportResult>(apiClient.get(`${BASE}/reports/${type}`, { params: clean(filters) })),

  audit: (params: { entityType?: string; entityId?: number; page?: number; limit?: number }) =>
    data<Paginated<AuditEvent>>(apiClient.get(`${BASE}/audit`, { params: clean(params) })),
};

type ApiError = { response?: { status?: number; data?: { message?: string; errors?: { field?: string; message?: string }[] } } };

/** Message lisible : message du serveur + première erreur de champ (validation). */
export const stockErrorMessage = (error: unknown, fallback: string): string => {
  const payload = (error as ApiError).response?.data;
  const first = payload?.errors?.[0];
  if (payload?.message && first?.message) {
    return `${payload.message} — ${first.field ? `${first.field} : ` : ""}${first.message}`;
  }
  return payload?.message || fallback;
};

/** URL affichable d'un fichier stocké par le serveur (« /uploads/… »). */
export const fileUrl = (path: string): string => {
  if (/^https?:\/\//i.test(path)) return path;
  const origin = (apiClient.defaults.baseURL ?? "").replace(/\/api\/?$/, "");
  return `${origin}${path.startsWith("/") ? "" : "/"}${path}`;
};
